# Development view: "The brake is not the only spot that goes with feeling sleepy" (NOTES)

Owner: Dang Le Truc Linh (ITDSIU25018)

## How to run
```
python3 -m http.server 8001              # from the repo root
# then open http://localhost:8001/viz/#development
```
The view lives in `views/development.js` and uses the shared framework (`shared/`); see `STYLEGUIDE.md`.

## 1. Task and audience
- **Stage:** exploration. Before testing "brake → sleepy" (View 2) and explaining it (View 3), we check
  which of the six measured docking spots actually go with the two sleep outcomes.
- **Task:** *compare* one relationship (grip vs % of patients) across six spots and spot the strongest.
- **Message (title):** the brake goes with feeling sleepy, but it is not the strongest of the six.
  At the time of writing the brake's link strength with sleepiness was 0.35 (20 drugs). α1 (0.58),
  5-HT2A (0.48) and D2 (0.43) were higher. The takeaways are computed in `render()`, so they update if the data changes.
  If a pipeline change ever makes H1 the top spot, the **title must be rewritten** (it is the only static claim).

## 2. Design: heatmap + bar chart (changed from 6 small scatterplots)
| Data | Type | Mark | Channel |
|---|---|---|---|
| Medicine | categorical | row | vertical position, **sorted by the chosen %** |
| Docking spot | categorical (6) | column | horizontal position, **sorted by link strength** |
| Grip (pKi 5–10) | quantitative | cell | shade (light → dark) in the spot's hue: purple brake, orange gas, grey others |
| % felt sleepy / trouble sleeping | quantitative (ratio) | bar | length on a shared 0–50% axis |
| Which pedal the medicine presses harder | categorical | bar | colour (shared key) |
| Link strength (Spearman ρ) | quantitative | text + small bar | column header |

Why:
- The question is "which spot goes with sleepiness?". With rows sorted by sleepiness, a spot that matters
  shows as a column that is **dark at the top and light at the bottom**, and the columns are already ranked
  by link strength, so the answer is the left-most column. Six scatterplots asked the reader to compare six slopes.
- The other two views are a scatter and a dumbbell chart, so the dashboard now uses three different forms.
- Blank (outlined) cells = no PDSP value. Floor values (pKi 5) are the lightest shade.
- Spearman (rank) rather than Pearson: rates are skewed and several grips sit at the 5.0 floor.

## 3. Interaction
- Hover a row → tooltip with every grip and the `(from n reports)` count; the medicine is highlighted in all
  three views. Click keeps it highlighted.
- The Show switch re-sorts rows (by the new %) and columns (by the new link strength) with a 750 ms keyed
  transition, so each medicine and spot can be followed while it moves. Medicines without that rate drop out.

## 4. Limitations
- Each panel has a different set of drugs (16–20), because PDSP doesn't measure every drug at every spot.
- pKi = 5.0 (and 6.0 for some drugs) is usually a "no binding up to 10 µM" floor, not a measurement.
  These dots line up in columns. The caveat line counts how many drugs are affected.
- The spots are correlated: medicines that grip α1 often grip H1 and 5-HT2A too (antipsychotics, tricyclics).
  This view shows association only. It cannot separate the spots from each other.
