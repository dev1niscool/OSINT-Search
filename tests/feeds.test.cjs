const {test} = require("node:test");
const assert = require("node:assert/strict");
require("../web/registries.js");
function sources() {
  delete require.cache[require.resolve("../web/feeds.js")];
  return require("../web/feeds.js");
}
test("one public address is compared locally against a cached, fixed published list", async () => {
  const src = sources();
  const calls = [];
  const fetch = async (url, accept) => {
    calls.push([url, accept]);
    return {status:200, text:"# Publication\n8.8.8.8\n2606:4700:4700:0::1111\r\n"};
  };
  assert.equal((await src.tor_exits.lookup("2606:4700:4700::1111",{fetch})).length, 1);
  assert.equal((await src.tor_exits.lookup("8.8.4.4",{fetch})).length, 0);
  assert.deepEqual(calls,[["https://check.torproject.org/torbulkexitlist","text/plain"]]);
  await assert.rejects(() => src.tor_exits.lookup("127.0.0.1",{fetch}));
  assert.equal(calls.length, 1);
});
test("malformed lists, HTML, truncation and failed status are errors rather than misses", async () => {
  for (const response of [{status:403,text:"8.8.8.8"},{status:200,text:"<html>unavailable</html>"},
    {status:200,text:"8.8.8.8\ninvalid"},{status:200,text:"\n"},{status:200,text:"x".repeat(1048577)}]) {
    await assert.rejects(() => sources().greensnow.lookup("8.8.8.8",{fetch: async () => response}));
  }
});
test("Spamhaus prefix membership respects family, exact length and publication date", async () => {
  const src = sources(), urls = [];
  const fetch = async url => {
    urls.push(url);
    const row = {cidr:url.includes("v4") ? "8.8.8.0/24" : "2606:4700:4700::/48", sblid:"SBL123"};
    return {status:200, text:[row,{type:"metadata",records:1,timestamp:1767225600}].map(x=>JSON.stringify(x)).join("\n")};
  };
  const check = ip => src.spamhaus_drop.lookup(ip,{fetch});
  assert.match((await check("8.8.8.255"))[0].evidence,/2026-01-01/);
  assert.deepEqual(await check("8.8.9.0"),[]);
  assert.equal((await check("2606:4700:4700::1111")).length,1);
  assert.deepEqual(await check("2606:4700:4701::1111"),[]);
  assert.deepEqual(urls, ["https://www.spamhaus.org/drop/drop_v4.json","https://www.spamhaus.org/drop/drop_v6.json"]);
});
