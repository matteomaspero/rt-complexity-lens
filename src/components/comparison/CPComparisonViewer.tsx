import { useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Slider } from '@/components/ui/slider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AlertTriangle, Crosshair, Link2 } from 'lucide-react';
import { MLCApertureViewer } from '@/components/viewer/MLCApertureViewer';
import { OFF_TARGET_DISTANCE_MM } from '@/components/viewer/StructureSelector';
import { MLCDifferenceViewer } from './MLCDifferenceViewer';
import { FocusPanel } from '@/components/ui/focus-panel';

import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from '@/components/ui/tooltip';
import type { Beam, ControlPoint, ControlPointMetrics } from '@/lib/dicom/types';
import type { MultiPolygon } from '@/lib/dicom/conformality';
import {
  centroidDeltaBEV,
  centroidDistance3D,
  isocenterDelta,
} from '@/lib/dicom/aperture-centroid';
import {
  describeCollimatorSetup,
  getMLCAxis,
  isJawPresent,
} from '@/lib/dicom/jaw-utils';
import { cn } from '@/lib/utils';

interface CPComparisonViewerProps {
  beamA: Beam | null;
  beamB: Beam | null;
  currentCPIndex: number;
  onCPIndexChange: (index: number) => void;
  independentNav: boolean;
  onIndependentNavChange: (value: boolean) => void;
  cpIndexB: number;
  onCPIndexBChange: (index: number) => void;
  gantrySync: boolean;
  onGantrySyncChange: (value: boolean) => void;
  /** Projected target silhouette in Plan A's BEV frame (mm at isocentre). */
  targetOutlineA?: MultiPolygon;
  /** Projected target silhouette in Plan B's BEV frame (mm at isocentre). */
  targetOutlineB?: MultiPolygon;
  targetLabel?: string;
  /** Centroid-to-isocentre distance (mm) per plan, used for >30 mm off-target warning. */
  offTargetDistanceA?: number | null;
  offTargetDistanceB?: number | null;
  cpMetricsA?: ControlPointMetrics[];
  cpMetricsB?: ControlPointMetrics[];
  frameOfReferenceStatus?: 'match' | 'mismatch' | 'missing';
}

function CPDetails({ cp, metric }: { cp: ControlPoint; label: string; metric?: ControlPointMetrics }) {
  const bev = metric?.centroidBEV;
  const pat = metric?.centroidPatient;
  const hasX = isJawPresent(cp.jawPositions, 'x');
  const hasY = isJawPresent(cp.jawPositions, 'y');
  return (
    <div className="text-xs text-muted-foreground space-y-1">
      <div className="flex justify-between">
        <span>Gantry:</span>
        <span className="font-mono">{cp.gantryAngle.toFixed(1)}°</span>
      </div>
      <div className="flex justify-between">
        <span>Collimator:</span>
        <span className="font-mono">{cp.beamLimitingDeviceAngle.toFixed(1)}°</span>
      </div>
      <div className="flex justify-between gap-2">
        <span>X1 / X2:</span>
        <span className="font-mono">
          {hasX ? `${cp.jawPositions.x1.toFixed(1)} / ${cp.jawPositions.x2.toFixed(1)} mm` : '—'}
        </span>
      </div>
      <div className="flex justify-between gap-2">
        <span>Y1 / Y2:</span>
        <span className="font-mono">
          {hasY ? `${cp.jawPositions.y1.toFixed(1)} / ${cp.jawPositions.y2.toFixed(1)} mm` : '—'}
        </span>
      </div>
      <div className="flex justify-between">
        <span>Meterset:</span>
        <span className="font-mono">{(cp.cumulativeMetersetWeight * 100).toFixed(1)}%</span>
      </div>
      <div className="flex justify-between gap-2">
        <span>Centroid BEV:</span>
        <span className="font-mono">
          {bev ? `(${bev[0].toFixed(1)}, ${bev[1].toFixed(1)}) mm` : 'Closed'}
        </span>
      </div>
      <div className="flex justify-between gap-2">
        <span>Centroid abs.:</span>
        <span className="font-mono">
          {pat ? `(${pat[0].toFixed(1)}, ${pat[1].toFixed(1)}, ${pat[2].toFixed(1)}) mm` : '—'}
        </span>
      </div>
    </div>
  );
}

export function CPComparisonViewer({
  beamA,
  beamB,
  currentCPIndex,
  onCPIndexChange,
  independentNav,
  onIndependentNavChange,
  cpIndexB,
  onCPIndexBChange,
  gantrySync,
  onGantrySyncChange,
  targetOutlineA,
  targetOutlineB,
  targetLabel,
  offTargetDistanceA,
  offTargetDistanceB,
  cpMetricsA,
  cpMetricsB,
  frameOfReferenceStatus,
}: CPComparisonViewerProps) {
  const hasBoth = Boolean(beamA && beamB);
  const maxCPsA = beamA?.controlPoints.length ?? 0;
  const maxCPsB = beamB?.controlPoints.length ?? 0;
  const syncedMaxCPs = hasBoth ? Math.min(maxCPsA, maxCPsB) : Math.max(maxCPsA, maxCPsB);
  const useIndependent = hasBoth && independentNav;

  // In synced mode, clamp to min (or the single present beam); in independent mode, each uses its own max
  const safeIndexA =
    maxCPsA > 0
      ? Math.min(currentCPIndex, (useIndependent ? maxCPsA : syncedMaxCPs) - 1)
      : 0;
  const safeIndexB =
    maxCPsB > 0
      ? Math.min(useIndependent ? cpIndexB : currentCPIndex, (useIndependent ? maxCPsB : syncedMaxCPs) - 1)
      : 0;

  const cpA = beamA ? beamA.controlPoints[safeIndexA] : undefined;
  const cpB = beamB ? beamB.controlPoints[safeIndexB] : undefined;
  const metricA = beamA ? cpMetricsA?.[safeIndexA] : undefined;
  const metricB = beamB ? cpMetricsB?.[safeIndexB] : undefined;

  // Find nearest CP in Plan B matching Plan A's current gantry angle
  const handleGantrySnap = useCallback(() => {
    if (!cpA || !beamB || maxCPsB === 0) return;
    const targetAngle = cpA.gantryAngle;
    let bestIdx = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < maxCPsB; i++) {
      const diff = Math.abs(beamB.controlPoints[i].gantryAngle - targetAngle);
      // Handle 360° wraparound
      const wrappedDiff = Math.min(diff, 360 - diff);
      if (wrappedDiff < bestDiff) {
        bestDiff = wrappedDiff;
        bestIdx = i;
      }
    }
    onCPIndexBChange(bestIdx);
  }, [cpA, beamB, maxCPsB, onCPIndexBChange]);

  // Calculate differences
  const gantryDiff = cpA && cpB ? Math.abs(cpA.gantryAngle - cpB.gantryAngle) : 0;
  const metersetDiff = cpA && cpB
    ? Math.abs(cpA.cumulativeMetersetWeight - cpB.cumulativeMetersetWeight) * 100
    : 0;
  const deltaBEV = centroidDeltaBEV(metricA?.centroidBEV, metricB?.centroidBEV);
  const dist3D = centroidDistance3D(metricA?.centroidPatient, metricB?.centroidPatient);
  const isoDiff = isocenterDelta(
    cpA?.isocenterPosition ?? beamA?.controlPoints[0]?.isocenterPosition,
    cpB?.isocenterPosition ?? beamB?.controlPoints[0]?.isocenterPosition
  );
  const hasXA = cpA ? isJawPresent(cpA.jawPositions, 'x') : false;
  const hasYA = cpA ? isJawPresent(cpA.jawPositions, 'y') : false;
  const hasXB = cpB ? isJawPresent(cpB.jawPositions, 'x') : false;
  const hasYB = cpB ? isJawPresent(cpB.jawPositions, 'y') : false;
  const collimatorMismatch = Boolean(
    beamA &&
    beamB &&
    cpA &&
    cpB &&
    (getMLCAxis(beamA) !== getMLCAxis(beamB) || hasXA !== hasXB || hasYA !== hasYB)
  );
  const formatSigned = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}`;
  const showOffTargetA =
    offTargetDistanceA != null && offTargetDistanceA > OFF_TARGET_DISTANCE_MM;
  const showOffTargetB =
    offTargetDistanceB != null && offTargetDistanceB > OFF_TARGET_DISTANCE_MM;


  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">
            Control Point Comparison
          </CardTitle>
          <div className="flex items-center gap-3">
            {hasBoth && (
              <div className="flex items-center gap-2">
                <Switch
                  id="independent-nav"
                  checked={independentNav}
                  onCheckedChange={onIndependentNavChange}
                />
                <Label htmlFor="independent-nav" className="text-xs cursor-pointer">
                  Independent
                </Label>
              </div>
            )}
            {useIndependent && (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant={gantrySync ? 'secondary' : 'ghost'}
                      size="sm"
                      className={cn('h-6 gap-1 px-2 text-xs', gantrySync && 'bg-accent')}
                      onClick={() => onGantrySyncChange(!gantrySync)}
                    >
                      <Link2 className="h-3 w-3" />
                      Gantry Sync
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p className="text-xs">Auto-track Plan B to nearest matching gantry angle</p>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            )}
            {useIndependent ? (
              <div className="flex gap-1">
                <Badge variant="outline" className="text-[hsl(var(--chart-comparison-a))]">
                  A: {safeIndexA + 1}/{maxCPsA}
                </Badge>
                <Badge variant="outline" className="text-[hsl(var(--chart-comparison-b))]">
                  B: {safeIndexB + 1}/{maxCPsB}
                </Badge>
              </div>
            ) : (
              <Badge variant="outline">
                CP {(beamA ? safeIndexA : safeIndexB) + 1} / {syncedMaxCPs}
              </Badge>
            )}
          </div>
        </div>
        {hasBoth && maxCPsA !== maxCPsB && !independentNav && (
          <p className="text-xs text-amber-500">
            Note: Beams have different CP counts ({maxCPsA} vs {maxCPsB}). Enable independent navigation to browse each fully.
          </p>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {/* CP Slider(s) */}
        {useIndependent ? (
          <div className="space-y-3">
            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-[hsl(var(--chart-comparison-a))] font-medium">Plan A</span>
                <span className="text-muted-foreground font-mono">CP {safeIndexA + 1}</span>
              </div>
              <Slider
                value={[safeIndexA]}
                min={0}
                max={maxCPsA - 1}
                step={1}
                onValueChange={([val]) => onCPIndexChange(val)}
              />
            </div>
            <div className="space-y-1">
              <div className="flex justify-between items-center text-xs">
                <span className="text-[hsl(var(--chart-comparison-b))] font-medium">Plan B</span>
                <div className="flex items-center gap-2">
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-5 w-5"
                          onClick={handleGantrySnap}
                        >
                          <Crosshair className="h-3 w-3" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent side="left">
                        <p className="text-xs">Snap to nearest gantry match ({cpA?.gantryAngle.toFixed(1)}°)</p>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                  <span className="text-muted-foreground font-mono">CP {safeIndexB + 1}</span>
                </div>
              </div>
              <Slider
                value={[safeIndexB]}
                min={0}
                max={maxCPsB - 1}
                step={1}
                onValueChange={([val]) => onCPIndexBChange(val)}
              />
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <Slider
              value={[beamA ? safeIndexA : safeIndexB]}
              min={0}
              max={Math.max(0, syncedMaxCPs - 1)}
              step={1}
              onValueChange={([val]) => onCPIndexChange(val)}
            />
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>CP 1</span>
              <span>CP {syncedMaxCPs}</span>
            </div>
          </div>
        )}

        {/* View Mode Tabs */}
        <Tabs defaultValue="side-by-side" className="w-full">
          <TabsList className="mb-3 h-8 w-full">
            <TabsTrigger value="side-by-side" className="flex-1 text-xs">Side-by-Side</TabsTrigger>
            <TabsTrigger value="difference" className="flex-1 text-xs">Difference Overlay</TabsTrigger>
          </TabsList>

          {/* Side-by-side View */}
          <TabsContent value="side-by-side" className="mt-0">
            <FocusPanel size={{ width: 400, height: 200 }}>
              {(size) => (
                <div className="grid w-full gap-4 md:grid-cols-2">
                  {/* Plan A */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-[hsl(var(--chart-comparison-a))]">Plan A</span>
                      <span className="text-xs text-muted-foreground">{beamA ? beamA.beamName : 'No matching beam'}</span>
                    </div>
                    {beamA && cpA ? (
                      <>
                        <div className="flex justify-center rounded-lg border bg-muted/30 p-2">
                          <MLCApertureViewer
                            mlcPositions={cpA.mlcPositions}
                            leafWidths={beamA.mlcLeafWidths}
                            leafBoundaries={beamA.mlcLeafBoundaries}
                            mlcAxis={beamA.mlcAxis}
                            jawPositions={cpA.jawPositions}
                            width={Math.round(size.width / 2) - 20}
                            height={Math.round((size.width / 2 - 20) * 0.89)}
                            targetOutline={targetOutlineA}
                            targetLabel={targetLabel}
                            apertureCentroid={metricA?.centroidBEV}
                          />
                        </div>
                        {showOffTargetA && (
                          <p className="text-xs text-amber-600 dark:text-amber-400">
                            Target centroid is {offTargetDistanceA!.toFixed(0)} mm from Plan A isocentre (&gt;{OFF_TARGET_DISTANCE_MM} mm).
                          </p>
                        )}
                        <CPDetails cp={cpA} label="A" metric={metricA} />
                      </>
                    ) : (
                      <div
                        className="flex items-center justify-center rounded-lg border border-dashed bg-muted/20 p-4 text-center text-xs text-muted-foreground"
                        style={{ minHeight: Math.round((size.width / 2 - 20) * 0.89) }}
                      >
                        No matching beam in Plan A
                      </div>
                    )}
                  </div>

                  {/* Plan B */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-[hsl(var(--chart-comparison-b))]">Plan B</span>
                      <span className="text-xs text-muted-foreground">{beamB ? beamB.beamName : 'No matching beam'}</span>
                    </div>
                    {beamB && cpB ? (
                      <>
                        <div className="flex justify-center rounded-lg border bg-muted/30 p-2">
                          <MLCApertureViewer
                            mlcPositions={cpB.mlcPositions}
                            leafWidths={beamB.mlcLeafWidths}
                            leafBoundaries={beamB.mlcLeafBoundaries}
                            mlcAxis={beamB.mlcAxis}
                            jawPositions={cpB.jawPositions}
                            width={Math.round(size.width / 2) - 20}
                            height={Math.round((size.width / 2 - 20) * 0.89)}
                            targetOutline={targetOutlineB}
                            targetLabel={targetLabel}
                            apertureCentroid={metricB?.centroidBEV}
                          />
                        </div>
                        {showOffTargetB && (
                          <p className="text-xs text-amber-600 dark:text-amber-400">
                            Target centroid is {offTargetDistanceB!.toFixed(0)} mm from Plan B isocentre (&gt;{OFF_TARGET_DISTANCE_MM} mm).
                          </p>
                        )}
                        <CPDetails cp={cpB} label="B" metric={metricB} />
                      </>
                    ) : (
                      <div
                        className="flex items-center justify-center rounded-lg border border-dashed bg-muted/20 p-4 text-center text-xs text-muted-foreground"
                        style={{ minHeight: Math.round((size.width / 2 - 20) * 0.89) }}
                      >
                        No matching beam in Plan B
                      </div>
                    )}
                  </div>
                </div>
              )}
            </FocusPanel>
          </TabsContent>

          {/* Difference Overlay View */}
          <TabsContent value="difference" className="mt-0">
            {beamA && beamB && cpA && cpB ? (
              <FocusPanel size={{ width: 340, height: 280 }}>
                {(size) => (
                  <div className="flex flex-col items-center gap-3">
                    <MLCDifferenceViewer
                      mlcPositionsA={cpA.mlcPositions}
                      mlcPositionsB={cpB.mlcPositions}
                      leafWidths={beamA.mlcLeafWidths}
                      leafWidthsB={beamB.mlcLeafWidths}
                      leafBoundariesA={beamA.mlcLeafBoundaries}
                      leafBoundariesB={beamB.mlcLeafBoundaries}
                      mlcAxisA={beamA.mlcAxis}
                      mlcAxisB={beamB.mlcAxis}
                      jawPositionsA={cpA.jawPositions}
                      jawPositionsB={cpB.jawPositions}
                      width={size.width}
                      height={size.height}
                    />
                    <div className="grid w-full grid-cols-2 gap-4 text-sm">
                      <CPDetails cp={cpA} label="A" metric={metricA} />
                      <CPDetails cp={cpB} label="B" metric={metricB} />
                    </div>
                  </div>
                )}
              </FocusPanel>
            ) : (
              <div className="flex h-48 items-center justify-center rounded-lg border border-dashed bg-muted/20 p-4 text-center text-xs text-muted-foreground">
                Difference overlay requires matching beams in both plans.
              </div>
            )}
          </TabsContent>
        </Tabs>


        {/* Difference indicators */}
        {cpA && cpB && (
          <div className="rounded-lg border bg-muted/30 p-3 space-y-2.5">
            {collimatorMismatch && beamA && beamB && (
              <div className="flex items-start gap-2 rounded-md border border-[hsl(var(--status-warning))]/40 bg-[hsl(var(--status-warning))]/10 px-2.5 py-1.5 text-xs">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[hsl(var(--status-warning))]" />
                <span>
                  Different collimator setups: Plan A uses {describeCollimatorSetup(beamA)}; Plan B uses {describeCollimatorSetup(beamB)}.
                </span>
              </div>
            )}
            {frameOfReferenceStatus && frameOfReferenceStatus !== 'match' && (
              <div className="flex items-start gap-2 rounded-md border border-[hsl(var(--status-warning))]/40 bg-[hsl(var(--status-warning))]/10 px-2.5 py-1.5 text-xs">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[hsl(var(--status-warning))]" />
                <span>
                  {frameOfReferenceStatus === 'mismatch'
                    ? 'Different Frame of Reference UIDs (0020,0052): absolute patient positions come from different CT/MR coordinate frames and require a DICOM registration (REG) to compare directly.'
                    : 'Frame of Reference UID (0020,0052) missing in one or both plans: absolute coordinate frame match cannot be verified.'}
                </span>
              </div>
            )}
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <span className="text-muted-foreground">Gantry Δ:</span>
                <span className={cn(
                  'ml-2 font-mono',
                  gantryDiff > 5 && 'text-amber-500',
                  gantryDiff > 10 && 'text-destructive'
                )}>
                  {gantryDiff.toFixed(1)}°
                </span>
              </div>
              <div>
                <span className="text-muted-foreground">Meterset Δ:</span>
                <span className={cn(
                  'ml-2 font-mono',
                  metersetDiff > 5 && 'text-amber-500',
                  metersetDiff > 10 && 'text-destructive'
                )}>
                  {metersetDiff.toFixed(1)}%
                </span>
              </div>
              <div>
                <span className="text-muted-foreground">X1 / X2 Δ (A−B):</span>
                <span className="ml-2 font-mono">
                  {hasXA && hasXB
                    ? `${formatSigned(cpA.jawPositions.x1 - cpB.jawPositions.x1)} / ${formatSigned(cpA.jawPositions.x2 - cpB.jawPositions.x2)} mm`
                    : '—'}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground">Y1 / Y2 Δ (A−B):</span>
                <span className="ml-2 font-mono">
                  {hasYA && hasYB
                    ? `${formatSigned(cpA.jawPositions.y1 - cpB.jawPositions.y1)} / ${formatSigned(cpA.jawPositions.y2 - cpB.jawPositions.y2)} mm`
                    : '—'}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground">BEV Δ (A−B):</span>
                <span className="ml-2 font-mono">
                  {deltaBEV ? `(${deltaBEV[0].toFixed(1)}, ${deltaBEV[1].toFixed(1)}) mm` : '—'}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground">3D Abs. |Δ|:</span>
                <span className={cn(
                  'ml-2 font-mono font-medium',
                  dist3D != null && dist3D > 2 && 'text-[hsl(var(--status-warning))]',
                  dist3D != null && dist3D > 5 && 'text-destructive'
                )}>
                  {dist3D !== null ? `${dist3D.toFixed(2)} mm` : '—'}
                </span>
              </div>
              {isoDiff && (
                <div className="col-span-2">
                  <span className="text-muted-foreground">Isocentre Δ (A−B):</span>
                  <span className="ml-2 font-mono">
                    ({isoDiff.delta[0].toFixed(1)}, {isoDiff.delta[1].toFixed(1)}, {isoDiff.delta[2].toFixed(1)}) mm
                    {' · '}|Δiso| = {isoDiff.distance.toFixed(2)} mm
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
