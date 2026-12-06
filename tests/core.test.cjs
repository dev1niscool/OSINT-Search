const {test} = require("node:test");
const assert = require("node:assert/strict");
const core = require("../web/core.js");

const file = "title,url,name,email,phone,address,plate,jurisdiction\r\n" +
  '"Sample, entry",https://example.org/citation,Avery Example,Avery@EXAMPLE.ORG,+1 (202) 555-0142,"100 Test St, Unit 2",DE-MO,US-CA\r\n' +
  'Other,https://example.org/other,,,,,DE-MO,US-NV\r\n';
const rows = core.parseCSV(file);
const online = (kind, query, id, body, status = 200) => core.search({kind, query, sources: [id],
  fetch: async (url, accept) => { assert.ok(url.startsWith("https://" + core.sources[id].host + "/"));
    return {status, text: accept === "application/json" ? JSON.stringify(body) : body}; }});

test("CSV matches all five types with evidence and restricts plate jurisdiction", async () => {
  for (const [kind, query] of [["name", "  avery   EXAMPLE "], ["email", "Avery@example.org"],
    ["phone", "+1-202-555-0142"], ["address", "100 Test St, UNIT 2"], ["plate", "DE MO"]]) {
    const result = await core.search({kind, query, jurisdiction: "us-ca", rows});
    assert.equal(result.results.length, 1);
    assert.equal(result.results[0].title, "Sample, entry");
    assert.match(result.results[0].observations[0].evidence, /CSV row 2/);
    assert.equal(result.sources.local.status, "ok");
  }
  for (const [kind, query] of [["phone", "12025550142"], ["address", "100 Test St"], ["email", "avery@example.org"]]) {
    assert.equal((await core.search({kind, query, rows})).results.length, 0);
  }
  assert.equal((await core.search({kind:"plate", query:"demo", jurisdiction:"US-AZ", rows})).results.length, 0);
  await assert.rejects(core.search({kind: "plate", query: "DEMO", rows}), /jurisdiction/i);
});

test("offline calling-code context makes no connection or subscriber claim", async () => {
  const r = await core.search({kind:"phone", query:"+44 20 7946 0958", fetch: () => assert.fail("network")});
  assert.match(r.context, /Calling code \+44/);
  assert.equal(r.results.length, 0);
  assert.deepEqual(r.sources, {});
  await assert.rejects(core.search({kind:"phone", query:"+0 555"}));
});

test("CSV supports old headers, quoting, BOM and rejects unsafe or malformed input", () => {
  const prefix = "name,email,title,url\n";
  assert.equal(core.parseCSV("\uFEFF" + prefix + 'A,,"A ""title""",https://example.org/1')[0].title, 'A "title"');
  for (const url of ["javascript:alert(1)", "https://someone:pw@foo.test/", "https://@foo.test", "https://foo.test/%0D", "https://foo.test/a\\b"]) {
    assert.throws(() => core.parseCSV(prefix + "A,,Article," + url));
  }
  for (const bad of ['title,url,plate\nx,https://example.org,DEMO', prefix + '"A', prefix + 'wrong,field',
    'title,url,name,__proto__\nx,https://example.org,A,y', prefix + 'A,,x,https://example.org/\n' + 'A,,x,invalid']) {
    assert.throws(() => core.parseCSV(bad));
  }
});

test("CSV limits byte size, row count, and output caps", async () => {
  assert.throws(() => core.parseCSV("é".repeat(2100000)), /4 MiB/);
  assert.throws(() => core.parseCSV("title,url,name\n" + "x,https://example.org,x\n".repeat(10001)), /10,000/);
  const data = core.parseCSV("title,url,name\n" + Array.from({length:30}, (_,i) => "x,https://example.org/" + i + ",A").join("\n"));
  assert.equal((await core.search({kind:"name",query:"A",rows:data})).results.length,25);
});

test("Wikidata builds candidate citation from a validated ID and merges local provenance", async () => {
  const result = await core.search({kind:"name", query:"Ada Lovelace", sources:["wikidata","wikidata"],
    rows:core.parseCSV("name,title,url\nAda Lovelace,Entry,https://www.wikidata.org/wiki/Q7259"),
    fetch: async url => {
      assert.equal(new URL(url).searchParams.get("search"), "Ada Lovelace");
      return {status:200, text:JSON.stringify({search:[{id:"Q7259",label:"Ada Lovelace",description:"Mathematician",url:"https://else.test"},
        {id:"../x",label:"Unsafe"}]})};
    }});
  assert.equal(result.results.length,1);
  assert.deepEqual(result.results[0].observations.map(x => x.source), ["wikidata","local"]);
});

test("Crossref filters nonmatching authors and cites the provider only", async () => {
  const work = {DOI:"10.1234/article",title:["Title"],author:[{given:"Ada",family:"Lovelace"}]};
  const r = await online("name","Ada Lovelace","crossref",{status:"ok",message:{items:[work,
    {...work,DOI:"10.1234/unrelated",author:[{given:"Also",family:"Lovelace"}]}]}});
  assert.equal(r.results.length,1);
  assert.match(r.results[0].url,/^https:\/\/api\.crossref\.org\/works\//);
  assert.match(r.results[0].observations[0].evidence,/Ada Lovelace/);
});

test("Europe PMC requires complete case-sensitive mailbox match in author metadata", async () => {
  function paper(id,email) {return {id,source:"MED",title:"Paper",authorList:{author:[{fullName:"Avery Example",
    authorAffiliationDetailsList:{authorAffiliation:[{affiliation:"Contact " + email + "."}]}}]}};}
  const r = await online("email","User@example.org","europepmc",{resultList:{result:[
    paper("1","User@EXAMPLE.ORG"),paper("2","user@example.org"),paper("3","NotUser@example.org"),
    paper("4","User@example.org.uk"),paper("5","contact@other.org")]}});
  assert.equal(r.results.length,1);
  assert.equal(r.results[0].url,"https://europepmc.org/article/MED/1");
});

test("OpenPGP checks armor, treats only 404 as no match", async () => {
  const good = "-----BEGIN PGP PUBLIC KEY BLOCK-----\n\n" + Buffer.from([198,1,4]).toString("base64") +
    "\n-----END PGP PUBLIC KEY BLOCK-----\n";
  assert.equal((await online("email","A@example.org","openpgp",good)).results.length,1);
  assert.equal((await online("email","A@example.org","openpgp","",404)).sources.openpgp.matches,0);
  assert.equal((await online("email","A@example.org","openpgp","bad")).sources.openpgp.status,"error");
  assert.equal((await online("email","A@example.org","openpgp","",503)).sources.openpgp.status,"error");
});

test("Census returns geocoder evidence and pins the citation host", async () => {
  const r = await online("address","1 Test St, NY","census",{result:{addressMatches:[
    {matchedAddress:"1 TEST ST",url:"https://untrusted.test",coordinates:{x:1,y:2}}]}});
  assert.equal(r.results.length,1);
  assert.equal(new URL(r.results[0].url).hostname,"geocoding.geo.census.gov");
  assert.match(r.results[0].observations[0].evidence,/address-range/);
});

test("source choice checked before network and partial failures stay distinct", async () => {
  await assert.rejects(core.search({kind:"email",query:"user@example.org",sources:["census"],fetch:()=>assert.fail("network")}));
  const r = await core.search({kind:"name",query:"Avery Example",sources:["wikidata"],rows,
    fetch:async () => ({status:429,text:"private"})});
  assert.equal(r.sources.wikidata.status,"error");
  assert.match(r.sources.wikidata.message,/rate limit/);
  assert.equal(r.sources.local.matches,1);
  assert.equal(r.results[0].observations[0].source,"local");
});

test("compare skips failed sources and indicates absence, verifies scope", async () => {
  const first = await core.search({kind:"name",query:"Avery Example",rows,sources:["wikidata"],
    fetch:async () => ({status:429,text:""})});
  const second = {...first, results:[], sources:{wikidata:{status:"ok",matches:0},local:{status:"ok",matches:0}}};
  const diff = core.compare(first,second);
  assert.match(diff,/No longer returned/);
  assert.match(diff,/skipped/);
  assert.throws(() => core.compare(first,{...second,query:"Other"}), /same query/);
});

test("online phone search validates each telephone statement and ignores humans/deprecated claims", async () => {
  const candidate = {labels:{en:{value:"Public archive"}}, claims:{P1329:[
    {rank:"normal",mainsnak:{property:"P1329",snaktype:"value",datavalue:{value:"+1-202-555-0142"}}}]}};
  const entities = {Q1:candidate, Q2:{claims:{P1329:[]}}, Q3:{claims:{...candidate.claims,
    P31:[{mainsnak:{datavalue:{value:{id:"Q5"}}}}]}}, Q4:{claims:{P1329:[
      {...candidate.claims.P1329[0],rank:"deprecated"}]}}};
  const seen = [];
  const r = await core.search({kind:"phone", query:"+1 202 555 0142", sources:["wikidata_phone"],
    fetch:async (url,accept) => {
      assert.equal(accept,"application/json");
      const u = new URL(url), p = u.searchParams;
      assert.equal(u.origin + u.pathname,"https://www.wikidata.org/w/api.php");
      seen.push(p.get("action"));
      if (p.get("action") === "query") {
        assert.match(p.get("srsearch"),/P1329=\+1-202-555-0142/);
        return {status:200,text:JSON.stringify({query:{search:["Q1","Q2","Q3","Q4","invalid"].map(title=>({title}))}})};
      }
      assert.equal(p.get("ids"),"Q1|Q2|Q3|Q4");
      return {status:200,text:JSON.stringify({success:1,entities})};
    }});
  assert.equal(r.results.length,1);
  assert.equal(r.results[0].url,"https://www.wikidata.org/wiki/Q1#P1329");
  assert.deepEqual(seen,["query","wbgetentities"]);
  await assert.rejects(core.search({kind:"phone",query:"2025550142",sources:["wikidata_phone"]}), /country code/);
  assert.equal((await online("phone","+12025550142","wikidata_phone",{query:{search:[]}})).sources.wikidata_phone.matches,0);
});
