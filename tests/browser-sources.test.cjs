"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {forQuery,supports} = require("../web/browser-sources.js");

test("exposes the supported identifier kinds for the manual search panel", () => {
  for (const kind of ["name","username","domain","email","phone","address","plate"]) assert.equal(supports(kind),true);
  for (const kind of ["__proto__","network",null,{}]) assert.equal(supports(kind),false);
});

test("builds independent browser handoffs for six audited web search sites, without contacting them", t => {
  t.mock.method(globalThis,"fetch",() => assert.fail("Building a destination issued a request"));
  const text = 'A & B + #2 / “東京”';
  const links = forQuery("name",text);
  assert.deepEqual(links.map(x=>x.label),["DuckDuckGo","Google Search","Bing","Brave Search","Mojeek","Yahoo Search"]);
  for (const item of links) {
    const url = new URL(item.url);
    assert.equal(url.protocol,"https:");
    assert.equal(url.host,item.host);
    assert.equal(url.hash,"");
    assert.equal(url.username,"");
    assert.deepEqual([...url.searchParams],[[item.label==="Yahoo Search"?"p":"q",text]]);
  }
});
test("qualifies a plate with its issuer and leaves full email and international phone strings intact", () => {
  assert.deepEqual(forQuery("plate","ABC123"),[]);
  assert.equal(new URL(forQuery("plate","ABC123","California")[0].url).searchParams.get("q"),"ABC123 California");
  for (const [kind,input] of [["email","amy+work@example.org"],["phone","+1 202 555 0104"],
    ["address","2 Main St, Exampletown"],["username","demo-user"],["domain","example.org"]]) {
    assert.equal(new URL(forQuery(kind,input)[0].url).searchParams.get("q"),input);
  }
});
test("rejects invalid terms and keeps an input from choosing a destination or adding a search parameter", () => {
  for (const [kind,q] of [["name","\u202eExample"],["name","   "],["name","a".repeat(301)],
    ["__proto__","x"],["network","example.test"]]) assert.deepEqual(forQuery(kind,q),[]);
  const query = "https://example.invalid/?forward=1&q=other";
  const item = forQuery("name",query)[0], url = new URL(item.url);
  assert.equal(url.host,"duckduckgo.com"); assert.deepEqual([...url.searchParams],[["q",query]]);
  const labels = forQuery("name","!g example").map(x=>x.label);
  assert.ok(!labels.includes("Brave Search") && !labels.includes("DuckDuckGo"));
});
