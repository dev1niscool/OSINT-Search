/* One user-supplied IP, compared locally against a publisher's fixed public file. */
(() => {
  "use strict";
  const lists = {
    cins_army: ["CINS Army", "https://cinsscore.com/list/ci-badguys.txt", "https://cinsscore.com/"],
    blocklist_de: ["blocklist.de", "https://lists.blocklist.de/lists/all.txt", "https://www.blocklist.de/en/export.html"],
    greensnow: ["GreenSnow", "https://blocklist.greensnow.co/greensnow.txt", "https://greensnow.co/"],
    et_open: ["Emerging Threats Open", "https://rules.emergingthreats.net/blockrules/compromised-ips.txt", "https://rules.emergingthreats.net/"],
    tor_exits: ["Tor Project exit list", "https://check.torproject.org/torbulkexitlist", "https://metrics.torproject.org/collector.html"]
  };
  const cache = new Map();
  const hour = 3600000;
  function addresses(text) {
    const members = new Set();
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith("#")) continue;
      const parsed = globalThis.RegistryIdentifiers.address(line);
      if (!parsed) throw new Error("The provider returned an unrecognized list format.");
      members.add(parsed.text);
    }
    if (!members.size) throw new Error("The published list is empty.");
    return {has: ip => members.has(ip.text)};
  }
  function dropRanges(text, family) {
    const ranges = [];
    let metadata;
    for (const line of text.trim().split(/\r?\n/)) {
      const row = JSON.parse(line);
      if (row.type === "metadata") {
        metadata = row;
        continue;
      }
      const parts = typeof row.cidr === "string" && /^([0-9a-f:.]+)\/(\d{1,3})$/i.exec(row.cidr);
      const ip = parts && globalThis.RegistryIdentifiers.address(parts[1]);
      const length = parts && Number(parts[2]);
      const width = family === 4 ? 32 : 128;
      if (!ip || ip.family !== family || length < 1 || length > width || !/^SBL\d+$/.test(row.sblid))
        throw new Error("Spamhaus returned an unrecognized range record.");
      const shift = BigInt(width - length);
      ranges.push({shift, prefix: BigInt(ip.number) >> shift});
    }
    if (!ranges.length || metadata?.records !== ranges.length || !Number.isSafeInteger(metadata?.timestamp) || !Number.isFinite(new Date(metadata.timestamp * 1000).getTime()))
      throw new Error("Spamhaus returned an incomplete publication.");
    return {date: new Date(metadata.timestamp * 1000).toISOString().slice(0, 10),
      has: ip => ranges.some(({shift, prefix}) => (BigInt(ip.number) >> shift) === prefix)};
  }
  async function publication(url, ttl, fetch, parse) {
    const now = Date.now(), entry = cache.get(url);
    if (entry && now < entry.until) return entry.promise;
    const promise = (async () => {
      const response = await fetch(url, "text/plain");
      if (response?.status !== 200 || typeof response.text !== "string" ||
          !response.text.trim() || response.text.length > 1048576)
        throw new Error("The provider did not return a usable public list.");
      return parse(response.text);
    })();
    // Cache publications independently of who or what the user searches for.
    const active = {until: now + ttl, promise};
    cache.set(url, active);
    try {return await promise;}
    catch (error) {
      if (cache.get(url) === active) active.until = now + 30000;
      throw error;
    }
  }
  function readIP(query) {
    const parsed = globalThis.RegistryIdentifiers;
    return parsed.address(parsed.normalize("ip", query));
  }
  const sources = {};
  for (const [id, [label, url, citation]] of Object.entries(lists)) {
    sources[id] = {label, host: new URL(url).hostname, kinds: ["ip"], fixedPublication: true, lookup: async (query, {fetch}) => {
      const ip = readIP(query);
      const list = await publication(url, hour, fetch, addresses);
      if (!list.has(ip)) return [];
      const evidence = id === "tor_exits" ? "The Tor Project’s published exit list includes this IP. A shared relay address does not identify a person or establish abuse." :
        label + " included this IP in its public list. Membership is the publisher’s observation and does not establish attribution.";
      return [{title: label + " listing", url: citation, evidence}];
    }};
  }
  sources.spamhaus_drop = {label: "Spamhaus DROP", host: "www.spamhaus.org", kinds: ["ip"], fixedPublication: true, lookup: async (query, {fetch}) => {
    const ip = readIP(query);
    const url = "https://www.spamhaus.org/drop/drop_v" + ip.family + ".json";
    const list = await publication(url, 24 * hour, fetch, text => dropRanges(text, ip.family));
    return list.has(ip) ? [{title: "Spamhaus DROP publication", url: "https://www.spamhaus.org/blocklists/do-not-route-or-peer/",
      evidence: "This address is within a network block on the Spamhaus DROP list dated " + list.date + ". Data © The Spamhaus Project SLU."}] : [];
  }};
  globalThis.FeedRecords = sources;
  if (typeof module !== "undefined" && module.exports) module.exports = sources;
})();
