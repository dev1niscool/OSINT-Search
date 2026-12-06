/* Derive an evidence graph from a completed report. This module performs no I/O. */
(() => {
  "use strict";
  function safeURL(raw) {
    try {
      const url = new URL(raw);
      if (url.protocol === "https:" && !url.username && !url.password) return url.href;
    } catch {}
    return "";
  }

  function build(report, sourceLabel = id => id) {
    const root = "query", nodes = [], edges = [];
    const byKey = new Map(), edgeKeys = new Set(), directRecords = new Map(), facts = new Map();
    const tuple = (...items) => JSON.stringify(items);
    function node(key, type, label, detail, url) {
      if (byKey.has(key)) return byKey.get(key);
      const item = {id:nodes.length ? "n" + nodes.length : root, type, label, detail, url:safeURL(url)};
      nodes.push(item); byKey.set(key, item);
      return item;
    }
    function edge(from, to, label, evidence, url, source) {
      const key = tuple(from, to, label, evidence, url, source);
      if (!edgeKeys.has(key)) {
        edges.push({from, to, label, evidence:evidence || "", url:safeURL(url), source:source || ""});
        edgeKeys.add(key);
      }
    }
    const query = node(root, "query", report.kind === "iban" ? "IBAN checksum" : report.query, report.kind + " search · " + report.observed_at);

    function addResults(parent, result, direct) {
      const providers = new Map();
      const cited = new Set();
      if (result.kind === "username") {
        for (const record of result.results || []) if (safeURL(record?.url) && Array.isArray(record.observations)) {
          for (const observation of record.observations) if (observation?.source) cited.add(observation.source);
        }
      }
      for (const [source, state] of Object.entries(result.sources || {})) {
        if (result.kind === "username" && !cited.has(source)) continue;
        const description = state.status === "error" ? (state.message || "Source unavailable.") :
          (state.matches ?? 0) + " matching record(s) returned.";
        const provider = node(tuple(parent.id, "source", source), "source", sourceLabel(source), description);
        providers.set(source, provider);
        edge(parent.id, provider.id, direct ? "Searched" : "Follow-up search", description, "", source);
      }
      for (const record of result.results || []) {
        if (!record || !Array.isArray(record.observations)) continue;
        if (result.kind === "username" && !safeURL(record.url)) continue;
        for (const observation of record.observations) {
          const provider = providers.get(observation?.source);
          if (!provider) continue;
          const item = node(tuple(parent.id, "record", record.url, record.jurisdiction || ""), "record",
            record.title, direct ? "Returned by the original search." : "Returned by a one-hop lookup.", record.url);
          edge(provider.id, item.id, "Returned record", observation.evidence, record.url, observation.source);
          if (direct) {
            const origin = tuple(observation.source, record.url, observation.title || record.title);
            if (!directRecords.has(origin)) directRecords.set(origin, new Set());
            directRecords.get(origin).add(item.id);
          }
        }
      }
    }

    addResults(query, report, true);
    const connections = report.connections || {};
    for (const fact of connections.facts || []) {
      if (!fact || !["phone", "email", "address"].includes(fact.kind) || !fact.value) continue;
      for (const origin of fact.origins || []) {
        const matches = directRecords.get(tuple(origin.source, origin.url, origin.title));
        if (!matches || matches.size !== 1) continue;
        const key = tuple(fact.kind, fact.value);
        const item = node(key, fact.kind, fact.value, "Reported in a structured field of a cited record.");
        facts.set(key, item);
        edge([...matches][0], item.id, origin.field || ("Listed " + fact.kind),
          origin.evidence, origin.url, origin.source);
      }
    }
    for (const child of connections.children || []) {
      const item = facts.get(tuple(child?.kind, child?.value));
      if (!item) continue;
      const labels = {ok:"Completed", partial:"Partially completed", error:"Failed", skipped:"Skipped"};
      item.detail = "Follow-up lookup: " + (labels[child.status] || "Unknown status") +
        (child.message ? ". " + child.message : ".");
      if (child.report && child.status !== "skipped") addResults(item, child.report, false);
    }
    return {root, nodes, edges};
  }
  globalThis.SourceGraphModel = {build};
  if (typeof module !== "undefined" && module.exports) module.exports = {build};
})();
