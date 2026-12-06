const test = require("node:test");
const assert = require("node:assert/strict");
require("../web/breach-notices.js");
const {wa_breach_notices: wa, hibp_notices: hibp} = globalThis.BreachRecords;
const display = s => typeof s === "string" ? s : "";

test("Washington requests eight exact reporting-name notices using a safely escaped SoQL literal", async () => {
  let sent;
  const name = "O'Reilly & Co.";
  const row = {id: "16269", name, datesubmitted: "2024-01-30T00:00:00.000", washingtoniansaffected: "997",
    url: "https://other.invalid/fake", emails: ["nobody@example.invalid"]};
  const hits = await wa.lookup(name, {display, json: async url => {
    sent = new URL(url); return [row, {...row, name: "Other Reporting Inc."}];
  }});
  assert.equal(sent.origin, "https://data.wa.gov");
  assert.equal(sent.pathname, "/resource/sb4j-ca4h.json");
  assert.deepEqual(Object.fromEntries(sent.searchParams), {
    "$select": "id,name,datesubmitted,washingtoniansaffected",
    "$where": "upper(trim(name)) = 'O''REILLY & CO.'", "$order": "datesubmitted DESC", "$limit": "8"});
  assert.equal(hits.length, 1);
  assert.equal(hits[0].url, "https://data.wa.gov/resource/sb4j-ca4h.json?id=16269");
  assert.match(hits[0].evidence, /reporting entity.*2024-01-30.*997/);
  assert.doesNotMatch(JSON.stringify(hits), /fake|other\.invalid|nobody/);
});

test("Washington validates notice dates and numeric record IDs", async () => {
  const withRow = row => wa.lookup("Acme", {display, json: async () => [row]});
  await assert.rejects(withRow({name:"ACME", id:"1", datesubmitted:"2026-02-31"}));
  await assert.rejects(withRow({name:"ACME", id:"10&extra", datesubmitted:"2026-02-01"}));
  await assert.rejects(wa.lookup("name@example.org", {display, json: () => assert.fail("egress")}), /organization/);
  assert.deepEqual(await wa.lookup("No organization", {display, json: async () => []}), []);
});

test("HIBP sends only the service domain and attributes a dated, verified domain-matched listing", async () => {
  const item = {Domain: "adobe.com", Name: "Adobe", Title: "Adobe", BreachDate: "2013-10-04",
    PwnCount: 152445165, IsVerified: true, Attribution:null, IsFabricated:false, IsSpamList:false, IsRetired:false, IsMalware:false, IsStealerLog:false, Description: "<a href='https://other.invalid'>ignore</a>"};
  let count = 0;
  const hits = await hibp.lookup("adobe.com", {display, json: async url => {
    assert.equal(url, "https://haveibeenpwned.com/api/v3/breaches?domain=adobe.com");
    count++; return [item, {...item,Attribution:{Title:"Credited contributor"}}, {...item,IsStealerLog:true}, {...item,IsMalware:true}, {...item, Domain: "other.org"}, {...item, IsVerified: false}, {...item, IsFabricated: true}];
  }});
  assert.equal(count, 1);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].url, "https://haveibeenpwned.com/Breach/Adobe");
  assert.match(hits[0].evidence, /Have I Been Pwned.*2013-10-04.*152,445,165/);
  assert.doesNotMatch(JSON.stringify(hits), /other\.invalid/);
});

test("HIBP rejects account identifiers and path injection and propagates provider errors", async () => {
  const never = {display, json: () => assert.fail("egress")};
  for (const q of ["person@adobe.com", "https://adobe.com", "127.0.0.1", "adobe.com/path"]) {
    await assert.rejects(hibp.lookup(q, never), /public domain/);
  }
  await assert.rejects(hibp.lookup("adobe.com", {display, json: async () => {throw Error("Rate limit");}}), /Rate limit/);
  await assert.rejects(hibp.lookup("adobe.com", {display, json: async () => [{Domain:"adobe.com",Name:"../x",IsVerified:true,Attribution:null,IsFabricated:false,IsSpamList:false,IsRetired:false,IsMalware:false,IsStealerLog:false}]}));
});

test("published Washington names may contain quotes, #, ! and source padding", async () => {
  const query = 'Research “Center” #7!';
  const rows = await wa.lookup(query,{display,json:async url=>{
    assert.equal(new URL(url).searchParams.get("$where"), "upper(trim(name)) = 'RESEARCH “CENTER” #7!'");
    return [{name:"  " + query + "  ",id:9718,datesubmitted:"2020-01-01"}];
  }});
  assert.equal(rows[0].url,"https://data.wa.gov/resource/sb4j-ca4h.json?id=9718");
});
