/* Fixed, reviewed public profile routes. Choosing a directory builds one link locally.
   An opened page is not evidence. Only record-source adapters can supply graph citations. */
(() => {
  "use strict";
  const groups = {
    code:"Code hosting", publishing:"Publishing & packages", community:"Developer communities", creative:"Creative work"
  };
  const conservative = /^[a-z0-9](?:[a-z0-9_-]{0,62}[a-z0-9])?$/i;
  const slug = /^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/i;
  const simple = /^[a-z0-9_]{1,30}$/i;
  const gitHandle = /^[a-z0-9](?:-?[a-z0-9]){0,38}$/i;
  const rows = [
    ["github","GitHub","code","https://github.com/","","GitHub Gist repositories",gitHandle,39],
    ["gitlab","GitLab","code","https://gitlab.com/","","groups projects",slug,64],
    ["codeberg","Codeberg","code","https://codeberg.org/","","codeberg.org forgejo",slug,39],
    ["launchpad","Launchpad","code","https://launchpad.net/~","","Ubuntu teams",/^[a-z0-9][a-z0-9.+-]+$/,64],
    ["sourceforge","SourceForge","code","https://sourceforge.net/u/","/profile","SF projects",/^[a-z][a-z0-9-]{2,31}$/,32],
    ["dev","DEV Community","publishing","https://dev.to/","","dev.to Forem articles",/^[a-z][a-z0-9_]{0,29}$/i,30],
    ["pypi","PyPI","publishing","https://pypi.org/user/","/","Python Package Index maintainers",slug,50],
    ["rubygems","RubyGems","publishing","https://rubygems.org/profiles/","","Ruby gems maintainers",conservative,40],
    ["wordpress","WordPress.org","publishing","https://profiles.wordpress.org/","/","WordPressOrg plugin contributors",slug,60],
    ["hn","Hacker News","community","https://news.ycombinator.com/user?id=","","HackerNews Y Combinator",/^[a-z0-9_-]{2,15}$/i,15],
    ["mastodon","Mastodon.social","community","https://mastodon.social/@","","Mastodon Fediverse instance",simple,30],
    ["keybase","Keybase","community","https://keybase.io/","","public keys",/^[a-z0-9]+(?:_[a-z0-9]+)*$/i,16],
    ["exercism","Exercism","community","https://exercism.org/profiles/","","coding practice",conservative,39],
    ["codewars","Codewars","community","https://www.codewars.com/users/","","kata programming practice",slug,48],
    ["codepen","CodePen","creative","https://codepen.io/","","creative coding",conservative,30],
    ["dribbble","Dribbble","creative","https://dribbble.com/","","design portfolio",/^[a-z][a-z0-9_-]*$/i,39],
    ["mixcloud","Mixcloud","creative","https://www.mixcloud.com/","/","public radio music publishing",conservative,40]
  ];
  const reservedRoutes = new Set("about account accounts admin api apps auth billing business contact dashboard download downloads enterprise explore features help home issues join login logout marketplace notifications oauth orgs organizations pricing privacy profile register search security settings signin signup support terms trending users".split(" "));
  const directories = rows.map(([id,name,group,base,suffix,aliases,pattern,max]) =>
    Object.freeze({id,name,group:groups[group],base,suffix,host:new URL(base).hostname,aliases,pattern,max}));
  function filter(query = "", group = "") {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return directories.filter(d => (!group || group === d.group) &&
      words.every(word => [d.name,d.host,d.group,d.aliases].join(" ").toLowerCase().includes(word)));
  }
  function destination(id, value) {
    const d = directories.find(site => site.id === id);
    if (!d || typeof value !== "string") return null;
    // Accept a literal handle only. A conservative subset of each site's formats is supported.
    const handle = value.trim();
    if (!/^[a-z0-9][a-z0-9._-]{0,63}$/i.test(handle) || handle.includes("..") ||
        handle.length > d.max || !d.pattern.test(handle)) return null;
    if (id === "keybase" && handle.length < 2) return null;
    if (id === "rubygems" && /^\d+$/.test(handle)) return null;
    if (id === "gitlab" && (handle.length < 2 || /\.(?:git|atom)$/i.test(handle))) return null;
    if (new URL(d.base).pathname === "/" && reservedRoutes.has(handle.toLowerCase())) return null;
    return {name:d.name,host:d.host,url:d.base + encodeURIComponent(handle) + d.suffix};
  }
  const api = Object.freeze({groups:Object.freeze(Object.values(groups)), filter, destination});
  globalThis.ProfileDirectory = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
