"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {records, normalize} = require("../web/package-records.js");
const deps = (body, expected) => ({json: async (url, allowMissing) => {
  if (expected) assert.equal(url, expected);
  assert.equal(allowMissing, true);
  return body;
}});

test("normalizes a single package identifier and rejects URLs, ranges, traversal and paths", () => {
  assert.equal(normalize(" @babel/core "), "@babel/core");
  assert.equal(normalize("Zope.Interface"), "Zope.Interface");
  for (const value of ["https://example.org", "a/b", "@s/b/c", "a@2.0", "@a/../x", ".", "a?x",
    "a\nb", "..", "", "a".repeat(215), null]) assert.throws(() => normalize(value));
});
test("npm binds the latest version to the requested package and keeps executable metadata out", async () => {
  const item = {name:"@babel/core",version:"1.2.3-beta.1", scripts:{install:"secret"},dist:{tarball:"https://elsewhere.invalid/file"}};
  const [hit] = await records.npm_package.lookup("@babel/core", deps(item,"https://registry.npmjs.org/@babel%2Fcore/latest"));
  assert.equal(hit.url,"https://www.npmjs.com/package/@babel/core");
  assert.match(hit.evidence,/1.2.3-beta.1/);
  assert.doesNotMatch(JSON.stringify(hit),/secret|elsewhere/);
  assert.deepEqual(await records.npm_package.lookup("other", deps(item)), []);
  assert.deepEqual(await records.npm_package.lookup("missing", deps(null)), []);
  await assert.rejects(records.npm_package.lookup("Upper", {json:assert.fail}),/lowercase/);
  await assert.rejects(records.npm_package.lookup("lower",deps({name:"lower",version:"https://x.test"})), /unexpected/);
});
test("PyPI follows its normalized-name equivalence and ignores file URLs and author contacts", async () => {
  const item = {info:{name:"Zope.Interface",version:"7.2.post1",author_email:"ignored@example.org"},urls:[{url:"https://elsewhere.invalid"}]};
  const [hit] = await records.pypi_package.lookup("ZOPE__Interface", deps(item,"https://pypi.org/pypi/zope-interface/json"));
  assert.equal(hit.url, "https://pypi.org/project/zope-interface/");
  assert.match(hit.evidence, /7.2.post1/);
  assert.doesNotMatch(JSON.stringify(hit),/ignored|elsewhere/);
  assert.deepEqual(await records.pypi_package.lookup("another",deps(item)),[]);
  assert.deepEqual(await records.pypi_package.lookup("missing",deps(null)),[]);
  await assert.rejects(records.pypi_package.lookup("@s/a", {json:assert.fail}),/PyPI/);
});
test("RubyGems uses an exact package and an exact published profile without interpreting IDs as handles", async () => {
  const api = "https://rubygems.org/api/v1/";
  const gem = {name:"rake",version:"15.0.1",source_code_uri:"https://untrusted.invalid"};
  const [hit] = await records.rubygems_package.lookup("rake", deps(gem,api+"gems/rake.json"));
  assert.equal(hit.url, "https://rubygems.org/gems/rake");
  assert.match(hit.evidence, /15.0.1/);
  assert.deepEqual(await records.rubygems_package.lookup("other",deps(gem)),[]);
  assert.deepEqual(await records.rubygems_package.lookup("rake",deps({...gem,yanked:true})),[]);
  const owner = {handle:"rails",id:51405, email:"hidden@example.org"};
  const [profile] = await records.rubygems_profile.lookup("rails",deps(owner,api+"profiles/rails.json"));
  assert.equal(profile.url, "https://rubygems.org/profiles/rails");
  assert.match(profile.evidence,/51405/);
  assert.doesNotMatch(JSON.stringify(profile),/hidden/);
  assert.deepEqual(await records.rubygems_profile.lookup("samo",deps(owner)),[]);
  await assert.rejects(records.rubygems_profile.lookup("51405",{json:assert.fail}),/handle/);
  await assert.rejects(records.rubygems_profile.lookup("bad/username",{json:assert.fail}),/handle/);
  await assert.rejects(records.rubygems_profile.lookup("rails",deps({handle:"rails",id:-1})),/unexpected/);
});
