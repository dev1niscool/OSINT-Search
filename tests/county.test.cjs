const test = require("node:test");
const assert = require("node:assert/strict");
const {searchParcel} = require("../web/county.js");

test("county street query returns the published owner, year, assessment and stable locator citation", async () => {
  const hits = await searchParcel("41 South Central Avenue, Clayton, MO 63105", async raw => {
    const url = new URL(raw);
    assert.equal(url.searchParams.get("where"), "PROP_ADD = '41 S CENTRAL AVE' AND PROP_ZIP = '63105'");
    assert.equal(url.searchParams.get("returnGeometry"), "false");
    return {status:200,text:JSON.stringify({features:[
      {attributes:{PROP_ADD:"41 S CENTRAL AVE", PROP_ZIP:"63105", LOCATOR:"18K311064", TAXYR:2026, OWNER_NAME:"ST LOUIS COUNTY", TOTASSMT:25000}},
      {attributes:{PROP_ADD:"99 DIFFERENT ST", LOCATOR:"ABC", PROP_ZIP:"63105"}},
    ]})};
  });
  assert.equal(hits.length, 1);
  assert.equal(new URL(hits[0].url).searchParams.get("where"), "LOCATOR = '18K311064'");
  assert.match(hits[0].evidence, /ST LOUIS COUNTY/);
  assert.match(hits[0].evidence, /\$25,000/);
});

test("county request rejects wildcard input and reports provider failures distinctly", async () => {
  await assert.rejects(searchParcel("%", () => assert.fail("unexpected network")));
  await assert.rejects(searchParcel("41 S Central Ave", async () => ({status:200,text:'{"error":{}}'})));
  assert.deepEqual(await searchParcel("41 S Central Ave", async () => ({status:200,text:'{"features":[]}'})), []);
});

test("name lookups check full assessment labels and quote literal apostrophes", async () => {
  const {searchOwner} = require("../web/county.js");
  const request = async url => {
    assert.match(new URL(url).searchParams.get("where"), /'O''BRIEN AVERY'/);
    return {status:200,text:JSON.stringify({features:[
      {attributes:{PROP_ADD:"123 EXAMPLE AVE", LOCATOR:"EX001", OWNER_NAME:"O'BRIEN AVERY"}},
      {attributes:{PROP_ADD:"124 EXAMPLE AVE", LOCATOR:"EX002", OWNER_NAME:"OTHER AVERY"}},
    ]})};
  };
  const rows = await searchOwner("Avery O'Brien",request);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, "123 EXAMPLE AVE");
});
