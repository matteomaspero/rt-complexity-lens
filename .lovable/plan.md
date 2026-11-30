# Compare Plans: target outline + easy beam/arc switching

## What you will get
- **Target shown on the MLC apertures** for Plan A and Plan B (and in the enlarged view), projected for the current control point of each plan, exactly like in the Viewer. Works for static IMRT fields and VMAT arcs.
- **Per-plan isocenter check**: the structure is projected relative to each plan's own isocenter; if a plan's isocenter is >30 mm from the target centroid, a small warning is shown on that side.
- **Beam / arc switcher above the CP viewer**: a dropdown plus Previous / Next buttons listing matched pairs (e.g. "Arc 1 ↔ Arc 1", "Field 3 (G 80°) ↔ Field 3"), showing type (IMRT / VMAT), gantry range and CP count. Switching keeps the current playback in sync and resets to CP 0.
- **Shortcuts** when the comparison area is focused: `[` / `]` previous/next beam pair; existing ←/→ and Space keep stepping/playing CPs.
- Unmatched beams (different number of fields between plans) appear in the list marked "only in Plan A/B"; selecting one shows the missing side as empty instead of hiding it.
- Clicking a row in the Beam Comparison table still selects that pair (same state).

## Technical details
- `ComparePlans.tsx`: compute `targetOutlineA/B` with `projectTargetToBEV(targetStructure, cpA/cpB, beam.sourceAxisDistance)` using the current CP indices; pass to `CPComparisonViewer`.
- `CPComparisonViewer.tsx`: accept `targetOutlineA/B` and forward `targetOutline` to both `MLCApertureViewer`s (normal + focus overlay).
- New `src/components/comparison/BeamPairSelector.tsx` (shadcn Select + buttons) driven by `beamMatches`; `handleBeamMatchSelect` reused; keyboard handler in a small `useBeamPairShortcuts` hook.
- Extend beam matching output to include unmatched beams; `CPComparisonViewer` handles an absent side.
- Tests: `src/test/beam-pair-navigation.test.ts` for next/prev wrap and unmatched handling.
- Update `docs/LOVABLE_CONTEXT.md` and README Compare section; keep the educational disclaimer.
