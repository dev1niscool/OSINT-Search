"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const search = require("../web/state-notices.js").delaware_notices.lookup;
const date_of_notice = "2025-12-22T00:00:00.000";
const row = {company_name:"700Credit LLC",date_of_notice,date_of_breach:"2025-10-25T00:00:00.000",
  sample_of_notice:{url:"https://attorneygeneral.delaware.gov/wp-content/uploads/sites/50/2026/01/700Credit-Notice-of-Data-Event.pdf"}};

test("Delaware queries the official dataset by one literal organization and projects only public notice fields", async () => {
  const [result] = await search(row.company_name, {json:async url => {
    assert.equal(url,"https://data.delaware.gov/resource/dir6-wx8v.json?company_name=700Credit+LLC&%24select=company_name%2Cdate_of_notice%2Cdate_of_breach%2Csample_of_notice&%24order=date_of_notice+DESC&%24limit=10");
    return [row];
  }});
  assert.equal(result.url, row.sample_of_notice.url);
  assert.match(result.evidence,/notice dated 2025-12-22/);
  assert.match(result.evidence,/breach date: 2025-10-25/);
});
test("only exact entity matches and valid notice dates count", async () => {
  assert.deepEqual(await search(row.company_name,{json:async () => [
    {...row, company_name:"700Credit LLC Europe"}, {...row,date_of_notice:"2025-02-30T00:00:00.000"}
  ]}),[]);
  await assert.rejects(search("Bad\nName",{json:assert.fail}),/spelling/);
  await assert.rejects(search("Org",{json:async () => ({error:true})}),/unexpected/);
});
test("an untrusted or missing document URL falls back to an official, narrowly filtered record citation", async () => {
  for (const link of ["https://attorneygeneral.delaware.gov.evil.test/wp-content/uploads/f.pdf",
    "https://attorneygeneral.delaware.gov/wp-content/uploads/%2e%2e/fake.pdf", undefined]) {
    const [result] = await search(row.company_name,{json:async () => [{...row,sample_of_notice:{url:link}}]});
    const u = new URL(result.url);
    assert.equal(u.host,"data.delaware.gov"); assert.equal(u.searchParams.get("company_name"),row.company_name);
    assert.equal(u.searchParams.get("date_of_notice"),date_of_notice);
  }
  assert.equal((await search(row.company_name,{json:async () => [row,row]})).length,1);
});
