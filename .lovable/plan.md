# Correct jaw display for Elekta Unity plans (Viewer + Compare)

## What the uploaded files show
- All three new RTPLANs (Elekta Unity, "81_…Pros36") declare `ASYMX` + `MLCY`: the leaves travel along IEC Y and the only jaws are the X pair (e.g. X1 −47.8, X2 14.2 mm). There is no Y jaw.
- The Monaco VMAT plan seen earlier uses the opposite set: `ASYMY` + `MLCX`.
- Right now the app assumes leaves always travel along X. When a jaw pair is missing it estimates it from the MLC as if the leaves moved along X. On Unity plans this puts the X jaws on the wrong axis and makes up a Y-jaw rectangle. Compare is the most affected, because it draws both plans' jaw outlines on top of each other.

## Changes
1. **Parser (TS + Python)**: record which way the leaves travel for each beam (`MLCX` or `MLCY`) and which jaw pairs really exist. Keep the jaw values exactly as stored in the plan, carrying each pair forward from earlier control points on its own. Mark any jaw estimated from the MLC as "derived", and estimate it along the correct axis for each leaf direction.
2. **Aperture drawing**: the MLC Aperture, Collimator and MLC Difference (Compare) views turn the leaves for `MLCY` beams, so they move vertically in the beam's-eye view. Real jaws are drawn solid, derived jaws dashed and labelled "derived from MLC", and a missing jaw pair is not drawn.
3. **Compare**: each plan gets its own jaw outline and colour, using its own leaf direction. The per-CP readout shows X1/X2/Y1/Y2 for A and B and the differences, with "—" for a jaw pair a plan does not have. A notice appears when the two plans have different collimator setups.
4. **Metrics check**: confirm that jaw-dependent metrics (jaw area, BJAR, the centroid's jaw clipping, conformality's aperture outline) use the real jaws and the right leaf axis. Fix any place that assumes X.
5. **3D room**: on Unity/MLCY beams, the jaws and leaves move along the correct axes.
6. **Tests + docs**: add parser tests using a small anonymised version of the Unity jaw/MLC layout, and check that the Python and TS versions give the same results. Update `docs/ALGORITHMS.md` and `docs/LOVABLE_CONTEXT.md` and keep the educational disclaimer.

## Checking
In the browser: load two Unity plans into Compare, step through the control points, and confirm the X jaws match the DICOM values (−47.8/14.2 → −26.4/14.2 at CP2) and no Y jaw is drawn. Check that the Monaco ASYMY plan still shows correctly.

## Technical details
- `ControlPoint.jawPositions` gains `present: {x,y}` and `derived: {x,y}`; `Beam.mlcAxis: 'X'|'Y'`.
- Touched: `src/lib/dicom/parser.ts`, `src/types`, `MLCApertureViewer.tsx`, `CollimatorViewer.tsx`, `MLCDifferenceViewer.tsx`, `CPComparisonViewer.tsx`, `linac3d/LinacMachine.tsx`, `python/rtplan_complexity/parser.py`.
