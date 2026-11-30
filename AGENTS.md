# Agent rules

- The 3D treatment room (`src/components/viewer/linac3d/`) is lazy-loaded React Three Fiber and reads the CP index from `ControlPointPlaybackContext`; it never drives its own timer — keeps every panel in lockstep.
- Gantry motion in any visualization goes through `src/lib/dicom/gantry-path.ts` (bounded ±185° travel, no wrap under the couch) — mirrors real mechanical stops.
- Raw DICOM bytes (`SessionPlan.rawBytes` and `StructureContext.rawBytes`) stay in session memory only, are cleared on "Back to Home", and are parsed lazily when the DICOM Tag Browser (`DicomTagBrowser.tsx`) opens — avoids upfront tree-building cost and keeps patient identifiers masked by default.
- Jaw presence/derivation and MLC-axis clipping (`MLCX` vs `MLCY`, e.g. Elekta Unity `ASYMX + MLCY`) go through `src/lib/dicom/jaw-utils.ts` (`isJawPresent`, `isJawDerived`, `getAxisJawClip`) and Python `JawPositions.axis_clip()` — keeps metrics, centroids, conformality, and 2D/3D viewers consistent without fabricating absent jaws.
