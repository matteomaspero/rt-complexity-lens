import { useMemo, useRef } from 'react';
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
import { AlertTriangle } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ChartExportButton } from '@/components/ui/exportable-chart';
import {
  ChartFocusButton,
  ChartFocusFooter,
  ChartFocusOverlay,
  useChartFocus,
} from '@/components/ui/chart-focus';
import { cn } from '@/lib/utils';
import { centroidDeltaBEV, centroidDistance3D } from '@/lib/dicom/aperture-centroid';
import type { Beam, ControlPointMetrics } from '@/lib/dicom/types';

interface ComparisonCentroidChartProps {
  beamA: Beam | null;
  beamB: Beam | null;
  controlPointMetricsA: ControlPointMetrics[];
  controlPointMetricsB: ControlPointMetrics[];
  currentCPIndex: number;
  cpIndexB?: number;
  frameOfReferenceStatus?: 'match' | 'mismatch' | 'missing';
  height?: number;
}

export function ComparisonCentroidChart({
  beamA,
  beamB,
  controlPointMetricsA,
  controlPointMetricsB,
  currentCPIndex,
  cpIndexB,
  frameOfReferenceStatus,
  height = 190,
}: ComparisonCentroidChartProps) {
  const chartRef = useRef<HTMLDivElement>(null);
  const focus = useChartFocus();

  const { chartData, maxDist3D, meanDist3D } = useMemo(() => {
    const lenA = beamA?.controlPoints.length ?? 0;
    const lenB = beamB?.controlPoints.length ?? 0;
    const count = Math.min(lenA, lenB);
    const data: Array<{
      index: number;
      dist3D: number | null;
      distBEV: number | null;
    }> = [];
    let max3 = 0;
    let sum3 = 0;
    let n3 = 0;

    for (let i = 0; i < count; i++) {
      const cpmA = controlPointMetricsA[i];
      const cpmB = controlPointMetricsB[i];
      const d3 = centroidDistance3D(cpmA?.centroidPatient, cpmB?.centroidPatient);
      const dBevVec = centroidDeltaBEV(cpmA?.centroidBEV, cpmB?.centroidBEV);
      const dBev = dBevVec ? Math.hypot(dBevVec[0], dBevVec[1]) : null;
      if (d3 !== null) {
        if (d3 > max3) max3 = d3;
        sum3 += d3;
        n3++;
      }
      data.push({
        index: i + 1,
        dist3D: d3 !== null ? Number(d3.toFixed(2)) : null,
        distBEV: dBev !== null ? Number(dBev.toFixed(2)) : null,
      });
    }

    return {
      chartData: data,
      maxDist3D: n3 > 0 ? max3 : null,
      meanDist3D: n3 > 0 ? sum3 / n3 : null,
    };
  }, [beamA, beamB, controlPointMetricsA, controlPointMetricsB]);

  const curMetricA = controlPointMetricsA[currentCPIndex];
  const curMetricB = controlPointMetricsB[cpIndexB ?? currentCPIndex];
  const currentDist3D = centroidDistance3D(curMetricA?.centroidPatient, curMetricB?.centroidPatient);

  return (
    <Card ref={chartRef} className={focus.focusClassName}>
      <ChartFocusOverlay open={focus.isFocused} onClose={focus.close} />
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CardTitle className="text-sm font-medium">Aperture Centroid Difference |Δ| (mm)</CardTitle>
            {frameOfReferenceStatus && frameOfReferenceStatus !== 'match' && (
              <Badge variant="outline" className="gap-1 border-[hsl(var(--status-warning))]/60 text-[11px] text-[hsl(var(--status-warning))]">
                <AlertTriangle className="h-3 w-3" />
                {frameOfReferenceStatus === 'mismatch' ? 'Different FoR' : 'FoR missing'}
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-1">
            <ChartExportButton chartRef={chartRef} filename="centroid_difference_comparison" />
            <ChartFocusButton isFocused={focus.isFocused} onToggle={focus.toggle} />
          </div>
        </div>
        <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
          <span>
            Current |Δ|: <span className="font-mono font-medium text-foreground">{currentDist3D !== null ? `${currentDist3D.toFixed(1)} mm` : '—'}</span>
          </span>
          <span>
            Mean |Δ|: <span className="font-mono font-medium text-foreground">{meanDist3D !== null ? `${meanDist3D.toFixed(1)} mm` : '—'}</span>
          </span>
          <span>
            Max |Δ|: <span className="font-mono font-medium text-foreground">{maxDist3D !== null ? `${maxDist3D.toFixed(1)} mm` : '—'}</span>
          </span>
        </div>
      </CardHeader>
      <CardContent className={cn('pt-0', focus.focusContentClassName)}>
        {chartData.length === 0 ? (
          <div className="flex h-36 items-center justify-center text-xs text-muted-foreground">
            Matched beams in both plans are required to plot centroid distance across control points.
          </div>
        ) : (
          <div className={cn(focus.focusHeightClassName)} style={focus.isFocused ? undefined : { height }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 5, right: 10, bottom: 5, left: 4 }}>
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
                  labelFormatter={(label) => `CP ${label}`}
                  formatter={(value: number | null, name: string) => [
                    value != null ? `${value.toFixed(2)} mm` : '—',
                    name,
                  ]}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <ReferenceLine x={currentCPIndex + 1} stroke="hsl(var(--primary))" strokeDasharray="3 3" strokeWidth={1.5} />
                <Line type="monotone" dataKey="dist3D" name="3D Patient |Δ| (mm)" stroke="hsl(var(--chart-comparison-a))" strokeWidth={2} dot={false} connectNulls={false} />
                <Line type="monotone" dataKey="distBEV" name="BEV |Δ| (mm)" stroke="hsl(var(--chart-comparison-b))" strokeWidth={1.5} strokeDasharray="4 2" dot={false} connectNulls={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
        <ChartFocusFooter isFocused={focus.isFocused} />
      </CardContent>
    </Card>
  );
}