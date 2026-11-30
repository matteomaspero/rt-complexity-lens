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
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ChartExportButton } from '@/components/ui/exportable-chart';
import {
  ChartFocusButton,
  ChartFocusFooter,
  ChartFocusOverlay,
  useChartFocus,
} from '@/components/ui/chart-focus';
import { cn } from '@/lib/utils';
import type { Beam, BeamMetrics } from '@/lib/dicom/types';

interface ComparisonDeliveryChartProps {
  beamA: Beam | null;
  beamB: Beam | null;
  metricsA?: BeamMetrics;
  metricsB?: BeamMetrics;
  currentCPIndex: number;
  cpIndexB?: number;
  height?: number;
}

export function ComparisonDeliveryChart({
  beamA,
  beamB,
  metricsA,
  metricsB,
  currentCPIndex,
  cpIndexB,
  height = 180,
}: ComparisonDeliveryChartProps) {
  const chartRef = useRef<HTMLDivElement>(null);
  const focus_chartRef = useChartFocus();
  // Prepare aperture area data
  const apertureData = useMemo(() => {
    const cpsA = metricsA?.controlPointMetrics ?? [];
    const cpsB = metricsB?.controlPointMetrics ?? [];
    const maxCPs = Math.max(
      cpsA.length,
      cpsB.length
    );
    const data: Array<{
      index: number;
      areaA: number | null;
      areaB: number | null;
    }> = [];

    for (let i = 0; i < maxCPs; i++) {
      const cpA = cpsA[i];
      const cpB = cpsB[i];
      
      data.push({
        index: i + 1,
        areaA: cpA ? cpA.apertureArea / 100 : null, // Convert to cm²
        areaB: cpB ? cpB.apertureArea / 100 : null,
      });
    }

    return data;
  }, [metricsA, metricsB]);

  // Prepare gantry angle data
  const gantryData = useMemo(() => {
    const cpsA = beamA?.controlPoints ?? [];
    const cpsB = beamB?.controlPoints ?? [];
    const maxCPs = Math.max(cpsA.length, cpsB.length);
    const data: Array<{
      index: number;
      gantryA: number | null;
      gantryB: number | null;
    }> = [];

    for (let i = 0; i < maxCPs; i++) {
      const cpA = cpsA[i];
      const cpB = cpsB[i];
      
      data.push({
        index: i + 1,
        gantryA: cpA ? cpA.gantryAngle : null,
        gantryB: cpB ? cpB.gantryAngle : null,
      });
    }

    return data;
  }, [beamA, beamB]);

  // Prepare LSV/AAV complexity data
  const complexityData = useMemo(() => {
    const cpsA = metricsA?.controlPointMetrics ?? [];
    const cpsB = metricsB?.controlPointMetrics ?? [];
    const maxCPs = Math.max(
      cpsA.length,
      cpsB.length
    );
    const data: Array<{
      index: number;
      lsvA: number | null;
      lsvB: number | null;
      aavA: number | null;
      aavB: number | null;
    }> = [];

    for (let i = 0; i < maxCPs; i++) {
      const cpA = cpsA[i];
      const cpB = cpsB[i];
      
      data.push({
        index: i + 1,
        lsvA: cpA ? cpA.apertureLSV : null,
        lsvB: cpB ? cpB.apertureLSV : null,
        aavA: cpA ? cpA.apertureAAV : null,
        aavB: cpB ? cpB.apertureAAV : null,
      });
    }

    return data;
  }, [metricsA, metricsB]);

  const tooltipStyle = {
    backgroundColor: 'hsl(var(--card))',
    border: '1px solid hsl(var(--border))',
    borderRadius: '6px',
    fontSize: '12px',
  };

  return (
    <Card ref={chartRef} className={focus_chartRef.focusClassName}>
      <ChartFocusOverlay open={focus_chartRef.isFocused} onClose={focus_chartRef.close} />
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-medium">Delivery Comparison</CardTitle>
          <ChartExportButton chartRef={chartRef} filename="delivery_comparison" />
          <ChartFocusButton isFocused={focus_chartRef.isFocused} onToggle={focus_chartRef.toggle} />
        </div>
      </CardHeader>
      <CardContent className={cn("pt-0", focus_chartRef.focusContentClassName)}>
        <Tabs defaultValue="aperture" className="w-full">
          <TabsList className="mb-2 h-8">
            <TabsTrigger value="aperture" className="text-xs">Aperture</TabsTrigger>
            <TabsTrigger value="gantry" className="text-xs">Gantry</TabsTrigger>
            <TabsTrigger value="complexity" className="text-xs">Complexity</TabsTrigger>
          </TabsList>

          {/* Aperture Area Chart */}
          <TabsContent value="aperture" className="mt-0">
            <div className={cn(focus_chartRef.focusHeightClassName)} style={focus_chartRef.isFocused ? undefined : { height: height }}>
              <ResponsiveContainer width="100%" height="100%">
              <LineChart data={apertureData} margin={{ top: 5, right: 10, bottom: 5, left: 10 }}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="hsl(var(--chart-grid))"
                  vertical={false}
                />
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
                  tickFormatter={(v) => `${v.toFixed(0)}`}
                  label={{
                    value: 'cm²',
                    angle: -90,
                    position: 'insideLeft',
                    fontSize: 10,
                    fill: 'hsl(var(--muted-foreground))',
                  }}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value: number | null, name: string) => {
                    if (value === null) return ['N/A', name];
                    const label = name === 'areaA' ? 'Plan A' : 'Plan B';
                    return [`${value.toFixed(1)} cm²`, label];
                  }}
                  labelFormatter={(label) => `CP ${label}`}
                />
                <Legend
                  verticalAlign="top"
                  height={24}
                  formatter={(value) => (value === 'areaA' ? 'Plan A' : 'Plan B')}
                />
                <Line
                  type="monotone"
                  dataKey="areaA"
                  name="areaA"
                  stroke="hsl(var(--chart-comparison-a))"
                  strokeWidth={2}
                  dot={false}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="areaB"
                  name="areaB"
                  stroke="hsl(var(--chart-comparison-b))"
                  strokeWidth={2}
                  dot={false}
                  connectNulls
                />
                <ReferenceLine
                  x={currentCPIndex + 1}
                  stroke={cpIndexB != null ? 'hsl(var(--chart-comparison-a))' : 'hsl(var(--foreground))'}
                  strokeWidth={1.5}
                  strokeDasharray="4 2"
                  opacity={0.5}
                />
                {cpIndexB != null && cpIndexB !== currentCPIndex && (
                  <ReferenceLine
                    x={cpIndexB + 1}
                    stroke="hsl(var(--chart-comparison-b))"
                    strokeWidth={1.5}
                    strokeDasharray="4 2"
                    opacity={0.5}
                  />
                )}
              </LineChart>
            </ResponsiveContainer>
            </div>
          </TabsContent>

          {/* Gantry Angle Chart */}
          <TabsContent value="gantry" className="mt-0">
            <div className={cn(focus_chartRef.focusHeightClassName)} style={focus_chartRef.isFocused ? undefined : { height: height }}>
              <ResponsiveContainer width="100%" height="100%">
              <LineChart data={gantryData} margin={{ top: 5, right: 10, bottom: 5, left: 10 }}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="hsl(var(--chart-grid))"
                  vertical={false}
                />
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
                  domain={[0, 360]}
                  tickFormatter={(v) => `${v}°`}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value: number | null, name: string) => {
                    if (value === null) return ['N/A', name];
                    const label = name === 'gantryA' ? 'Plan A' : 'Plan B';
                    return [`${value.toFixed(1)}°`, label];
                  }}
                  labelFormatter={(label) => `CP ${label}`}
                />
                <Legend
                  verticalAlign="top"
                  height={24}
                  formatter={(value) => (value === 'gantryA' ? 'Plan A' : 'Plan B')}
                />
                <Line
                  type="monotone"
                  dataKey="gantryA"
                  name="gantryA"
                  stroke="hsl(var(--chart-comparison-a))"
                  strokeWidth={2}
                  dot={false}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="gantryB"
                  name="gantryB"
                  stroke="hsl(var(--chart-comparison-b))"
                  strokeWidth={2}
                  dot={false}
                  connectNulls
                />
                <ReferenceLine
                  x={currentCPIndex + 1}
                  stroke={cpIndexB != null ? 'hsl(var(--chart-comparison-a))' : 'hsl(var(--foreground))'}
                  strokeWidth={1.5}
                  strokeDasharray="4 2"
                  opacity={0.5}
                />
                {cpIndexB != null && cpIndexB !== currentCPIndex && (
                  <ReferenceLine
                    x={cpIndexB + 1}
                    stroke="hsl(var(--chart-comparison-b))"
                    strokeWidth={1.5}
                    strokeDasharray="4 2"
                    opacity={0.5}
                  />
                )}
              </LineChart>
            </ResponsiveContainer>
            </div>
          </TabsContent>

          {/* Complexity (LSV) Chart */}
          <TabsContent value="complexity" className="mt-0">
            <div className={cn(focus_chartRef.focusHeightClassName)} style={focus_chartRef.isFocused ? undefined : { height: height }}>
              <ResponsiveContainer width="100%" height="100%">
              <LineChart data={complexityData} margin={{ top: 5, right: 10, bottom: 5, left: 10 }}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="hsl(var(--chart-grid))"
                  vertical={false}
                />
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
                  domain={[0, 1]}
                  tickFormatter={(v) => v.toFixed(1)}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value: number | null, name: string) => {
                    if (value === null) return ['N/A', name];
                    const label = name.includes('A') ? 'Plan A' : 'Plan B';
                    const metric = name.includes('lsv') ? 'LSV' : 'AAV';
                    return [value.toFixed(3), `${label} ${metric}`];
                  }}
                  labelFormatter={(label) => `CP ${label}`}
                />
                <Legend
                  verticalAlign="top"
                  height={24}
                  formatter={(value) => {
                    if (value === 'lsvA') return 'A LSV';
                    if (value === 'lsvB') return 'B LSV';
                    if (value === 'aavA') return 'A AAV';
                    return 'B AAV';
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="lsvA"
                  name="lsvA"
                  stroke="hsl(var(--chart-comparison-a))"
                  strokeWidth={2}
                  dot={false}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="lsvB"
                  name="lsvB"
                  stroke="hsl(var(--chart-comparison-b))"
                  strokeWidth={2}
                  dot={false}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="aavA"
                  name="aavA"
                  stroke="hsl(var(--chart-comparison-a))"
                  strokeWidth={1.5}
                  strokeDasharray="4 2"
                  dot={false}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="aavB"
                  name="aavB"
                  stroke="hsl(var(--chart-comparison-b))"
                  strokeWidth={1.5}
                  strokeDasharray="4 2"
                  dot={false}
                  connectNulls
                />
                <ReferenceLine
                  x={currentCPIndex + 1}
                  stroke={cpIndexB != null ? 'hsl(var(--chart-comparison-a))' : 'hsl(var(--foreground))'}
                  strokeWidth={1.5}
                  strokeDasharray="4 2"
                  opacity={0.5}
                />
                {cpIndexB != null && cpIndexB !== currentCPIndex && (
                  <ReferenceLine
                    x={cpIndexB + 1}
                    stroke="hsl(var(--chart-comparison-b))"
                    strokeWidth={1.5}
                    strokeDasharray="4 2"
                    opacity={0.5}
                  />
                )}
              </LineChart>
            </ResponsiveContainer>
            </div>
          </TabsContent>
        </Tabs>
        <ChartFocusFooter isFocused={focus_chartRef.isFocused} />
      </CardContent>
    </Card>
  );
}
