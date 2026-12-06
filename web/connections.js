/* One hop from structured fields on the records returned for the seed. Child
   reports are leaves, even when they contain additional published fields. */
(() => {
  "use strict";
  const limit = 8;
  const kinds = ["email", "phone", "address"];
  function key(kind, value) {
    return JSON.stringify([kind, kind === "address" ? value.normalize("NFC").toLowerCase().trim().replace(/\s+/gu," ") : value]);
  }
  function collectFacts(report) {
    const facts = new Map();
    for (const record of report.results) {
      for (const observation of record.observations) {
        for (const fact of observation.facts || []) {
          if (!kinds.includes(fact.kind)) continue;
          const id = key(fact.kind, fact.value);
          if (!facts.has(id)) facts.set(id,{kind:fact.kind, value:fact.value, origins:[], seen:new Set()});
          const entry = facts.get(id);
          const origin = {source:observation.source, title:observation.title || record.title, url:record.url, evidence:observation.evidence, field:fact.field};
          const originKey = JSON.stringify(origin);
          if (!entry.seen.has(originKey)) {
            entry.seen.add(originKey);
            entry.origins.push(origin);
          }
        }
      }
    }
    return [...facts.values()].map(({kind,value,origins}) => ({kind,value,origins}));
  }

  async function search(options) {
    const core = globalThis.SourceTrace;
    const {follow = false, followAll = false, followSources = [], followRows = options.rows, signal} = options;
    core.assertActive(signal);
    if (!Array.isArray(followSources) || followSources.some(id => !Object.prototype.hasOwnProperty.call(core.sources,id) ||
          core.sources[id].privateImport || !core.sources[id].kinds.some(kind => kinds.includes(kind)))) {
      throw new Error("Choose only published contact sources for follow-up searches.");
    }
    if (followRows != null && !Array.isArray(followRows)) throw new Error("Import a CSV collection for local follow-ups.");
    const report = await core.search(options);
    core.assertActive(signal);
    const facts = report.kind === "username" ? [] : collectFacts(report), children = [];
    const allDirect = followAll === true;
    const connections = {enabled:report.kind !== "username" && follow === true, facts, children, allDirect, limit:allDirect ? facts.length : limit, truncated:0};
    report.connections = connections;
    if (!connections.enabled) return report;
    const root = key(report.kind, report.query);
    const rowIndex = Array.isArray(followRows) ? core.createRowIndex(followRows) : undefined;
    const providers = [...new Set(followSources)];
    let scheduled = 0;
    for (const [index, {kind, value}] of facts.entries()) {
      // A sequence of local searches can otherwise starve touch and cancel events.
      if (allDirect && index > 0 && index % limit === 0) await new Promise(resolve => setTimeout(resolve, 0));
      core.assertActive(signal);
      if (key(kind,value) === root) continue;
      const selected = providers.filter(id => {
        const src = core.sources[id];
        return src.kinds.includes(kind) && (!src.county || (src.county === report.county && src.state === report.state)) &&
          (id !== "wikidata_phone" || value.startsWith("+"));
      });
      if (!selected.length && followRows == null) {
        children.push({kind, value, status:"skipped", message:"No selected source supports this value."});
        continue;
      }
      if (scheduled >= connections.limit) { connections.truncated++; continue; }
      scheduled++;
      try {
        const child = await core.search({kind, query:value, sources:selected, rows:followRows, rowIndex, state:report.state,
          county:report.county, fetch:options.fetch, signal});
        core.assertActive(signal);
        const statuses = Object.values(child.sources).map(s => s.status);
        const hasError = statuses.includes("error");
        const status = hasError ? (statuses.includes("ok") ? "partial" : "error") : "ok";
        children.push({kind,value,status,report:child});
      } catch (err) {
        core.assertActive(signal);
        children.push({kind,value,status:"error",message:err.message || "Follow-up could not be completed."});
      }
    }
    return report;
  }

  globalThis.SourceConnections = Object.freeze({search, limit});
  if (typeof module !== "undefined" && module.exports) module.exports = globalThis.SourceConnections;
})();
