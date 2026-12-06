/* Single-record reads of public profiles, articles and catalog metadata. */
(() => {
  "use strict";

  const clean = value => typeof value === "string" && !/[\p{Cc}\p{Cf}]/u.test(value);
  const folded = value => value.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
  const endpoint = (base, fields) => base + "?" + new URLSearchParams(fields);
  function requireShape(ok) {
    if (!ok) throw new Error("The source returned an unexpected response.");
  }

  async function keybaseProfile(query, {json}) {
    const username = query.toLowerCase();
    if (username.length < 2 || username.length > 16 || !/^[a-z0-9]+(?:_[a-z0-9]+)*$/.test(username))
      throw new Error("Enter a Keybase username of 2–16 letters, numbers or internal underscores.");
    const data = await json(endpoint("https://keybase.io/_/api/1.0/user/lookup.json", {
      username, fields: "basics,public_keys"
    }));
    if (data?.status?.code === 205 && data.status.name === "NOT_FOUND") return [];
    requireShape(data?.status?.code === 0 && typeof data.them?.basics?.username === "string");
    const profile = data.them;
    if (profile.basics.username.toLowerCase() !== username || profile.basics.status !== 0) return [];
    const key = profile.public_keys?.primary;
    let evidence = "Keybase lists the exact public handle @" + username + ".";
    if (key?.status === 0 && typeof key.key_fingerprint === "string" &&
        /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(key.key_fingerprint)) {
      evidence += " Its published primary key fingerprint is " + key.key_fingerprint.toUpperCase() + ".";
    }
    return [{title: "@" + username, url: "https://keybase.io/" + username,
      evidence: evidence + " This lookup shows a directory record. Signature and identity verification require separate checks."}];
  }

  async function gitlabGroup(query, {json, display}) {
    const group = query.toLowerCase();
    if (!/^[a-z0-9](?:[a-z0-9_-]{0,61}[a-z0-9])?$/.test(group))
      throw new Error("Enter a top-level GitLab group handle using letters, numbers, underscores or hyphens.");
    const projects = await json(endpoint("https://gitlab.com/api/v4/groups/" + group + "/projects", {
      visibility: "public", with_shared: "false", include_subgroups: "false", simple: "true", per_page: "5", page: "1"
    }), true);
    if (projects === null) return [];
    requireShape(Array.isArray(projects));
    const rows = [];
    for (const project of projects.slice(0, 5)) {
      const ns = project?.namespace, path = project?.path, name = display(project?.name);
      if (!name || project.visibility !== "public" || ns?.kind !== "group" ||
          typeof ns.full_path !== "string" || !/^[a-z0-9_-]+$/i.test(ns.full_path) || ns.full_path.toLowerCase() !== group ||
          typeof path !== "string" || !/^[a-z0-9_][a-z0-9._-]{0,254}$/i.test(path) ||
          project.path_with_namespace !== ns.full_path + "/" + path) continue;
      const url = "https://gitlab.com/" + ns.full_path + "/" + path;
      if (project.web_url !== url) continue;
      rows.push({title: name, url, evidence: "GitLab lists this public project directly under the “" +
        ns.full_path + "” group namespace."});
    }
    return rows;
  }

  async function wikipediaTitle(query, {json}) {
    if (!clean(query) || !query.trim() || query.length > 180 || /[|#<>\[\]{}]/u.test(query))
      throw new Error("Enter a single Wikipedia article title without markup or a section fragment.");
    const data = await json(endpoint("https://en.wikipedia.org/w/api.php", {
      action: "query", format: "json", formatversion: "2", prop: "pageprops",
      ppprop: "disambiguation", redirects: "1", titles: query
    }));
    requireShape(!data?.error && Array.isArray(data?.query?.pages) && data.query.pages.length === 1);
    const page = data.query.pages[0];
    requireShape(page && typeof page === "object");
    if (page.missing || page.invalid || page.ns !== 0 || page.pageprops?.disambiguation !== undefined) return [];
    requireShape(Number.isSafeInteger(page.pageid) && page.pageid > 0 && clean(page.title) &&
      page.title.length > 0 && page.title.length <= 300);
    // Accept only the resolved title returned for this single input. Keep aliases explicit.
    const titleKey = s => folded(s.replace(/_/g, " "));
    let match = titleKey(query), viaRedirect = false;
    for (const type of ["normalized", "redirects"]) {
      const links = data.query[type] ?? [];
      requireShape(Array.isArray(links));
      for (const entry of links.slice(0, 12)) {
        if (clean(entry?.from) && clean(entry.to) && titleKey(entry.from) === match) {
          match = titleKey(entry.to);
          if (type === "redirects") viaRedirect = true;
        }
      }
    }
    if (match !== titleKey(page.title)) return [];
    return [{title: page.title, url: "https://en.wikipedia.org/?curid=" + page.pageid,
      evidence: viaRedirect ? "English Wikipedia redirects the requested title to this article."
        : "The requested title matches this English Wikipedia article."}];
  }

  // Open Library requests caching and caps unidentified clients at one request per second.
  // Keep the last successful author query in session memory; do not issue background requests.
  let lastRequest = -Infinity, lastTerm = "", lastRows = null, lastResultTime = 0;
  async function openLibraryAuthors(query, {json, display}) {
    if (!clean(query) || query.length > 160 || !/[\p{L}\p{N}]/u.test(query) ||
        !/^[\p{L}\p{M}\p{N} .,'’&()-]+$/u.test(query))
      throw new Error("Enter a public author name without search operators.");
    const wanted = folded(query), now = Date.now();
    if (lastRows && lastTerm === wanted && now - lastResultTime < 60000)
      return lastRows.map(r => ({...r}));
    if (now - lastRequest < 1000) throw new Error("Open Library accepts one request per second. Try again shortly.");
    lastRequest = now;
    const data = await json(endpoint("https://openlibrary.org/search/authors.json", {q: query, limit: "5"}));
    requireShape(Array.isArray(data?.docs));
    const rows = [];
    for (const author of data.docs.slice(0, 5)) {
      const id = author?.key, name = display(author?.name);
      if (!name || folded(name) !== wanted || typeof id !== "string" || !/^OL[1-9][0-9]{0,15}A$/.test(id)) continue;
      rows.push({title: name, url: "https://openlibrary.org/authors/" + id,
        evidence: "Open Library lists the exact author name on this catalog record. Open the record to view attributed works."});
    }
    lastTerm = wanted; lastRows = rows; lastResultTime = Date.now();
    return rows.map(r => ({...r}));
  }

  const records = {
    keybase_profile: {label: "Keybase public profile", host: "keybase.io", kinds: ["username"], lookup: keybaseProfile},
    gitlab_group: {label: "GitLab public group projects", host: "gitlab.com", kinds: ["username"], lookup: gitlabGroup},
    wikipedia_title: {label: "English Wikipedia article", host: "en.wikipedia.org", kinds: ["name"], lookup: wikipediaTitle},
    openlibrary_authors: {label: "Open Library authors", host: "openlibrary.org", kinds: ["name"], lookup: openLibraryAuthors}
  };
  globalThis.CommunityRecords = records;
  if (typeof module !== "undefined" && module.exports) module.exports = records;
})();
