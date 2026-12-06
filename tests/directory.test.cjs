const test = require("node:test");
const assert = require("node:assert/strict");
require("../web/tax-directory.js");
const {states, countiesMO, featured} = globalThis.TaxDirectory;

test("all states, DC and Missouri county equivalents have usable directory entries", () => {
  const codes = "AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC".split(" ").sort();
  assert.deepEqual(states.map(s => s.code).sort(), codes);
  assert.equal(new Set(countiesMO.map(c => c.code)).size, 115);
  assert.equal(countiesMO.find(c => c.code === "29189").name, "St. Louis County");
  assert.equal(countiesMO.find(c => c.code === "29510").name.toLowerCase(), "st. louis city");
  for (const entry of [...states, ...countiesMO, ...featured]) {
    assert.ok(entry.name.trim());
    const url = new URL(entry.url);
    assert.equal(url.protocol, "https:");
    assert.equal(url.username + url.password, "");
  }
});
