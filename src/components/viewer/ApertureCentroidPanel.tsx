import { useMemo, useRef, useState } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  Legend,
} from 'recharts';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ChartExportButton } from '@/components/ui/exportable-chart';
import {
  ChartFocusButton,
  ChartFocusFooter,
  ChartFocusOverlay,
  useChartFocus,
} from '@/components/ui/chart-focus';
import { cn } from '@/lib/utils';
import type { Beam, BeamMetrics } from '@/lib/dicom/types';

interface ApertureCentroidPanelProps {
  beam: Beam;
  beamMetrics?: BeamMetrics;
  currentIndex: number;
  patientPosition?: string;
  height?: number;
}

const fmt2 = (v?: number | null) => (v != null && Number.isFinite(v) ? v.toFixed(1) : '—');

export function ApertureCentroidPanel({
  beam,
  beamMetrics,
  currentIndex,
  patientPosition,
  height = 200,
}: ApertureCentroidPanelProps) {
  const chartRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<'bev' | 'patient'>('bev');
  const { isFocused, toggle, close, focusClassName, focusHeightClassName } = useChartFocus();

  const cpMetrics = useMemo(
    () => beamMetrics?.controlPointMetrics ?? [],
    [beamMetrics?.controlPointMetrics]
  );
  const currentMetric = cpMetrics[currentIndex];
  const currentCP = beam.controlPoints[currentIndex];
  const hasIsocenter = Boolean(currentCP?.isocenterPosition ?? beam.controlPoints[0]?.isocenterPosition);

  const chartData = useMemo(
    () =>
      beam.controlPoints.map((cp, i) => {
        const cpm = cpMetrics[i];
        return {
          index: i + 1,
          gantry: cp.gantryAngle,
          bevX: cpm?.centroidBEV ? Number(cpm.centroidBEV[0].toFixed(2)) : null,
          bevY: cpm?.centroidBEV ? Number(cpm.centroidBEV[1].toFixed(2)) : null,
          patX: cpm?.centroidPatient ? Number(cpm.centroidPatient[0].toFixed(2)) : null,
          patY: cpm?.centroidPatient ? Number(cpm.centroidPatient[1].toFixed(2)) : null,
          patZ: cpm?.centroidPatient ? Number(cpm.centroidPatient[2].toFixed(2)) : null,
        };
      }),
    [beam.controlPoints, cpMetrics]
  );

  const curBev = currentMetric?.centroidBEV ?? null;
  const curPat = currentMetric?.centroidPatient ?? null;
  const meanBev = beamMetrics?.meanCentroidBEV ?? null;
  const meanPat = beamMetrics?.meanCentroidPatient ?? null;
  const posLabel = patientPosition ? patientPosition : 'HFS (default)';

  return (
    <>
      <ChartFocusOverlay open={isFocused} onClose={close} />
      <div ref={chartRef} className={cn('rounded-lg border bg-card p-4 space-y-3', focusClassName)}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h4 className="text-sm font-medium flex items-center gap-2">
              <span className="w-1 h-4 bg-primary rounded-full" />
              Aperture Centroid (mm)
            </h4>
            <Badge variant="outline" className="text-[11px] font-mono">
              {posLabel}
            </Badge>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="inline-flex rounded-md border p-0.5 text-xs">
              <Button
                type="button"
                variant={mode === 'bev' ? 'secondary' : 'ghost'}
                size="sm"
                className="h-6 px-2 text-xs"
                onClick={() => setMode('bev')}
              >
                BEV (X, Y)
              </Button>
              <Button
                type="button"
                variant={mode === 'patient' ? 'secondary' : 'ghost'}
                size="sm"
                className="h-6 px-2 text-xs"
                onClick={() => setMode('patient')}
                disabled={!hasIsocenter}
              >
                Patient (x, y, z)
              </Button>
            </div>
            <ChartExportButton chartRef={chartRef} filename="aperture_centroid" />
            <ChartFocusButton isFocused={isFocused} onToggle={toggle} />
          </div>
        </div>

        {/* Current CP & Beam Mean Readout */}
        <div className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-md border bg-muted/30 p-2.5">
            <span className="text-muted-foreground">CP {currentIndex + 1} BEV (rel. iso)</span>
            <p className="mt-0.5 font-mono font-semibold">
              {curBev ? `(${fmt2(curBev[0])}, ${fmt2(curBev[1])}) mm` : 'Closed aperture'}
            </p>
          </div>
          <div className="rounded-md border bg-muted/30 p-2.5">
            <span className="text-muted-foreground">CP {currentIndex + 1} Patient (abs. LPS)</span>
            <p className="mt-0.5 font-mono font-semibold">
              {curPat
                ? `(${fmt2(curPat[0])}, ${fmt2(curPat[1])}, ${fmt2(curPat[2])}) mm`
                : hasIsocenter
                  ? 'Closed aperture'
                  : 'No isocentre in DICOM'}
            </p>
          </div>
          <div className="rounded-md border bg-muted/30 p-2.5">
            <span className="text-muted-foreground">Beam MU-weighted BEV</span>
            <p className="mt-0.5 font-mono font-semibold">
              {meanBev ? `(${fmt2(meanBev[0])}, ${fmt2(meanBev[1])}) mm` : '—'}
            </p>
          </div>
          <div className="rounded-md border bg-muted/30 p-2.5">
            <span className="text-muted-foreground">Beam MU-weighted Patient</span>
            <p className="mt-0.5 font-mono font-semibold">
              {meanPat ? `(${fmt2(meanPat[0])}, ${fmt2(meanPat[1])}, ${fmt2(meanPat[2])}) mm` : '—'}
            </p>
          </div>
        </div>

        {/* Per-CP Chart */}
        <div className={cn(focusHeightClassName)} style={isFocused ? undefined : { height }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 5, right: 12, bottom: 5, left: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--chart-grid))" vertical={false} />
              <XAxis
                dataKey="index"
                tick={{ fontSize: 10, fill: 'hsl(var(--foreground))' }}
                tickLine={false}
                axisLine={{ stroke: 'hsl(var(--border))' }}
              />
              <YAxis
                tick={{ fontSize: 10, fill: 'hsl(var(--foreground))' }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v) => `${Number(v).toFixed(0)}`}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'hsl(var(--popover))',
                  borderColor: 'hsl(var(--border))',
                  borderRadius: '0.375rem',
                  fontSize: '12px',
                }}
                labelFormatter={(label, payload) => {
                  const gantry = payload?.[0]?.payload?.gantry;
                  return gantry != null ? `CP ${label} (G ${Number(gantry).toFixed(1)}°)` : `CP ${label}`;
                }}
                formatter={(value: number | null, name: string) => [
                  value != null ? `${value.toFixed(1)} mm` : 'Closed',
                  name,
                ]}
              />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              {mode === 'bev' && (
                <ReferenceLine y={0} stroke="hsl(var(--muted-foreground))" strokeDasharray="2 2" opacity={0.5} />
              )}
              <ReferenceLine
                x={currentIndex + 1}
                stroke="hsl(var(--primary))"
                strokeDasharray="3 3"
                strokeWidth={1.5}
              />
              {mode === 'bev' ? (
                <>
                  <Line type="monotone" dataKey="bevX" name="BEV X (mm)" stroke="hsl(var(--chart-primary))" strokeWidth={2} dot={false} connectNulls={false} />
                  <Line type="monotone" dataKey="bevY" name="BEV Y (mm)" stroke="hsl(var(--chart-quaternary))" strokeWidth={2} dot={false} connectNulls={false} />
                </>
              ) : (
                <>
                  <Line type="monotone" dataKey="patX" name="Patient x (L, mm)" stroke="hsl(var(--chart-primary))" strokeWidth={2} dot={false} connectNulls={false} />
                  <Line type="monotone" dataKey="patY" name="Patient y (P, mm)" stroke="hsl(var(--chart-tertiary))" strokeWidth={2} dot={false} connectNulls={false} />
                  <Line type="monotone" dataKey="patZ" name="Patient z (S, mm)" stroke="hsl(var(--chart-quaternary))" strokeWidth={2} dot={false} connectNulls={false} />
                </>
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>

        <p className="text-[11px] text-muted-foreground">
          Area-weighted open-aperture centroid at the isocentre plane mapped via IEC 61217. Educational/research use only — not clinically validated.
        </p>
        <ChartFocusFooter isFocused={isFocused} />
      </div>
    </>
  );
}