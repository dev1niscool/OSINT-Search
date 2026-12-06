const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const script = fs.readFileSync(path.join(__dirname, "../web/bridge.js"), "utf8");

function bridge(host) {
  const window = {...host};
  vm.runInNewContext(script, {window, URL, setTimeout, clearTimeout});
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
    const [expectation, url] = line.split("\t");
    let id;
    const window = bridge({NativeHost: {request: value => { id = value; }}});
    const request = window.sourceTraceFetch(url, "application/json");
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
