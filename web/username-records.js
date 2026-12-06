/* Each adapter reads one public provider record for the supplied handle. No
   adapter follows returned links, tries alternative usernames, or examines posts. */
(() => {
  "use strict";

  const validId = value => Number.isSafeInteger(value) && value > 0;
  const localName = name => /^[A-Za-z0-9][A-Za-z0-9_]{0,29}$/.test(name);
  const literal = value => encodeURIComponent(value);

  function profile({label, host, valid, endpoint, handle, matches, summarize, visible = () => true, caseSensitive = false}) {
    return {label, host, kinds:["username"], async lookup(query, {json}) {
      if (typeof query !== "string" || !valid(query)) throw new Error("Enter a valid " + label + " handle.");
      const item = await json(endpoint(query), true);
      if (item === null) return [];
      if (!item || typeof item !== "object" || Array.isArray(item)) throw new Error("The provider returned an unexpected account record.");
      const name = handle(item);
      if (typeof name !== "string") throw new Error("The provider omitted the public account handle.");
      if (!valid(name) || (caseSensitive ? query !== name : query.toLowerCase() !== name.toLowerCase())) return [];
      if (!matches(item)) throw new Error("The provider returned an incomplete public account record.");
      if (!visible(item)) return [];
      return [summarize(item, name)];
    }};
  }

  globalThis.UsernameRecords = {
    github_profile: profile({
      label:"GitHub account", host:"api.github.com",
      valid: h => /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(h) && !h.includes("--"),
      endpoint: h => "https://api.github.com/users/" + literal(h),
      handle: r => r.login, matches: r => validId(r.id) && typeof r.type === "string", visible: r => ["User","Organization"].includes(r.type),
      summarize: (r,h) => ({title:"@" + h + " · GitHub",url:"https://github.com/" + literal(h),
        evidence:"GitHub returned this exact public handle for " + (r.type === "Organization" ? "organization" : "user") + " account " + r.id + "."})
    }),
    codeberg_profile: profile({
      label:"Codeberg account", host:"codeberg.org",
      valid: h => /^[A-Za-z0-9][A-Za-z0-9_.-]{0,38}$/.test(h) && !h.includes("..") && !/[.-]$/.test(h) && h.toLowerCase() !== "search",
      endpoint: h => "https://codeberg.org/api/v1/users/" + literal(h),
      handle: r => r.login, matches: r => validId(r.id) && typeof r.visibility === "string", visible: r => r.visibility === "public",
      summarize: (r,h) => ({title:"@" + h + " · Codeberg",url:"https://codeberg.org/" + literal(h),
        evidence:"Codeberg published a public account with this exact handle and account ID " + r.id + "."})
    }),
    mastodon_social: profile({
      label:"Mastodon.social local account", host:"mastodon.social", valid:localName,
      endpoint: h => "https://mastodon.social/api/v1/accounts/lookup?" + new URLSearchParams({acct:h}),
      handle: r => r.acct, matches: r => typeof r.id === "string" && /^[1-9]\d{0,24}$/.test(r.id) &&
        r.username === r.acct, visible: r => r.suspended !== true,
      summarize: (r,h) => ({title:"@" + h + "@mastodon.social", url:"https://mastodon.social/@" + literal(h),
        evidence:"The server returned this local handle for public account " + r.id + "."})
    }),
    hackernews_profile: profile({
      label:"Hacker News user", host:"hacker-news.firebaseio.com", caseSensitive:true,
      valid: h => /^[A-Za-z0-9][A-Za-z0-9_-]{0,14}$/.test(h),
      endpoint: h => "https://hacker-news.firebaseio.com/v0/user/" + literal(h) + ".json",
      handle: r => r.id, matches: r => validId(r.created),
      summarize: (_,h) => ({title:h + " · Hacker News",url:"https://news.ycombinator.com/user?" + new URLSearchParams({id:h}),
        evidence:"The official Hacker News API returned this case-sensitive public user ID. Its directory covers accounts with public activity."})
    }),
    dev_profile: profile({
      label:"DEV Community user", host:"dev.to", valid:localName,
      endpoint: h => "https://dev.to/api/users/by_username?" + new URLSearchParams({url:h}),
      handle: r => r.username, matches: r => validId(r.id) && typeof r.type_of === "string", visible: r => r.type_of === "user",
      summarize: (r,h) => ({title:"@" + h + " · DEV Community",url:"https://dev.to/" + literal(h),
        evidence:"DEV's public API returned this exact username and user ID " + r.id + "."})
    })
  };
})();
