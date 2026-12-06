/* User-selected lookups of public display names and factual publisher credits. */
(() => {
  "use strict";

  const minute = 60000;
  const normalize = value => value.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
  const label = value => typeof value === "string" && value.length <= 512 &&
    !/[\p{Cc}\p{Cf}]/u.test(value) ? value.trim() : "";

  function searchTerm(query) {
    const term = label(query);
    if (!term || term.length > 300) throw new Error("Enter a valid name.");
    return term;
  }

  // Stack Exchange's safe API filters HTML-encode strings. Decode for display
  // and comparison as plain text; no HTML parser or web resources are involved.
  function displayName(value) {
    if (typeof value !== "string") return "";
    const named = {amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " "};
    return label(value.replace(/&(amp|lt|gt|quot|apos|nbsp|#\d{1,7}|#x[\da-f]{1,6});/gi, (raw, code) => {
      const name = code.toLowerCase();
      if (name[0] !== "#") return named[name];
      const point = name.startsWith("#x") ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      return point > 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff)
        ? String.fromCodePoint(point) : "";
    }));
  }

  function readJSON(response) {
    if (typeof response?.text !== "string" || response.text.length > 1048576) return null;
    try { return JSON.parse(response.text); }
    catch { return null; }
  }

  // One active request per source; repeated searches share the finished result
  // for one minute. Failed requests also receive the identical-request cooldown.
  function cachedSearch(provider, maxPerMinute, load) {
    const recent = new Map();
    const requests = [];
    let blockedUntil = 0, activeKey = null, active = null;
    return async function search(raw, fetch) {
      const term = searchTerm(raw), key = normalize(term);
      const now = Date.now();
      for (const [name, entry] of recent) if (entry.until <= now) recent.delete(name);
      while (requests.length && requests[0] <= now - minute) requests.shift();
      const cached = recent.get(key);
      if (cached) {
        if (cached.error) throw new Error(cached.error);
        return cached.rows.map(row => ({...row}));
      }
      if (activeKey === key) return (await active).map(row => ({...row}));
      if (active || now < blockedUntil || requests.length >= maxPerMinute)
        throw new Error(provider + " is limiting requests. Try again later.");
      requests.push(now);
      activeKey = key;
      const backoff = seconds => {
        if (Number.isSafeInteger(seconds) && seconds >= 0)
          blockedUntil = Math.max(blockedUntil, Date.now() + seconds * 1000);
      };
      try {
        active = load(term, fetch, backoff);
        const rows = await active;
        recent.set(key, {until: Date.now() + minute, rows});
        return rows.map(row => ({...row}));
      } catch (error) {
        const message = error instanceof Error ? error.message : "The source request failed.";
        recent.set(key, {until: Date.now() + minute, error: message});
        throw new Error(message);
      } finally {
        active = null;
        activeKey = null;
      }
    };
  }

  // Immutable Stack API filter includes only user_id, display_name and the
  // wrapper fields for results, quota, errors and backoff.
  const stack_names = cachedSearch("Stack Exchange", 20, async (term, fetch, backoff) => {
    const params = new URLSearchParams({site: "stackoverflow", inname: term, pagesize: "20",
      sort: "reputation", order: "desc", filter: "!.2mo6jzyQs7wxcUY3L"});
    const response = await fetch("https://api.stackexchange.com/2.3/users?" + params, "application/json");
    const body = readJSON(response);
    backoff(body?.backoff);
    if (body?.quota_remaining === 0) backoff(86400);
    if (response?.status === 429 || body?.error_name === "throttle_violation") {
      backoff(60);
      throw new Error("Stack Exchange is limiting requests. Try again later.");
    }
    if (response?.status !== 200 || body?.error_id || !Array.isArray(body?.items))
      throw new Error("Stack Exchange did not return a usable profile response.");
    const wanted = normalize(term), seen = new Set(), rows = [];
    for (const item of body.items.slice(0, 20)) {
      const name = displayName(item?.display_name), id = item?.user_id;
      if (!name || normalize(name) !== wanted || !Number.isSafeInteger(id) || id <= 0 || seen.has(id)) continue;
      seen.add(id);
      rows.push({title: name, url: "https://stackoverflow.com/users/" + id,
        evidence: 'Stack Exchange Network lists “' + name + '” as this Stack Overflow profile’s display name. The profile holder chooses this label.'});
      if (rows.length === 8) break;
    }
    return rows;
  });

  const apple_publishers = cachedSearch("Apple", 20, async (term, fetch, backoff) => {
    const params = new URLSearchParams({country: "us", media: "software", entity: "software", limit: "12", term});
    const response = await fetch("https://itunes.apple.com/search?" + params, "application/json");
    if (response?.status === 429) {
      backoff(60);
      throw new Error("Apple is limiting requests. Try again later.");
    }
    const body = readJSON(response);
    if (response?.status !== 200 || !Array.isArray(body?.results))
      throw new Error("Apple did not return a usable catalog response.");
    const wanted = normalize(term), seen = new Set(), rows = [];
    for (const item of body.results.slice(0, 12)) {
      const id = item?.trackId, title = label(item?.trackName);
      if (item?.wrapperType !== "software" || !Number.isSafeInteger(id) || id <= 0 || !title || seen.has(id)) continue;
      const seller = label(item.sellerName), developer = label(item.artistName);
      let credit;
      if (seller && normalize(seller) === wanted) credit = 'seller as “' + seller + '”';
      else if (developer && normalize(developer) === wanted) credit = 'developer as “' + developer + '”';
      else continue;
      seen.add(id);
      rows.push({title, url: "https://apps.apple.com/us/app/id" + id,
        evidence: "Apple’s U.S. App Store catalog lists the " + credit + " for this app."});
      if (rows.length === 8) break;
    }
    return rows;
  });

  const records = Object.freeze({stack_names, apple_publishers});
  globalThis.PublisherRecords = records;
  if (typeof module !== "undefined" && module.exports) module.exports = records;
})();
