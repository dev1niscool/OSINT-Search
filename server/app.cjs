"use strict";
const http = require("node:http");
const https = require("node:https");
const dns = require("node:dns");
const {createHash} = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const {approved} = require("./policy.cjs");
const {publishedLists} = require("../web/bridge.js");

const web = path.join(__dirname, "..", "web");
const limit = 1048576;
const inputLimit = 16384;
const minute = 60000;

function publicLookup(host, options, done) {
  dns.lookup(host, {all:true, family:options.family || 0}, (err, addresses) => {
    if (err) return done(err);
    const available = addresses.filter(({address}) => {
      try { return !!globalThis.RegistryIdentifiers.normalize("ip", address); } catch {return false;}
    });
    if (!available.length || available.length !== addresses.length) return done(new Error("Invalid provider address."));
    if (options.all) return done(null, available);
    done(null, available[0].address, available[0].family);
  });
}

function upstream(url, accept, signal) {
  return new Promise((resolve, reject) => {
    // One HTTPS GET. Node's HTTP client does not follow redirects or keep cookies.
    // The direct transport pins its connection to a validated public DNS answer.
    const req = https.get(url, {signal, lookup:publicLookup, maxHeaderSize:16384,
      headers:{Accept:accept, "Accept-Encoding":"identity", "User-Agent":"SourceTrace/1.4 (+https://github.com/dev1niscool/OSINT-Search)"}},
    res => {
      const status = res.statusCode;
      if (status !== 200) {
        const seconds = Math.ceil(Number(res.headers["retry-after"]));
        res.destroy();
        resolve({status:status >= 300 && status <= 399 ? 502 : status, body:Buffer.alloc(0),
          retry: Number.isFinite(seconds) && seconds > 0 ? seconds : 60});
        return;
      }
      if (Number(res.headers["content-length"]) > limit ||
          (res.headers["content-encoding"] && res.headers["content-encoding"] !== "identity")) {
        res.destroy(); reject(new Error("Unusable provider response.")); return;
      }
      const chunks = [];
      let bytes = 0;
      res.on("error", reject);
      res.on("data", chunk => {
        bytes += chunk.length;
        if (bytes > limit) {res.destroy(new Error("Provider response exceeds 1 MiB.")); return;}
        chunks.push(chunk);
      });
      res.on("end", () => resolve({status:200, body:Buffer.concat(chunks)}));
    });
    req.on("error", reject);
  });
}

function shell() {
  const source = fs.readFileSync(path.join(web,"index.html"), "utf8");
  const paths = new Set([...source.matchAll(/(?:src|href)="([a-z][\w-]*\.(?:js|css|png))"/g)].map(m => m[1]));
  paths.add("hosted.js"); paths.add("icon.png");
  const assets = new Map();
  for (const filename of paths) {
    const full = path.join(web,filename);
    if (!fs.lstatSync(full).isFile()) throw new Error("Unexpected public web asset.");
    assets.set("/" + filename, fs.readFileSync(full));
  }
  // The native shell keeps its local-only network policy. Only this served copy
  // can use the same-origin transport and the seven fixed public feed files.
  const policy = "connect-src 'self' " + publishedLists.join(" ");
  const html = Buffer.from(source.replace("connect-src 'none'", policy)
    .replace('src="bridge.js"></script>', 'src="bridge.js"></script>\n  <script defer src="hosted.js"></script>'));
  if (!html.includes('src="hosted.js"') || !html.includes(policy)) throw new Error("Unexpected web entry point.");
  assets.set("/", html); assets.set("/index.html", html);
  return assets;
}

function throttle() {
  const peerHits = new Map(), hostHits = new Map(), holds = new Map();
  let globalHits = [], lastSweep = 0;
  const current = (values, now) => (values || []).filter(at => at > now - minute);
  function charge(map, key, max, now) {
    const hits = current(map.get(key), now);
    if (hits.length >= max) return false;
    hits.push(now); map.set(key,hits); return true;
  }
  return {
    client(peer) {
      const now = Date.now();
      if (now - lastSweep > minute) {
        for (const [key,hits] of peerHits) if (hits.at(-1) <= now - minute) peerHits.delete(key);
        lastSweep = now;
      }
      globalHits = current(globalHits, now);
      if (globalHits.length >= 180 || !charge(peerHits,peer,90,now)) return false;
      globalHits.push(now); return true;
    },
    provider(host) {
      const now = Date.now();
      if ((holds.get(host) || 0) > now) return false;
      const max = {"api.github.com":10, "api.stackexchange.com":15, "itunes.apple.com":15, "index.commoncrawl.org":6,
        "crt.sh":10, "photon.komoot.io":30}[host] || 45;
      return charge(hostHits,host,max,now);
    },
    hold(host, seconds) {holds.set(host,Date.now() + 1000 * Math.min(Math.max(seconds || 60,1),3600));}
  };
}

function browserRequest(req) {
  if (req.headers["content-type"] !== "application/json" || req.headers["x-source-trace"] !== "lookup" ||
      (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin")) return false;
  try {
    const origin = new URL(req.headers.origin);
    const local = ["localhost","127.0.0.1","[::1]"].includes(origin.hostname);
    return origin.origin === req.headers.origin && origin.host === req.headers.host &&
      (origin.protocol === "https:" || (local && origin.protocol === "http:"));
  } catch {return false;}
}

async function readRequest(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > inputLimit) throw new Error("Request exceeds limit.");
    chunks.push(chunk);
  }
  const msg = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (!msg || Object.keys(msg).length !== 2) throw new Error("Invalid request.");
  return {url:approved(msg.url,msg.accept), accept:msg.accept};
}

function createServer({retrieve = upstream} = {}) {
  const assets = shell(), guard = throttle();
  const tags = new Map([...assets].map(([name, bytes]) => [name, '"' + createHash("sha256").update(bytes).digest("hex") + '"']));
  let active = 0;
  const server = http.createServer({maxHeaderSize:8192, requestTimeout:15000, headersTimeout:8000}, async (req,res) => {
    res.setHeader("Cache-Control","no-store");
    res.setHeader("Referrer-Policy","no-referrer");
    res.setHeader("X-Content-Type-Options","nosniff");
    res.setHeader("X-Frame-Options","DENY");
    res.setHeader("Cross-Origin-Resource-Policy","same-origin");
    res.setHeader("Content-Security-Policy","frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    function send(status, body = "", type = "text/plain; charset=utf-8") {
      if (res.destroyed || res.writableEnded) return;
      res.writeHead(status, {"Content-Type":type, "Content-Length":Buffer.byteLength(body)});
      res.end(req.method === "HEAD" ? undefined : body);
    }
    if (req.method === "GET" || req.method === "HEAD") {
      if (req.url === "/healthz") return send(200,"OK");
      const body = assets.get(req.url);
      if (!body) return send(404,"Not found.");
      const tag = tags.get(req.url);
      res.setHeader("Cache-Control","public, no-cache");
      res.setHeader("ETag",tag);
      if (req.headers["if-none-match"] === tag) {res.writeHead(304); res.end(); return;}
      const mime = req.url.endsWith(".js") ? "text/javascript" : req.url.endsWith(".css") ? "text/css" :
        req.url.endsWith(".png") ? "image/png" : "text/html; charset=utf-8";
      return send(200,body,mime);
    }
    if (req.method !== "POST" || req.url !== "/api/lookup") return send(404,"Not found.");
    if (!browserRequest(req)) return send(403,"Same-origin requests only.");
    if (req.headers["content-encoding"] || Number(req.headers["content-length"]) > inputLimit) return send(413,"Request exceeds limit.");
    // Never trust caller-supplied forwarded IP headers. Deployments that share an
    // ingress peer share its quota. The global cap applies in either topology.
    if (active >= 16 || !guard.client(req.socket.remoteAddress)) return send(429,"Request limit reached.");
    active++;
    const bodyTimeout = setTimeout(() => req.destroy(), 5000);
    let timer;
    const controller = new AbortController();
    const cancel = () => controller.abort();
    res.once("close", cancel);
    try {
      let msg;
      try {msg = await readRequest(req);} catch {return send(400,"Invalid source request.");}
      clearTimeout(bodyTimeout);
      if (!guard.provider(msg.url.hostname)) return send(429,"Source rate limit reached.");
      timer = setTimeout(cancel, 14000);
      const result = await retrieve(msg.url, msg.accept, controller.signal);
      if (result.status === 429 || (result.status === 503 && result.retry)) guard.hold(msg.url.hostname,result.retry);
      // Return provider data as inert text. Never forward upstream headers or log request bodies.
      send(result.status, result.status === 200 ? result.body : "");
    } catch {send(502,"Source unavailable.");}
    finally {
      clearTimeout(bodyTimeout); clearTimeout(timer);
      res.removeListener("close",cancel); active--;
    }
  });
  server.maxConnections = 160;
  server.keepAliveTimeout = 5000;
  server.maxRequestsPerSocket = 100;
  return server;
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid PORT.");
  createServer().listen(port, "0.0.0.0");
}
module.exports = {createServer, publicLookup};
