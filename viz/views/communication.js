// View 3: Communication. Owner: Nguyen Thi Khanh Linh.
// Grouped dot plot: medicines grouped by which pedal they press harder (brake / balanced / gas),
// each medicine a dot on "% of patients who felt sleepy", with the typical (median) medicine per group.
// Why this form: the message is "brake-heavy medicines sit further right, but the groups overlap".
// Position on one common axis shows that in a single glance; colour only marks the group.
// D3: scaleBand rows, dodge layout, collision-aware labels (getBBox), keyed transitions, linked highlight.

Dash.register({
  id: "communication",
  order: 3,
  kind: "Who gets sleepy?",
  stage: "Communication",
  owner: "Nguyen Thi Khanh Linh (ITDSIU25019)",
  title: (o) => `% of patients who ${o.label}, by whether the medicine binds H1 or SERT more`,
  question: "Do medicines that bind H1 more than SERT leave more people feeling sleepy?",
  howToRead: [
    ["Each dot", "one medicine"],
    ["Rows", "medicines grouped by which receptor they bind more tightly, H1 or SERT"],
    ["Across", "% of patients who felt sleepy (or had trouble sleeping: use the Show switch at the top)"],
    ["Black line", "the typical medicine in that group (groups of 3 or more)"],
    ["Tip", "click a group name (e.g. Mostly H1) to highlight those medicines in every view"],
  ],
  source: "For experts. Binding: PDSP K<sub>i</sub>, median pK<sub>i</sub> per drug–receptor; groups from pK<sub>i</sub>(H1) − pK<sub>i</sub>(SERT): above +0.5 = mostly H1, below −0.5 = mostly SERT, otherwise about equal. Side effects: SIDER 4.1, MedDRA preferred terms, drug arm only, exact % reports (median across sources, highest matching term). Typical = median. Only drugs with H1 and SERT affinity and both rates are shown.",

  render({ chart, data: all, metric, detail }) {
    const { COLORS, fmt } = Dash;
    const data = Dash.complete(all, ["balance", "sedation", "insomnia"], "communication");

    // ---- groups: which pedal the medicine presses harder ----
    const GROUPS = [
      { key: "brake", label: "Binds H1 more tightly than SERT", color: COLORS.brake },
      { key: "balanced", label: "Binds H1 and SERT about equally", color: COLORS.neutral },
      { key: "gas", label: "Binds SERT more tightly than H1", color: COLORS.gas },
    ];
    data.forEach((d) => { d.group = Dash.groupOf(d); });   // shared rule: balance above +0.5 / below −0.5
    const byGroup = (k) => data.filter((d) => d.group === k);

    // Medicine type, used for the caveat that type and pedal go together.
    const TYPE = {
      Olanzapine: "antipsychotic", Quetiapine: "antipsychotic", Clozapine: "antipsychotic",
      Risperidone: "antipsychotic", Aripiprazole: "antipsychotic", Haloperidol: "antipsychotic",
      Ziprasidone: "antipsychotic",
    };
    const typeOf = (d) => TYPE[d.drug] || "antidepressant";

    const NOTES = {
      Trazodone: ["sleepy for a different reason", "Makes people sleepy even though it binds H1 and SERT about equally: it blocks other calming receptors too."],
      Clomipramine: ["binds both H1 and SERT tightly", "The sleepiest medicine here: it binds H1 tightly as well as SERT."],
      Bupropion: ["keeps you awake another way", "Keeps people awake through a different brain chemical (dopamine), not through SERT."],
    };

    // ---- layout ----
    const margin = { top: 24, right: 40, bottom: 32, left: 100 };
    const { g, innerW, innerH } = Dash.svg(chart,
      "Medicines grouped by whether they bind H1 or SERT more tightly, placed by the percentage of patients who felt sleepy", margin);
    const yBand = d3.scaleBand().domain(GROUPS.map((d) => d.key)).range([0, innerH]).paddingInner(0.12);
    const maxPct = Math.ceil(d3.max(data, (d) => Math.max(d.sedation, d.insomnia)) / 10) * 10;
    const x = d3.scaleLinear().domain([0, maxPct]).range([0, innerW]);
    const R = 6, STEP = 2 * R + 2;
    // How far a dot may move up/down inside its band before it would leave the band.
    const maxOff = Math.max(0, Math.floor((yBand.bandwidth() / 2 - R) / STEP)) * STEP;
    const OFFSETS = [0].concat(d3.range(STEP, maxOff + 1, STEP).flatMap((o) => [-o, o]));

    // Bands and group labels
    const bands = g.append("g").selectAll("g").data(GROUPS).join("g")
      .attr("transform", (d) => `translate(0,${yBand(d.key)})`);
    bands.append("rect").attr("class", "band").attr("x", 0).attr("width", innerW).attr("height", yBand.bandwidth()).attr("rx", 6);
    const SHORT = { brake: "Mostly H1", balanced: "About equal", gas: "Mostly SERT" };
    // Group names are buttons: click to highlight that whole group in every view.
    bands.append("text").attr("class", "row-label clickable-label").attr("x", -12).attr("y", yBand.bandwidth() / 2 - 6)
      .attr("text-anchor", "end").style("fill", (d) => d.color)
      .text((d) => SHORT[d.key])
      .on("click", (e, gr) => { e.stopPropagation(); Dash.select(byGroup(gr.key).map((d) => d.drug)); })
      .append("title").text("Click to highlight these medicines in every view");
    bands.append("text").attr("class", "panel-sub").attr("x", -12).attr("y", yBand.bandwidth() / 2 + 10)
      .attr("text-anchor", "end").text((d) => `${byGroup(d.key).length} medicines`);

    g.append("text").attr("class", "panel-title").attr("x", -12).attr("y", -8).attr("text-anchor", "end").text("Medicine group");

    // Axis + grid
    g.append("g").attr("class", "grid").attr("transform", `translate(0,${innerH})`)
      .call(d3.axisBottom(x).ticks(6).tickSize(-innerH).tickFormat(""));
    g.append("g").attr("class", "axis").attr("transform", `translate(0,${innerH})`)
      .call(d3.axisBottom(x).ticks(6).tickSizeOuter(0).tickFormat((d) => d + "%"));
    const xLabel = g.append("text").attr("class", "axis-label").attr("x", innerW).attr("y", innerH + 28)
      .attr("text-anchor", "end");

    // Layers: typical-medicine line, dots, labels
    const medLayer = g.append("g");
    const dotLayer = g.append("g");
    const labelLayer = g.append("g");

    // Place dots in a band without overlap ("dodge"): try the centre, then step up/down.
    function dodge(rows, xv) {
      const placed = [];
      rows.slice().sort((a, b) => d3.ascending(xv(a), xv(b))).forEach((d) => {
        const cx = x(xv(d));
        d._off = OFFSETS[OFFSETS.length - 1];          // fallback: outermost slot
        for (const off of OFFSETS) {
          if (placed.every((p) => Math.hypot(p.cx - cx, p.off - off) >= STEP)) {
            placed.push({ d, cx, off }); d._off = off; break;
          }
        }
      });
    }

    const dots = dotLayer.selectAll("circle").data(data, (d) => d.drug).join("circle")
      .attr("class", "dot").attr("r", R)
      .attr("fill", (d) => GROUPS.find((gr) => gr.key === d.group).color);

    const median = (k, xv) => d3.median(byGroup(k), xv);

    function update(m, animate) {
      const xv = (d) => d[m];
      GROUPS.forEach((gr) => dodge(byGroup(gr.key), xv));
      const cy = (d) => yBand(d.group) + yBand.bandwidth() / 2 + (d._off || 0);
      const t = animate ? d3.transition().duration(700) : null;
      const apply = (sel) => (t ? sel.transition(t) : sel.interrupt());

      apply(dots).attr("cx", (d) => x(xv(d))).attr("cy", cy);
      xLabel.text(m === "sedation" ? "% of patients who felt sleepy →" : "% of patients who had trouble sleeping →");

      // Typical-medicine line per group
      const meds = medLayer.selectAll("g").data(GROUPS.filter((gr) => byGroup(gr.key).length >= 3), (d) => d.key).join((enter) => {
        const e = enter.append("g");
        e.append("line").attr("class", "median-line");
        e.append("text").attr("class", "panel-sub").attr("text-anchor", "middle");
        return e;
      });
      apply(meds.select("line"))
        .attr("x1", (d) => x(median(d.key, xv))).attr("x2", (d) => x(median(d.key, xv)))
        .attr("y1", (d) => yBand(d.key) + 6).attr("y2", (d) => yBand(d.key) + yBand.bandwidth() - 6);
      apply(meds.select("text"))
        .attr("x", (d) => x(median(d.key, xv))).attr("y", (d) => yBand(d.key) - 3)
        .text((d) => `typical: ${Math.round(median(d.key, xv))}%`);

      // Names: exceptions first, then the others; a name is skipped if it would overlap another one.
      // Overview: names only. Single view: the exceptions also get a short note.
      labelLayer.selectAll("*").remove();
      const order = data.slice().sort((a, b) => (NOTES[b.drug] ? 1 : 0) - (NOTES[a.drug] ? 1 : 0)
        || d3.descending(Math.abs(xv(a) - median(a.group, xv)), Math.abs(xv(b) - median(b.group, xv))));
      const boxes = [];
      const after = () => order.forEach((d) => {
        const ly = cy(d);
        const text = d.drug + (detail && NOTES[d.drug] && m === "sedation" ? ` · ${NOTES[d.drug][0]}` : "");
        const el = labelLayer.append("text").datum(d).attr("y", ly).attr("dy", "0.35em")
          .attr("class", (NOTES[d.drug] ? "annot-label" : "dot-label") + " linked-label").text(text);
        const lines = medLayer.selectAll("line").nodes().map((n) => n.getBBox());
        const fits = (b) => b.x >= -4 && b.x + b.width <= innerW + margin.right - 6
          && !data.some((o) => o !== d && Math.abs(x(xv(o)) - (b.x + b.width / 2)) < b.width / 2 + R
            && Math.abs(cy(o) - ly) < R + b.height / 2)
          && !boxes.concat(lines).some((o) => b.x < o.x + o.width && o.x < b.x + b.width && b.y < o.y + o.height && o.y < b.y + b.height);
        let b = null;
        for (const side of ["right", "left"]) {   // try right of the dot, then left
          el.attr("x", side === "right" ? x(xv(d)) + R + 3 : x(xv(d)) - R - 3)
            .attr("text-anchor", side === "right" ? "start" : "end");
          const bb = el.node().getBBox();
          if (fits(bb)) { b = bb; break; }
        }
        if (b) boxes.push(b); else el.remove();
      });
      const afterAll = () => { after(); Dash.link(labelLayer.selectAll("text")); };
      if (t) t.on("end", afterAll); else afterAll();
    }

    Dash.hoverPin(dots, (d) => `<strong>${d.drug}</strong> <span class="sci">(${typeOf(d)})</span><br>
      ${GROUPS.find((gr) => gr.key === d.group).label}<br>
      ${Math.round(d.sedation)}% of patients felt sleepy <span class="sci">(from ${d.sedN} reports)</span><br>
      ${Math.round(d.insomnia)}% had trouble sleeping <span class="sci">(from ${d.insN} reports)</span>` +
      (NOTES[d.drug] ? `<br><em>${NOTES[d.drug][1]}</em>` : "") +
      `<br><span class="sci">H1 pKi ${fmt.pKi(d.h1)} · SERT pKi ${fmt.pKi(d.sert)}</span>`);

    update(metric, false);

    // ---- takeaways: every number computed ----
    const pct = (v) => Math.round(v) + "%";
    const sed = (d) => d.sedation, ins = (d) => d.insomnia;
    const brake = byGroup("brake"), gas = byGroup("gas");
    const and = (arr) => arr.map((d) => `<b>${d.drug}</b>`).join(arr.length > 2 ? ", " : " and ").replace(/, ([^,]*)$/, " and $1");
    const gasHigh = d3.quantile(gas.map(sed).sort(d3.ascending), 0.75);
    const lowBrake = brake.filter((d) => d.sedation < gasHigh);          // brake-heavy, but not sleepier than many gas-heavy
    const highGas = gas.filter((d) => d.sedation > d3.max(brake, sed) && !NOTES[d.drug]);  // exceptions are listed separately
    const rhoSed = Dash.spearman(data.map((d) => d.balance), data.map(sed));
    const rhoIns = Dash.spearman(data.map((d) => d.balance), data.map(ins));
    const fewReports = data.filter((d) => Math.min(d.sedN, d.insN) < 3).length;
    const nAP = brake.filter((d) => typeOf(d) === "antipsychotic").length;
    const nAD = gas.filter((d) => typeOf(d) === "antidepressant").length;
    return {
      update,
      takeaways: [
        { type: "holds", stat: `link strength ${fmt.rho(rhoSed)} on a −1 to +1 scale`,
          text: 'Medicines that bind H1 more than SERT tend to make people sleepier<span class="soft">, but the two groups overlap.</span>',
          points: [`In a typical mostly-H1 medicine, <b>${pct(d3.median(brake, sed))}</b> of patients felt sleepy.`,
            `In a typical mostly-SERT medicine, only <b>${pct(d3.median(gas, sed))}</b> did.`,
            ...(lowBrake.length ? [`${and(lowBrake)} lean to H1, yet make fewer people sleepy than many mostly-SERT medicines.`] : []),
            ...(highGas.length ? [`${and(highGas)} ${highGas.length > 1 ? "lean" : "leans"} to SERT, yet ${highGas.length > 1 ? "make" : "makes"} more people sleepy than any mostly-H1 medicine.`] : []),
          ] },
        { type: "fails", stat: `link strength ${fmt.rho(rhoIns)}, weak`,
          text: "Binding SERT doesn't reliably cause trouble sleeping.",
          points: [`Trouble sleeping is about as common in both groups (typical <b>${pct(d3.median(brake, ins))}</b> mostly H1 vs <b>${pct(d3.median(gas, ins))}</b> mostly SERT).`] },
        { type: "exception",
          text: "Trazodone, Clomipramine and Bupropion break the pattern.",
          points: [
            "<b>Trazodone</b> makes people sleepy in a different way.",
            "<b>Clomipramine</b> binds H1 tightly as well as SERT.",
            "<b>Bupropion</b> keeps people awake through a different brain chemical.",
          ] },
        { type: "caveat",
          text: "This is a pattern, not proof.",
          points: [
            `<b>${nAP} of ${brake.length}</b> mostly-H1 medicines are antipsychotics, and <b>${nAD} of ${gas.length}</b> mostly-SERT ones are antidepressants. The type of medicine, not H1 itself, may explain part of the difference.`,
            `We had full information for only <b>${data.length}</b> medicines, and ${fewReports} of them rest on just one or two patient reports.`,
          ] },
      ],
    };
  },
});
