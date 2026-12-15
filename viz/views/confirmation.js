// View 2: Confirmation (testing the hypothesis). Left: brake-vs-gas balance vs. a sleep outcome, with a
// trend line. Right: a shuffle test: how strong a link appears when the outcomes are shuffled at random.
// Rules: viz/STYLEGUIDE.md. Notes: viz/NOTES-confirmation.md.
// D3: d3.brush (drag to pick medicines → highlighted in all views), d3.bin histogram, seeded permutation test.

Dash.register({
  id: "confirmation",
  order: 2,
  kind: "Could it be chance?",
  stage: "Confirmation",
  owner: "TBD",
  title: (o) => `H1 − SERT binding difference vs. % of patients who ${o.label}`,
  question: "If we mixed up the numbers at random, would we see the same pattern?",
  howToRead: [
    ["Left, each dot", "one medicine. Farther right = binds H1 more tightly than SERT. Up = more patients felt sleepy"],
    ["Dashed line", "the overall trend: if it slopes up, binding H1 more goes with more sleepiness"],
    ["Right, grey hill", "how strong the link looks in 5,000 random shuffles of the same data: what luck alone gives"],
    ["Black line", "the real data. The further it sits in the tail of the hill, the less likely it is to be luck"],
    ["Shuffle the data", "mixes up the sleepiness numbers at random and drops each new link into the hill, so you can watch how luck alone behaves"],
    ["Tip", "drag a box over dots on the left to highlight those medicines in every view"],
  ],
  source: "For experts. Balance = median pK<sub>i</sub>(H1) − pK<sub>i</sub>(SERT), PDSP. Rates: SIDER 4.1, MedDRA PT, drug arm only, exact %. " +
    "Link strength = Spearman ρ; trend = least-squares line. Shuffle test = two-sided permutation test, 5,000 permutations, seed 42 " +
    "(share of |ρ<sub>perm</sub>| ≥ |ρ<sub>obs</sub>|). Descriptive, drugs with both affinities and both rates.",

  render({ chart, data: all, metric, detail }) {
    const { COLORS, fmt, METRICS } = Dash;
    // Same drug set as View 3, so the two views agree.
    const data = Dash.complete(all, ["balance", "sedation", "insomnia"], "confirmation");

    // ---- shuffle (permutation) test, seeded so the numbers are the same on every load ----
    const SEED = 42, N_SHUFFLES = 5000;
    function mulberry32(a) {
      return () => {
        a |= 0; a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }
    const tests = {};
    function test(key) {
      if (tests[key]) return tests[key];
      const xs = data.map((d) => d.balance), ys = data.map((d) => d[key]);
      const obs = Dash.spearman(xs, ys);
      const rnd = mulberry32(SEED), perm = [];
      for (let k = 0; k < N_SHUFFLES; k++) {
        const z = ys.slice();
        for (let i = z.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [z[i], z[j]] = [z[j], z[i]]; }
        perm.push(Dash.spearman(xs, z));
      }
      const p = perm.filter((r) => Math.abs(r) >= Math.abs(obs) - 1e-12).length / N_SHUFFLES;
      const mx = d3.mean(xs), my = d3.mean(ys);
      const slope = d3.sum(xs, (v, i) => (v - mx) * (ys[i] - my)) / d3.sum(xs, (v) => (v - mx) ** 2);
      const fit = (v) => my + slope * (v - mx);
      return (tests[key] = { obs, perm, p, fit });
    }
    const inN = (p) => Math.max(1, Math.round(p * 100)); // "in about N of 100 shuffles"
    const verdict = (p) => (p <= 0.01 ? "very unlikely to be luck" : p <= 0.1 ? "hard to explain by luck alone" : "could easily be luck");

    // ---- layout: scatter on the left, shuffle histogram on the right ----
    const { g, innerW, innerH } = Dash.svg(chart,
      "Left: each medicine's H1-versus-SERT binding balance and how many patients felt sleepy. Right: link strengths from random shuffles compared with the real one",
      { top: 46, right: 14, bottom: 42, left: 40 });
    const sw = innerW * 0.6, gap = 34, hw = innerW - sw - gap, hx = sw + gap;
    const R = 5.5;

    const lim = Math.ceil(d3.max(data, (d) => Math.abs(d.balance)));
    const x = d3.scaleLinear().domain([-lim, lim]).range([0, sw]);
    const yMax = Math.ceil(d3.max(data, (d) => Math.max(d.sedation, d.insomnia)) / 10) * 10;
    const y = d3.scaleLinear().domain([0, yMax]).range([innerH, 0]);

    const scatterTitle = g.append("text").attr("class", "panel-title").attr("y", -30).text("Real data");
    const yLabel = g.append("text").attr("class", "axis-label axis-dir").attr("y", -10);
    g.append("g").attr("class", "grid").call(d3.axisLeft(y).ticks(5).tickSize(-sw).tickFormat(""));
    g.append("g").attr("class", "axis").attr("transform", `translate(0,${innerH})`)
      .call(d3.axisBottom(x).ticks(5).tickSizeOuter(0).tickFormat((d) => (d > 0 ? "+" + d : d === 0 ? "0" : "−" + -d)));
    g.append("g").attr("class", "axis").call(d3.axisLeft(y).ticks(5).tickSizeOuter(0).tickFormat((d) => d + "%"));
    g.append("line").attr("class", "zero-line").attr("x1", x(0)).attr("x2", x(0)).attr("y1", 0).attr("y2", innerH);
    g.append("text").attr("class", "axis-label axis-dir").attr("y", innerH + 34).style("fill", COLORS.gas).text("← binds SERT more");
    g.append("text").attr("class", "axis-label axis-dir").attr("x", sw).attr("y", innerH + 34).style("fill", COLORS.brake)
      .attr("text-anchor", "end").text("binds H1 more →");

    // Brush first, so the dots stay on top and can still be pointed at.
    const brush = d3.brush().extent([[0, 0], [sw, innerH]])
      // [DRAG] mouse released after drawing a box -> Dash.select() on the dots inside
      // [CLICK] on empty chart area (no box) -> Dash.clearSelection()
      .on("end", ({ selection, sourceEvent }) => {
        if (!sourceEvent) return;                    // moved by code (e.g. "Clear"): ignore
        if (!selection) { Dash.clearSelection(); return; }
        const [[x0, y0], [x1, y1]] = selection;
        const picked = data.filter((d) => {
          const cx = x(d.balance), cy = y(d[outcome]);
          return cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1;
        });
        Dash.select(picked.map((d) => d.drug));
      });
    const brushG = g.append("g").attr("class", "brush").call(brush);
    // [AUTO] runs when clearSelection() is called -> removes the drawn box
    Dash.on("clear", () => brushG.call(brush.move, null));

    const trend = g.append("line").attr("class", "trend-line");
    const trendLabel = g.append("text").attr("class", "panel-sub").attr("text-anchor", "end");
    const annots = g.append("g").attr("class", "annot");

    const dots = g.append("g").selectAll("circle").data(data, (d) => d.drug).join("circle")
      .attr("class", "dot").attr("r", R).attr("cx", (d) => x(d.balance)).attr("cy", innerH)
      .attr("fill", Dash.groupColor);   // colour = which pedal (shared key), never the outcome

    // Histogram panel
    const hxScale = d3.scaleLinear().domain([-1, 1]).range([hx, hx + hw]);
    const hist = g.append("g");
    g.append("text").attr("class", "panel-title").attr("x", hx).attr("y", -30).text("If it were just luck");
    g.append("text").attr("class", "panel-sub").attr("x", hx).attr("y", -10).text("link in 5,000 random shuffles");
    g.append("g").attr("class", "axis").attr("transform", `translate(0,${innerH})`)
      .call(d3.axisBottom(hxScale).ticks(4).tickSizeOuter(0).tickFormat((d) => (d > 0 ? "+" : "") + d));
    g.append("text").attr("class", "axis-label axis-dir").attr("x", hx + hw).attr("y", innerH + 34)
      .attr("text-anchor", "end").text("link strength →");
    const obsLine = g.append("line").attr("stroke", COLORS.ink).attr("stroke-width", 2);
    const obsLabel = g.append("text").attr("class", "panel-sub");
    const pLabel = g.append("text").attr("class", "panel-title").attr("x", hx).attr("y", 14);
    const pSub = g.append("text").attr("class", "panel-sub").attr("x", hx).attr("y", 32);

    let outcome = metric;
    function update(m, animate) {
      outcome = m;
      const o = METRICS[m], t = test(m), ms = animate ? 750 : 0;
      // No animation (first draw, resize): set attributes at once instead of via a transition.
      const tr = (sel) => (animate ? sel.transition().duration(ms) : sel.interrupt());
      yLabel.text(`↑ % of patients who ${o.label}`);

      (animate ? dots.transition().duration(ms).delay((d, i) => i * 15) : dots.interrupt()).attr("cy", (d) => y(d[m]));

      const clampY = (v) => y(Math.max(0, Math.min(yMax, v)));
      tr(trend)
        .attr("x1", x(-lim)).attr("x2", x(lim)).attr("y1", clampY(t.fit(-lim))).attr("y2", clampY(t.fit(lim)));
      tr(trendLabel).attr("x", sw).attr("y", clampY(t.fit(lim)) - 7);
      trendLabel.text(`trend · link ${fmt.rho(t.obs)}`);

      // Label the two medicines farthest from the trend line (computed, not chosen by hand).
      const far = !detail ? [] : data.slice().sort((a, b) => Math.abs(b[m] - t.fit(b.balance)) - Math.abs(a[m] - t.fit(a.balance))).slice(0, 2);
      annots.selectAll("text").data(far, (d) => d.drug).join("text")
        .attr("x", (d) => x(d.balance) + (d.balance > 0 ? -9 : 9))
        .attr("text-anchor", (d) => (d.balance > 0 ? "end" : "start"))
        .attr("y", (d) => y(d[m])).attr("dy", "0.35em")
        .text((d) => `${d.drug}: far ${d[m] > t.fit(d.balance) ? "above" : "below"} the trend`);

      // Histogram: shuffles at least as strong as the real link are darker.
      const bins = d3.bin().domain([-1, 1]).thresholds(d3.range(-1, 1.0001, 0.05))(t.perm);
      const hy = d3.scaleLinear().domain([0, d3.max(bins, (b) => b.length)]).range([innerH, 44]);
      hist.selectAll("rect").data(bins).join("rect")
        .attr("x", (b) => hxScale(b.x0) + 0.5).attr("width", (b) => Math.max(0, hxScale(b.x1) - hxScale(b.x0) - 1))
        .attr("fill", COLORS.neutral)
        .attr("fill-opacity", (b) => (Math.abs((b.x0 + b.x1) / 2) >= Math.abs(t.obs) ? 1 : 0.35))
        .call((sel) => tr(sel)
        .attr("y", (b) => hy(b.length)).attr("height", (b) => innerH - hy(b.length)));
      const right = t.obs > 0.4;
      tr(obsLine).attr("x1", hxScale(t.obs)).attr("x2", hxScale(t.obs)).attr("y1", 36).attr("y2", innerH);
      tr(obsLabel).attr("x", hxScale(t.obs) + (right ? -4 : 4)).attr("y", 44)
        .attr("text-anchor", right ? "end" : "start");
      obsLabel.text("real data");
      pLabel.text(`${inN(t.p)} in 100 shuffles match it`);
      pSub.text(detail ? verdict(t.p) : "");
    }

    // ---- animated shuffle: shows how the "could it be chance?" test works ----
    // The first DEMO_N shuffles are replayed with the same seed as the test, so each link shown
    // here is one of the 5,000 in the histogram. Dots jump to the shuffled heights, the trend line
    // follows, and each shuffled link drops into the histogram. Then the full 5,000 fill in.
    const DEMO_N = 15, STEP = 700;
    const btn = g.append("g").attr("class", "svg-btn").attr("transform", `translate(${sw},-46)`)
      .attr("role", "button").attr("tabindex", 0);
    btn.append("rect").attr("x", -128).attr("width", 128).attr("height", 24).attr("rx", 12);
    const btnText = btn.append("text").attr("x", -64).attr("y", 16).attr("text-anchor", "middle");
    let demo = null;
    const setBtn = () => btnText.text(demo ? "■ Stop" : "▶ Shuffle the data");
    setBtn();

    function shuffledSets(key) {
      const ys = data.map((d) => d[key]), rnd = mulberry32(SEED), out = [];
      for (let k = 0; k < DEMO_N; k++) {
        const z = ys.slice();
        for (let i = z.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [z[i], z[j]] = [z[j], z[i]]; }
        out.push(z);
      }
      return out;
    }
    function stopDemo(restore) {
      if (!demo) return;
      demo.timer.stop(); demo = null; setBtn();
      dots.style("pointer-events", null); annots.style("display", null); scatterTitle.text("Real data");
      hist.selectAll(".drop").remove();
      if (restore) update(outcome, true);
    }
    function startDemo() {
      const t = test(outcome), sets = shuffledSets(outcome), xs = data.map((d) => d.balance);
      const bins = hist.selectAll("rect").data(), counts = bins.map(() => 0);
      const hyDemo = d3.scaleLinear().domain([0, 4]).range([innerH, 44]);
      const clampY = (v) => y(Math.max(0, Math.min(yMax, v)));
      demo = { k: 0 }; setBtn();
      dots.style("pointer-events", "none"); annots.style("display", "none"); scatterTitle.text("Shuffled data");
      hist.selectAll("rect").interrupt().transition().duration(400).attr("y", innerH).attr("height", 0);
      pLabel.text("Shuffling the sleepiness numbers…"); pSub.text("");

      const step = () => {
        if (!demo || !g.node().isConnected) return;
        if (demo.k >= DEMO_N) {            // fast-forward: the other 4,985 shuffles
          pLabel.text(`…and ${(N_SHUFFLES - DEMO_N).toLocaleString("en")} more shuffles`);
          demo.timer = d3.timeout(() => stopDemo(true), 900);
          return;
        }
        const z = sets[demo.k], r = t.perm[demo.k];
        const mx = d3.mean(xs), my = d3.mean(z);
        const slope = d3.sum(xs, (v, i) => (v - mx) * (z[i] - my)) / d3.sum(xs, (v) => (v - mx) ** 2);
        const fit = (v) => my + slope * (v - mx);
        dots.transition().duration(STEP * 0.6).attr("cy", (d, i) => y(z[i]));
        trend.transition().duration(STEP * 0.6).attr("y1", clampY(fit(-lim))).attr("y2", clampY(fit(lim)));
        trendLabel.transition().duration(STEP * 0.6).attr("y", clampY(fit(lim)) - 7);
        trendLabel.text(`shuffle · link ${fmt.rho(r)}`);

        // The new link drops into its bin.
        const bi = Math.max(0, bins.findIndex((b, i) => r >= b.x0 && (r < b.x1 || i === bins.length - 1)));
        counts[bi] += 1;
        const strong = Math.abs(r) >= Math.abs(t.obs) - 1e-12;
        hist.append("circle").attr("class", "drop").attr("r", 4).attr("fill", strong ? COLORS.ink : COLORS.neutral)
          .attr("cx", hxScale(r)).attr("cy", 40)
          .transition().delay(STEP * 0.4).duration(STEP * 0.5).ease(d3.easeQuadIn)
          .attr("cy", hyDemo(counts[bi])).remove()
          .on("end", () => {
            hist.selectAll("rect").filter((b, i) => i === bi)
              .attr("y", hyDemo(counts[bi])).attr("height", innerH - hyDemo(counts[bi]));
          });
        demo.k += 1;
        pLabel.text(`Shuffle ${demo.k} of ${N_SHUFFLES.toLocaleString("en")}: link ${fmt.rho(r)}`);
        pSub.text(strong ? "as strong as the real data" : "weaker than the real data");
        demo.timer = d3.timeout(step, STEP);
      };
      demo.timer = d3.timeout(step, 450);
    }
    // [CLICK] "Shuffle the data" button -> startDemo(), or stopDemo() if it is running
    btn.on("click", (e) => { e.stopPropagation(); demo ? stopDemo(true) : startDemo(); })
      // [KEY] Enter / Space on that button -> same as clicking it
      .on("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); demo ? stopDemo(true) : startDemo(); } });
    // [AUTO] runs when the Show switch changes (setMetric) -> stopDemo() + remove the box
    Dash.on("metric", () => { stopDemo(false); brushG.call(brush.move, null); });   // dots move: stop the demo, drop the brush box

    // [HOVER] / [CLICK] on a dot: handled by hoverPin() in shared/dashboard.js
    Dash.hoverPin(dots, (d) => {
      const diff = Math.round(d[outcome] - test(outcome).fit(d.balance));
      return Dash.medTip(d, [["H1 − SERT", fmt.signed(d.balance)],
        ["vs. trend", `${diff >= 0 ? "+" : "−"}${Math.abs(diff)} in 100`]]);
    });
    update(outcome, false);

    // ---- takeaways: every number computed; wording follows the result ----
    const sed = test("sedation"), ins = test("insomnia");
    const farSed = data.slice().sort((a, b) => Math.abs(b.sedation - sed.fit(b.balance)) - Math.abs(a.sedation - sed.fit(a.balance))).slice(0, 2);
    const fewReports = data.filter((d) => Math.min(d.sedN, d.insN) < 3).length;
    const topBrake = data.slice().sort((a, b) => b.balance - a.balance).slice(0, 3);
    const topGas = data.slice().sort((a, b) => a.balance - b.balance).slice(0, 3);
    const avgSedTop = Math.round(d3.mean(topBrake, (d) => d.sedation));
    const avgSedBot = Math.round(d3.mean(topGas, (d) => d.sedation));
    const strength = sed.p <= 0.01 ? "That's a strong result." : sed.p <= 0.1
      ? "That's right around the usual cut-off (5 in 100), so it's a good sign, not a sure thing."
      : "That's above the usual cut-off (5 in 100).";
    const and = (xs) => (xs.length < 2 ? xs.join("") : xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1]);
    return {
      update,
      takeaways: [
        { type: sed.p <= 0.1 ? "holds" : "fails",
          stat: `link strength ${fmt.rho(sed.obs)} on a −1 to +1 scale · p ≈ ${fmt.rho(sed.p)}`,
          text: sed.p <= 0.1
            ? "The more a medicine leans to H1, the sleepier people get, and chance alone rarely does that."
            : "People seem sleepier on medicines that lean to H1, but chance could explain it.",
          points: [
            `On the 3 medicines leaning most to H1, <b>${avgSedTop}%</b> of patients felt sleepy on average. On the 3 leaning most to SERT, <b>${avgSedBot}%</b>.`,
            `We shuffled the sleepiness numbers 5,000 times. Only about <b>${inN(sed.p)} in 100</b> shuffles gave a link this strong.`,
            strength] },
        { type: ins.p <= 0.1 ? "holds" : "fails",
          stat: `link strength ${fmt.rho(ins.obs)} · p ≈ ${fmt.rho(ins.p)}`,
          text: ins.p <= 0.1 ? "Medicines that lean to SERT do seem to cause more trouble sleeping." : "Leaning to SERT doesn't seem to cause trouble sleeping.",
          points: [
            `Shuffled numbers gave a link this strong about <b>${inN(ins.p)} times in 100</b>, so chance explains it easily.`,
            "So the idea only works one way: H1 → sleepy, but not SERT → awake."] },
        { type: "exception",
          text: `${and(farSed.map((d) => d.drug))} ${farSed.length === 1 ? "doesn't" : "don't"} fit the trend.`,
          points: farSed.map((d) => {
            const diff = Math.round(d.sedation - sed.fit(d.balance));
            return `<b>${d.drug}</b>: ${Math.round(d.sedation)}% felt sleepy, about ${Math.abs(diff)} ${diff > 0 ? "more" : "fewer"} in 100 than the trend line expects.`;
          }) },
        { type: "caveat",
          text: "We don't have much data.",
          points: [`Only <b>${data.length}</b> medicines had all the numbers we needed.`,
            `<b>${fewReports}</b> of them are based on just one or two patient reports.`,
            "The shuffle test only checks for chance. It can't show that blocking H1 <em>causes</em> sleepiness.",
            `With so few medicines, a weaker real link could easily go unnoticed.`] },
      ],
    };
  },
});
