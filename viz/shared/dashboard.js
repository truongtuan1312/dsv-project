// Shared dashboard framework. All three views sit on ONE screen and share one data set,
// one colour key, one "Show" toggle and one highlight: point at a medicine in any view and
// it lights up in every view (linked views). A view only calls Dash.register({...});
// see views/_template.js and STYLEGUIDE.md.
//
// D3 techniques used here: d3.dispatch (event bus between views), d3.csv, keyed joins,
// shared transitions, d3.pointer + d3.Delaunay (nearest-dot hover), ResizeObserver re-render.

// ---- EVENT MAP: what gets called when the user does something ----
// Search for [CLICK], [HOVER], [DRAG], [KEY] or [AUTO] to jump to each handler.
//   Show switch (Felt sleepy / Trouble sleeping) -> setMetric()
//   Top tabs and "Open" button                   -> go() -> setMode()
//   "How to read" button                         -> inline function in panel()
//   A dot, or a heatmap row                      -> toggleSelect()
//   A group name (View 3)                        -> select()            (communication.js)
//   Drag a box on the scatterplot (View 2)       -> select()            (confirmation.js)
//   "Shuffle the data" button (View 2)           -> startDemo()/stopDemo() (confirmation.js)
//   "Clear" button or Esc key                    -> clearSelection()

const Dash = (() => {
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

  // ---- design tokens (same values as dashboard.css) ----
  const COLORS = {
    brake: css("--brake"),     // brake-heavy medicine / brake grip
    gas: css("--gas"),         // gas-heavy medicine / gas grip
    neutral: css("--neutral"),
    ink: css("--ink"),
    muted: css("--muted"),
    grid: css("--grid"),
  };
  // Default inner margins for a panel chart. Views may pass their own to Dash.svg().
  const MARGIN = { top: 30, right: 16, bottom: 34, left: 44 };

  const fmt = {
    pKi: d3.format(".1f"),
    pct: (v) => Math.round(v) + "%",
    signed: d3.format("+.2f"),
    rho: d3.format(".2f"),
  };

  // Which pedal a medicine presses harder (log units; within ±0.5 = about equal).
  const CUT = 0.5;
  const groupOf = (d) => (!Number.isFinite(d.balance) ? null : d.balance > CUT ? "brake" : d.balance < -CUT ? "gas" : "balanced");
  const groupColor = (d) => ({ brake: COLORS.brake, gas: COLORS.gas })[groupOf(d)] || COLORS.neutral;

  const METRICS = {
    sedation: { key: "sedation", n: "sedN", label: "felt sleepy", button: "Felt sleepy" },
    insomnia: { key: "insomnia", n: "insN", label: "had trouble sleeping", button: "Trouble sleeping" },
  };

  const DATA_URL = "../data/processed/drug_sleep_profile.csv";
  const views = [];

  // ---- data: loaded ONCE, cleaned ONCE, given to every view ----
  function clean(raw) {
    const num = (v) => (v === "" || v == null ? NaN : +v);
    return raw.map((d) => ({
      drug: d.drug,
      h1: num(d.pKi_H1), sert: num(d.pKi_SERT), m1: num(d.pKi_M1),
      ht2a: num(d["pKi_5-HT2A"]), d2: num(d.pKi_D2), alpha1: num(d.pKi_alpha1),
      balance: num(d.h1_minus_sert),
      sedation: num(d.sedation_pct), insomnia: num(d.insomnia_pct),
      sedN: num(d.sedation_n), insN: num(d.insomnia_n),
    }));
  }
  // Each view states which fields it needs and logs what it dropped.
  const needs = {};               // view id -> fields it needs (to explain why a medicine is missing)
  let allData = [];
  function complete(data, fields, viewId) {
    if (viewId) needs[viewId] = fields;
    const kept = data.filter((d) => fields.every((f) => Number.isFinite(d[f])));
    console.log(`[${viewId}] ${kept.length} of ${data.length} drugs have ${fields.join(", ")}`);
    return kept;
  }

  // ---- stats ----
  function spearman(xs, ys) {
    const rank = (a) => {
      const idx = a.map((v, i) => [v, i]).sort((p, q) => p[0] - q[0]);
      const r = new Array(a.length);
      for (let i = 0; i < idx.length;) {
        let j = i;
        while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
        for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2 + 1;
        i = j + 1;
      }
      return r;
    };
    const rx = rank(xs), ry = rank(ys);
    const mx = d3.mean(rx), my = d3.mean(ry);
    const cov = d3.sum(rx, (v, i) => (v - mx) * (ry[i] - my));
    return cov / Math.sqrt(d3.sum(rx, (v) => (v - mx) ** 2) * d3.sum(ry, (v) => (v - my) ** 2));
  }

  // ---- chart scaffold: the SVG fills its panel, whatever the screen size ----
  function svg(container, ariaLabel, margin = MARGIN) {
    const node = container.node();
    const width = Math.max(260, node.clientWidth), height = Math.max(200, node.clientHeight);
    const root = container.append("svg")
      .attr("width", width).attr("height", height).attr("viewBox", [0, 0, width, height])
      .attr("role", "img").attr("aria-label", ariaLabel);
    const g = root.append("g").attr("transform", `translate(${margin.left},${margin.top})`);
    return { root, g, width, height, margin,
      innerW: width - margin.left - margin.right, innerH: height - margin.top - margin.bottom };
  }

  // =====================================================================================
  // Linked views. One shared state; every view registers its marks with Dash.link /
  // Dash.hoverPin / Dash.hoverNearest. Each mark's datum must have a `drug` field.
  // =====================================================================================
  const state = { metric: "sedation", focus: null, selected: new Set(), mode: "overview" };
  const bus = d3.dispatch("metric", "clear");
  const linked = new Map();       // view id -> [selections]
  let current = null;             // id of the view being rendered

  const tip = () => d3.select("#tooltip");
  function moveTip(event) {
    const t = tip().node(), w = t.offsetWidth, h = t.offsetHeight;
    let x = event.clientX + 14, y = event.clientY + 14;
    if (x + w > innerWidth - 8) x = event.clientX - w - 14;
    if (y + h > innerHeight - 8) y = event.clientY - h - 14;
    tip().style("left", x + "px").style("top", y + "px");
  }
  function showTip(event, html) {
    const sel = state.selected.size ? "" : `<div class="hint">Click to keep it highlighted</div>`;
    tip().attr("hidden", null).html(html + sel);
    moveTip(event);
  }
  const hideTip = () => tip().attr("hidden", true);

  function applyHighlight(source) {
    const { focus, selected } = state;
    const active = focus || selected.size;
    d3.selectAll(".focus-label").remove();
    // Text tied to a medicine (class "linked-label", datum = the medicine) fades with its mark.
    d3.selectAll(".linked-label").classed("is-faded", (d) => !!active && d.drug !== focus && !selected.has(d.drug));
    linked.forEach((sels) => sels.forEach((sel) => {
      sel.classed("is-focus", (d) => d.drug === focus)
        .classed("is-selected", (d) => selected.has(d.drug))
        .classed("is-faded", (d) => !!active && d.drug !== focus && !selected.has(d.drug));
      // Name tag next to the highlighted medicine in every OTHER place it appears.
      if (!focus) return;
      sel.filter((d) => d.drug === focus).each(function () {
        if (this === source || this.tagName !== "circle" || this.getAttribute("display") === "none" || this.dataset.nolabel) return;
        const cx = +this.getAttribute("cx") || 0, cy = +this.getAttribute("cy");
        const right = this.getCTM().e + cx < this.ownerSVGElement.clientWidth - 90;
        d3.select(this.parentNode).append("text").attr("class", "focus-label")
          .attr("x", cx + (right ? 9 : -9)).attr("y", cy - 8)
          .attr("text-anchor", right ? "start" : "end").text(focus);
      });
    }));
    renderSelectionBar();
    renderMissing();
  }

  // When a highlighted medicine is not drawn in a view, say so in that panel, and why.
  const MISSING_WORDS = { h1: "H1 binding", sert: "SERT binding", sedation: "sleepiness rate", insomnia: "trouble-sleeping rate" };
  function missingFields(d, fields) {
    const f = fields.flatMap((k) => (k === "balance" ? ["h1", "sert"] : [k]));
    return [...new Set(f)].filter((k) => !Number.isFinite(d[k]) && MISSING_WORDS[k]).map((k) => MISSING_WORDS[k]);
  }
  function renderMissing() {
    const names = state.focus ? [state.focus] : [...state.selected];
    linked.forEach((sels, id) => {
      const note = d3.select(`#${id} .missing-note`);
      if (note.empty()) return;
      const present = new Set();
      sels.forEach((sel) => sel.each(function (d) { if (!this.closest('[display="none"]')) present.add(d.drug); }));
      const absent = names.filter((n) => !present.has(n));
      if (!absent.length) { note.attr("hidden", true); return; }
      let text;
      if (absent.length === 1) {
        const d = allData.find((x) => x.drug === absent[0]);
        const miss = d ? missingFields(d, needs[id] || []) : [];
        text = `<b>${absent[0]}</b> is not in this view${miss.length ? `: no ${miss.join(" or ")} data` : ""}`;
      } else {
        text = `<b>${absent.length}</b> of the highlighted medicines are not in this view (missing data)`;
      }
      note.attr("hidden", null).html(text);
    });
  }

  function setFocus(drug, source) {
    if (state.focus === drug) return;
    state.focus = drug;
    applyHighlight(source);
  }
  function toggleSelect(drug) {
    state.selected.has(drug) ? state.selected.delete(drug) : state.selected.add(drug);
    applyHighlight();
  }
  function select(drugs) { state.selected = new Set(drugs); applyHighlight(); }
  function clearSelection() { state.selected = new Set(); bus.call("clear"); applyHighlight(); }

  // Register marks so they follow the shared highlight (no mouse handlers).
  function link(selection) {
    if (current) linked.get(current).push(selection);
    applyHighlight();
    return selection;
  }
  // Marks you point at directly: hover = tooltip + highlight everywhere, click = keep highlighted.
  // One short stats card per medicine, the same in every view. extra = [[label, value], ...] for view-specific rows.
  const GROUP_NAME = { brake: "Mostly H1", balanced: "About equal", gas: "Mostly SERT" };
  function medTip(d, extra = []) {
    const rate = (v, n) => (Number.isFinite(v) ? `<b>${Math.round(v)}%</b> <span class="sci">(${n} reports)</span>` : '<span class="sci">no data</span>');
    const pk = (v) => (Number.isFinite(v) ? fmt.pKi(v) : '<span class="sci">no data</span>');
    const rows = [["Felt sleepy", rate(d.sedation, d.sedN)], ["Trouble sleeping", rate(d.insomnia, d.insN)],
      ["H1 pKi", pk(d.h1)], ["SERT pKi", pk(d.sert)]];
    if (groupOf(d)) rows.push(["Group", GROUP_NAME[groupOf(d)]]);
    return `<strong>${d.drug}</strong><table class="tip-stats">` +
      rows.concat(extra).map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join("") + "</table>";
  }

  function hoverPin(selection, html) {
    link(selection).classed("hoverable", true)
      // [HOVER] mouse enters a mark -> setFocus() + showTip()
      .on("pointerenter.dash", function (e, d) { setFocus(d.drug, this); showTip(e, html(d)); })
      // [HOVER] mouse moves on the mark -> moveTip()
      .on("pointermove.dash", moveTip)
      // [HOVER] mouse leaves -> setFocus(null) + hideTip()
      .on("pointerleave.dash", () => { setFocus(null); hideTip(); })
      // [CLICK] on a dot / heatmap row -> toggleSelect() -> applyHighlight()
      .on("click.dash", (e, d) => { e.stopPropagation(); toggleSelect(d.drug); });
    return selection;
  }
  // Small or crowded dots: hover anywhere over `target` (a transparent rect) and the
  // NEAREST dot is picked with a Delaunay triangulation (d3.Delaunay.find).
  // items(): the dots currently shown; xy(d): their [x, y] in target's coordinates.
  function hoverNearest(target, items, xy, html, maxDist = 28) {
    let last = null;
    const leave = () => { if (last) { last = null; setFocus(null); } hideTip(); };
    target.classed("hover-surface", true)
      // Note: no view calls hoverNearest() at the moment, so the handlers below never run.
      // [HOVER] mouse moves over the area -> setFocus() + showTip() for the nearest dot
      .on("pointermove.dash", function (e) {
        const pts = items();
        if (!pts.length) return leave();
        const [mx, my] = d3.pointer(e, this);
        const d = pts[d3.Delaunay.from(pts, (p) => xy(p)[0], (p) => xy(p)[1]).find(mx, my)];
        const [px, py] = xy(d);
        if (Math.hypot(px - mx, py - my) > maxDist) return leave();
        if (d !== last) { last = d; setFocus(d.drug); }
        showTip(e, html(d));
      })
      .on("pointerleave.dash", leave)
      // [CLICK] near a dot -> toggleSelect()
      .on("click.dash", (e) => { if (last) { e.stopPropagation(); toggleSelect(last.drug); } });
  }

  // Views listen to shared events: Dash.on("clear", fn). Re-renders replace the old listener.
  const on = (type, fn) => bus.on(`${type}.${current}`, fn);

  // A title may be a function of the metric, so it can name the side effect being shown.
  const titleOf = (v) => (typeof v.title === "function" ? v.title(METRICS[state.metric]) : v.title);

  function setMetric(m) {
    if (m === state.metric) return;
    state.metric = m;
    d3.selectAll("#metric-toggle button").classed("active", (o) => o.key === m);
    state.focus = null; hideTip();
    views.forEach((v) => v._update && v._update(m, true));
    views.forEach((v) => d3.select(`#${v.id} .panel-claim`).attr("title", titleOf(v)).text(titleOf(v)));
    bus.call("metric", null, m);
    applyHighlight();
  }

  function renderSelectionBar() {
    const bar = d3.select("#selection");
    if (bar.empty()) return;
    const names = [...state.selected];
    if (!names.length) {
      bar.classed("has-selection", false).html("");
      return;
    }
    const list = names.length <= 3 ? names.map((n) => `<b>${n}</b>`).join(", ") : `<b>${names.length} medicines</b>`;
    bar.classed("has-selection", true).html(`Highlighted: ${list} <button type="button">Clear ✕</button>`);
    // [CLICK] "Clear" button -> clearSelection()
    bar.select("button").on("click", clearSelection);
  }

  // ---- toggle buttons with the shared look ----
  function buttons(container, label, options, onPick, activeKey) {
    if (label) container.append("span").attr("class", "toggle-label").text(label);
    container.selectAll("button").data(options).join("button").attr("type", "button")
      .text((o) => o.label).classed("active", (o, i) => (activeKey ? o.key === activeKey : i === 0))
      // [CLICK] Show switch -> onPick(), which is setMetric() (passed in by start())
      // setMetric() -> each view's update() -> "metric" event -> applyHighlight()
      .on("click", function (e, o) {
        container.selectAll("button").classed("active", (p) => p === o);
        onPick(o.key);
      });
  }

  // ---- takeaways (right-hand column) ----
  const TK_LABEL = { holds: "✓ Found", fails: "✗ Didn't find", exception: "! Exceptions", caveat: "⚠ In mind" };
  // item = { type, text, points?: [...], stat? }. <b> for key numbers; stat = technical figure, shown small.
  // compact (overview): headline only. Full (single view): headline + bullets + stat.
  function renderTakeaways(sel, items, compact) {
    if (!items || !items.length) return;
    const li = sel.selectAll("li.tk").data(items).join("li").attr("class", (d) => `tk ${d.type}`);
    li.append("span").attr("class", "tk-tag").text((d) => TK_LABEL[d.type] || d.type);
    const body = li.append("div").attr("class", "tk-text");
    body.append("div").attr("class", "tk-head").html((d) => d.text);
    if (compact) return;
    body.filter((d) => d.points && d.points.length).append("ul").attr("class", "tk-points")
      .selectAll("li").data((d) => d.points).join("li").html((p) => p);
    body.filter((d) => d.stat).append("div").attr("class", "tk-stat").html((d) => d.stat);
  }

  // =====================================================================================
  // Page assembly. Two modes on the same page and the same data:
  //   "overview"  = all three views at once (short labels, headline takeaways)
  //   "<view id>" = one view large (full labels, full takeaways)
  // The mode lives in the URL hash (#overview, #development, …), so Back works.
  // =====================================================================================
  const takeaways = {};
  let activeTab = null, tabTimer = null;
  const isOverview = () => state.mode === "overview";

  function showTab(id, force) {
    if (id === activeTab && !force) return;
    activeTab = id;
    d3.selectAll("#insight-tabs button").classed("active", (v) => v.id === id);
    d3.selectAll(".panel").classed("is-active", function () { return isOverview() && this.id === id; });
    const body = d3.select("#insights-body");
    if (body.empty()) return;   // no takeaways column on the page (findings go in the report/slides)
    body.selectAll("*").remove();
    renderTakeaways(body.append("ul").attr("class", "takeaways"), takeaways[id], isOverview());
    if (isOverview()) {
      body.append("button").attr("type", "button").attr("class", "more-btn")
        // [CLICK] not reachable now: index.html has no #insights-body, so this button is never created
        .text("Details in the full view →").on("click", () => go(id));
    }
    body.style("opacity", 0).transition().duration(200).style("opacity", 1);
  }

  function setMode(mode) {
    if (mode !== "overview" && !views.some((v) => v.id === mode)) mode = "overview";
    state.mode = mode;
    d3.select("body").classed("mode-overview", isOverview()).classed("mode-single", !isOverview());
    d3.selectAll("#mode-nav button").classed("active", (m) => m.id === mode);
    d3.selectAll(".panel").classed("is-main", function () { return this.id === mode; });
    d3.selectAll(".howto-pop").attr("hidden", true);
    hideTip();
    showTab(isOverview() ? activeTab || views[0].id : mode, true);
    // Panels that changed size re-draw through the ResizeObserver; force it for the rest,
    // because the amount of labelling depends on the mode too.
    requestAnimationFrame(() => views.forEach((v) => v._redraw && v._redraw()));
  }
  const go = (mode) => { location.hash = mode; };

  function panel(v, i) {
    const s = d3.select("#dash-grid").append("section")
      .attr("class", `panel panel-${v.id}`).attr("id", v.id).style("grid-area", v.id);
    const head = s.append("header").attr("class", "panel-head");
    head.append("span").attr("class", "panel-num").text(i + 1);
    const t = head.append("div").attr("class", "panel-titles");
    t.append("p").attr("class", "panel-kicker").text(`View ${i + 1} · ${v.stage || v.kind}`);
    t.append("h2").attr("class", "panel-claim").attr("title", titleOf(v)).text(titleOf(v));
    t.append("p").attr("class", "panel-question").text(v.question);

    const actions = head.append("div").attr("class", "panel-actions");
    const info = actions.append("button").attr("type", "button").attr("class", "info-btn")
      .attr("aria-expanded", "false").text("How to read");
    actions.append("button").attr("type", "button").attr("class", "info-btn open-btn")
      // [CLICK] "Open" button -> go() -> "hashchange" event -> setMode()
      .attr("title", "Open this view on its own").text("Open ⤢").on("click", (e) => { e.stopPropagation(); go(v.id); });

    const pop = s.append("div").attr("class", "howto-pop").attr("hidden", true);
    pop.append("ul").selectAll("li").data(v.howToRead || []).join("li").html((d) => `<b>${d[0]}</b> ${d[1]}`);
    pop.append("p").attr("class", "view-source").html(`${v.source || ""}<br><span class="view-owner">Owner: ${v.owner || "—"}</span>`);
    // [CLICK] "How to read" button -> runs this function (shows / hides the popup)
    info.on("click", (e) => {
      e.stopPropagation();
      const open = pop.attr("hidden") !== null;
      d3.selectAll(".howto-pop").attr("hidden", true);
      d3.selectAll(".info-btn").attr("aria-expanded", "false");
      pop.attr("hidden", open ? null : true);
      info.attr("aria-expanded", String(open));
    });

    // Overview: point at a panel for a moment and the right-hand column shows its takeaways.
    // [HOVER] mouse stays on a panel for 350 ms (overview only) -> showTab()
    s.on("pointerenter", () => {
      if (!isOverview()) return;
      clearTimeout(tabTimer); tabTimer = setTimeout(() => showTab(v.id), 350);
    }).on("pointerleave", () => clearTimeout(tabTimer));

    s.append("div").attr("class", "missing-note").attr("hidden", true).attr("aria-live", "polite");
    return { root: s, chart: s.append("div").attr("class", "panel-chart") };
  }

  function renderView(v, ctx, data) {
    current = v.id;
    linked.set(v.id, []);
    bus.on(`metric.${v.id}`, null).on(`clear.${v.id}`, null);
    ctx.chart.selectAll("*").remove();
    try {
      if (v.status === "todo") {
        ctx.chart.append("div").attr("class", "placeholder")
          .html(`<strong>Not built yet.</strong><br>${v.owner} · edit <code>viz/views/${v.id}.js</code>`);
        takeaways[v.id] = v.takeaways;
      } else {
        // detail = true when the view is open on its own: show every label and note.
        const out = v.render({ chart: ctx.chart, data, metric: state.metric, detail: !isOverview() }) || {};
        v._update = out.update;
        takeaways[v.id] = out.takeaways;
      }
    } catch (err) {
      console.error(err);
      ctx.chart.append("p").attr("class", "view-error").text(`${v.id}: ${err.message}`);
    }
    current = null;
    applyHighlight();
  }

  function register(view) { views.push(view); }

  async function start() {
    views.sort((a, b) => a.order - b.order);

    buttons(d3.select("#metric-toggle"), "Show:",
      Object.values(METRICS).map((m) => ({ key: m.key, label: m.button })), setMetric, state.metric);
    renderSelectionBar();

    const modes = [{ id: "overview", label: "All views" }]
      .concat(views.map((v, i) => ({ id: v.id, label: `<span class="num">${i + 1}</span>${v.kind}` })));
    d3.select("#mode-nav").selectAll("button").data(modes).join("button").attr("type", "button")
      // [CLICK] top tabs (All views, 1, 2, 3) -> go() -> "hashchange" event -> setMode()
      .html((m) => m.label).on("click", (e, m) => go(m.id));
    d3.select("#insight-tabs").selectAll("button").data(views).join("button").attr("type", "button")
      .html((v, i) => `<span class="num">${i + 1}</span>${v.kind}`)
      // [CLICK] not reachable now: index.html has no #insight-tabs, so these buttons are never created
      .on("click", (e, v) => (isOverview() ? showTab(v.id) : go(v.id)));

    let data = [];
    try { data = allData = clean(await d3.csv(DATA_URL)); }
    catch (err) {
      d3.select("#dash-grid").append("p").attr("class", "view-error")
        .text("Could not load data. Start a server from the repo root (see STYLEGUIDE.md). " + err);
      return;
    }

    const ctxs = views.map((v, i) => panel(v, i));
    state.mode = (location.hash || "#overview").slice(1);
    setMode(state.mode);
    await new Promise(requestAnimationFrame);          // let the grid lay out before measuring

    // Each view draws when its panel is visible, and re-draws when the panel changes size
    // (window resize, switching mode). Hidden panels (single-view mode) are skipped.
    views.forEach((v, i) => {
      const node = ctxs[i].chart.node();
      let drawn = null, timer = null;
      v._redraw = () => {
        if (!node.clientWidth) return;
        const key = `${node.clientWidth}x${node.clientHeight}/${state.mode === v.id}`;
        if (key === drawn) return;
        drawn = key;
        renderView(v, ctxs[i], data);
        if (activeTab === v.id) showTab(v.id, true);
      };
      v._redraw();
      // [AUTO] panel changes size -> _redraw() -> renderView() -> the view's render()
      new ResizeObserver(() => { clearTimeout(timer); timer = setTimeout(v._redraw, 120); }).observe(node);
    });
    showTab(isOverview() ? views[0].id : state.mode, true);

    // [AUTO] URL hash changes (top tabs, "Open", browser Back) -> setMode()
    window.addEventListener("hashchange", () => setMode((location.hash || "#overview").slice(1)));
    // Esc clears the highlight; a click outside closes "How to read".
    // [KEY] Esc -> closes popups + clearSelection()
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      d3.selectAll(".howto-pop").attr("hidden", true);
      clearSelection();
    });
    // [CLICK] anywhere outside a popup -> closes "How to read"
    document.addEventListener("click", (e) => {
      if (!e.target.closest(".howto-pop")) d3.selectAll(".howto-pop").attr("hidden", true);
    });
  }

  return {
    COLORS, MARGIN, METRICS, CUT, fmt, groupOf, groupColor,
    register, start, complete, spearman, svg, buttons,
    link, hoverPin, hoverNearest, medTip, select, clearSelection, on,
    get metric() { return state.metric; },
  };
})();
