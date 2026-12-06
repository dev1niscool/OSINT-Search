/* A local, keyboard-accessible evidence map. Opening a citation is an explicit link action. */
(() => {
  "use strict";
  const labels = {query:"Search", source:"Source", record:"Record", phone:"Phone", email:"Email", address:"Address"};
  const titles = ["Search", "Sources", "Matching records", "Listed fields", "Follow-up sources", "Follow-up records"];
  const ns = "http://www.w3.org/2000/svg";
  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }
  function button(cls, text, onClick) {
    const b = el("button", cls, text); b.type = "button"; b.addEventListener("click", onClick); return b;
  }
  function link(url, title) {
    const a = el("a", "citation", title); a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer";
    a.referrerPolicy = "no-referrer"; return a;
  }
  function create(report, sourceLabel) {
    const model = globalThis.SourceGraphModel.build(report, sourceLabel);
    const nodes = new Map(model.nodes.map(n => [n.id, n]));
    const adjacent = new Map(model.nodes.map(n => [n.id, []]));
    for (const edge of model.edges) {adjacent.get(edge.from).push(edge); adjacent.get(edge.to).push(edge);}
    const wrapper = el("section", "connections-view"), heading = el("h3", "", "Connections");
    wrapper.setAttribute("aria-label", "Connections");
    const summary = report.connections;
    const visited = (summary?.children || []).filter(c => c.report).length;
    const found = (summary?.facts || []).length;
    const lead = el("p", "graph-intro", summary ?
      found + " listed " + (found === 1 ? "contact" : "contacts") + " · " + visited + " one-hop " + (visited === 1 ? "lookup" : "lookups") :
      "Explore the sources and citations in this search.");
    const head = el("div", "graph-heading"), intro = el("div"); intro.append(heading, lead);
    const modes = el("div", "graph-modes"); modes.setAttribute("role", "group"); modes.setAttribute("aria-label", "Connections view");
    head.append(intro, modes); wrapper.append(head);
    const body = el("div", "graph-body"); wrapper.append(body);
    const reading = el("p", "graph-caption", "Each line represents a lookup or a field reported by a source. A shared value alone cannot establish identity.");
    wrapper.append(reading);
    let mode = "map", selected = null, page = 0, filter = "", history = [], observer, paint = 0;
    function stopDrawing() {if (observer) observer.disconnect(); observer = null; cancelAnimationFrame(paint);}
    function drawOnLayout(track, svg, visible) {
      const draw = () => {
        if (!track.isConnected) return;
        const bounds = track.getBoundingClientRect();
        if (!bounds.width || !bounds.height) return;
        svg.setAttribute("viewBox", "0 0 " + bounds.width + " " + bounds.height);
        const paths = document.createDocumentFragment();
        for (const edge of model.edges) {
          const a = visible.get(edge.from), b = visible.get(edge.to);
          if (!a || !b) continue;
          const start = a.getBoundingClientRect(), end = b.getBoundingClientRect();
          const x1 = start.right - bounds.left, y1 = start.top - bounds.top + start.height/2;
          const x2 = end.left - bounds.left, y2 = end.top - bounds.top + end.height/2;
          const mid = (x1 + x2) / 2;
          const path = document.createElementNS(ns, "path");
          path.setAttribute("d", "M"+x1+","+y1+" C"+mid+","+y1+" "+mid+","+y2+" "+x2+","+y2);
          paths.append(path);
        }
        svg.replaceChildren(paths);
      };
      const schedule = () => {cancelAnimationFrame(paint); paint = requestAnimationFrame(draw);};
      schedule();
      if (typeof ResizeObserver === "function") {
        observer = new ResizeObserver(schedule); observer.observe(track);
      }
    }

    function goNode(id) {
      if (selected !== id) {history.push(selected); selected = id;}
      page = 0; mode = "map"; render();
      const subject = body.querySelector(".graph-inspect h4");
      if (subject) subject.focus({preventScroll:true});
      const scroller = body.querySelector(".graph-scroll"), active = body.querySelector(".node-current");
      if (active && scroller) scroller.scrollLeft = Math.max(0, active.offsetLeft - scroller.clientWidth/3);
    }

    function overviewLayers() {
      const layers = [];
      let next = [model.root];
      const seen = new Set(next);
      for (let depth = 0; next.length && depth < titles.length; depth++) {
        const current = next;
        layers.push({name:titles[depth],ids:current});
        next = [];
        for (const id of current.slice(0, 4)) {
          for (const edge of adjacent.get(id)) if (edge.from === id && !seen.has(edge.to)) {
            next.push(edge.to); seen.add(edge.to);
          }
        }
      }
      return layers;
    }
    function neighborhood(id) {
      const incoming = [], outgoing = [];
      for (const edge of adjacent.get(id)) (edge.to === id ? incoming : outgoing).push(edge.to === id ? edge.from : edge.to);
      return [{name:"Reported by",ids:[...new Set(incoming)]},{name:"Selected",ids:[id]},
        {name:"Connected to",ids:[...new Set(outgoing)]}].filter(group => group.ids.length);
    }
    function mapView() {
      const layers = selected ? neighborhood(selected) : overviewLayers();
      const scroller = el("div", "graph-scroll");
      scroller.tabIndex = 0; scroller.setAttribute("role", "region"); scroller.setAttribute("aria-label", "Connection diagram. Scroll horizontally to explore.");
      const track = el("div", "graph-track"), svg = document.createElementNS(ns, "svg");
      svg.setAttribute("aria-hidden", "true"); svg.setAttribute("class", "graph-edges"); track.append(svg);
      const visible = new Map();
      for (const layer of layers) {
        const column = el("div", "graph-column"), lane = el("div", "graph-lane");
        column.append(el("span", "graph-column-title", layer.name), lane);
        for (const id of layer.ids.slice(0,4)) {
          const n = nodes.get(id);
          const b = button("graph-node node-" + n.type + (selected === id ? " node-current" : ""), "", () => goNode(id));
          b.title = n.label;
          b.append(el("small", "", labels[n.type]), el("strong", "", n.label));
          lane.append(b); visible.set(id,b);
        }
        if (layer.ids.length > 4) {
          lane.append(button("graph-overflow", (layer.ids.length - 4) + " more · View list", () => {
            mode = "list"; page = 0; filter = ""; render(); body.querySelector("input")?.focus();
          }));
        }
        track.append(column);
      }
      scroller.append(track); body.append(scroller); drawOnLayout(track,svg,visible);
      if (selected) {
        const n = nodes.get(selected), details = el("div", "graph-inspect"), name = el("h4", "", n.label);
        name.tabIndex = -1;
        const info = el("p", "", (labels[n.type] || n.type) + " · " + n.detail);
        details.append(name, info);
        if (n.url) details.append(link(n.url, "Open cited record"));
        const edgeList = el("div", "graph-neighbors"), nearby = adjacent.get(selected);
        edgeList.setAttribute("aria-label", "Evidence for this node");
        for (const e of nearby.slice(page*8,page*8+8)) {
          const returning = e.to === selected, other = nodes.get(returning ? e.from : e.to);
          const row = el("div", "graph-neighbor");
          row.append(el("small", "", returning ? e.label + " · from" : e.label),
            button("graph-node-link", other.label, () => goNode(other.id)));
          if (e.evidence) row.append(el("p","",e.evidence));
          if (e.url) row.append(link(e.url,"Open evidence"));
          edgeList.append(row);
        }
        if (nearby.length) details.append(edgeList);
        if (nearby.length > 8) details.append(pager(nearby.length,8,render));
        const actions = el("div", "graph-actions");
        if (history.length) actions.append(button("soft-button", "Back", () => {
          selected = history.pop(); page = 0; render(); body.querySelector(".graph-inspect h4")?.focus({preventScroll:true});
        }));
        actions.append(button("soft-button", "Overview", () => {selected=null; history=[]; page=0; render(); mapButton.focus();}));
        details.append(actions); body.append(details);
      } else if (!model.edges.length) {
        body.append(el("p","graph-note","This search returned no source relationships."));
      }
      if (summary?.truncated) body.append(el("p","graph-note",summary.truncated+" additional contact(s) exceeded the automatic lookup limit."));
    }
    function pager(count,size,update) {
      const box = el("div", "library-pager");
      const prev = button("soft-button","Previous",() => {page--;update();});
      const next = button("soft-button","Next",() => {page++;update();});
      prev.disabled = !page; next.disabled = (page+1)*size>=count;
      box.append(prev,el("span","","Page "+(page+1)+" of "+Math.ceil(count/size)),next);
      return box;
    }
    function listView() {
      const label = el("label","graph-filter","Find a connection"), q = el("input","text-input");
      q.type = "search"; q.value = filter; q.maxLength=160; q.placeholder="Node, source, or evidence"; label.append(q);
      const result = el("div"), count = el("p","graph-list-count"); count.setAttribute("role","status"); body.append(label,count,result);
      function update() {
        const words = filter.trim().toLowerCase().split(/\s+/).filter(Boolean);
        const matches = model.edges.filter(e => {
          const text = [nodes.get(e.from).label,nodes.get(e.to).label,e.label,e.evidence].join(" ").toLowerCase();
          return words.every(w => text.includes(w));
        });
        count.textContent = matches.length ? matches.length+" "+(matches.length===1?"connection":"connections") : "No matching connections.";
        result.replaceChildren();
        for (const e of matches.slice(page*10,page*10+10)) {
          const row = el("article","graph-list-row"), from=nodes.get(e.from), to=nodes.get(e.to);
          row.append(button("graph-node-link",from.label,()=>goNode(from.id)),el("small","",e.label),
            button("graph-node-link",to.label,()=>goNode(to.id)));
          if (e.evidence) row.append(el("p","",e.evidence));
          if (e.url) row.append(link(e.url,"Open evidence"));
          result.append(row);
        }
        if (matches.length>10) result.append(pager(matches.length,10,update));
      }
      q.addEventListener("input",()=>{filter=q.value;page=0;update();});update();
    }
    const mapButton=button("","Map",()=>{mode="map";page=0;render();});
    const listButton=button("","List",()=>{mode="list";page=0;render();});
    modes.append(mapButton,listButton);
    function render() {
      stopDrawing(); body.replaceChildren();
      mapButton.setAttribute("aria-pressed",String(mode==="map"));listButton.setAttribute("aria-pressed",String(mode==="list"));
      if(mode==="map")mapView();else listView();
    }
    render(); return {element:wrapper,dispose:stopDrawing};
  }
  globalThis.SourceGraphView={create};
})();
