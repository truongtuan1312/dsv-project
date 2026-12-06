# Dashboard style guide (read before building your view)

The dashboard shows **three views on ONE screen**, all built from the same data:
1 · Development (top left), 2 · Confirmation (top right), 3 · Communication (bottom, full width).
There is no takeaways column on the page: the findings go in the report and slides.
They share one data load, one colour key, one **Show** switch (felt sleepy / trouble sleeping) and one
**linked highlight**: point at a medicine in any view and it lights up in all three. You only write
**one file: `viz/views/<your-view>.js`**.

**Two modes, same page, same data:** *All views* (the overview, `#overview`) and each view on its own
(`#development`, `#confirmation`, `#communication`, via the tabs or the **Open ⤢** button).
`render()` gets `detail`: `false` in the overview, so keep the chart lean (no long annotations), and
`true` when the view is open on its own, so add your extra labels and notes there. The page itself shows no
takeaways; keep them in `render()` anyway, they are the computed text for the report and slides.

## 1. Run it
```bash
cd dsv-project            # the REPO ROOT, not viz/
python3 -m http.server 8001
```
Then open http://localhost:8001/viz/. If port 8001 is busy, use another number.
If your change doesn't show up, the browser is using an old copy: hard-refresh with **Cmd+Shift+R** (Windows: Ctrl+F5).
Don't double-click `index.html`, because the browser blocks loading the data from `file://`.
If you change the pipeline, rebuild the data with `python3 src/join_data.py`.

## 2. Files
```
viz/
├── index.html            # page shell: header, shared key, nav. Don't edit except to add a <script> line
├── shared/
│   ├── dashboard.css     # ALL colours, fonts, spacing. Don't add CSS in your view
│   └── dashboard.js      # Dash.*: data, colours, layout, svg(), hoverPin(), buttons(), spearman()
├── views/
│   ├── _template.js      # a working scatter: copy from here
│   ├── development.js    # View 1 (placeholder: replace)
│   ├── confirmation.js   # View 2 (placeholder: replace)
│   └── communication.js  # View 3 (done; a full real example)
├── lib/d3.v7.min.js      # offline fallback
├── STYLEGUIDE.md
└── NOTES-communication.md
```
**Only edit your own `views/*.js`.** If you need something in `shared/`, ask in the group chat first,
because a change there affects all three views.

## 3. How to build your view (step by step)
1. Open `views/_template.js` and copy everything inside `Dash.register({ ... })` into your file.
2. Fill in the fields at the top (table below). Keep your `id` and `order`.
3. Write `render()` and remove `status: "todo"`.
4. Return 3–5 **takeaway lines** in plain language (section 7).
5. Check everything in section 8, then open a pull request.

| Field | What to write | Example |
|---|---|---|
| `title` | **What is plotted**, short and specific: the measure across vs. the measure up. No story; the finding goes in the takeaways. May be a function `(o) => …` of the Show switch (`o.label` = "felt sleepy" / "had trouble sleeping"). | ✓ "H1 − SERT binding difference vs. % of patients who felt sleepy"  ✗ "H1 is not the only receptor that goes with feeling sleepy" |
| `question` | One everyday question the reader can answer by looking | "Do medicines that bind H1 more tightly leave more people sleepy?" |
| `howToRead` | 2–4 chips: `["bold label", "plain words"]` | `["Across", "how tightly it binds H1"]` |
| `source` | Datasets and any filtering | "PDSP K<sub>i</sub>, SIDER 4.1" |
| `owner` | Name (student ID) | |

**Every view gets the same panel, built automatically:** number + kicker → title (what is plotted) → question →
"How to read" pop-up (your `howToRead` + `source` + owner) → chart. Don't add your own headings, paragraphs, legends or buttons: the page has one Show switch.

## 4. Colour (the most important rule)
| Colour | Means | Use |
|---|---|---|
| Purple `Dash.COLORS.brake` | **H1**: a medicine that binds H1 more, or H1 binding | only for this |
| Orange `Dash.COLORS.gas` | **SERT**: a medicine that binds SERT more, or SERT binding | only for this |
| Grey `Dash.COLORS.neutral` | everything else (balanced medicines, all medicines, other receptors) | default |

Colour marks **what the medicine does in the brain** (H1 or SERT). It never marks the *outcome*
(feeling sleepy or trouble sleeping): put outcomes on an axis, or switch between them with buttons.
Giving one colour both meanings would quietly assume that H1 *causes* sleepiness, which is
exactly what we are trying to test.

- Never use purple or orange for anything else. A reader learns the key once, in the header.
- No other hues. To separate more groups, use shape, position or small multiples, not new colours.
- Use colour for meaning only, never just for decoration.

## 5. Layout and axes
- Always use `Dash.svg(chart, ariaLabel, margin?)`. The SVG fills your panel and gives you
  `innerW` / `innerH`. **Size everything from those**, never fixed pixels: the panel changes size with the
  window, and the view is re-drawn automatically when it does.
- Every axis gets a plain label that says the direction (`"binds H1 more →"`, `"↑ patients out of 100 who felt sleepy"`). Use classes
  `axis`, `grid` and `axis-label`.
- Rates (%) start at **0**. Binding (pKi) axes may use `.nice()` around the data.
- Use the shared number formats: `Dash.fmt.pKi` (1 decimal), `Dash.fmt.pct`, `Dash.fmt.signed`, `Dash.fmt.rho`.
- Label the 2–3 most important points directly on the chart (class `annot`), not every point.

## 6. Interaction (same in every view)
- `Dash.hoverPin(selection, d => html)`: hover shows the tooltip **and highlights that medicine in every
  view**; click keeps it highlighted (click more to compare several); Esc clears. Build the tooltip with `Dash.medTip(d, [[label, value], …])`: the same short stats card (sleepy %, trouble sleeping %, H1/SERT pKi, group) in every view, plus a few rows of your own.
- Tiny or crowded dots: `Dash.hoverNearest(rect, () => items, d => [x, y], d => html)` picks the nearest dot
  (Delaunay). Marks that should only follow the highlight: `Dash.link(selection)`.
- Each mark's data must be the medicine object from `data` (it has `d.drug`), so the views can find it.
- To highlight several medicines from your view: `Dash.select([names])`; `Dash.on("clear", fn)` tells you
  when the highlight is cleared.
- Tooltip order: **name (bold) → plain sentence(s) → rates with `(from n reports)` → technical numbers last, in a small `<span class="sci">`**.
- The Show switch: `render({ chart, data, metric })` gets the current metric, and you return
  `update(metric, animate)`, which the page calls when the switch changes. When marks move, use a keyed join
  (`d => d.drug`) and a ~750 ms transition so each drug stays trackable.

## 7. Takeaways (line by line, in plain language)
Return `{ update, takeaways: [...] }` from `render()`. They are not shown on the page; they are the computed findings we copy into the report and slides.
Each item has a **category tag**, **one short headline sentence**, and then **one bullet per supporting fact**.
Don't pack two ideas into one sentence; split them into bullets.

```js
{ type: "holds",
  text: "Medicines that bind H1 more than SERT make people sleepier.",           // headline: the point
  points: ["<b>31%</b> of patients on Olanzapine, Quetiapine or Clozapine felt sleepy, while only <b>13%</b> on Fluvoxamine, Sertraline or Paroxetine did."],
  stat: "link strength 0.50 on a −1 to +1 scale" }                        // optional, shown small
```

Renders as:

> **✓ WHAT WE FOUND**   **Medicines that bind H1 more than SERT make people sleepier.**
> • **31%** of patients on Olanzapine, Quetiapine or Clozapine felt sleepy, while only **13%** on Fluvoxamine, Sertraline or Paroxetine did.

| `type` | Tag shown | Use for |
|---|---|---|
| `holds` | ✓ Found | what the data shows |
| `fails` | ✗ Didn't find | what we expected but the data does *not* show |
| `exception` | ! Exceptions | named medicines that break the pattern (one bullet each) |
| `caveat` | ⚠ In mind | how much data, and its limits |

- Write 3–5 lines per view, and always include one `caveat`.
- **Compute every number from `data`** inside `render()`. Never type a number in by hand.
- Section 7b explains how to word them.

## 7b. Write for someone who knows nothing about medicine
Picture a classmate from another major, or a patient. If they'd have to look a word up, change it.
**Every visible word counts:** the title, question, chips, axis labels, legend, buttons, tooltip and takeaways.
Only the small source line ("For experts. …") may be technical.

**Use the same words as everyone else on the team:**

| Don't write | Write instead |
|---|---|
| target, binding site, docking spot | receptor |
| H1 | **H1** (say "the histamine receptor" once, in the header) |
| SERT | **SERT** (say "the serotonin transporter" once, in the header) |
| pKi, Ki, affinity, grip | "binds more tightly" / "binding strength" (pKi only in small text) |
| H1 − SERT balance | "binds H1 more" / "binds SERT more" / "about equal" |
| sedation, somnolence | feeling sleepy |
| insomnia, sleeplessness | trouble sleeping |
| drug, ligand, compound | medicine |
| % reporting, incidence, frequency | "**31%** of patients felt sleepy" (whole numbers) |
| ρ, r, correlation | "link strength 0.50 on a −1 to +1 scale" (put it in `stat`, small) |
| p-value, significant | "could be luck" / "unlikely to be luck" |
| n = 16 | "16 medicines" |
| 5-HT2A, alpha1, M1, dopamine … | "other calming receptors" / "a different brain chemical" |
| x / y axis (in chips) | Across / Up |

**Checks:**
- Can you read the sentence aloud to a friend without stopping to explain a word?
- Are numbers whole percentages ("31%", not 30.97%)?
- Is the headline one idea, with the details in bullets?
- Does each line make sense on its own, without the chart?
- ✓ Headline "Medicines that bind H1 more than SERT make people sleepier." + bullet "**31%** of patients on … felt sleepy, while only **13%** on … did."
- ✗ "Mean sedation_pct for top-3 H1−SERT = 31.0 vs 12.8; ρ = 0.50"

## 8. Checklist before you open a PR
- [ ] Only `views/<mine>.js` changed (plus `NOTES-<mine>.md` if you write notes).
- [ ] The title says what is plotted (no story), and the question is one sentence.
- [ ] No medical or statistics terms anywhere a reader will see (section 7b word list).
- [ ] Only purple, orange and grey are used, with the meanings above.
- [ ] Axes are labelled with units, and rates start at 0.
- [ ] Hover highlights the medicine in all three views, click keeps it, Esc clears, and the tooltip shows `(n reports)`.
- [ ] The Show switch moves your marks, and the view still looks right after resizing the window.
- [ ] There are 3–5 takeaway lines in plain language, including a caveat, and no hard-coded numbers.
- [ ] The console shows `[your-id] N of 32 drugs have …` and no errors.
- [ ] All three views fit on one laptop screen without scrolling.

## 9. Git workflow
```bash
git checkout -b view/<your-id>       # e.g. view/confirmation
# ...work...
git add viz/views/<your-id>.js
git commit -m "Add <your-id> view"
git push -u origin view/<your-id>    # then open a PR and ask the Visualisation lead to review
```
