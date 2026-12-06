(() => {
  "use strict";
  const byId = id => document.getElementById(id);
  const audit = globalThis.SourceAudit || {};
  const entries = Array.isArray(audit.rows) ? audit.rows : [];
  const pageSize = 12;
  let page = 0;

  function element(tag, text, className) {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (className) el.className = className;
    return el;
  }

  function website(value) {
    try {
      const url = new URL(value);
      if (url.protocol === "https:" && !url.username && !url.password) return url;
    } catch {}
    return null;
  }

  function citation(url, text) {
    const a = element("a", text, "citation");
    a.href = url.href;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.referrerPolicy = "no-referrer";
    return a;
  }

  function options(select, values) {
    const distinct = Array.from(new Set(values.filter(Boolean))).sort((a, b) => a.localeCompare(b));
    for (const value of distinct) select.add(new Option(value, value));
  }

  function words(value) {
    return value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  }

  const portals = (Array.isArray(audit.portals) ? audit.portals : []).flatMap(tuple => {
    if (!Array.isArray(tuple)) return [];
    const [name, group, address, description] = tuple;
    const url = website(address);
    if (!url || !name || !group) return [];
    const keywords = [name, group, url.hostname, description].join(" ").toLocaleLowerCase();
    return [{name, group, url, description, keywords}];
  });
  function deliveryType(row) {
    return row.delivery.replace(/^Example configuration · /, "").split(" · ")[0];
  }
  const rows = entries.map(row => ({
    entry:row,
    keywords:[row.project, row.module, row.provider, row.service, row.lookup_ids, row.behavior, row.access, row.assessment, row.delivery].join(" ").toLocaleLowerCase()
  }));

  function showPortals() {
    const query = words(byId("portals-query").value);
    const group = byId("portals-group").value;
    const grouped = new Map();
    let count = 0;
    for (const portal of portals) {
      if ((group && portal.group !== group) || !query.every(word => portal.keywords.includes(word))) continue;
      if (!grouped.has(portal.group)) grouped.set(portal.group, []);
      grouped.get(portal.group).push(portal);
      count++;
    }
    const fragment = document.createDocumentFragment();
    for (const [category, matches] of grouped) {
      const section = element("section", "", "directory-group");
      const cards = element("div", "", "directory-group-list");
      for (const {name, url, description} of matches) {
        const card = element("article", "", "source-ref");
        const link = citation(url, url.hostname);
        link.setAttribute("aria-label", "Open " + name + " at " + url.hostname);
        card.append(element("h4", name), element("p", description), link);
        cards.append(card);
      }
      section.append(element("h3", category), cards);
      fragment.append(section);
    }
    byId("portals-list").replaceChildren(fragment);
    byId("portals-status").textContent = count ? count + (count === 1 ? " directory" : " directories") :
      (portals.length ? "No directories match these filters." : "No directories are available in this build.");
  }

  function reviewCard(row) {
    const card = element("details", "", "source-review");
    const summary = element("summary");
    summary.append(element("span", row.project, "review-project"), element("strong", row.provider),
      element("span", row.module, "review-module"));
    const body = element("div", "", "review-body");
    const fields = element("dl");
    for (const [label, value] of [["Service", row.service], ["Behavior", row.behavior], ["Access", row.access],
      ["In this app", row.delivery], ["Lookup IDs", row.lookup_ids], ["Assessment", row.assessment]]) {
      if (value) fields.append(element("dt", label), element("dd", value));
    }
    body.append(fields);
    const url = website(row.url);
    if (url && url.hostname === "github.com" && /^\/[^/]+\/[^/]+\/(blob|tree|commit)\/[0-9a-f]{40}(\/|$)/i.test(url.pathname)) {
      const link = citation(url, "Inspect pinned source on GitHub");
      link.setAttribute("aria-label", "Inspect pinned source for " + row.module + " on GitHub");
      body.append(link);
    }
    card.append(summary, body);
    return card;
  }

  function showInventory() {
    const project = byId("inventory-project").value;
    const delivery = byId("inventory-delivery").value;
    const query = words(byId("inventory-query").value);
    const result = rows.filter(({entry, keywords}) =>
      (!project || entry.project === project) && (!delivery || deliveryType(entry) === delivery) && query.every(word => keywords.includes(word)));
    const pages = Math.ceil(result.length / pageSize);
    page = Math.max(0, Math.min(page, pages - 1));
    const start = page * pageSize;
    const end = Math.min(start + pageSize, result.length);
    byId("inventory-list").replaceChildren(...result.slice(start, end).map(({entry}) => reviewCard(entry)));
    byId("inventory-status").textContent = result.length ?
      "Showing " + (start + 1) + "–" + end + " of " + result.length + (result.length === 1 ? " entry" : " entries") :
      (rows.length ? "No modules match these filters." : "No reviewed modules are available in this build.");
    byId("inventory-pager").hidden = pages <= 1;
    byId("inventory-prev").disabled = page === 0;
    byId("inventory-next").disabled = page + 1 >= pages;
    byId("inventory-page").textContent = "Page " + (page + 1) + " of " + pages;
  }

  options(byId("inventory-delivery"), entries.map(deliveryType));
  options(byId("inventory-project"), entries.map(entry => entry.project));
  options(byId("portals-group"), portals.map(portal => portal.group));
  byId("portals-group").addEventListener("change", showPortals);
  byId("portals-query").addEventListener("input", showPortals);
  function resetPage() { page = 0; showInventory(); }
  byId("inventory-project").addEventListener("change", resetPage);
  byId("inventory-delivery").addEventListener("change", resetPage);
  byId("inventory-query").addEventListener("input", resetPage);
  function changePage(delta) {
    page += delta;
    showInventory();
    byId("inventory-status").setAttribute("tabindex", "-1");
    byId("inventory-status").focus();
  }
  byId("inventory-prev").addEventListener("click", () => changePage(-1));
  byId("inventory-next").addEventListener("click", () => changePage(1));

  const tabs = Array.from(document.querySelectorAll(".library-tabs [role=tab]"));
  function activate(selected) {
    for (const tab of tabs) {
      const current = tab === selected;
      tab.setAttribute("aria-selected", String(current));
      tab.tabIndex = current ? 0 : -1;
      byId(tab.getAttribute("aria-controls")).hidden = !current;
    }
    if (selected.id === "tab-portals") showPortals();
    if (selected.id === "tab-inventory") showInventory();
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => activate(tab));
    tab.addEventListener("keydown", event => {
      const positions = {ArrowRight:(index + 1) % tabs.length, ArrowLeft:(index + tabs.length - 1) % tabs.length,
        Home:0, End:tabs.length - 1};
      if (!Object.prototype.hasOwnProperty.call(positions, event.key)) return;
      event.preventDefault();
      const next = tabs[positions[event.key]];
      activate(next);
      next.focus();
    });
  });
})();
