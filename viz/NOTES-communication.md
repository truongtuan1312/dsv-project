# Communication view: "Sleepy or sleepless?" (NOTES)

Owner: Nguyen Thi Khanh Linh (ITDSIU25019), Visualisation lead

## How to run
```
python3 src/join_data.py                 # from the repo root: rebuilds data/processed/drug_sleep_profile.csv
python3 -m http.server 8000              # from the repo root
# then open http://localhost:8000/viz/#communication
```
The server must run from the **repo root**. The view lives in `views/communication.js` and uses the shared
dashboard framework (`shared/`); see `STYLEGUIDE.md`.
Don't double-click `index.html`: the browser blocks `d3.csv` from `file://`, so the chart would be empty.

## 1. Task and audience
- **Audience:** non-experts (classmates, patients). **Task:** *compare* two things per drug: what the chemistry
  predicts and what patients report. It should also show *where the rule breaks*.
- **Title:** says what is plotted and follows the Show switch. **Message (takeaways):** H1 predicts sleepiness, but only partly.
- **Takeaways are a line-by-line list in plain language** (✓ What we found, ✗ What we didn't find, ! Exceptions,
  ⚠ Keep in mind): a one-idea headline, then one bullet per fact, so each point can be read on its own. Technical figures (ρ) appear small in brackets.
  All numbers are computed in `render()`.
- **The intro is split up:** the H1/SERT key sits once in the dashboard header (shared by all views), the
  question gets its own line, and "how to read" is a set of short chips.

## 2. Design: grouped dot plot (changed from the earlier two-panel chart)
**Why visualise at all?** The headline alone fits in a sentence ("25% vs 10%"). The chart earns its place
because the full message has three parts you only see when every medicine is shown: the groups differ, they
**overlap a lot**, and a few medicines **break the pattern**. A single average hides all three.

**Why this form:**
| Data | Mark | Channel |
|---|---|---|
| H1 or SERT (mostly H1 / about equal / mostly SERT) | row (band) | vertical position + colour (redundant) |
| % felt sleepy (or trouble sleeping) | dot | horizontal position on one 0–50% axis |
| Typical medicine per group (median, n ≥ 3) | black line | position |

- Every dot sits on the same axis, so "mostly-H1 medicines sit further right" is visible at a glance.
- Colour only marks the group (what the medicine does), never the outcome, so it doesn't assume the
  conclusion. Outcomes switch with the Show switch at the top of the page.
- The H1-vs-SERT number (log units, meaningless to non-experts) is only used to form the groups. Cut-off ±0.5.
- Names are drawn only where they fit (collision check with `getBBox`), exceptions first; every medicine
  is in the tooltip. In the single view the three exceptions also get a short note.
- The median is used as the "typical" value so Clomipramine (50%) doesn't drag the SERT group's average.
- The medicine-type caveat: all mostly-H1 medicines here are antipsychotics and all mostly-SERT ones are
  antidepressants, so type and H1/SERT binding can't be separated with this data.
- A dumbbell chart (both side effects per medicine) was tried and dropped: the dot plot makes the one
  message (groups differ but overlap) clearer. The dashboard still uses three forms: heatmap + bars,
  scatter + histogram, dot plot.

## 3. Interaction
- Hover a dot → tooltip with both rates **and the number of reports behind each**, plus a note for the three
  exceptions; the medicine lights up in all three views. Click keeps it; Esc clears.
- Click a group name ("Mostly H1") → those medicines are highlighted in every view.
- The Show switch moves the dots and the typical lines with a keyed transition (`d => d.drug`).

## 4. Data fixes made before charting (in `src/`)
1. **Substring drug matching → exact matching.** "Amphetamine" used to pull in MDMA and ~20 analogues,
   "Sertraline" matched desmethylsertraline, and "Lithium" matched a lab reagent's lithium salt.
2. **SIDER double counting:** now keeps MedDRA **PT** only (every effect was listed as both LLT and PT).
3. **Placebo rows removed** (about 38k rows were placebo-arm frequencies being counted as the drug's).
4. **Receptor name variants merged** ("H1", "HISTAMINE H1", "hH1"; "SERT", "5-HT Transporter", …) using exact
   labels, so "GABA A alpha1" no longer counts as adrenergic alpha1.
5. **Many-to-many join replaced** by one row per drug (`drug_sleep_profile.csv`).
6. **CID mismatches fixed:** sertraline, fluvoxamine (salt CIDs), olanzapine and clozapine (old CIDs) now match SIDER.
   Citalopram and escitalopram stay separate.
7. Stray spaces and broken text encoding ("Â±") in PDSP names are cleaned.

## 5. Limitations (said on the page or here)
- 16 drugs qualify (both affinities plus both rates). These are not in PDSP: doxylamine, lamotrigine, lithium, lorazepam,
  modafinil, valproate, vortioxetine. Several drugs have no exact-% sleep reports in SIDER.
- Some rates rest on 2–4 label reports. The ρ values are descriptive (n = 16), not proof.
- "Highest matching term" (e.g. somnolence vs sedation) is a choice. Summing them would double count.
