# Lovable Context

Educational/research tool — not clinically validated.

## 3D Treatment Room (Viewer)
- Schematic linac (gantry, collimator, jaws, per-leaf MLC, couch, head-first supine patient) driven by the selected beam's control points.
- Supports both `MLCX` and `MLCY` (e.g. Elekta Unity) leaf orientations and renders only physically present jaw pairs (`ASYMX`/`X` and/or `ASYMY`/`Y`).
- Gantry travel is bounded to −185°…+185° (IEC 61217 signed); arcs are unwrapped with their CW/CCW direction so the gantry reverses through 0° instead of rotating under the couch. A badge warns if a plan would exceed the travel.
- Shortcuts (panel focused): Space play/pause · ←/→ CP (Shift ×10) · Home/End · G/C/T ±1° gantry/collimator/couch (Shift = −, Alt ×10) · L MLC plan/open/closed · 1/2/3/R camera · ? help. "Manual" detaches from the plan; "Follow plan" returns.

## Plan Comparison
- When an RTSTRUCT target ROI is loaded, its BEV silhouette is projected onto both Plan A and Plan B MLC apertures (normal and enlarged views) relative to each plan's own isocentre and SAD, with a >30 mm off-target warning per side.
- MLC Aperture, Collimator, and Difference Overlay views are axis-aware (`MLCX` vs `MLCY`), draw physical jaws solid and omit absent jaw pairs (e.g. no Y jaw drawn on Elekta Unity `ASYMX + MLCY` plans), show per-CP `X1/X2` & `Y1/Y2` values and deltas (`—` when absent), and warn when Plan A and Plan B use different collimator setups.
- Per-control-point aperture centroids (BEV X/Y and absolute DICOM patient x/y/z via IEC 61217 using isocentre, gantry, collimator, couch, and `PatientPosition`) are plotted in the Viewer (`ApertureCentroidPanel.tsx`) and compared in Plan Comparison (`CPComparisonViewer.tsx`, `ComparisonCentroidChart.tsx`) with BEV Δ, 3D absolute distance `|Δ|`, isocentre Δ (A−B), and a Frame of Reference UID (`0020,0052`) mismatch/missing warning across plans and RTSTRUCT.
- A Beam / Arc switcher above the CP viewer (dropdown + Prev/Next, synced with the Beam Comparison table) lets you jump across IMRT fields, VMAT arcs, and unmatched beams ("only in Plan A/B"), resetting CP index to 0.
- Shortcuts (comparison area focused): `[` / `]` previous/next beam pair · `←` / `→` CP (Shift ×10) · `Space` play/pause.

## DICOM Tag Browser (Viewer)
- "DICOM Tags" button in the Viewer header opens a side sheet displaying the full DICOM tag tree of the loaded RT Plan and (when loaded) RT Structure Set, parsed locally in session memory (`src/lib/dicom/tag-tree.ts`, `src/lib/dicom/tag-dictionary.ts`).
- Supports search by tag number, keyword or value (auto-expanding matching branches), jumping to the active beam & control point, copying values/tag paths, JSON export, and preview toggles for binary/large tags.
- Patient-identifying tags (PatientName, PatientID, BirthDate, etc.) are masked by default (including in search and JSON export) with an explicit reveal toggle; raw bytes are cleared on "Back to Home".
