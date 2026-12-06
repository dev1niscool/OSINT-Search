const test = require("node:test");
const assert = require("node:assert/strict");
const {approved} = require("../server/policy.cjs");
const {checkRequest} = require("../web/bridge.js");
const {createServer} = require("../server/app.cjs");
const p = (base,q) => base + "?" + new URLSearchParams(q);
const api = "https://www.wikidata.org/w/api.php";
const nativeOnly = [
  "https://api.certspotter.com/v1/issuances?domain=example.org&expand=dns_names",
  "https://openlibrary.org/search/authors.json?q=Ada+Lovelace&limit=5"
];

test("the hosted service excludes providers restricted to direct or personal use", () => {
  for (const url of nativeOnly) {
    assert.equal(checkRequest(url,"application/json"),url);
    assert.throws(() => approved(url,"application/json"));
  }
});

test("the hosted policy enforces the exact lookup shape on legacy native routes", () => {
  const names = {action:"wbsearchentities", format:"json", type:"item", language:"en", uselang:"en", limit:"8", search:"Ada Lovelace"};
  const valid = p(api,names);
  assert.equal(approved(valid,"application/json").href, valid);
  const precise = p("https://services2.arcgis.com/w657bnjzrjguNyOy/arcgis/rest/services/Pardata_Juris/FeatureServer/1/query", {
    where:"OWNER_NAME IN ('O''BRIEN','BRIEN, O')", outFields:"LOCATOR,PROP_ADD,PROP_ZIP,TAXYR,OWNER_NAME,TOTASSMT",
    returnGeometry:"false",resultRecordCount:"8",f:"json"});
  assert.equal(approved(precise,"application/json").href,precise);
  for (const url of [p(api,{...names, action:"parse"}),p(api,{...names,foo:"x"}),valid+"&limit=999",
    valid.replace("/w/api.php","/w/../w/api.php"),valid.replace("www.wikidata.org","www.wikidata.org:443"),
    precise.replace(/where=[^&]+/,"where=1%3D1"),precise.replace("TOTASSMT","TOTASSMT%2C*"),
    "https://api.github.com/search/users?q=type%3Auser&per_page=5",
    "https://archive.org/wayback/available?url=https%3A%2F%2F*.example.org%2F",
    "https://localhost/a", "https://127.0.0.1/?q=x", "http://www.wikidata.org/w/api.php"]) {
    assert.throws(() => approved(url,"application/json"),undefined,url);
  }
  assert.throws(() => approved("https://check.torproject.org/torbulkexitlist","text/plain"));
  assert.equal(approved("https://rdap.db.ripe.net/autnum/3333","application/rdap+json").hostname,"rdap.db.ripe.net");
});

test("service only exposes public app resources and accepts same-origin bounded requests", async t => {
  const calls=[];
  const service = createServer({retrieve: async (url,accept) => {
    calls.push([url.href, accept]); return {status:200,body:Buffer.from('{"data":true}')};
  }});
  await new Promise(resolve => service.listen(0,"127.0.0.1",resolve));
  t.after(() => {service.closeAllConnections(); service.close();});
  const origin = "http://127.0.0.1:" + service.address().port;
  const post = (body,headers={}) => fetch(origin + "/api/lookup",{method:"POST",
    headers:{Origin:origin,"Content-Type":"application/json","X-Source-Trace":"lookup",...headers},
    body:typeof body === "string" ? body : JSON.stringify(body)});
  const home = await fetch(origin);
  const html = await home.text();
  assert.equal(home.status,200);
  assert.match(html,/src="hosted\.js"/);
  assert.match(html,/connect-src 'self'/);
  assert.equal(home.headers.get("referrer-policy"),"no-referrer");
  assert.equal((await fetch(origin,{headers:{"If-None-Match":home.headers.get("etag")}})).status,304);
  for (const route of ["/.git/config","/server/app.cjs","/README.md","/../web/../server/app.cjs","/hosted.js?secrets",
    "/%2E%2E%2Fserver%2Fapp.cjs","/web/index.html"]) assert.equal((await fetch(origin+route)).status,404,route);
  assert.equal((await fetch(origin+"/healthz")).status,200);
  assert.equal((await fetch(origin+"/style.css",{method:"HEAD"})).status,200);
  const msg = {url:"https://rdap.db.ripe.net/autnum/3333",accept:"application/rdap+json"};
  assert.equal((await post(msg,{Origin:"https://elsewhere.invalid"})).status,403);
  assert.equal((await post(msg,{"Sec-Fetch-Site":"cross-site"})).status,403);
  assert.equal((await post(msg,{"Content-Type":"text/plain"})).status,403);
  assert.equal((await post({...msg,auth:"unexpected"})).status,400);
  assert.equal((await post({...msg,url:"http://127.0.0.1/"})).status,400);
  for (const url of nativeOnly) assert.equal((await post({url,accept:"application/json"})).status,400);
  assert.equal((await post("x".repeat(17000))).status,413);
  const good=await post(msg, {Cookie:"session=never-forward", Authorization:"Bearer never-forward"});
  assert.equal(good.status,200); assert.match(await good.text(),/data/);
  assert.deepEqual(calls,[[msg.url,msg.accept]]);
});

test("a private DNS answer cannot become an upstream destination", async () => {
  const {publicLookup} = require("../server/app.cjs");
  await assert.rejects(new Promise((resolve,reject) => publicLookup("localhost", {all:true},
    (err, values) => err ? reject(err) : resolve(values))));
});

test("a provider throttle response applies a host-wide cooldown without forwarding subsequent requests", async t => {
  let sent = 0;
  const service = createServer({retrieve: async () => {
    sent++; return {status:429, body:Buffer.alloc(0), retry:120};
  }});
  await new Promise(resolve => service.listen(0,"127.0.0.1",resolve));
  t.after(() => {service.closeAllConnections(); service.close();});
  const origin = "http://127.0.0.1:" + service.address().port;
  for (const q of ["example.org","example.net"]) {
    const r = await fetch(origin + "/api/lookup",{method:"POST",
      headers:{Origin:origin,"Content-Type":"application/json","X-Source-Trace":"lookup"},
      body:JSON.stringify({url:"https://haveibeenpwned.com/api/v3/breaches?domain="+q, accept:"application/json"})});
    assert.equal(r.status,429);
  }
  assert.equal(sent,1);
});
