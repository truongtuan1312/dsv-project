// View 1: Development (exploration). Heatmap: medicines (rows) × docking spots (columns), cell shade = grip,
// with a bar per medicine for the % of patients who felt sleepy (or had trouble sleeping).
// Rows are sorted by that %, columns by how closely the spot goes with it, so a spot that "matters"
// shows a dark column at the top fading to light at the bottom.
// Rules: viz/STYLEGUIDE.md. Notes: viz/NOTES-development.md.
// D3: scaleBand matrix, per-column sequential colour scales, keyed re-sorting with transitions, linked highlight.

Dash.register({
  id: "development",
  order: 1,
  kind: "Which receptor matters?",
  stage: "Development",
  owner: "TBD",
  title: (o) => `Binding at 6 receptors vs. % of patients who ${o.label}`,
  question: "Which receptor in the brain goes with feeling sleepy?",
  howToRead: [
    ["Each row", "one medicine, sleepiest at the top (bar on the right = % of its patients who felt sleepy)"],
    ["Each column", "one receptor. Darker cell = the medicine binds it more tightly; blank = no data"],
    ["Columns", "sorted by \"link\": how closely binding that receptor goes with sleepiness (0 = not at all, 1 = perfectly)"],
    ["What to look for", "a column that is dark at the top and light at the bottom goes with sleepiness"],
  ],
  source: "For experts. Binding: PDSP K<sub>i</sub>, median pK<sub>i</sub> per drug–receptor (H1, SERT, M1, 5-HT2A, D2, α1); shade scale pK<sub>i</sub> 5–10. " +
    "Side effects: SIDER 4.1, MedDRA PT, drug arm only, exact % reports. Link = Spearman ρ over drugs with that pK<sub>i</sub> and the chosen rate. " +
    "pK<sub>i</sub> 5.0 usually means “no binding up to 10 µM” (a floor), not a measured value.",

  render({ chart, data: raw, metric, detail }) {
    const { COLORS, fmt, METRICS } = Dash;
    // Only medicines with both H1 and SERT data, so every bar can be coloured purple / orange / grey
    // (grey then always means "about equal", never "unknown").
    Dash.complete(raw, ["h1", "sert", "sedation"], "development");
    const all = raw.filter((d) => Number.isFinite(d.h1) && Number.isFinite(d.sert));

    // The six spots. Brake and gas keep their hue; every other spot is shaded in grey.
    const SPOTS = [
      { key: "h1", name: "H1", sci: "H1", color: COLORS.brake },
      { key: "sert", name: "SERT", sci: "SERT", color: COLORS.gas },
      { key: "alpha1", name: "Other", sci: "α1", color: "#3a3a3a" },
      { key: "ht2a", name: "Other", sci: "5-HT2A", color: "#3a3a3a" },
      { key: "d2", name: "Other", sci: "D2", color: "#3a3a3a" },
      { key: "m1", name: "Other", sci: "M1", color: "#3a3a3a" },
    ];
    const rows = (spot, out) => all.filter((d) => Number.isFinite(d[spot.key]) && Number.isFinite(d[out]));
    const rho = (spot, out) => {
      const r = rows(spot, out);
      return { n: r.length, rho: Dash.spearman(r.map((d) => d[spot.key]), r.map((d) => d[out])) };
    };
    // Grip 5 (≈ no grip) → 10 (very strong), light → dark in the spot's own hue.
    SPOTS.forEach((s) => { s.shade = d3.scaleSequential(d3.interpolateRgb("#f6f6f8", s.color)).domain([5, 10]).clamp(true); });

    const meds = all.filter((d) => Number.isFinite(d.sedation) || Number.isFinite(d.insomnia));

    // ---- layout: names | heatmap | bars ----
    const { g, innerW, innerH } = Dash.svg(chart,
      "Heatmap of medicines by receptor, shaded by binding strength, with a bar for the share of patients who felt sleepy",
      { top: detail ? 46 : 40, right: 34, bottom: 22, left: detail ? 104 : 94 });
    const heatW = Math.min(innerW * 0.6, SPOTS.length * (detail ? 92 : 56));
    const barX0 = heatW + 14, barW = innerW - barX0;
    const xCol = d3.scaleBand().range([0, heatW]).paddingInner(0.06);
    const yRow = d3.scaleBand().range([0, innerH]).paddingInner(0.12);
    const yMax = Math.ceil(d3.max(meds, (d) => Math.max(d.sedation || 0, d.insomnia || 0)) / 10) * 10;
    const xBar = d3.scaleLinear().domain([0, yMax]).range([0, barW]);

    // Column headers: spot name + link value + a small bar for the link.
    const heads = g.append("g").selectAll("g").data(SPOTS, (s) => s.key).join("g");
    heads.append("text").attr("class", "panel-title").attr("text-anchor", "middle").attr("y", -26)
      .style("fill", (s) => (s.key === "h1" || s.key === "sert" ? s.color : COLORS.ink))
      .text((s) => (s.key === "h1" || s.key === "sert" ? s.name : s.sci));
    heads.append("text").attr("class", "panel-sub link-val").attr("text-anchor", "middle").attr("y", -13);
    g.append("text").attr("class", "panel-title").attr("x", -6).attr("y", -26).attr("text-anchor", "end").text("Receptor");
    g.append("text").attr("class", "panel-sub").attr("x", -6).attr("y", -13).attr("text-anchor", "end").text("link (0–1)");
    heads.append("rect").attr("class", "link-bar").attr("y", -8).attr("height", 3).attr("fill", COLORS.ink);

    // Bar axis
    const barAxis = g.append("g").attr("class", "axis").attr("transform", `translate(${barX0},${innerH})`);
    g.append("g").attr("class", "grid").attr("transform", `translate(${barX0},${innerH})`)
      .call(d3.axisBottom(xBar).ticks(4).tickSize(-innerH).tickFormat(""));
    const barTitle = g.append("text").attr("class", "panel-title").attr("x", barX0).attr("y", -26);
    g.append("text").attr("class", "panel-sub").attr("x", barX0).attr("y", -13).text("% of patients (bar length)");
    g.append("text").attr("class", "panel-sub").attr("x", 0).attr("y", innerH + 16)
      .text("Darker cell = binds more tightly");

    // One row group per medicine (keyed), so rows slide when the order changes.
    const rowG = g.append("g").selectAll("g.hm-row").data(meds, (d) => d.drug).join("g").attr("class", "hm-row");
    const name = rowG.append("text").attr("class", "dot-label linked-label").attr("x", -6).attr("text-anchor", "end")
      .attr("dy", "0.35em").text((d) => d.drug);
    const cells = rowG.selectAll("rect.cell").data((d) => SPOTS.map((s) => ({ drug: d.drug, d, s, v: d[s.key] })))
      .join("rect").attr("class", "cell").attr("rx", 2)
      .attr("fill", (c) => (Number.isFinite(c.v) ? c.s.shade(c.v) : "#fff"))
      .attr("stroke", (c) => (Number.isFinite(c.v) ? "none" : "#e4e6ea"));
    const bars = rowG.append("rect").attr("class", "bar").attr("x", barX0).attr("rx", 2).attr("fill", Dash.groupColor);
    const vals = rowG.append("text").attr("class", "panel-sub").attr("dy", "0.35em");
    Dash.link(cells); Dash.link(bars);

    // Hover anywhere on a row (transparent strip on top).
    const hits = rowG.append("rect").attr("class", "hover-surface").attr("x", -92).attr("width", innerW + 110);
    const tipHtml = (d) => {
      const o = METRICS[outcome];
      const grips = SPOTS.filter((s) => Number.isFinite(d[s.key])).map((s) => `${s.sci} ${fmt.pKi(d[s.key])}`).join(" · ");
      return `<strong>${d.drug}</strong><br>
        ${Math.round(d[outcome])}% of patients ${o.label} <span class="sci">(from ${d[o.n]} reports)</span><br>
        <span class="sci">Binding (pKi): ${grips}</span>`;
    };
    Dash.hoverPin(hits, tipHtml);

    let outcome = metric;
    function update(m, animate) {
      outcome = m;
      const t = (sel) => (animate ? sel.transition().duration(750) : sel.interrupt());

      // Columns: strongest link first. Rows: highest % first; medicines without this rate drop out.
      const links = new Map(SPOTS.map((s) => [s.key, rho(s, m)]));
      xCol.domain(SPOTS.slice().sort((a, b) => links.get(b.key).rho - links.get(a.key).rho).map((s) => s.key));
      const shown = meds.filter((d) => Number.isFinite(d[m])).sort((a, b) => b[m] - a[m]);
      yRow.domain(shown.map((d) => d.drug));
      const on = (d) => yRow.domain().includes(d.drug);
      const ry = (d) => (on(d) ? yRow(d.drug) : innerH);

      t(heads).attr("transform", (s) => `translate(${xCol(s.key) + xCol.bandwidth() / 2},0)`);
      heads.select(".link-val").text((s) => fmt.rho(links.get(s.key).rho));
      t(heads.select(".link-bar")).attr("x", (s) => -Math.max(0, links.get(s.key).rho) * xCol.bandwidth() / 2)
        .attr("width", (s) => Math.max(0, links.get(s.key).rho) * xCol.bandwidth());

      rowG.attr("display", (d) => (on(d) ? null : "none"));
      t(rowG).attr("transform", (d) => `translate(0,${ry(d)})`);
      const h = yRow.bandwidth();
      name.attr("y", h / 2).style("font-size", Math.min(11, h + 1) + "px");
      t(cells).attr("x", (c) => xCol(c.s.key)).attr("width", xCol.bandwidth()).attr("height", h);
      t(bars).attr("height", h).attr("width", (d) => (on(d) ? xBar(d[m]) : 0));
      vals.attr("y", h / 2).style("font-size", Math.min(10.5, h) + "px");
      t(vals).attr("x", (d) => barX0 + (on(d) ? xBar(d[m]) : 0) + 4).text((d) => (on(d) ? Math.round(d[m]) + "%" : ""));
      hits.attr("y", -yRow.step() * 0.06).attr("height", yRow.step());

      barTitle.text(m === "sedation" ? "Felt sleepy" : "Trouble sleeping");
      barAxis.call(d3.axisBottom(xBar).ticks(4).tickSizeOuter(0).tickFormat((v) => v + "%"));
    }
    update(outcome, false);

    // ---- takeaways: all numbers computed ----
    const sed = SPOTS.map((s) => ({ ...s, ...rho(s, "sedation") })).sort((a, b) => b.rho - a.rho);
    const ins = SPOTS.map((s) => ({ ...s, ...rho(s, "insomnia") })).sort((a, b) => b.rho - a.rho);
    const label = (s) => (s.key === "h1" || s.key === "sert" ? `<b>${s.sci}</b>` : `another receptor, <b>${s.sci}</b>`);
    // Compare links as shown (2 decimals), so a 0.414 vs 0.412 tie is not called "stronger".
    const r2 = (v) => Math.round(v * 100);
    const and = (xs) => (xs.length < 2 ? xs.join("") : xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1]);
    const brake = sed.find((s) => s.key === "h1");
    const tied = sed.filter((s) => s.key !== "h1" && r2(s.rho) === r2(brake.rho));
    const gasIns = ins.find((s) => s.key === "sert");
    const strongerThanBrake = sed.filter((s) => r2(s.rho) > r2(brake.rho));
    const brakeRank = strongerThanBrake.length + 1;
    const ordinal = ["first", "second", "third", "fourth", "fifth", "sixth"][brakeRank - 1];
    const minN = d3.min(SPOTS, (s) => rho(s, "sedation").n), maxN = d3.max(SPOTS, (s) => rho(s, "sedation").n);
    const atFloor = all.filter((d) => SPOTS.some((s) => d[s.key] === 5)).length;

    return {
      update,
      takeaways: [
        { type: "holds", stat: `link strength ${fmt.rho(brake.rho)} on a −1 to +1 scale`,
          text: `H1 goes with sleepiness, but it ranks only ${ordinal} of six receptors${tied.length ? " (tied with " + tied.map((s) => s.sci).join(", ") + ")" : ""}.`,
          points: ["Medicines that bind H1 more tightly tend to make more people sleepy."] },
        { type: "exception",
          text: `${and(strongerThanBrake.map((s) => s.sci))} ${strongerThanBrake.length === 1 ? "goes" : "go"} with sleepiness more closely than H1.`,
          points: strongerThanBrake.map((s) => `${label(s)}: link strength <b>${fmt.rho(s.rho)}</b>.`)
            .concat(["Many medicines bind several of these receptors at once, so we can't yet tell which one does the work."]) },
        { type: "fails", stat: `link strength ${fmt.rho(gasIns.rho)}`,
          text: "Binding SERT doesn't go with more trouble sleeping.",
          points: [`No receptor links strongly to trouble sleeping. The closest is ${label(ins[0])} (link strength ${fmt.rho(ins[0].rho)}).`] },
        { type: "caveat",
          text: "This is a first look, not proof.",
          points: [`Each receptor has data for only <b>${minN}–${maxN}</b> medicines.`,
            `For <b>${atFloor}</b> medicines, at least one binding value is just the lowest the lab could measure.`,
            "View 2 checks whether the H1-vs-SERT pattern could be luck."] },
      ],
    };
  },
});
