const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const script = fs.readFileSync(path.join(__dirname, "../web/bridge.js"), "utf8");

function bridge(host) {
  const window = {...host};
  const context = vm.createContext({window, URL, setTimeout, clearTimeout});
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../web/registries.js"), "utf8"), context);
  vm.runInContext(script, context);
  return window;
}

test("approved requests round-trip through all three host interfaces", async () => {
  for (const platform of ["android", "ios", "windows"]) {
    let message;
    const receive = value => { message = value; };
    const host = {
      android: {NativeHost: {request: (id, url, accept) => receive({id, url, accept})}},
      ios: {webkit: {messageHandlers: {sourceTrace: {postMessage: receive}}}},
      windows: {chrome: {webview: {postMessage: receive}}},
    }[platform];
    const window = bridge(host);
    const url = "https://www.wikidata.org/w/api.php?search=Ada";
    const waiting = window.sourceTraceFetch(url, "application/json");
    assert.equal(message.url, url);
    assert.equal(message.accept, "application/json");
    window.SourceTraceReply(message.id, 200, "{}");
    const result = await waiting;
    assert.equal(result.status, 200);
    assert.equal(result.text, "{}");
  }
});

test("other hosts, embedded credentials and arbitrary paths are refused before dispatch", async () => {
  let sent = 0;
  const window = bridge({NativeHost: {request: () => sent++}});
  for (const url of [
    "https://example.org/w/api.php", "http://www.wikidata.org/w/api.php",
    "https://user@www.wikidata.org/w/api.php", "https://www.wikidata.org/wiki/Q1",
    "https://keys.openpgp.org/vks/v1/by-email/a%2Fb%40example.org",
  ]) {
    await assert.rejects(window.sourceTraceFetch(url, "application/json"));
  }
  assert.equal(sent, 0);
});

test("no native bridge and transport failures are reported", async () => {
  const url = "https://api.crossref.org/works";
  await assert.rejects(bridge({}).sourceTraceFetch(url, "application/json"), /Install/);
  let id;
  const window = bridge({NativeHost: {request: value => { id = value; }}});
  const call = window.sourceTraceFetch(url, "application/json");
  window.SourceTraceReply(id, 0, "remote error");
  await assert.rejects(call, /could not/);
});

test("desktop and mobile provider fixture matches the shared JavaScript bridge", async () => {
  const fixture = fs.readFileSync(path.join(__dirname, "provider-routes.tsv"), "utf8").trimEnd();
  for (const line of fixture.split(/\r?\n/)) {
    const [expectation, url, accept = "application/json"] = line.split("\t");
    let id;
    const window = bridge({NativeHost: {request: value => { id = value; }}});
    const request = window.sourceTraceFetch(url, accept);
    if (expectation === "allow") {
      assert.ok(id, url);
      window.SourceTraceReply(id, 200, "{}");
      await request;
    } else {
      await assert.rejects(request, undefined, url);
      assert.equal(id, undefined, url);
    }
  }
});

test("registry identifiers go only to their locally selected IANA authority", async () => {
  const window = bridge({NativeHost: {request: () => assert.fail("request must not be dispatched")}});
  await assert.rejects(window.sourceTraceFetch("https://rdap.apnic.net/ip/8.8.8.8", "application/rdap+json"));
  await assert.rejects(window.sourceTraceFetch("https://rdap.arin.net/registry/autnum/3333", "application/rdap+json"));
});

test("a hosted browser sends approved requests to its explicit browser transport", async () => {
  const calls = [];
  const window = bridge({sourceTraceWebFetch(url, accept) {
    calls.push([url, accept]);
    return Promise.resolve({status:200, text:"{}"});
  }});
  const url = "https://api.github.com/users/GitHub";
  assert.deepEqual(await window.sourceTraceFetch(url, "application/json"), {status:200, text:"{}"});
  await assert.rejects(window.sourceTraceFetch("https://example.org/users/GitHub", "application/json"));
  assert.deepEqual(calls, [[url, "application/json"]]);
});

test("a server can check routes without loading a browser or starting a request", () => {
  const {checkRequest} = require("../web/bridge.js");
  const url = "https://dev.to/api/users/by_username?url=dev_team";
  assert.equal(checkRequest(url, "application/json"), url);
  assert.throws(() => checkRequest("https://dev.to/api/organizations/devteam", "application/json"));
});
