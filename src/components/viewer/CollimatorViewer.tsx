import { useMemo } from 'react';
import { Info } from 'lucide-react';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import type { JawPositions, MLCAxis } from '@/lib/dicom/types';
import { hasJawAxisBounds, isJawDerived, isJawPresent } from '@/lib/dicom/jaw-utils';

interface CollimatorViewerProps {
  collimatorAngle: number;
  jawPositions: JawPositions;
  mlcAxis?: MLCAxis;
  size?: number;
}

export function CollimatorViewer({
  collimatorAngle,
  jawPositions,
  mlcAxis = 'X',
  size = 160,
}: CollimatorViewerProps) {
  const center = size / 2;
  const hasRealX = isJawPresent(jawPositions, 'x');
  const hasRealY = isJawPresent(jawPositions, 'y');
  const hasDerivedX = !hasRealX && isJawDerived(jawPositions, 'x') && jawPositions.x2 > jawPositions.x1;
  const hasDerivedY = !hasRealY && isJawDerived(jawPositions, 'y') && jawPositions.y2 > jawPositions.y1;
  const hasX = hasJawAxisBounds(jawPositions, 'x');
  const hasY = hasJawAxisBounds(jawPositions, 'y');
  const hasAnyBounds = hasX || hasY;

  // Generate tick marks every 45 degrees
  const tickMarks = useMemo(() => {
    const marks: Array<{ angle: number; x1: number; y1: number; x2: number; y2: number; label: string }> = [];
    const radius = size / 2 - 10;

    for (let angle = 0; angle < 360; angle += 45) {
      const rad = ((angle - 90) * Math.PI) / 180;
      const tickLength = angle % 90 === 0 ? 8 : 4;

      marks.push({
        angle,
        x1: center + (radius - tickLength) * Math.cos(rad),
        y1: center + (radius - tickLength) * Math.sin(rad),
        x2: center + radius * Math.cos(rad),
        y2: center + radius * Math.sin(rad),
        label: angle % 90 === 0 ? `${angle}°` : '',
      });
    }

    return marks;
  }, [center, size]);

  if (!hasAnyBounds) {
    return (
      <div className="flex flex-col items-center">
        <div className="mb-2 flex items-center gap-1">
          <span className="text-xs font-medium text-muted-foreground">Collimator</span>
        </div>
        <div 
          className="flex items-center justify-center rounded-md border bg-muted/30"
          style={{ width: size, height: size }}
        >
          <span className="text-xs text-muted-foreground">No jaw data</span>
        </div>
      </div>
    );
  }

  const maxExtent = Math.max(
    100,
    hasX ? Math.max(Math.abs(jawPositions.x1), Math.abs(jawPositions.x2)) : 0,
    hasY ? Math.max(Math.abs(jawPositions.y1), Math.abs(jawPositions.y2)) : 0
  );
  const scale = (size / 2 - 22) / maxExtent;

  const angleRad = (collimatorAngle * Math.PI) / 180;

  const xLeft = hasX ? center + jawPositions.x1 * scale : center - 24;
  const xRight = hasX ? center + jawPositions.x2 * scale : center + 24;
  // +Y is cranial (up in SVG -> smaller SVG y)
  const yTop = hasY ? center - jawPositions.y2 * scale : center - 24;
  const yBot = hasY ? center - jawPositions.y1 * scale : center + 24;
  const fieldWidth = Math.max(1, xRight - xLeft);
  const fieldHeight = Math.max(1, yBot - yTop);
  const fieldArea =
    hasX && hasY
      ? ((jawPositions.x2 - jawPositions.x1) * (jawPositions.y2 - jawPositions.y1)) / 100
      : null;
  const isEstimatedArea = hasDerivedX || hasDerivedY;

  return (
    <div className="flex flex-col items-center">
      <div className="mb-2 flex items-center gap-1">
        <span className="text-xs font-medium text-muted-foreground">Collimator</span>
        <Tooltip>
          <TooltipTrigger asChild>
            <Info className="h-3 w-3 cursor-help text-muted-foreground" />
          </TooltipTrigger>
          <TooltipContent side="top" className="max-w-xs">
            <div className="space-y-1">
              <p className="font-medium">IEC 61217 Collimator Angle</p>
              <p className="text-xs">
                {mlcAxis === 'Y'
                  ? 'MLCY: leaves travel along IEC Y (parallel to gantry axis at 0°). Solid edges = physical jaws; dashed = derived from MLC.'
                  : 'MLCX: leaves travel along IEC X (perpendicular to gantry axis at 0°). Solid edges = physical jaws; dashed = derived from MLC.'}
                Positive rotation is clockwise when viewed from the radiation source.
              </p>
            </div>
          </TooltipContent>
        </Tooltip>
      </div>

      <svg width={size} height={size} className="overflow-visible">
        {/* Outer circle */}
        <circle
          cx={center}
          cy={center}
          r={size / 2 - 10}
          fill="none"
          stroke="hsl(var(--border))"
          strokeWidth="1"
        />

        {/* Tick marks */}
        {tickMarks.map((tick) => (
          <g key={tick.angle}>
            <line
              x1={tick.x1}
              y1={tick.y1}
              x2={tick.x2}
              y2={tick.y2}
              stroke="hsl(var(--foreground))"
              strokeWidth={tick.angle % 90 === 0 ? 1.5 : 0.5}
              opacity={tick.angle % 90 === 0 ? 0.6 : 0.3}
            />
          </g>
        ))}

        {/* Rotated field rectangle */}
        <g transform={`rotate(${collimatorAngle}, ${center}, ${center})`}>
          {/* Field interior tint */}
          <rect
            x={xLeft}
            y={yTop}
            width={fieldWidth}
            height={fieldHeight}
            fill="hsl(var(--chart-secondary) / 0.25)"
          />

          {/* X jaw edges (left/right): solid if real, dashed if derived */}
          {hasX && (
            <g data-jaw-axis="x" data-jaw-kind={hasRealX ? 'real' : 'derived'}>
              <line
                x1={xLeft}
                y1={yTop}
                x2={xLeft}
                y2={yBot}
                stroke="hsl(var(--chart-secondary))"
                strokeWidth="2"
                strokeDasharray={hasRealX ? undefined : '4,2'}
              />
              <line
                x1={xRight}
                y1={yTop}
                x2={xRight}
                y2={yBot}
                stroke="hsl(var(--chart-secondary))"
                strokeWidth="2"
                strokeDasharray={hasRealX ? undefined : '4,2'}
              />
            </g>
          )}

          {/* Y jaw edges (top/bottom): solid if real, dashed if derived */}
          {hasY && (
            <g data-jaw-axis="y" data-jaw-kind={hasRealY ? 'real' : 'derived'}>
              <line
                x1={xLeft}
                y1={yTop}
                x2={xRight}
                y2={yTop}
                stroke="hsl(var(--chart-secondary))"
                strokeWidth="2"
                strokeDasharray={hasRealY ? undefined : '4,2'}
              />
              <line
                x1={xLeft}
                y1={yBot}
                x2={xRight}
                y2={yBot}
                stroke="hsl(var(--chart-secondary))"
                strokeWidth="2"
                strokeDasharray={hasRealY ? undefined : '4,2'}
              />
            </g>
          )}

          {/* Cross-hairs */}
          <line
            x1={Math.min(center, xLeft) - 5}
            y1={center}
            x2={Math.max(center, xRight) + 5}
            y2={center}
            stroke="hsl(var(--chart-primary))"
            strokeWidth="1"
            strokeDasharray="3,2"
          />
          <line
            x1={center}
            y1={Math.min(center, yTop) - 5}
            x2={center}
            y2={Math.max(center, yBot) + 5}
            stroke="hsl(var(--chart-primary))"
            strokeWidth="1"
            strokeDasharray="3,2"
          />

          {/* MLC leaf-travel direction indicator */}
          {mlcAxis === 'Y' ? (
            <line
              x1={xRight + 4}
              y1={center - 12}
              x2={xRight + 4}
              y2={center + 12}
              stroke="hsl(var(--muted-foreground))"
              strokeWidth="2"
              strokeLinecap="round"
            />
          ) : (
            <line
              x1={center - 12}
              y1={yTop - 4}
              x2={center + 12}
              y2={yTop - 4}
              stroke="hsl(var(--muted-foreground))"
              strokeWidth="2"
              strokeLinecap="round"
            />
          )}
        </g>

        {/* Current angle indicator */}
        <circle
          cx={center + (size / 2 - 20) * Math.cos(angleRad - Math.PI / 2)}
          cy={center + (size / 2 - 20) * Math.sin(angleRad - Math.PI / 2)}
          r="4"
          className="fill-primary"
        />
      </svg>

      {/* Angle and field info */}
      <div className="mt-2 text-center">
        <span className="font-mono text-lg font-semibold tabular-nums">
          {collimatorAngle.toFixed(1)}°
        </span>
      </div>

      {/* Jaw positions */}
      <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <div className="flex justify-between gap-2">
          <span>X1:</span>
          <span className="font-mono">{hasRealX ? `${jawPositions.x1.toFixed(1)} mm` : '—'}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span>X2:</span>
          <span className="font-mono">{hasRealX ? `${jawPositions.x2.toFixed(1)} mm` : '—'}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span>Y1:</span>
          <span className="font-mono">{hasRealY ? `${jawPositions.y1.toFixed(1)} mm` : '—'}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span>Y2:</span>
          <span className="font-mono">{hasRealY ? `${jawPositions.y2.toFixed(1)} mm` : '—'}</span>
        </div>
      </div>
      {(hasDerivedX || hasDerivedY) && (
        <div className="mt-1 text-[11px] text-muted-foreground text-center">
          {hasDerivedX && hasDerivedY
            ? 'X & Y derived from MLC'
            : hasDerivedX
              ? `X derived from MLC (${jawPositions.x1.toFixed(1)}…${jawPositions.x2.toFixed(1)})`
              : `Y derived from MLC (${jawPositions.y1.toFixed(1)}…${jawPositions.y2.toFixed(1)})`}
        </div>
      )}
      {fieldArea !== null && (
        <div className="mt-1 text-xs text-muted-foreground">
          Field: {fieldArea.toFixed(1)} cm²{isEstimatedArea ? ' (est.)' : ''}
        </div>
      )}
    </div>
  );
}
