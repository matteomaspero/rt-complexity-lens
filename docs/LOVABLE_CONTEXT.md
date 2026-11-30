# Lovable Context

Educational/research tool — not clinically validated.

## 3D Treatment Room (Viewer)
- Schematic linac (gantry, collimator, jaws, per-leaf MLC, couch, head-first supine patient) driven by the selected beam's control points.
- Gantry travel is bounded to −185°…+185° (IEC 61217 signed); arcs are unwrapped with their CW/CCW direction so the gantry reverses through 0° instead of rotating under the couch. A badge warns if a plan would exceed the travel.
- Shortcuts (panel focused): Space play/pause · ←/→ CP (Shift ×10) · Home/End · G/C/T ±1° gantry/collimator/couch (Shift = −, Alt ×10) · L MLC plan/open/closed · 1/2/3/R camera · ? help. "Manual" detaches from the plan; "Follow plan" returns.

## Plan Comparison
- When an RTSTRUCT target ROI is loaded, its BEV silhouette is projected onto both Plan A and Plan B MLC apertures (normal and enlarged views) relative to each plan's own isocentre and SAD, with a >30 mm off-target warning per side.
- A Beam / Arc switcher above the CP viewer (dropdown + Prev/Next, synced with the Beam Comparison table) lets you jump across IMRT fields, VMAT arcs, and unmatched beams ("only in Plan A/B"), resetting CP index to 0.
- Shortcuts (comparison area focused): `[` / `]` previous/next beam pair · `←` / `→` CP (Shift ×10) · `Space` play/pause.
