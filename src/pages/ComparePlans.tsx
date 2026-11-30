import { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, HelpCircle, Settings, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import type { SessionPlan, Structure } from '@/lib/dicom/types';
import { calculatePlanMetrics } from '@/lib/dicom/metrics';
import { projectTargetToBEV, structureDistanceToIsocenter } from '@/lib/dicom/conformality';
import { checkFrameOfReference } from '@/lib/dicom/aperture-centroid';
import { ConformalityPanel } from '@/components/viewer';
import { useThresholdConfig } from '@/contexts/ThresholdConfigContext';
import { BUILTIN_PRESETS } from '@/lib/threshold-definitions';
import { PresetManager } from '@/components/settings';
import {
  ComparisonHeader,
  MetricsDiffTable,
  BeamComparisonTable,
  BeamPairSelector,
  useBeamPairShortcuts,
  CPComparisonViewer,
  ComparisonMUChart,
  ComparisonDeliveryChart,
  ComparisonPolarChart,
  ComparisonCentroidChart,
} from '@/components/comparison';
import { matchBeams, stepBeamPairIndex } from '@/lib/comparison/beam-matcher';
import { generateComparePDF, type PDFChartRef } from '@/lib/pdf-report';
import { matchMachineToPreset, loadMachineMappings, loadAutoSelectEnabled, getAllPresetIds } from '@/lib/machine-mapping';
import { toast } from 'sonner';
import { ControlPointPlaybackProvider } from '@/contexts/ControlPointPlaybackContext';

export default function ComparePlans() {
  const [planA, setPlanA] = useState<SessionPlan | null>(null);
  const [planB, setPlanB] = useState<SessionPlan | null>(null);
  const [selectedBeamMatch, setSelectedBeamMatch] = useState(0);
  const [currentCPIndex, setCurrentCPIndex] = useState(0);
  const [independentNav, setIndependentNav] = useState(false);
  const [cpIndexB, setCpIndexB] = useState(0);
  const [gantrySync, setGantrySync] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [targetStructure, setTargetStructure] = useState<Structure | null>(null);
  const compareContentRef = useRef<HTMLDivElement>(null);
  
  const { selectedPreset, setPreset, userPresets, getPresetName, getCurrentDeliveryParams } =
    useThresholdConfig();
  // Machine delivery parameters of the active preset (energy-specific dose rates)
  const deliveryParams = useMemo(() => getCurrentDeliveryParams(), [getCurrentDeliveryParams]);


  const bothLoaded = planA && planB;

  // Auto-select preset when Plan A is loaded
  const autoMatchAppliedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!planA) { autoMatchAppliedRef.current = null; return; }
    const machine = planA.plan.treatmentMachineName;
    if (!machine || autoMatchAppliedRef.current === machine) return;
    const autoSelectEnabled = loadAutoSelectEnabled();
    if (!autoSelectEnabled) return;
    autoMatchAppliedRef.current = machine;
    const mappings = loadMachineMappings();
    const allPresetIds = getAllPresetIds(userPresets.map(p => p.id));
    const matched = matchMachineToPreset(machine, planA.plan.manufacturer, mappings, allPresetIds);
    if (matched) {
      setPreset(matched);
      const presetName = BUILTIN_PRESETS[matched]?.name ?? matched;
      toast.success(`Machine detected: ${machine}`, { description: `Switched to "${presetName}" preset` });
    }
  }, [planA, setPreset, userPresets]);

  const beamMatches = useMemo(() => {
    if (!bothLoaded) return null;
    return matchBeams(planA.plan.beams, planB.plan.beams);
  }, [bothLoaded, planA, planB]);

  const selectedBeams = useMemo(() => {
    if (!bothLoaded || !beamMatches || beamMatches.pairs.length === 0) return null;
    const entry = beamMatches.pairs[selectedBeamMatch] ?? beamMatches.pairs[0];
    if (!entry) return null;
    return {
      beamA: entry.indexA !== null ? planA.plan.beams[entry.indexA] ?? null : null,
      beamB: entry.indexB !== null ? planB.plan.beams[entry.indexB] ?? null : null,
    };
  }, [bothLoaded, planA, planB, beamMatches, selectedBeamMatch]);

  // Synced-mode navigation is clamped to the shorter beam (or the present beam when unmatched)
  const cpTotalA = useMemo(() => {
    if (!selectedBeams) return 0;
    const a = selectedBeams.beamA?.controlPoints.length ?? 0;
    const b = selectedBeams.beamB?.controlPoints.length ?? 0;
    if (a > 0 && b > 0) return independentNav ? a : Math.min(a, b);
    return Math.max(a, b);
  }, [selectedBeams, independentNav]);

  const stopCPPlayback = useCallback(() => setIsPlaying(false), []);

  const handleCPPlayToggle = useCallback(() => {
    if (currentCPIndex >= cpTotalA - 1) setCurrentCPIndex(0);
    setIsPlaying((prev) => !prev);
  }, [currentCPIndex, cpTotalA]);

  const handleStepCP = useCallback(
    (delta: number) => {
      if (cpTotalA <= 0) return;
      setCurrentCPIndex((prev) => Math.max(0, Math.min(cpTotalA - 1, prev + delta)));
    },
    [cpTotalA]
  );

  const handleBeamMatchSelect = useCallback((index: number) => {
    setSelectedBeamMatch(index);
    setCurrentCPIndex(0);
    setCpIndexB(0);
  }, []);

  const pairCount = beamMatches?.pairs.length ?? 0;
  const handleComparisonKeyDown = useBeamPairShortcuts(
    useMemo(
      () => ({
        prevBeam: () => handleBeamMatchSelect(stepBeamPairIndex(selectedBeamMatch, -1, pairCount)),
        nextBeam: () => handleBeamMatchSelect(stepBeamPairIndex(selectedBeamMatch, 1, pairCount)),
        stepCP: handleStepCP,
        togglePlay: handleCPPlayToggle,
      }),
      [handleBeamMatchSelect, selectedBeamMatch, pairCount, handleStepCP, handleCPPlayToggle]
    )
  );

  // Project loaded target ROI onto each plan's BEV relative to its own isocentre and SAD
  const { targetOutlineA, targetOutlineB, offTargetDistanceA, offTargetDistanceB } = useMemo(() => {
    if (!targetStructure || !selectedBeams) {
      return {
        targetOutlineA: undefined,
        targetOutlineB: undefined,
        offTargetDistanceA: null,
        offTargetDistanceB: null,
      };
    }
    const { beamA, beamB } = selectedBeams;
    const hasBoth = Boolean(beamA && beamB);
    const maxA = beamA?.controlPoints.length ?? 0;
    const maxB = beamB?.controlPoints.length ?? 0;
    const syncedMax = hasBoth ? Math.min(maxA, maxB) : Math.max(maxA, maxB);
    const useIndep = hasBoth && independentNav;

    const idxA = maxA > 0 ? Math.min(currentCPIndex, (useIndep ? maxA : syncedMax) - 1) : 0;
    const idxB =
      maxB > 0
        ? Math.min(useIndep ? cpIndexB : currentCPIndex, (useIndep ? maxB : syncedMax) - 1)
        : 0;
    const cpA = beamA?.controlPoints[idxA];
    const cpB = beamB?.controlPoints[idxB];
    const isoA = cpA?.isocenterPosition ?? beamA?.controlPoints[0]?.isocenterPosition ?? null;
    const isoB = cpB?.isocenterPosition ?? beamB?.controlPoints[0]?.isocenterPosition ?? null;

    return {
      targetOutlineA:
        beamA && cpA
          ? projectTargetToBEV(targetStructure, cpA, beamA.sourceAxisDistance, beamA.patientPosition ?? planA?.plan.patientPosition)
          : undefined,
      targetOutlineB:
        beamB && cpB
          ? projectTargetToBEV(targetStructure, cpB, beamB.sourceAxisDistance, beamB.patientPosition ?? planB?.plan.patientPosition)
          : undefined,
      offTargetDistanceA: beamA ? structureDistanceToIsocenter(targetStructure, isoA) : null,
      offTargetDistanceB: beamB ? structureDistanceToIsocenter(targetStructure, isoB) : null,
    };
  }, [targetStructure, selectedBeams, independentNav, currentCPIndex, cpIndexB, planA?.plan.patientPosition, planB?.plan.patientPosition]);

  const planFoRCheck = useMemo(
    () =>
      bothLoaded
        ? checkFrameOfReference(planA.plan.frameOfReferenceUID, planB.plan.frameOfReferenceUID)
        : null,
    [bothLoaded, planA, planB]
  );

  const structFoRWarning = useMemo(() => {
    if (!targetStructure) return null;
    const issues: string[] = [];
    if (planA) {
      const c = checkFrameOfReference(planA.plan.frameOfReferenceUID, targetStructure.frameOfReferenceUID);
      if (c.status === 'mismatch') issues.push('Plan A');
    }
    if (planB) {
      const c = checkFrameOfReference(planB.plan.frameOfReferenceUID, targetStructure.frameOfReferenceUID);
      if (c.status === 'mismatch') issues.push('Plan B');
    }
    if (issues.length === 0) return null;
    return `RTSTRUCT Frame of Reference UID differs from ${issues.join(' and ')} — target outline projection may not align without a registration.`;
  }, [targetStructure, planA, planB]);

  const selectedCPMetricsA = useMemo(
    () =>
      selectedBeams?.beamA && planA
        ? (planA.metrics.beamMetrics.find((m) => m.beamNumber === selectedBeams.beamA!.beamNumber)?.controlPointMetrics ?? [])
        : [],
    [selectedBeams, planA]
  );

  const selectedCPMetricsB = useMemo(
    () =>
      selectedBeams?.beamB && planB
        ? (planB.metrics.beamMetrics.find((m) => m.beamNumber === selectedBeams.beamB!.beamNumber)?.controlPointMetrics ?? [])
        : [],
    [selectedBeams, planB]
  );

  const handleIndependentNavChange = useCallback((value: boolean) => {
    setIndependentNav(value);
    setCpIndexB(currentCPIndex);
    if (!value) setGantrySync(false);
  }, [currentCPIndex]);

  // Auto-sync Plan B to nearest gantry match when Plan A changes
  useEffect(() => {
    if (!gantrySync || !independentNav || !selectedBeams) return;
    const { beamA, beamB } = selectedBeams;
    if (!beamA || !beamB) return;
    const cpA = beamA.controlPoints[currentCPIndex];
    if (!cpA) return;
    const targetAngle = cpA.gantryAngle;
    let bestIdx = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < beamB.controlPoints.length; i++) {
      const diff = Math.abs(beamB.controlPoints[i].gantryAngle - targetAngle);
      const wrappedDiff = Math.min(diff, 360 - diff);
      if (wrappedDiff < bestDiff) {
        bestDiff = wrappedDiff;
        bestIdx = i;
      }
    }
    setCpIndexB(bestIdx);
  }, [gantrySync, independentNav, currentCPIndex, selectedBeams]);

  const handlePlanARemoved = useCallback(() => {
    setPlanA(null);
    setSelectedBeamMatch(0);
    setCurrentCPIndex(0);
  }, []);

  const handlePlanBRemoved = useCallback(() => {
    setPlanB(null);
    setSelectedBeamMatch(0);
    setCurrentCPIndex(0);
  }, []);

  const handleTargetChange = useCallback((structure: Structure | null) => {
    setTargetStructure(structure);
    const recompute = (plan: SessionPlan | null): SessionPlan | null =>
      plan
        ? { ...plan, metrics: calculatePlanMetrics(plan.plan, deliveryParams, structure ?? undefined) }
        : null;
    setPlanA((prev) => recompute(prev));
    setPlanB((prev) => recompute(prev));
  }, [deliveryParams]);

  // Always recompute with the active machine preset so energy-specific (FFF)
  // dose rates apply to plans parsed with default parameters.
  const withTarget = useCallback(
    (plan: SessionPlan): SessionPlan => ({
      ...plan,
      metrics: calculatePlanMetrics(plan.plan, deliveryParams, targetStructure ?? undefined),
    }),
    [targetStructure, deliveryParams]
  );


  const handlePlanALoaded = useCallback((plan: SessionPlan) => setPlanA(withTarget(plan)), [withTarget]);
  const handlePlanBLoaded = useCallback((plan: SessionPlan) => setPlanB(withTarget(plan)), [withTarget]);

  const builtInOptions = Object.values(BUILTIN_PRESETS);

  const handleExportPDF = useCallback(async () => {
    if (!planA || !planB) return;
    setPdfLoading(true);
    try {
      const chartRefs: PDFChartRef[] = [];
      if (compareContentRef.current) {
        const sections = compareContentRef.current.querySelectorAll<HTMLElement>('[data-chart-section]');
        sections.forEach(el => {
          const label = el.getAttribute('data-chart-section') || 'Chart';
          chartRefs.push({ label, element: el });
        });
      }
      await generateComparePDF(
        { plan: planA.plan, metrics: planA.metrics, fileName: planA.fileName },
        { plan: planB.plan, metrics: planB.metrics, fileName: planB.fileName },
        chartRefs,
      );
    } finally {
      setPdfLoading(false);
    }
  }, [planA, planB]);

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 z-50 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="container flex h-14 items-center gap-4">
          <Link to="/">
            <Button variant="ghost" size="sm" className="gap-2">
              <ArrowLeft className="h-4 w-4" />
              Back
            </Button>
          </Link>
          <div className="flex-1">
            <h1 className="text-lg font-semibold">Plan Comparison</h1>
            <p className="text-xs text-muted-foreground hidden sm:block">
              Compare two DICOM-RT plans side-by-side
            </p>
          </div>
          <div className="flex items-center gap-2">
            {/* Machine Preset Selector */}
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground hidden sm:inline">Machine:</span>
              <Select value={selectedPreset} onValueChange={setPreset}>
                <SelectTrigger className="h-8 w-[180px]">
                  <SelectValue placeholder={getPresetName()} />
                </SelectTrigger>
                <SelectContent>
                  {builtInOptions.map((preset) => (
                    <SelectItem key={preset.id} value={preset.id}>
                      {preset.name}
                    </SelectItem>
                  ))}
                  {userPresets.length > 0 && (
                    <>
                      <div className="px-2 py-1 text-xs text-muted-foreground border-t mt-1 pt-1">
                        Your Presets
                      </div>
                      {userPresets.map((preset) => (
                        <SelectItem key={preset.id} value={preset.id}>
                          {preset.name}
                        </SelectItem>
                      ))}
                    </>
                  )}
                </SelectContent>
              </Select>
              <PresetManager
                trigger={
                  <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Manage machine presets">
                    <Settings className="h-4 w-4" />
                  </Button>
                }
              />
            </div>
            {bothLoaded && (
              <Button variant="ghost" size="sm" onClick={handleExportPDF} disabled={pdfLoading} className="gap-1">
                <FileText className="h-4 w-4" />
                {pdfLoading ? '...' : 'PDF'}
              </Button>
            )}
            <Link to="/help">
              <Button variant="ghost" size="icon" aria-label="Help and documentation">
                <HelpCircle className="h-5 w-5" />
              </Button>
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="px-6 py-6 space-y-6 w-full max-w-none">
        {/* Upload Zone */}
        <ComparisonHeader
          planA={planA}
          planB={planB}
          onPlanALoaded={handlePlanALoaded}
          onPlanBLoaded={handlePlanBLoaded}
          onPlanARemoved={handlePlanARemoved}
          onPlanBRemoved={handlePlanBRemoved}
        />

        <ConformalityPanel
          onTargetChange={handleTargetChange}
          description="Optional: load one RTSTRUCT and pick a target ROI to compute conformality metrics (TCOV, ATR, MARG) for both plans."
          className="max-w-xl"
          isocenter={
            selectedBeams?.beamA?.controlPoints[0]?.isocenterPosition ??
            planA?.plan.beams[0]?.controlPoints[0]?.isocenterPosition ??
            planB?.plan.beams[0]?.controlPoints[0]?.isocenterPosition ??
            null
          }
        />

        {structFoRWarning && (
          <div className="flex max-w-2xl items-start gap-2 rounded-md border border-[hsl(var(--status-warning))]/40 bg-[hsl(var(--status-warning))]/10 px-3 py-2 text-xs">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--status-warning))]" />
            <span>{structFoRWarning}</span>
          </div>
        )}


        {/* Comparison Content */}
        {bothLoaded && (
          <ControlPointPlaybackProvider
            currentIndex={currentCPIndex}
            totalPoints={cpTotalA}
            isPlaying={isPlaying}
            setIndex={setCurrentCPIndex}
            togglePlay={handleCPPlayToggle}
            onPlaybackEnd={stopCPPlayback}
            secondary={
              independentNav && selectedBeams?.beamA && selectedBeams?.beamB
                ? {
                    index: cpIndexB,
                    totalPoints: selectedBeams.beamB.controlPoints.length,
                    setIndex: setCpIndexB,
                    label: 'Plan B',
                  }
                : undefined
            }
          >
          <div
            className="grid gap-6 lg:grid-cols-2 focus:outline-none"
            ref={compareContentRef}
            tabIndex={0}
            onKeyDown={handleComparisonKeyDown}
          >
            {/* Left Column */}
            <div className="space-y-6">
              <MetricsDiffTable
                metricsA={planA.metrics}
                metricsB={planB.metrics}
              />
              <BeamComparisonTable
                beamsA={planA.plan.beams}
                beamsB={planB.plan.beams}
                metricsA={planA.metrics.beamMetrics}
                metricsB={planB.metrics.beamMetrics}
                selectedBeamMatch={selectedBeamMatch}
                onBeamMatchSelect={handleBeamMatchSelect}
              />
            </div>

            {/* Right Column */}
            <div className="space-y-6">
              {beamMatches && beamMatches.pairs.length > 0 && (
                <BeamPairSelector
                  entries={beamMatches.pairs}
                  beamsA={planA.plan.beams}
                  beamsB={planB.plan.beams}
                  selectedIndex={selectedBeamMatch}
                  onSelect={handleBeamMatchSelect}
                />
              )}
              {selectedBeams && (
                <>
                  <CPComparisonViewer
                    beamA={selectedBeams.beamA}
                    beamB={selectedBeams.beamB}
                    currentCPIndex={currentCPIndex}
                    onCPIndexChange={setCurrentCPIndex}
                    independentNav={independentNav}
                    onIndependentNavChange={handleIndependentNavChange}
                    cpIndexB={cpIndexB}
                    onCPIndexBChange={setCpIndexB}
                    gantrySync={gantrySync}
                    onGantrySyncChange={setGantrySync}
                    targetOutlineA={targetOutlineA}
                    targetOutlineB={targetOutlineB}
                    targetLabel={targetStructure?.name}
                    offTargetDistanceA={offTargetDistanceA}
                    offTargetDistanceB={offTargetDistanceB}
                    cpMetricsA={selectedCPMetricsA}
                    cpMetricsB={selectedCPMetricsB}
                    frameOfReferenceStatus={planFoRCheck?.status}
                  />
                  
                   {/* Comparison Charts */}
                  <div data-chart-section="Centroid Difference">
                    <ComparisonCentroidChart
                      beamA={selectedBeams.beamA}
                      beamB={selectedBeams.beamB}
                      controlPointMetricsA={selectedCPMetricsA}
                      controlPointMetricsB={selectedCPMetricsB}
                      currentCPIndex={currentCPIndex}
                      cpIndexB={independentNav ? cpIndexB : undefined}
                      frameOfReferenceStatus={planFoRCheck?.status}
                    />
                  </div>

                  <div data-chart-section="MU Comparison">
                   <ComparisonMUChart
                    beamA={selectedBeams.beamA}
                    beamB={selectedBeams.beamB}
                    muA={
                      selectedBeams.beamA
                        ? (planA.metrics.beamMetrics.find(
                            (m) => m.beamNumber === selectedBeams.beamA!.beamNumber
                          )?.beamMU ?? 0)
                        : 0
                    }
                    muB={
                      selectedBeams.beamB
                        ? (planB.metrics.beamMetrics.find(
                            (m) => m.beamNumber === selectedBeams.beamB!.beamNumber
                          )?.beamMU ?? 0)
                        : 0
                    }
                    currentCPIndex={currentCPIndex}
                    cpIndexB={independentNav ? cpIndexB : undefined}
                   />
                  </div>
                  
                  <ComparisonDeliveryChart
                    beamA={selectedBeams.beamA}
                    beamB={selectedBeams.beamB}
                    metricsA={
                      selectedBeams.beamA
                        ? planA.metrics.beamMetrics.find(
                            (m) => m.beamNumber === selectedBeams.beamA!.beamNumber
                          )
                        : undefined
                    }
                    metricsB={
                      selectedBeams.beamB
                        ? planB.metrics.beamMetrics.find(
                            (m) => m.beamNumber === selectedBeams.beamB!.beamNumber
                          )
                        : undefined
                    }
                    currentCPIndex={currentCPIndex}
                    cpIndexB={independentNav ? cpIndexB : undefined}
                  />
                  
                  <div data-chart-section="Polar Chart">
                  <ComparisonPolarChart
                    beamA={selectedBeams.beamA}
                    beamB={selectedBeams.beamB}
                    controlPointMetricsA={
                      selectedBeams.beamA
                        ? (planA.metrics.beamMetrics.find(
                            (m) => m.beamNumber === selectedBeams.beamA!.beamNumber
                          )?.controlPointMetrics ?? [])
                        : []
                    }
                    controlPointMetricsB={
                      selectedBeams.beamB
                        ? (planB.metrics.beamMetrics.find(
                            (m) => m.beamNumber === selectedBeams.beamB!.beamNumber
                          )?.controlPointMetrics ?? [])
                        : []
                    }
                    machineParams={deliveryParams}
                  />

                  </div>
                </>
              )}
            </div>
          </div>
          </ControlPointPlaybackProvider>
        )}

        {/* Empty state */}
        {!bothLoaded && (
          <div className="rounded-lg border border-dashed p-12 text-center">
            <div className="mx-auto w-12 h-12 rounded-full bg-muted/50 flex items-center justify-center mb-4">
              <svg className="h-6 w-6 text-muted-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
              </svg>
            </div>
            <p className="text-lg font-medium">Upload two plans to compare</p>
            <p className="mt-1 text-sm text-muted-foreground max-w-sm mx-auto">
              Drop DICOM-RT Plan files in the zones above to see a side-by-side comparison of metrics, beams, and control points.
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
