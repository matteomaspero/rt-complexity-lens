import { useMemo } from 'react';
import type { JawPositions, MLCAxis, MLCLeafPositions } from '@/lib/dicom/types';
import type { MultiPolygon } from '@/lib/dicom/conformality';
import { isJawDerived, isJawPresent, resolveLeafBoundaries } from '@/lib/dicom/jaw-utils';

interface MLCApertureViewerProps {
  mlcPositions: MLCLeafPositions;
  leafWidths: number[];
  leafBoundaries?: number[];
  mlcAxis?: MLCAxis;
  jawPositions: JawPositions;
  width?: number;
  height?: number;
  /** Projected target silhouette in the MLC frame (mm at isocentre) */
  targetOutline?: MultiPolygon;
  targetLabel?: string;
  /** Area-weighted aperture centroid [x, y] in the BEV/MLC frame (mm at isocentre) */
  apertureCentroid?: [number, number] | null;
}

export function MLCApertureViewer({
  mlcPositions,
  leafWidths,
  leafBoundaries,
  mlcAxis = 'X',
  jawPositions,
  width = 400,
  height = 300,
  targetOutline,
  targetLabel,
  apertureCentroid,
}: MLCApertureViewerProps) {

  const { bankA, bankB } = mlcPositions;
  const nLeaves = Math.min(bankA.length, bankB.length);

  const hasRealX = isJawPresent(jawPositions, 'x');
  const hasRealY = isJawPresent(jawPositions, 'y');
  const hasDerivedX = !hasRealX && isJawDerived(jawPositions, 'x') && jawPositions.x2 > jawPositions.x1;
  const hasDerivedY = !hasRealY && isJawDerived(jawPositions, 'y') && jawPositions.y2 > jawPositions.y1;
  const showDerivedBox = !hasRealX && !hasRealY && hasDerivedX && hasDerivedY;

  const bounds = useMemo(
    () => (nLeaves > 0 ? resolveLeafBoundaries(nLeaves, leafWidths, leafBoundaries) : []),
    [nLeaves, leafWidths, leafBoundaries]
  );

  // Frame around active leaves, real jaws, target silhouette, and centroid
  const viewBox = useMemo(() => {
    if (nLeaves === 0) {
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

    if (hasRealX) {
      includeX(jawPositions.x1);
      includeX(jawPositions.x2);
    }
    if (hasRealY) {
      includeY(jawPositions.y1);
      includeY(jawPositions.y2);
    }
    if (showDerivedBox) {
      includeX(jawPositions.x1);
      includeX(jawPositions.x2);
      includeY(jawPositions.y1);
      includeY(jawPositions.y2);
    }

    const realStack: [number, number] | null =
      mlcAxis === 'Y'
        ? (hasRealX ? [jawPositions.x1, jawPositions.x2] : null)
        : (hasRealY ? [jawPositions.y1, jawPositions.y2] : null);

    for (let i = 0; i < nLeaves; i++) {
      if (bankB[i] - bankA[i] <= 0.5) continue;
      if (realStack && (bounds[i + 1] <= realStack[0] || bounds[i] >= realStack[1])) continue;
      if (mlcAxis === 'Y') {
        includeX(bounds[i]);
        includeX(bounds[i + 1]);
        includeY(bankA[i]);
        includeY(bankB[i]);
      } else {
        includeX(bankA[i]);
        includeX(bankB[i]);
        includeY(bounds[i]);
        includeY(bounds[i + 1]);
      }
    }

    // Include the projected target silhouette so it is never clipped out of view
    if (targetOutline) {
      for (const poly of targetOutline) {
        for (const ring of poly) {
          for (const [x, y] of ring) {
            includeX(x);
            includeY(y);
          }
        }
      }
    }
    if (apertureCentroid) {
      includeX(apertureCentroid[0]);
      includeY(apertureCentroid[1]);
    }

    if (!Number.isFinite(minX) || !Number.isFinite(maxX)) {
      minX = -120;
      maxX = 120;
    }
    if (!Number.isFinite(minY) || !Number.isFinite(maxY)) {
      minY = -120;
      maxY = 120;
    }

    const padX = Math.max(25, (maxX - minX) * 0.25);
    const padY = Math.max(25, (maxY - minY) * 0.25);
    minX -= padX;
    maxX += padX;
    minY -= padY;
    maxY += padY;

    const minSpan = 90;
    let spanX = Math.max(minSpan, maxX - minX);
    let spanY = Math.max(minSpan, maxY - minY);
    const aspect = width > 0 && height > 0 ? width / height : 1;
    if (spanX / spanY < aspect) {
      spanX = spanY * aspect;
    } else {
      spanY = spanX / aspect;
    }
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;

    return {
      minX: cx - spanX / 2,
      maxX: cx + spanX / 2,
      minY: cy - spanY / 2,
      maxY: cy + spanY / 2,
    };
  }, [
    nLeaves,
    bankA,
    bankB,
    bounds,
    mlcAxis,
    jawPositions,
    hasRealX,
    hasRealY,
    showDerivedBox,
    targetOutline,
    apertureCentroid,
    width,
    height,
  ]);


  // Generate leaf pair rectangles
  const leafPairs = useMemo(() => {
    if (nLeaves === 0) return [];

    const realStack: [number, number] | null =
      mlcAxis === 'Y'
        ? (hasRealX ? [jawPositions.x1, jawPositions.x2] : null)
        : (hasRealY ? [jawPositions.y1, jawPositions.y2] : null);

    return Array.from({ length: nLeaves }, (_, i) => {
      const low = bounds[i];
      const high = bounds[i + 1];
      const aPos = bankA[i];
      const bPos = bankB[i];
      const exposed = !realStack || (high > realStack[0] && low < realStack[1]);
      return {
        index: i,
        low,
        size: high - low,
        bankA: aPos,
        bankB: bPos,
        opening: bPos - aPos,
        exposed,
      };
    });
  }, [nLeaves, bounds, bankA, bankB, mlcAxis, hasRealX, hasRealY, jawPositions]);

  const vbWidth = viewBox.maxX - viewBox.minX;
  const vbHeight = viewBox.maxY - viewBox.minY;
  const unit = Math.max(vbWidth, vbHeight) / 220;
  const viewBoxStr = `${viewBox.minX} ${viewBox.minY} ${vbWidth} ${vbHeight}`;

  if (nLeaves === 0) {
    return (
      <div 
        className="flex items-center justify-center rounded-md border bg-muted/50"
        style={{ width, height }}
      >
        <p className="text-sm text-muted-foreground">No MLC data available</p>
      </div>
    );
  }

  const jawLegendLabel =
    hasRealX && hasRealY
      ? 'Jaws (X & Y)'
      : hasRealX
        ? 'X jaws'
        : hasRealY
          ? 'Y jaws'
          : showDerivedBox
            ? 'Derived from MLC'
            : null;

  const legendRows =
    2 +
    (jawLegendLabel ? 1 : 0) +
    (targetOutline && targetOutline.length > 0 ? 1 : 0) +
    (apertureCentroid ? 1 : 0);
  const rowStep = 11 * unit;
  let legendRowIdx = 0;

  return (
    <svg
      width={width}
      height={height}
      viewBox={viewBoxStr}
      className="rounded-md border bg-card"
      data-mlc-axis={mlcAxis}
    >
      {/* Background */}
      <rect
        x={viewBox.minX}
        y={viewBox.minY}
        width={vbWidth}
        height={vbHeight}
        className="fill-muted/30"
      />

      {/* Geometry is flipped vertically so cranial (+Y in the MLC frame) is up */}
      <g transform={`translate(0, ${viewBox.minY + viewBox.maxY}) scale(1, -1)`}>
        {/* Leaf pairs */}
        {leafPairs.map((pair) => {
          const leafGap = Math.min(0.4 * unit, pair.size * 0.15);
          const drawSize = Math.max(0.2, pair.size - leafGap);
          const leafOpacity = pair.exposed ? 0.85 : 0.4;
          if (mlcAxis === 'Y') {
            return (
              <g key={pair.index}>
                <rect
                  x={pair.low}
                  y={viewBox.minY}
                  width={drawSize}
                  height={Math.max(0, pair.bankA - viewBox.minY)}
                  className="fill-[hsl(var(--mlc-bank-a))]"
                  opacity={leafOpacity}
                />
                <rect
                  x={pair.low}
                  y={pair.bankB}
                  width={drawSize}
                  height={Math.max(0, viewBox.maxY - pair.bankB)}
                  className="fill-[hsl(var(--mlc-bank-b))]"
                  opacity={leafOpacity}
                />
                {pair.exposed && pair.opening > 0 && (
                  <rect
                    x={pair.low}
                    y={pair.bankA}
                    width={drawSize}
                    height={pair.opening}
                    className="fill-[hsl(var(--mlc-aperture))]"
                    opacity="0.22"
                  />
                )}
              </g>
            );
          }
          return (
            <g key={pair.index}>
              <rect
                x={viewBox.minX}
                y={pair.low}
                width={Math.max(0, pair.bankA - viewBox.minX)}
                height={drawSize}
                className="fill-[hsl(var(--mlc-bank-a))]"
                opacity={leafOpacity}
              />
              <rect
                x={pair.bankB}
                y={pair.low}
                width={Math.max(0, viewBox.maxX - pair.bankB)}
                height={drawSize}
                className="fill-[hsl(var(--mlc-bank-b))]"
                opacity={leafOpacity}
              />
              {pair.exposed && pair.opening > 0 && (
                <rect
                  x={pair.bankA}
                  y={pair.low}
                  width={pair.opening}
                  height={drawSize}
                  className="fill-[hsl(var(--mlc-aperture))]"
                  opacity="0.22"
                />
              )}
            </g>
          );
        })}

        {/* Real X jaws: shaded outer regions + solid boundary lines */}
        {hasRealX && (
          <g data-jaw-axis="x" data-jaw-kind="real">
            {jawPositions.x1 > viewBox.minX && (
              <rect
                x={viewBox.minX}
                y={viewBox.minY}
                width={jawPositions.x1 - viewBox.minX}
                height={vbHeight}
                fill="hsl(var(--foreground))"
                opacity="0.14"
              />
            )}
            {jawPositions.x2 < viewBox.maxX && (
              <rect
                x={jawPositions.x2}
                y={viewBox.minY}
                width={viewBox.maxX - jawPositions.x2}
                height={vbHeight}
                fill="hsl(var(--foreground))"
                opacity="0.14"
              />
            )}
            <line
              x1={jawPositions.x1}
              y1={hasRealY ? jawPositions.y1 : viewBox.minY}
              x2={jawPositions.x1}
              y2={hasRealY ? jawPositions.y2 : viewBox.maxY}
              stroke="hsl(var(--foreground))"
              strokeWidth={1.6 * unit}
              opacity="0.85"
            />
            <line
              x1={jawPositions.x2}
              y1={hasRealY ? jawPositions.y1 : viewBox.minY}
              x2={jawPositions.x2}
              y2={hasRealY ? jawPositions.y2 : viewBox.maxY}
              stroke="hsl(var(--foreground))"
              strokeWidth={1.6 * unit}
              opacity="0.85"
            />
          </g>
        )}

        {/* Real Y jaws: shaded outer regions + solid boundary lines */}
        {hasRealY && (
          <g data-jaw-axis="y" data-jaw-kind="real">
            {jawPositions.y1 > viewBox.minY && (
              <rect
                x={viewBox.minX}
                y={viewBox.minY}
                width={vbWidth}
                height={jawPositions.y1 - viewBox.minY}
                fill="hsl(var(--foreground))"
                opacity="0.14"
              />
            )}
            {jawPositions.y2 < viewBox.maxY && (
              <rect
                x={viewBox.minX}
                y={jawPositions.y2}
                width={vbWidth}
                height={viewBox.maxY - jawPositions.y2}
                fill="hsl(var(--foreground))"
                opacity="0.14"
              />
            )}
            <line
              x1={hasRealX ? jawPositions.x1 : viewBox.minX}
              y1={jawPositions.y1}
              x2={hasRealX ? jawPositions.x2 : viewBox.maxX}
              y2={jawPositions.y1}
              stroke="hsl(var(--foreground))"
              strokeWidth={1.6 * unit}
              opacity="0.85"
            />
            <line
              x1={hasRealX ? jawPositions.x1 : viewBox.minX}
              y1={jawPositions.y2}
              x2={hasRealX ? jawPositions.x2 : viewBox.maxX}
              y2={jawPositions.y2}
              stroke="hsl(var(--foreground))"
              strokeWidth={1.6 * unit}
              opacity="0.85"
            />
          </g>
        )}

        {/* Derived bounding box only when plan has no physical jaws on either axis */}
        {showDerivedBox && (
          <rect
            data-jaw-kind="derived"
            x={jawPositions.x1}
            y={jawPositions.y1}
            width={jawPositions.x2 - jawPositions.x1}
            height={jawPositions.y2 - jawPositions.y1}
            fill="none"
            stroke="hsl(var(--foreground))"
            strokeWidth={1.1 * unit}
            strokeDasharray={`${4 * unit} ${2.5 * unit}`}
            opacity="0.55"
          />
        )}

        {/* Projected target outline (RTSTRUCT BEV silhouette) */}
        {targetOutline?.map((poly, pi) =>
          poly.map((ring, ri) => (
            <polygon
              key={`t-${pi}-${ri}`}
              points={ring.map(([x, y]) => `${x},${y}`).join(' ')}
              fill="hsl(var(--primary))"
              fillOpacity="0.12"
              stroke="hsl(var(--primary))"
              strokeWidth={1.2 * unit}
            />
          ))
        )}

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

        {/* Aperture centroid marker */}
        {apertureCentroid && (
          <g aria-label="Aperture centroid">
            <circle
              cx={apertureCentroid[0]}
              cy={apertureCentroid[1]}
              r={2.2 * unit}
              fill="hsl(var(--status-warning))"
              stroke="hsl(var(--background))"
              strokeWidth={0.8 * unit}
            />
            <line
              x1={apertureCentroid[0] - 4.5 * unit}
              y1={apertureCentroid[1]}
              x2={apertureCentroid[0] + 4.5 * unit}
              y2={apertureCentroid[1]}
              stroke="hsl(var(--status-warning))"
              strokeWidth={1.1 * unit}
            />
            <line
              x1={apertureCentroid[0]}
              y1={apertureCentroid[1] - 4.5 * unit}
              x2={apertureCentroid[0]}
              y2={apertureCentroid[1] + 4.5 * unit}
              stroke="hsl(var(--status-warning))"
              strokeWidth={1.1 * unit}
            />
          </g>
        )}
      </g>

      {/* Axis labels (unflipped) */}
      <text
        x={viewBox.minX + 5 * unit}
        y={viewBox.minY + 10 * unit}
        fontSize={7.5 * unit}
        className="fill-muted-foreground"
      >
        {mlcAxis === 'Y' ? 'Y+ leaf travel' : 'Y+ cranial'}
      </text>
      <text
        x={viewBox.maxX - 5 * unit}
        y={viewBox.maxY - 5 * unit}
        textAnchor="end"
        fontSize={7.5 * unit}
        className="fill-muted-foreground"
      >
        {mlcAxis === 'Y' ? 'X jaw / stack (mm)' : 'X leaf travel (mm)'}
      </text>

      {/* Legend */}
      <g transform={`translate(${viewBox.minX + 6 * unit}, ${viewBox.maxY - (legendRows * rowStep + 6 * unit)})`}>
        <rect
          x={-3 * unit}
          y={-3 * unit}
          width={68 * unit}
          height={legendRows * rowStep + 4 * unit}
          rx={3 * unit}
          className="fill-card"
          opacity="0.82"
        />
        {(() => {
          const y0 = legendRowIdx++ * rowStep;
          return (
            <g transform={`translate(0, ${y0})`}>
              <rect width={8 * unit} height={8 * unit} className="fill-[hsl(var(--mlc-bank-a))]" opacity="0.85" />
              <text x={11 * unit} y={7 * unit} fontSize={7.5 * unit} className="fill-foreground">
                {mlcAxis === 'Y' ? 'Bank A (Y1)' : 'Bank A'}
              </text>
            </g>
          );
        })()}
        {(() => {
          const y1 = legendRowIdx++ * rowStep;
          return (
            <g transform={`translate(0, ${y1})`}>
              <rect width={8 * unit} height={8 * unit} className="fill-[hsl(var(--mlc-bank-b))]" opacity="0.85" />
              <text x={11 * unit} y={7 * unit} fontSize={7.5 * unit} className="fill-foreground">
                {mlcAxis === 'Y' ? 'Bank B (Y2)' : 'Bank B'}
              </text>
            </g>
          );
        })()}
        {jawLegendLabel && (() => {
          const yj = legendRowIdx++ * rowStep;
          return (
            <g transform={`translate(0, ${yj})`}>
              <line
                x1={0}
                y1={4 * unit}
                x2={8 * unit}
                y2={4 * unit}
                stroke="hsl(var(--foreground))"
                strokeWidth={1.6 * unit}
                strokeDasharray={showDerivedBox ? `${2.5 * unit} ${1.5 * unit}` : undefined}
              />
              <text x={11 * unit} y={7 * unit} fontSize={7.5 * unit} className="fill-foreground">
                {jawLegendLabel}
              </text>
            </g>
          );
        })()}
        {targetOutline && targetOutline.length > 0 && (() => {
          const yt = legendRowIdx++ * rowStep;
          return (
            <g transform={`translate(0, ${yt})`}>
              <rect
                width={8 * unit}
                height={8 * unit}
                fill="hsl(var(--primary))"
                fillOpacity="0.12"
                stroke="hsl(var(--primary))"
                strokeWidth={0.9 * unit}
              />
              <text x={11 * unit} y={7 * unit} fontSize={7.5 * unit} className="fill-foreground">
                {targetLabel || 'Target (BEV)'}
              </text>
            </g>
          );
        })()}
        {apertureCentroid && (() => {
          const yc = legendRowIdx++ * rowStep;
          return (
            <g transform={`translate(0, ${yc})`}>
              <circle cx={4 * unit} cy={4 * unit} r={2.4 * unit} fill="hsl(var(--status-warning))" />
              <text x={11 * unit} y={7 * unit} fontSize={7.5 * unit} className="fill-foreground">
                Centroid
              </text>
            </g>
          );
        })()}
      </g>
    </svg>
  );
}

