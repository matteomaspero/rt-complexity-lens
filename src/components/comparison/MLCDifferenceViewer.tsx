import { useMemo } from 'react';
import type { JawPositions, MLCAxis, MLCLeafPositions } from '@/lib/dicom/types';
import { isJawDerived, isJawPresent, resolveLeafBoundaries } from '@/lib/dicom/jaw-utils';

interface MLCDifferenceViewerProps {
  mlcPositionsA: MLCLeafPositions;
  mlcPositionsB: MLCLeafPositions;
  leafWidths: number[];
  leafWidthsB?: number[];
  leafBoundariesA?: number[];
  leafBoundariesB?: number[];
  mlcAxisA?: MLCAxis;
  mlcAxisB?: MLCAxis;
  jawPositionsA: JawPositions;
  jawPositionsB: JawPositions;
  width?: number;
  height?: number;
}

interface Segment {
  start: number;
  end: number;
}

interface BandDiff {
  key: string;
  sLow: number;
  sHigh: number;
  apertureA: Segment | null;
  apertureB: Segment | null;
  overlap: Segment | null;
  diffA: Segment[];
  diffB: Segment[];
  maxLeafDelta: number;
}

function subtractInterval(a: Segment | null, b: Segment | null): Segment[] {
  if (!a || a.end <= a.start) return [];
  if (!b || b.end <= b.start || b.end <= a.start || b.start >= a.end) return [a];
  const parts: Segment[] = [];
  if (a.start < b.start) parts.push({ start: a.start, end: b.start });
  if (a.end > b.end) parts.push({ start: b.end, end: a.end });
  return parts;
}

function clipTravelInterval(a: number, b: number, jaw: [number, number] | null): Segment | null {
  const start = jaw ? Math.max(a, jaw[0]) : a;
  const end = jaw ? Math.min(b, jaw[1]) : b;
  return end > start ? { start, end } : null;
}

export function MLCDifferenceViewer({
  mlcPositionsA,
  mlcPositionsB,
  leafWidths,
  leafWidthsB,
  leafBoundariesA,
  leafBoundariesB,
  mlcAxisA = 'X',
  mlcAxisB = 'X',
  jawPositionsA,
  jawPositionsB,
  width = 400,
  height = 300,
}: MLCDifferenceViewerProps) {
  const { bankA: bankA_A, bankB: bankB_A } = mlcPositionsA;
  const { bankA: bankA_B, bankB: bankB_B } = mlcPositionsB;
  const nA = Math.min(bankA_A.length, bankB_A.length);
  const nB = Math.min(bankA_B.length, bankB_B.length);
  const sameAxis = mlcAxisA === mlcAxisB;

  const hasRealXA = isJawPresent(jawPositionsA, 'x');
  const hasRealYA = isJawPresent(jawPositionsA, 'y');
  const hasRealXB = isJawPresent(jawPositionsB, 'x');
  const hasRealYB = isJawPresent(jawPositionsB, 'y');
  const showDerivedA =
    !hasRealXA && !hasRealYA && isJawDerived(jawPositionsA, 'x') && isJawDerived(jawPositionsA, 'y') &&
    jawPositionsA.x2 > jawPositionsA.x1 && jawPositionsA.y2 > jawPositionsA.y1;
  const showDerivedB =
    !hasRealXB && !hasRealYB && isJawDerived(jawPositionsB, 'x') && isJawDerived(jawPositionsB, 'y') &&
    jawPositionsB.x2 > jawPositionsB.x1 && jawPositionsB.y2 > jawPositionsB.y1;

  const boundsA = useMemo(
    () => (nA > 0 ? resolveLeafBoundaries(nA, leafWidths, leafBoundariesA) : []),
    [nA, leafWidths, leafBoundariesA]
  );
  const boundsB = useMemo(
    () => (nB > 0 ? resolveLeafBoundaries(nB, leafWidthsB ?? leafWidths, leafBoundariesB) : []),
    [nB, leafWidthsB, leafWidths, leafBoundariesB]
  );

  const { stackJawA, travelJawA, stackJawB, travelJawB } = useMemo(() => {
    const xA: [number, number] | null = hasRealXA ? [jawPositionsA.x1, jawPositionsA.x2] : null;
    const yA: [number, number] | null = hasRealYA ? [jawPositionsA.y1, jawPositionsA.y2] : null;
    const xB: [number, number] | null = hasRealXB ? [jawPositionsB.x1, jawPositionsB.x2] : null;
    const yB: [number, number] | null = hasRealYB ? [jawPositionsB.y1, jawPositionsB.y2] : null;
    return {
      stackJawA: mlcAxisA === 'Y' ? xA : yA,
      travelJawA: mlcAxisA === 'Y' ? yA : xA,
      stackJawB: mlcAxisB === 'Y' ? xB : yB,
      travelJawB: mlcAxisB === 'Y' ? yB : xB,
    };
  }, [mlcAxisA, mlcAxisB, hasRealXA, hasRealYA, hasRealXB, hasRealYB, jawPositionsA, jawPositionsB]);

  // Frame around active leaves and real jaws of both plans
  const viewBox = useMemo(() => {
    if (nA === 0 || nB === 0) {
      return { minX: -200, maxX: 200, minY: -200, maxY: 200 };
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    const includeX = (v: number) => {
      if (v < minX) minX = v;
      if (v > maxX) maxX = v;
    };
    const includeY = (v: number) => {
      if (v < minY) minY = v;
      if (v > maxY) maxY = v;
    };

    if (hasRealXA || showDerivedA) { includeX(jawPositionsA.x1); includeX(jawPositionsA.x2); }
    if (hasRealYA || showDerivedA) { includeY(jawPositionsA.y1); includeY(jawPositionsA.y2); }
    if (hasRealXB || showDerivedB) { includeX(jawPositionsB.x1); includeX(jawPositionsB.x2); }
    if (hasRealYB || showDerivedB) { includeY(jawPositionsB.y1); includeY(jawPositionsB.y2); }

    const includePlanLeaves = (
      n: number,
      bA: number[],
      bB: number[],
      bnds: number[],
      axis: MLCAxis,
      sJaw: [number, number] | null
    ) => {
      for (let i = 0; i < n; i++) {
        if (bB[i] - bA[i] <= 0.5) continue;
        if (sJaw && (bnds[i + 1] <= sJaw[0] || bnds[i] >= sJaw[1])) continue;
        if (axis === 'Y') {
          includeX(bnds[i]); includeX(bnds[i + 1]);
          includeY(bA[i]); includeY(bB[i]);
        } else {
          includeX(bA[i]); includeX(bB[i]);
          includeY(bnds[i]); includeY(bnds[i + 1]);
        }
      }
    };
    includePlanLeaves(nA, bankA_A, bankB_A, boundsA, mlcAxisA, stackJawA);
    includePlanLeaves(nB, bankA_B, bankB_B, boundsB, mlcAxisB, stackJawB);

    if (!Number.isFinite(minX) || !Number.isFinite(maxX)) { minX = -120; maxX = 120; }
    if (!Number.isFinite(minY) || !Number.isFinite(maxY)) { minY = -120; maxY = 120; }

    const padX = Math.max(25, (maxX - minX) * 0.25);
    const padY = Math.max(25, (maxY - minY) * 0.25);
    minX -= padX; maxX += padX;
    minY -= padY; maxY += padY;

    const minSpan = 90;
    let spanX = Math.max(minSpan, maxX - minX);
    let spanY = Math.max(minSpan, maxY - minY);
    const aspect = width > 0 && height > 0 ? width / height : 1;
    if (spanX / spanY < aspect) spanX = spanY * aspect;
    else spanY = spanX / aspect;

    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    return { minX: cx - spanX / 2, maxX: cx + spanX / 2, minY: cy - spanY / 2, maxY: cy + spanY / 2 };
  }, [
    nA, nB, bankA_A, bankB_A, bankA_B, bankB_B, boundsA, boundsB,
    mlcAxisA, mlcAxisB, jawPositionsA, jawPositionsB,
    hasRealXA, hasRealYA, hasRealXB, hasRealYB, showDerivedA, showDerivedB,
    stackJawA, stackJawB, width, height,
  ]);

  // Same-axis leaf-by-leaf difference bands (splitting at stack-jaw edges so jaw diffs render cleanly)
  const bandDiffs = useMemo<BandDiff[]>(() => {
    if (!sameAxis || nA === 0 || nB === 0) return [];
    const numLeaves = Math.min(nA, nB);
    const bands: BandDiff[] = [];

    for (let i = 0; i < numLeaves; i++) {
      const low = boundsA[i];
      const high = boundsA[i + 1];
      const cuts = [low, high];
      for (const edge of [stackJawA?.[0], stackJawA?.[1], stackJawB?.[0], stackJawB?.[1]]) {
        if (edge !== undefined && edge > low + 1e-6 && edge < high - 1e-6) cuts.push(edge);
      }
      cuts.sort((u, v) => u - v);

      const segA = clipTravelInterval(bankA_A[i], bankB_A[i], travelJawA);
      const segB = clipTravelInterval(bankA_B[i], bankB_B[i], travelJawB);

      for (let c = 0; c < cuts.length - 1; c++) {
        const sLow = cuts[c];
        const sHigh = cuts[c + 1];
        if (sHigh - sLow <= 1e-6) continue;
        const mid = (sLow + sHigh) / 2;
        const inA = !stackJawA || (mid >= stackJawA[0] && mid <= stackJawA[1]);
        const inB = !stackJawB || (mid >= stackJawB[0] && mid <= stackJawB[1]);
        const apA = inA ? segA : null;
        const apB = inB ? segB : null;
        if (!apA && !apB) continue;

        let overlap: Segment | null = null;
        if (apA && apB) {
          const os = Math.max(apA.start, apB.start);
          const oe = Math.min(apA.end, apB.end);
          if (oe > os) overlap = { start: os, end: oe };
        }
        const maxLeafDelta =
          apA && apB
            ? Math.max(Math.abs(apB.start - apA.start), Math.abs(apB.end - apA.end))
            : 0;

        bands.push({
          key: `${i}-${c}`,
          sLow,
          sHigh,
          apertureA: apA,
          apertureB: apB,
          overlap,
          diffA: subtractInterval(apA, apB),
          diffB: subtractInterval(apB, apA),
          maxLeafDelta,
        });
      }
    }

    return bands;
  }, [sameAxis, nA, nB, boundsA, bankA_A, bankB_A, bankA_B, bankB_B, stackJawA, stackJawB, travelJawA, travelJawB]);

  // Orthogonal-axis fallback rectangles (when Plan A is MLCX and Plan B is MLCY or vice versa)
  const orthogonalRects = useMemo(() => {
    if (sameAxis) return { rectsA: [] as Array<{ x: number; y: number; w: number; h: number }>, rectsB: [] as Array<{ x: number; y: number; w: number; h: number }> };
    const build = (
      n: number,
      bA: number[],
      bB: number[],
      bnds: number[],
      axis: MLCAxis,
      sJaw: [number, number] | null,
      tJaw: [number, number] | null
    ) => {
      const out: Array<{ x: number; y: number; w: number; h: number }> = [];
      for (let i = 0; i < n; i++) {
        const sLow = sJaw ? Math.max(bnds[i], sJaw[0]) : bnds[i];
        const sHigh = sJaw ? Math.min(bnds[i + 1], sJaw[1]) : bnds[i + 1];
        if (sHigh <= sLow) continue;
        const seg = clipTravelInterval(bA[i], bB[i], tJaw);
        if (!seg) continue;
        if (axis === 'Y') {
          out.push({ x: sLow, y: seg.start, w: sHigh - sLow, h: seg.end - seg.start });
        } else {
          out.push({ x: seg.start, y: sLow, w: seg.end - seg.start, h: sHigh - sLow });
        }
      }
      return out;
    };
    return {
      rectsA: build(nA, bankA_A, bankB_A, boundsA, mlcAxisA, stackJawA, travelJawA),
      rectsB: build(nB, bankA_B, bankB_B, boundsB, mlcAxisB, stackJawB, travelJawB),
    };
  }, [sameAxis, nA, nB, bankA_A, bankB_A, bankA_B, bankB_B, boundsA, boundsB, mlcAxisA, mlcAxisB, stackJawA, stackJawB, travelJawA, travelJawB]);

  // Calculate summary statistics
  const stats = useMemo(() => {
    let totalDiffA = 0;
    let totalDiffB = 0;
    let totalOverlap = 0;
    let maxDelta = 0;
    for (const d of bandDiffs) {
      const w = d.sHigh - d.sLow;
      for (const s of d.diffA) totalDiffA += (s.end - s.start) * w;
      for (const s of d.diffB) totalDiffB += (s.end - s.start) * w;
      if (d.overlap) totalOverlap += (d.overlap.end - d.overlap.start) * w;
      if (d.maxLeafDelta > maxDelta) maxDelta = d.maxLeafDelta;
    }
    return { totalDiffA, totalDiffB, totalOverlap, maxDelta };
  }, [bandDiffs]);

  const vbWidth = viewBox.maxX - viewBox.minX;
  const vbHeight = viewBox.maxY - viewBox.minY;
  const unit = Math.max(vbWidth, vbHeight) / 220;
  const viewBoxStr = `${viewBox.minX} ${viewBox.minY} ${vbWidth} ${vbHeight}`;

  if (nA === 0 || nB === 0) {
    return (
      <div 
        className="flex items-center justify-center rounded-md border bg-muted/50"
        style={{ width, height }}
      >
        <p className="text-sm text-muted-foreground">No MLC data to compare</p>
      </div>
    );
  }

  const renderRect = (seg: Segment, sLow: number, sHigh: number) => {
    const gap = Math.min(0.35 * unit, (sHigh - sLow) * 0.12);
    const sSize = Math.max(0.2, sHigh - sLow - gap);
    if (mlcAxisA === 'Y') {
      return { x: sLow, y: seg.start, width: sSize, height: Math.max(0, seg.end - seg.start) };
    }
    return { x: seg.start, y: sLow, width: Math.max(0, seg.end - seg.start), height: sSize };
  };

  const renderPlanJaws = (
    planKey: 'A' | 'B',
    jaws: JawPositions,
    hasX: boolean,
    hasY: boolean,
    showDerived: boolean,
    strokeVar: string
  ) => (
    <g key={`jaws-${planKey}`} data-jaw-plan={planKey}>
      {hasX && (
        <g data-jaw-axis="x" data-jaw-kind="real">
          <line
            x1={jaws.x1}
            y1={hasY ? jaws.y1 : viewBox.minY}
            x2={jaws.x1}
            y2={hasY ? jaws.y2 : viewBox.maxY}
            stroke={strokeVar}
            strokeWidth={1.7 * unit}
            opacity="0.9"
          />
          <line
            x1={jaws.x2}
            y1={hasY ? jaws.y1 : viewBox.minY}
            x2={jaws.x2}
            y2={hasY ? jaws.y2 : viewBox.maxY}
            stroke={strokeVar}
            strokeWidth={1.7 * unit}
            opacity="0.9"
          />
        </g>
      )}
      {hasY && (
        <g data-jaw-axis="y" data-jaw-kind="real">
          <line
            x1={hasX ? jaws.x1 : viewBox.minX}
            y1={jaws.y1}
            x2={hasX ? jaws.x2 : viewBox.maxX}
            y2={jaws.y1}
            stroke={strokeVar}
            strokeWidth={1.7 * unit}
            opacity="0.9"
          />
          <line
            x1={hasX ? jaws.x1 : viewBox.minX}
            y1={jaws.y2}
            x2={hasX ? jaws.x2 : viewBox.maxX}
            y2={jaws.y2}
            stroke={strokeVar}
            strokeWidth={1.7 * unit}
            opacity="0.9"
          />
        </g>
      )}
      {showDerived && (
        <rect
          data-jaw-kind="derived"
          x={jaws.x1}
          y={jaws.y1}
          width={jaws.x2 - jaws.x1}
          height={jaws.y2 - jaws.y1}
          fill="none"
          stroke={strokeVar}
          strokeWidth={1.1 * unit}
          strokeDasharray={`${4 * unit} ${2.5 * unit}`}
          opacity="0.6"
        />
      )}
    </g>
  );

  const rowStep = 10.5 * unit;

  return (
    <div className="space-y-2">
      <svg
        width={width}
        height={height}
        viewBox={viewBoxStr}
        className="rounded-md border bg-card"
        data-mlc-axis-a={mlcAxisA}
        data-mlc-axis-b={mlcAxisB}
      >
        {/* Background */}
        <rect
          x={viewBox.minX}
          y={viewBox.minY}
          width={vbWidth}
          height={vbHeight}
          className="fill-muted/30"
        />

        {/* Flipped vertically so +Y (cranial) points up, matching MLCApertureViewer */}
        <g transform={`translate(0, ${viewBox.minY + viewBox.maxY}) scale(1, -1)`}>
          {sameAxis ? (
            bandDiffs.map((band) => (
              <g key={band.key}>
                {band.overlap && (
                  <rect
                    {...renderRect(band.overlap, band.sLow, band.sHigh)}
                    className="fill-muted-foreground"
                    opacity="0.18"
                  />
                )}
                {band.diffA.map((seg, idx) => (
                  <rect
                    key={`a-${idx}`}
                    {...renderRect(seg, band.sLow, band.sHigh)}
                    fill="hsl(var(--chart-comparison-a))"
                    opacity="0.6"
                  />
                ))}
                {band.diffB.map((seg, idx) => (
                  <rect
                    key={`b-${idx}`}
                    {...renderRect(seg, band.sLow, band.sHigh)}
                    fill="hsl(var(--chart-comparison-b))"
                    opacity="0.6"
                  />
                ))}
                {band.apertureA && (
                  <rect
                    {...renderRect(band.apertureA, band.sLow, band.sHigh)}
                    fill="none"
                    stroke="hsl(var(--chart-comparison-a))"
                    strokeWidth={0.45 * unit}
                    opacity="0.7"
                  />
                )}
                {band.apertureB && (
                  <rect
                    {...renderRect(band.apertureB, band.sLow, band.sHigh)}
                    fill="none"
                    stroke="hsl(var(--chart-comparison-b))"
                    strokeWidth={0.45 * unit}
                    opacity="0.7"
                  />
                )}
              </g>
            ))
          ) : (
            <>
              {orthogonalRects.rectsA.map((r, i) => (
                <rect
                  key={`oa-${i}`}
                  x={r.x}
                  y={r.y}
                  width={r.w}
                  height={r.h}
                  fill="hsl(var(--chart-comparison-a))"
                  fillOpacity="0.3"
                  stroke="hsl(var(--chart-comparison-a))"
                  strokeWidth={0.45 * unit}
                />
              ))}
              {orthogonalRects.rectsB.map((r, i) => (
                <rect
                  key={`ob-${i}`}
                  x={r.x}
                  y={r.y}
                  width={r.w}
                  height={r.h}
                  fill="hsl(var(--chart-comparison-b))"
                  fillOpacity="0.3"
                  stroke="hsl(var(--chart-comparison-b))"
                  strokeWidth={0.45 * unit}
                />
              ))}
            </>
          )}

          {/* Jaw outlines for Plan A and Plan B (solid for real jaws, omitted when absent) */}
          {renderPlanJaws('A', jawPositionsA, hasRealXA, hasRealYA, showDerivedA, 'hsl(var(--chart-comparison-a))')}
          {renderPlanJaws('B', jawPositionsB, hasRealXB, hasRealYB, showDerivedB, 'hsl(var(--chart-comparison-b))')}

          {/* Center crosshair */}
          <line
            x1="0"
            y1={viewBox.minY}
            x2="0"
            y2={viewBox.maxY}
            stroke="hsl(var(--foreground))"
            strokeWidth={0.5 * unit}
            opacity="0.2"
          />
          <line
            x1={viewBox.minX}
            y1="0"
            x2={viewBox.maxX}
            y2="0"
            stroke="hsl(var(--foreground))"
            strokeWidth={0.5 * unit}
            opacity="0.2"
          />
        </g>

        {/* Axis labels (unflipped) */}
        <text
          x={viewBox.minX + 5 * unit}
          y={viewBox.minY + 10 * unit}
          fontSize={7.5 * unit}
          className="fill-muted-foreground"
        >
          {sameAxis && mlcAxisA === 'Y' ? 'Y+ leaf travel' : 'Y+ cranial'}
        </text>

        {/* Legend */}
        <g transform={`translate(${viewBox.minX + 6 * unit}, ${viewBox.maxY - (5 * rowStep + 6 * unit)})`}>
          <rect
            x={-3 * unit}
            y={-3 * unit}
            width={62 * unit}
            height={5 * rowStep + 4 * unit}
            rx={3 * unit}
            className="fill-card"
            opacity="0.82"
          />
          <g transform="translate(0, 0)">
            <rect width={8 * unit} height={8 * unit} fill="hsl(var(--chart-comparison-a))" opacity="0.6" />
            <text x={11 * unit} y={7 * unit} fontSize={7.5 * unit} className="fill-foreground">
              {sameAxis ? 'Only in A' : 'Plan A'}
            </text>
          </g>
          <g transform={`translate(0, ${rowStep})`}>
            <rect width={8 * unit} height={8 * unit} fill="hsl(var(--chart-comparison-b))" opacity="0.6" />
            <text x={11 * unit} y={7 * unit} fontSize={7.5 * unit} className="fill-foreground">
              {sameAxis ? 'Only in B' : 'Plan B'}
            </text>
          </g>
          <g transform={`translate(0, ${2 * rowStep})`}>
            <rect width={8 * unit} height={8 * unit} className="fill-muted-foreground" opacity="0.18" />
            <text x={11 * unit} y={7 * unit} fontSize={7.5 * unit} className="fill-foreground">Overlap</text>
          </g>
          <g transform={`translate(0, ${3 * rowStep})`}>
            <line
              x1={0} y1={4 * unit} x2={8 * unit} y2={4 * unit}
              stroke="hsl(var(--chart-comparison-a))"
              strokeWidth={1.7 * unit}
              strokeDasharray={showDerivedA ? `${2.5 * unit} ${1.5 * unit}` : undefined}
            />
            <text x={11 * unit} y={7 * unit} fontSize={7.5 * unit} className="fill-foreground">
              {showDerivedA ? 'Jaws A (derived)' : 'Jaws A'}
            </text>
          </g>
          <g transform={`translate(0, ${4 * rowStep})`}>
            <line
              x1={0} y1={4 * unit} x2={8 * unit} y2={4 * unit}
              stroke="hsl(var(--chart-comparison-b))"
              strokeWidth={1.7 * unit}
              strokeDasharray={showDerivedB ? `${2.5 * unit} ${1.5 * unit}` : undefined}
            />
            <text x={11 * unit} y={7 * unit} fontSize={7.5 * unit} className="fill-foreground">
              {showDerivedB ? 'Jaws B (derived)' : 'Jaws B'}
            </text>
          </g>
        </g>
      </svg>

      {/* Stats summary */}
      {sameAxis ? (
        <div className="grid grid-cols-3 gap-2 text-xs">
          <div className="rounded bg-muted/50 p-1.5 text-center">
            <span className="text-muted-foreground">Only A:</span>
            <span className="ml-1 font-mono">{stats.totalDiffA.toFixed(0)}mm²</span>
          </div>
          <div className="rounded bg-muted/50 p-1.5 text-center">
            <span className="text-muted-foreground">Only B:</span>
            <span className="ml-1 font-mono">{stats.totalDiffB.toFixed(0)}mm²</span>
          </div>
          <div className="rounded bg-muted/50 p-1.5 text-center">
            <span className="text-muted-foreground">Max Δ:</span>
            <span className="ml-1 font-mono">{stats.maxDelta.toFixed(1)}mm</span>
          </div>
        </div>
      ) : (
        <p className="text-center text-xs text-muted-foreground">
          Orthogonal MLC axes (MLC{mlcAxisA} vs MLC{mlcAxisB}) — overlaid BEV apertures shown without leaf-pair subtraction.
        </p>
      )}
    </div>
  );
}
