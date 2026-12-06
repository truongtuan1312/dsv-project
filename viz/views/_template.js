// TEMPLATE for a dashboard view: a complete, working scatterplot.
// This file is NOT loaded by index.html. Copy everything inside Dash.register({...})
// into your own views/<id>.js, then change the fields marked ✏️.
// Rules are in viz/STYLEGUIDE.md. Do not edit shared/ without telling the team.

Dash.register({
  id: "example",                 // ✏️ must match the file name; also the panel's place on the grid
  order: 99,                     // ✏️ 1 = development, 2 = confirmation, 3 = communication
  kind: "Plain name?",           // ✏️ short human name: shown in the top tabs and the takeaway tabs
  stage: "Example",              // ✏️ Development | Confirmation | Communication: shown in the panel kicker
  owner: "Your Name (Student ID)",
  title: (o) => `H1 binding vs. % of patients who ${o.label}`,   // ✏️ WHAT is plotted (x vs. y), not the finding
  question: "Do medicines that bind H1 more tightly leave more people sleepy?",  // ✏️ one sentence
  howToRead: [                   // ✏️ 2–4 lines, shown under "How to read": [bold label, plain explanation]
    ["Each dot", "one medicine"],
    ["Across", "how tightly it binds H1 (pKi)"],
    ["Up", "out of 100 patients, how many felt sleepy"],
  ],
  source: "Binding: PDSP K<sub>i</sub>. Side effects: SIDER 4.1.",

  // ctx = { chart, data, metric }. chart = the panel's d3 selection; data = every drug, cleaned;
  // metric = "sedation" | "insomnia" (the Show switch at the top of the page).
  render({ chart, data: all, metric }) {
    const { fmt, METRICS } = Dash;

    // 1. Pick the fields you need: this also logs how many drugs were dropped.
    const data = Dash.complete(all, ["h1", "sedation", "insomnia"], "example");

    // 2. The SVG fills the panel. Pass your own margins if you need more room for labels.
    const { g, innerW, innerH } = Dash.svg(chart, "Each medicine: how tightly it binds H1, and how many patients felt sleepy");

    // 3. Scales and axes: sizes come from innerW / innerH, never fixed pixels. Rates start at 0.
    const x = d3.scaleLinear().domain(d3.extent(data, (d) => d.h1)).nice().range([0, innerW]);
    const y = d3.scaleLinear().domain([0, d3.max(data, (d) => Math.max(d.sedation, d.insomnia))]).nice().range([innerH, 0]);
    g.append("g").attr("class", "grid").call(d3.axisLeft(y).ticks(5).tickSize(-innerW).tickFormat(""));
    g.append("g").attr("class", "axis").attr("transform", `translate(0,${innerH})`).call(d3.axisBottom(x));
    g.append("g").attr("class", "axis").call(d3.axisLeft(y).ticks(5).tickFormat((d) => d + "%"));
    g.append("text").attr("class", "axis-label").attr("x", innerW).attr("y", innerH + 28)
      .attr("text-anchor", "end").text("binds H1 more tightly →");
    const yLabel = g.append("text").attr("class", "axis-label").attr("x", -40).attr("y", -12);

    // 4. Marks: colour = whether the medicine binds H1 or SERT more (Dash.groupColor). Never the outcome.
    const dots = g.selectAll("circle").data(data, (d) => d.drug).join("circle")
      .attr("class", "dot").attr("r", 6).attr("cx", (d) => x(d.h1)).attr("fill", Dash.groupColor);

    // 5. Shared interaction: hover = tooltip + the same medicine lights up in EVERY view,
    //    click = keep it highlighted, Esc = clear. (Tiny dots: use Dash.hoverNearest instead.)
    Dash.hoverPin(dots, (d) =>
      `<strong>${d.drug}</strong><br>${Math.round(d[metric])}% of patients ${METRICS[metric].label} <span class="sci">(from ${d[METRICS[metric].n]} reports)</span><br><span class="sci">H1 pKi ${fmt.pKi(d.h1)}</span>`);

    // 6. update(): called when the Show switch changes. Move marks with a keyed transition.
    function update(m, animate) {
      metric = m;
      yLabel.text(`↑ % of patients who ${METRICS[m].label}`);
      dots.transition().duration(animate ? 750 : 0).attr("cy", (d) => y(d[m]));
    }
    update(metric, false);

    // 7. Takeaways: 3–5 items, shown in the right-hand column. Each = a short headline (one idea)
    //    + bullets (one fact each). type: "holds" | "fails" | "exception" | "caveat".
    //    Bold key numbers with <b>; whole % ("31%"). Numbers are COMPUTED, never typed in.
    const rho = Dash.spearman(data.map((d) => d.h1), data.map((d) => d.sedation));
    return {
      update,
      takeaways: [
        { type: "holds", stat: `link strength ${fmt.rho(rho)} on a −1 to +1 scale`,
          text: "The more tightly a medicine binds H1, the more people feel sleepy.",
          points: [`This shows up across <b>${data.length}</b> medicines.`] },
        { type: "caveat", text: "This is a pattern, not proof.",
          points: ["We only had a small number of medicines."] },
      ],
    };
  },
});
