# Aperture centroid (absolute position) per control point

## Answer: is CT/MRI needed?
No. The RTPLAN already stores the isocentre (300A,012C) in patient coordinates (the planning CT frame), plus gantry, collimator and couch angles per control point. That is enough to place each aperture centroid in absolute patient coordinates (mm). CT/MRI is only needed to show anatomy around it. The one condition: two plans are only directly comparable when they share the same Frame of Reference UID (0020,0052). If they differ (e.g. different planning CTs), a registration (REG object) would be needed — we will detect and warn instead of silently comparing.

## What the user gets
- Viewer: per-CP "Aperture centroid" readout — BEV position (X, Y in mm at isocentre plane, relative to isocentre) and absolute patient position (x, y, z mm), plus a small cross marker on the MLC aperture view. A per-beam line chart of centroid X/Y over CPs (MU-weighted mean shown).
- Compare Plans: centroid of Plan A vs Plan B at the synchronised CP, ΔX/ΔY (BEV) and 3D absolute distance |Δ| in mm, plus isocentre difference A−B. Chart of |Δ| across CPs. Warning badge when Frame of Reference UIDs differ or are missing.
- Exports (CSV/JSON) include per-CP centroid columns; Python package mirrors it.
- Educational disclaimer kept; not clinically validated.

## Technical details
- `src/lib/dicom/aperture-centroid.ts` (new, pure): area-weighted centroid of open leaf pairs clipped by jaws (same geometry as aperture area/perimeter); returns null for closed apertures.
- BEV → patient (IEC 61217): rotate (x_bev, y_bev, 0) by collimator, then gantry, then couch (inverse table rotation), translate by isocentre; account for patient position (HFS/HFP/FFS/FFP, 0018,5100) when mapping IEC fixed → DICOM patient axes. Reuse rotation helpers in `conformality.ts`.
- Parser: read Frame of Reference UID (RTPLAN and RTSTRUCT) and PatientPosition from PatientSetupSequence; add to `RTPlan` type.
- Per-CP fields on metrics: `centroidBEV`, `centroidPatient`; beam-level MU-weighted mean.
- UI: `MLCApertureViewer` marker, new `ApertureCentroidPanel` (FocusPanel, Recharts), Compare section in `CPComparisonViewer`; Frame-of-Reference mismatch also checked against the loaded RTSTRUCT.
- Python: `rtplan_complexity/centroid.py` mirroring TS; cross-validation case added.
- Tests: analytic cases (symmetric field → centroid 0; offset leaves → known shift; gantry 90°/couch 90° rotations; HFS vs FFS sign), FoR mismatch detection.
- Docs: `docs/ALGORITHMS.md` (centroid + coordinate transform), `docs/LOVABLE_CONTEXT.md`, README.
