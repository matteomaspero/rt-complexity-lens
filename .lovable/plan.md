# DICOM Tag Browser

Let users inspect every DICOM tag of the loaded RTPLAN (and RTSTRUCT, when loaded) directly in the Viewer, locally in the browser.

## What the user gets
- A "DICOM Tags" button in the Viewer header opening a large side sheet.
- File switcher: RT Plan / RT Structure Set.
- Tree view: tag `(gggg,eeee)`, keyword name (e.g. `PrimaryFluenceModeSequence`), VR, value. Sequences expand into numbered items (e.g. Beam 1 → Control Point 0 → ...).
- Search box filtering by tag number, name or value (e.g. `3002,0050`, `DoseRateSet`, `FFF`); matching branches auto-expand.
- "Jump to current beam / control point" button that expands the item matching the beam and CP currently shown by the playback controls.
- Copy value / copy tag path per row; export the whole tree as JSON.
- Binary/large values (pixel data, contour data) shown as length summaries with a "show first values" toggle.
- Privacy: patient identifying tags (PatientName, PatientID, BirthDate, etc.) masked by default with a "show" toggle; nothing leaves the browser.
- Educational disclaimer kept in the sheet footer.

## Technical details
- Keep the raw `Uint8Array` of each loaded file in session memory (plan and structure contexts) next to the parsed object; cleared by "Back to Home".
- New `src/lib/dicom/tag-tree.ts`: walks a `dicomParser.DataSet` (via `readDicomDataSet`) into a typed `DicomTagNode[]` (tag, keyword, vr, value, children) with depth/size caps; VR-aware value decoding (strings, US/SS/UL/SL/FL/FD arrays, AT).
- New `src/lib/dicom/tag-dictionary.ts`: compact keyword dictionary for RT Plan, RT Struct and common patient/study/series modules; unknown tags shown as "Unknown/Private".
- New `src/components/viewer/DicomTagBrowser.tsx` using shadcn Sheet, Input, Collapsible, ScrollArea, Badge; tree rendering virtualized-by-collapse (only expanded nodes render).
- Tests `src/test/tag-tree.test.ts`: sequence nesting, VR decoding, search filtering, identifier masking, using a demo plan.
- Docs: `docs/LOVABLE_CONTEXT.md` and README Viewer section.

## Optional ideas
- Same browser in Compare Plans (side-by-side diff of tags between Plan A and B).
- Python helper `rtplan_complexity.dump_tags()` for parity.
