const test = require("node:test");
const assert = require("node:assert/strict");
const directory = require("../web/profile-directory.js");

test("curated profile choices group aliases and never duplicate a provider", () => {
  const sites = directory.filter();
  assert.equal(sites.length, 17);
  assert.equal(new Set(sites.map(site => site.host)).size, sites.length);
  assert.deepEqual(directory.filter("Y Combinator").map(site => site.name), ["Hacker News"]);
  assert.deepEqual(directory.filter("WordPressOrg").map(site => site.name), ["WordPress.org"]);
  assert.deepEqual(directory.filter("Codeberg", "Creative work"), []);
  assert.ok(directory.groups.every(group => directory.filter("",group).length));
});

test("only a selected site creates an origin-fixed URL for a supported handle", () => {
  const handle = "example";
  for (const site of directory.filter()) {
    const result = directory.destination(site.id, handle);
    assert.ok(result, site.id);
    const url = new URL(result.url);
    assert.equal(url.protocol, "https:");
    assert.equal(url.hostname, site.host);
    assert.equal(url.username + url.password + url.hash, "");
    assert.ok(url.href.includes(handle));
  }
  assert.equal(directory.destination("hn", "Public_Name").url, "https://news.ycombinator.com/user?id=Public_Name");
  assert.equal(directory.destination("wordpress", "example").url, "https://profiles.wordpress.org/example/");
  assert.equal(directory.destination("mastodon", "sample").url, "https://mastodon.social/@sample");
});

test("unreviewed hosts, input URLs, routes and provider-incompatible handles never become links", () => {
  for (const bad of ["", "test@example.org", "a/b", "a%2fb", "a?next", "a#b", "../c", "a..b", "a\nb", "\u2066abc", "@example", "https://other.example"]) {
    for (const site of directory.filter()) assert.equal(directory.destination(site.id,bad),null);
  }
  for (const [id,handle] of [["github","a--b"],["github","a".repeat(40)],["github","settings"],["hn","x"],["gitlab","project.git"],
    ["mastodon","a-b"],["keybase","x"],["keybase","abc__de"],["rubygems","1234"],["arbitrary","example"]]) {
    assert.equal(directory.destination(id,handle),null);
  }
});
