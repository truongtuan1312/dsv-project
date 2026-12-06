# Development view "Which receptor matters?": binding at 6 receptors vs. % of patients who felt sleepy (NOTES)

Owner: Dang Le Truc Linh (ITDSIU25018)

## How to run
```
python3 -m http.server 8001              # from the repo root
# then open http://localhost:8001/viz/#development
```
The view lives in `views/development.js` and uses the shared framework (`shared/`); see `STYLEGUIDE.md`.

## 1. Task and audience
- **Stage:** exploration. Before testing "H1 → sleepy" (View 2) and explaining it (View 3), we check
  which of the six measured receptors actually go with the two sleep outcomes.
- **Task:** *compare* one relationship (binding vs % of patients) across six receptors and find the strongest.
- **Title:** says what is plotted (binding at 6 receptors vs. % of patients), and follows the Show switch.
- **Message (takeaways):** H1 goes with feeling sleepy, but it is not the strongest of the six.
  Only the 17 medicines with both H1 and SERT data are shown, so every bar has a clear colour.
  At the time of writing H1's link strength with sleepiness was 0.41, tied with D2 (0.41); α1 (0.52)
  and 5-HT2A (0.48) were higher. The takeaways are computed in `render()`, so they update if the data changes.

## 2. Design: heatmap + bar chart (changed from 6 small scatterplots)
| Data | Type | Mark | Channel |
|---|---|---|---|
| Medicine | categorical | row | vertical position, **sorted by the chosen %** |
| Receptor | categorical (6) | column | horizontal position, **sorted by link strength** |
| Binding (pKi 5–10) | quantitative | cell | shade (light → dark) in the receptor's hue: purple H1, orange SERT, grey others |
| % felt sleepy / trouble sleeping | quantitative (ratio) | bar | length on a shared 0–50% axis |
| Whether the medicine binds H1 or SERT more | categorical | bar | colour (shared key) |
| Link strength (Spearman ρ) | quantitative | text + small bar | column header |

Why:
- The question is "which receptor goes with sleepiness?". With rows sorted by sleepiness, a receptor that matters
  shows as a column that is **dark at the top and light at the bottom**, and the columns are already ranked
  by link strength, so the answer is the left-most column. Six scatterplots asked the reader to compare six slopes.
- The other two views are a scatter and a dumbbell chart, so the dashboard now uses three different forms.
- Blank (outlined) cells = no PDSP value. Floor values (pKi 5) are the lightest shade.
- Spearman (rank) rather than Pearson: rates are skewed and several pKi values sit at the 5.0 floor.

## 3. Interaction
- Hover a row → tooltip with every pKi value and the `(from n reports)` count; the medicine is highlighted in all
  three views. Click keeps it highlighted.
- The Show switch re-sorts rows (by the new %) and columns (by the new link strength) with a 750 ms keyed
  transition, so each medicine and receptor can be followed while it moves. Medicines without that rate drop out.

## 4. Limitations
- Each panel has a different set of drugs (16–20), because PDSP doesn't measure every drug at every receptor.
- pKi = 5.0 (and 6.0 for some drugs) is usually a "no binding up to 10 µM" floor, not a measurement.
  These dots line up in columns. The caveat line counts how many drugs are affected.
- The receptors are correlated: medicines that bind α1 often bind H1 and 5-HT2A too (antipsychotics, tricyclics).
  This view shows association only. It cannot separate the receptors from each other.
