const test = require("node:test");
const assert = require("node:assert/strict");
require("../web/public-records.js");
require("../web/publishers.js");
const engine = require("../web/core.js");

function search(id, kind, query, handler) {
  let calls = 0;
  const fetch = async (url, accept) => {
    const u = new URL(url);
    assert.equal(++calls, 1);
    assert.equal(accept, "application/json");
    assert.equal(u.origin, "https://" + engine.sources[id].host);
    const [status, body] = handler(u);
    return {status, text: JSON.stringify(body)};
  };
  return engine.search({kind, query, sources: [id], fetch});
}

test("GLEIF cites exact organization legal names with registered address and LEI status", async () => {
  const item = {id:"529900IH9V4I3VHQVO92",type:"lei-records",attributes:{
    entity:{category:"GENERAL",legalName:{name:"Example Legal Entity"},legalAddress:{addressLines:["10 Example St"],city:"Example",country:"GB"}},
    registration:{status:"LAPSED"}},links:{self:"https://other.invalid"}};
  const result=await search("gleif","name","example legal entity",url=>{
    assert.equal(url.pathname,"/api/v1/lei-records");
    assert.equal(url.searchParams.get("filter[entity.legalName]"),"example legal entity");
    assert.equal(url.searchParams.get("page[size]"),"8");
    return [200,{data:[item,{...item,id:"bad"},{...item,attributes:{entity:{legalName:{name:"Example Family"}}}},
      {...item,attributes:{entity:{...item.attributes.entity,category:"SOLE_PROPRIETOR"}}}]}];
  });
  assert.equal(result.sources.gleif.matches,1);
  assert.equal(result.results[0].url,"https://search.gleif.org/#/record/529900IH9V4I3VHQVO92");
  assert.match(result.results[0].observations[0].evidence,/LAPSED.*10 Example St, Example, GB/);
});

test("GitHub queries only organizations; validates returned handles and builds first-party citations", async () => {
  const r=await search("github_names","name","The Linux Foundation",u=>{
    assert.equal(u.pathname,"/search/users");
    assert.equal(u.searchParams.get("q"),'"The Linux Foundation" in:fullname type:org');
    assert.equal(u.searchParams.get("per_page"),"5");
    return [200,{items:[{type:"Organization",login:"example-org",html_url:"https://untrusted.test"},
      {type:"User",login:"account"}, {type:"Organization",login:"foo/../login"}]}];
  });
  assert.equal(r.sources.github_names.matches,1);
  assert.equal(r.results[0].url,"https://github.com/example-org");
  let called = false;
  const injected = await engine.search({kind:"name",query:'x" in:email',sources:["github_names"],
    fetch:async()=>{called=true;}});
  assert.equal(injected.sources.github_names.status,"error"); assert.equal(called,false);
});

test("Gravatar sends only the provider's documented normalized SHA-256 digest",async () => {
  const digest="84059b07d4be67b806386c0aad8070a23f18836bbaae342275dc0a83414c32ee";
  const r=await search("gravatar","email"," MyEmailAddress@example.com ",u=>{
    assert.equal(u.pathname,"/v3/profiles/" + digest); assert.equal(u.search,"");
    return [200,{profile_url:"https://gravatar.com/example",display_name:"Sample",description:"unused",
      verified_accounts:[{url:"https://untrusted.test"}]}];
  });
  assert.equal(r.sources.gravatar.matches,1);
  assert.equal(r.results[0].url,"https://gravatar.com/example");
  assert.match(r.results[0].observations[0].evidence,/identifying SHA-256/);
  const failed = await search("gravatar","email","u@example.org",()=>[200,{profile_url:"https://gravatar.com.evil.invalid/path"}]);
  assert.equal(failed.sources.gravatar.status,"error");
});

test("Photon address search cites the mapped object and credits the data source",async () => {
  const r=await search("photon_address","address","Public Square",u=>{
    assert.equal(u.pathname,"/api/"); assert.equal(u.searchParams.get("limit"),"5");
    const properties={name:"Public Square",city:"Example",country:"Canada",countrycode:"CA",osm_type:"R",osm_id:123};
    return [200,{type:"FeatureCollection",features:[properties,{...properties,osm_id:-1},{...properties,osm_type:"foreign"}]
      .map(properties=>({type:"Feature",properties}))}];
  });
  assert.equal(r.sources.photon_address.matches,1);
  assert.equal(r.results[0].url,"https://www.openstreetmap.org/relation/123");
  assert.equal(r.results[0].title,"Public Square, Example, Canada");
  assert.match(r.results[0].observations[0].evidence,/© OpenStreetMap contributors/);
});

test("new providers preserve the difference between no match, malformed, and failed requests", async () => {
  for (const [id,kind,query,empty] of [
    ["github_names","name","Organization",{items:[]}], ["gleif","name","Organization",{data:[]}],
    ["photon_address","address","Example Square",{type:"FeatureCollection",features:[]}], ["gravatar","email","u@example.org",null]
  ]) {
    const ok=await search(id,kind,query,()=>[id==="gravatar"?404:200,empty]);
    assert.equal(ok.sources[id].matches,0);
    const bad=await search(id,kind,query,()=>[200,{}]); assert.equal(bad.sources[id].status,"error");
    const limited=await search(id,kind,query,()=>[429,{}]); assert.match(limited.sources[id].message,/rate limit/);
    if (id !== "gravatar") {
      const missing=await search(id,kind,query,()=>[404,{}]); assert.equal(missing.sources[id].status,"error");
    }
  }
});


test("the composed source registry dispatches publisher name searches through the native transport", async () => {
  for (const [id, host, body] of [
    ["stack_names", "api.stackexchange.com", {items:[],has_more:false,quota_remaining:5}],
    ["apple_publishers", "itunes.apple.com", {results:[],resultCount:0}]
  ]) {
    assert.deepEqual(engine.sources[id].kinds, ["name"]);
    const report = await search(id, "name", "Example Publisher", url => {
      assert.equal(url.hostname, host);
      return [200, body];
    });
    assert.deepEqual(report.sources[id], {status:"ok",matches:0});
  }
});

test("Wayback accepts only a timestamped HTTP 200 capture for the exact requested homepage", async () => {
  const timestamp = "20260102235905";
  const capture = {status:"200",available:true,url:"http://web.archive.org/web/" + timestamp + "/https://example.org/",timestamp};
  const lookup = closest => search("wayback","domain","EXAMPLE.ORG",u=>{
    assert.equal(u.pathname,"/wayback/available");
    assert.deepEqual([...u.searchParams], [["url","https://example.org/"]]);
    return [200,{archived_snapshots:closest ? {closest} : {}}];
  });
  const r = await lookup(capture);
  assert.equal(r.query,"example.org");
  assert.equal(r.results[0].url,"https://web.archive.org/web/" + timestamp + "/https://example.org/");
  assert.match(r.results[0].observations[0].evidence,/2026-01-02T23:59:05Z/);
  for (const other of [null,{...capture,status:"301"},{...capture,timestamp:"19990101000000"},
      ...["https://different.test/", "https://example.org/path", "https://example.org@foreign.test/"].map(a=>({...capture,url:"https://web.archive.org/web/"+timestamp+"/"+a})),
      {...capture,url:capture.url.replace("web.archive.org","foreign.test")}]) {
    assert.equal((await lookup(other)).results.length,0);
  }
  const malformed=await search("wayback","domain","example.org",()=>[200,{}]);
  assert.equal(malformed.sources.wayback.status,"error");
});

test("Cert Spotter requests exact hostname, outputs matching (pre)certificate evidence only",async () => {
  const good = {cert_sha256:"ab".repeat(32),dns_names:["EXAMPLE.ORG","unrelated.invalid","*.example.org"]};
  const r=await search("certspotter","domain","example.org",u=>{
    assert.equal(u.pathname,"/v1/issuances");
    assert.deepEqual([...u.searchParams],[["domain","example.org"],["expand","dns_names"]]);
    return [200,[good,good,{cert_sha256:"cd".repeat(32),dns_names:["*.example.org","sub.example.org"]}]];
  });
  assert.equal(r.results.length,1); assert.match(r.results[0].observations[0].evidence,/1 distinct/);
  assert.match(r.results[0].observations[0].evidence,new RegExp("ab".repeat(32)));
  assert.doesNotMatch(JSON.stringify(r.results),/unrelated|sub\.example|\*\.example/);
  const none=await search("certspotter","domain","example.org",()=>[200,[]]);
  assert.equal(none.sources.certspotter.matches,0);
  const bad=await search("certspotter","domain","example.org",()=>[429,{}]);
  assert.equal(bad.sources.certspotter.status,"error");
});

test("domain inputs reject URL, IP, wildcard and numeric encodings before lookup, and do not enable CSV scanning",async()=>{
  for (const query of ["127.0.0.1","0x7f.0x0.0x0.0x1","127.1","2130706433","[::1]","example.org:443",
      "*.example.org","user@example.org","example.org?", "https://example.org","//example.org","example..org",
      "例.example","local","bad-.example", "example.org.", "item.test\n"]) {
    await assert.rejects(engine.search({kind:"domain",query,sources:["wayback"],fetch:()=>assert.fail("network")}),/hostname/);
  }
  const q = {kind:"domain",query:"public.example.org",rows:[]};
  await assert.rejects(engine.search(q),/domain-record source/);
  const r = await engine.search({...q,sources:["wayback"],fetch:async()=>({status:200,text:'{"archived_snapshots":{}}'})});
  assert.deepEqual(Object.keys(r.sources),["wayback"]);
  assert.match(engine.compare(r,r),/Same citations/);
  assert.throws(()=>engine.parseCSV("title,url,domain\nTest,https://example.org,example.org"));
});
