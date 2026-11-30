import { useState, useCallback, useEffect, useRef, forwardRef, useMemo, lazy, Suspense } from 'react';

const LinacRoom3D = lazy(() => import('./linac3d/LinacRoom3D'));
import { Link } from 'react-router-dom';
import type { SessionPlan, Beam, ControlPoint, Structure } from '@/lib/dicom/types';
import {
  FileUploadZone,
  RTStructUploadZone,
  MLCApertureViewer,
  GantryViewer,
  CollimatorViewer,
  ControlPointNavigator,
  MetricsPanel,
  CumulativeMUChart,
  GantrySpeedChart,
  BeamSelector,
  DemoLoader,
  AngularDistributionChart,
  DeliveryTimelineChart,
  ComplexityHeatmap,
  BeamSummaryCard,
} from '@/components/viewer';
import { ApertureCentroidPanel } from '@/components/viewer/ApertureCentroidPanel';
import { MetricsSettings } from '@/components/viewer/MetricsSettings';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { Logo } from '@/components/ui/logo';
import { HelpCircle, ChevronDown, Home, Github, FileCode2, AlertTriangle } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { calculatePlanMetrics, checkFrameOfReference } from '@/lib/dicom';
import { isJawPresent } from '@/lib/dicom/jaw-utils';
import { projectTargetToBEV, pickDefaultTargetIndex } from '@/lib/dicom/conformality';
import { StructureSelector } from '@/components/viewer/StructureSelector';
import { DicomTagBrowser } from '@/components/viewer/DicomTagBrowser';
import { FocusPanel } from '@/components/ui/focus-panel';
import { ControlPointPlaybackProvider } from '@/contexts/ControlPointPlaybackContext';


import { useThresholdConfig } from '@/contexts/ThresholdConfigContext';
import { matchMachineToPreset, loadMachineMappings, loadAutoSelectEnabled, getAllPresetIds } from '@/lib/machine-mapping';
import { BUILTIN_PRESETS } from '@/lib/threshold-definitions';
import { toast } from 'sonner';

export const InteractiveViewer = forwardRef<HTMLDivElement, object>(
  function InteractiveViewer(_props, ref) {
  const [sessionPlan, setSessionPlan] = useState<SessionPlan | null>(null);
  const [selectedBeamIndex, setSelectedBeamIndex] = useState(0);
  const [currentCPIndex, setCurrentCPIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [loadedStructures, setLoadedStructures] = useState<Structure[] | null>(null);
  const [selectedStructureIndex, setSelectedStructureIndex] = useState<number | null>(null);
  const [structRawBytes, setStructRawBytes] = useState<Uint8Array | null>(null);
  const [structFileName, setStructFileName] = useState<string | null>(null);
  const [isTagBrowserOpen, setIsTagBrowserOpen] = useState(false);
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const {
    setPreset,
    setEnabled,
    userPresets,
    getPresetName: _getPresetName,
    getCurrentDeliveryParams,
  } = useThresholdConfig();

  // Machine delivery parameters of the selected preset (dose rates per energy, speeds)
  const deliveryParams = useMemo(() => getCurrentDeliveryParams(), [getCurrentDeliveryParams]);


  // Get current beam and control point
  const currentBeam: Beam | null = sessionPlan?.plan.beams[selectedBeamIndex] ?? null;
  const currentCP: ControlPoint | null = currentBeam?.controlPoints[currentCPIndex] ?? null;
  const totalCPs = currentBeam?.controlPoints.length ?? 0;

  // Get beam MU from fraction group
  const beamMU = useMemo(() => {
    if (!sessionPlan || !currentBeam) return 0;
    const fg = sessionPlan.plan.fractionGroups[0];
    const refBeam = fg?.referencedBeams.find(rb => rb.beamNumber === currentBeam.beamNumber);
    return refBeam?.beamMeterset ?? currentBeam.beamDose ?? 0;
  }, [sessionPlan, currentBeam]);

  // Handle plan loaded — auto-match machine preset from DICOM metadata
  const handlePlanLoaded = useCallback((plan: SessionPlan) => {
    setSessionPlan(plan);
    setSelectedBeamIndex(0);
    setCurrentCPIndex(0);
    setIsPlaying(false);

    // Auto-select machine preset based on DICOM machine name
    const autoSelectEnabled = loadAutoSelectEnabled();
    if (autoSelectEnabled && plan.plan.treatmentMachineName) {
      const mappings = loadMachineMappings();
      const allPresetIds = getAllPresetIds(userPresets.map(p => p.id));
      const matchedPresetId = matchMachineToPreset(
        plan.plan.treatmentMachineName,
        plan.plan.manufacturer,
        mappings,
        allPresetIds
      );
      if (matchedPresetId) {
        setPreset(matchedPresetId);
        setEnabled(true);
        const presetName = BUILTIN_PRESETS[matchedPresetId]?.name
          ?? userPresets.find(p => p.id === matchedPresetId)?.name
          ?? matchedPresetId;
        toast.success(`Machine detected: ${plan.plan.treatmentMachineName}`, {
          description: `Switched to "${presetName}" preset`,
        });
      }
    }
  }, [setPreset, setEnabled, userPresets]);

  // Handle beam change
  const handleBeamChange = useCallback((index: number) => {
    setSelectedBeamIndex(index);
    setCurrentCPIndex(0);
    setIsPlaying(false);
  }, []);

  const stopPlayback = useCallback(() => setIsPlaying(false), []);

  const handlePlayToggle = useCallback(() => {
    if (currentCPIndex >= totalCPs - 1) {
      setCurrentCPIndex(0);
    }
    setIsPlaying((prev) => !prev);
  }, [currentCPIndex, totalCPs]);



  // Handle closing plan and returning to home
  const handleClosePlan = useCallback(() => {
    setSessionPlan(null);
    setSelectedBeamIndex(0);
    setCurrentCPIndex(0);
    setIsPlaying(false);
    setLoadedStructures(null);
    setSelectedStructureIndex(null);
    setStructRawBytes(null);
    setStructFileName(null);
    setIsTagBrowserOpen(false);
  }, []);

  // Plan isocentre (patient coordinates) used for isocentre-aware ROI picking
  const planIsocenter = useMemo(
    () =>
      sessionPlan?.plan.beams[0]?.controlPoints[0]?.isocenterPosition ??
      null,
    [sessionPlan]
  );

  // Handle structures loaded from RTStructUploadZone
  const handleStructuresLoaded = useCallback(
    (structures: Structure[], fileName: string, rawBytes?: Uint8Array) => {
      setLoadedStructures(structures);
      setStructFileName(fileName);
      setStructRawBytes(rawBytes ?? null);
      setSelectedStructureIndex(
        structures.length > 0 ? pickDefaultTargetIndex(structures, planIsocenter) : null
      );
    },
    [planIsocenter]
  );


  // Projected target silhouette (BEV) for the current control point
  const targetOutline = useMemo(() => {
    if (!currentCP || !loadedStructures || selectedStructureIndex === null) return undefined;
    const structure = loadedStructures[selectedStructureIndex];
    if (!structure) return undefined;
    return projectTargetToBEV(
      structure,
      currentCP,
      currentBeam?.sourceAxisDistance,
      currentBeam?.patientPosition ?? sessionPlan?.plan.patientPosition
    );
  }, [currentCP, currentBeam, loadedStructures, selectedStructureIndex, sessionPlan?.plan.patientPosition]);

  const currentBeamMetrics = sessionPlan?.metrics.beamMetrics[selectedBeamIndex];
  const currentCPMetrics = currentBeamMetrics?.controlPointMetrics[currentCPIndex];
  const selectedStructure =
    selectedStructureIndex !== null && loadedStructures
      ? loadedStructures[selectedStructureIndex]
      : undefined;
  const structFoRCheck = useMemo(
    () =>
      selectedStructure && sessionPlan
        ? checkFrameOfReference(
            sessionPlan.plan.frameOfReferenceUID,
            selectedStructure.frameOfReferenceUID
          )
        : null,
    [selectedStructure, sessionPlan]
  );


  // Recalculate metrics when the target structure or the machine preset changes
  useEffect(() => {
    if (!sessionPlan) return;
    const selectedStructure =
      selectedStructureIndex !== null && loadedStructures
        ? loadedStructures[selectedStructureIndex]
        : undefined;
    const updatedMetrics = calculatePlanMetrics(
      sessionPlan.plan,
      deliveryParams,
      selectedStructure
    );
    setSessionPlan((prev) => (prev ? { ...prev, metrics: updatedMetrics } : null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedStructureIndex, loadedStructures, deliveryParams, sessionPlan?.id]);


  // No plan loaded - show upload zone
  if (!sessionPlan) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-background p-8">
        <div className="mb-8 text-center">
          <div className="flex items-center justify-center gap-3 mb-2">
            <Logo size="lg" />
          </div>
          <p className="text-muted-foreground max-w-md mx-auto">
            Upload a DICOM-RT Plan file to analyze delivery complexity metrics, timing estimates, and quality indicators.
          </p>
        </div>
        <FileUploadZone
          onPlanLoaded={handlePlanLoaded}
          className="w-full max-w-md"
        />
        <div className="mt-6 w-full max-w-md">
          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-background px-2 text-muted-foreground">or</span>
            </div>
          </div>
          <DemoLoader
            onPlanLoaded={handlePlanLoaded}
            className="mt-4"
          />
        </div>

        {/* Mode Selection */}
        <div className="mt-8 w-full max-w-md">
          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-background px-2 text-muted-foreground">or select a mode</span>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-4">
            <Link to="/batch">
              <Button variant="outline" className="w-full h-auto py-4 flex-col gap-2">
                <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                <span className="font-medium">Batch Analysis</span>
                <span className="text-xs text-muted-foreground">Analyze multiple plans</span>
              </Button>
            </Link>
            <Link to="/compare">
              <Button variant="outline" className="w-full h-auto py-4 flex-col gap-2">
                <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                </svg>
                <span className="font-medium">Compare Plans</span>
                <span className="text-xs text-muted-foreground">Side-by-side diff view</span>
              </Button>
            </Link>
            <Link to="/cohort">
              <Button variant="outline" className="w-full h-auto py-4 flex-col gap-2">
                <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 12l3-3 3 3 4-4M8 21l4-4 4 4M3 4h18M4 4h16v12a1 1 0 01-1 1H5a1 1 0 01-1-1V4z" />
                </svg>
                <span className="font-medium">Cohort Analysis</span>
                <span className="text-xs text-muted-foreground">Statistical clustering</span>
              </Button>
            </Link>
          </div>
        </div>

        {/* Python Toolkit Link */}
        <div className="mt-6 w-full max-w-md">
          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-background px-2 text-muted-foreground">offline analysis</span>
            </div>
          </div>
          <div className="mt-4 flex justify-center">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="outline" asChild className="gap-2">
                  <a
                    href="https://github.com/matteomaspero/rt-complexity-lens/blob/main/python/README.md"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Github className="h-4 w-4" />
                    Python Toolkit
                  </a>
                </Button>
              </TooltipTrigger>
              <TooltipContent className="max-w-xs">
                <p>Run identical analyses offline on your workstation using the rtplan-complexity Python package.</p>
              </TooltipContent>
            </Tooltip>
          </div>
          <p className="mt-2 text-center text-xs text-muted-foreground">
            Same metrics, offline workstation • <Link to="/python-docs" className="text-primary underline hover:no-underline">View docs</Link>
          </p>
        </div>
        
        {/* Metrics Settings */}
        <div className="mt-6 w-full max-w-md">
          <MetricsSettings />
        </div>
        
        <div className="mt-8 text-center text-sm text-muted-foreground">
          <p>Supports <span className="font-medium">VMAT</span> and <span className="font-medium">IMRT</span> plans • Browser-based processing</p>
        </div>
        
        {/* Help Link and Theme Toggle */}
        <div className="mt-4 flex items-center justify-center gap-2">
          <Button variant="ghost" size="sm" asChild>
            <Link to="/help" className="flex items-center gap-1">
              <HelpCircle className="h-4 w-4" />
              Help & Documentation
            </Link>
          </Button>
          <ThemeToggle />
        </div>
      </main>
    );
  }

  // Plan loaded - show interactive viewer
  return (
    <main className="flex min-h-screen bg-background">
      {/* Main Content Area */}
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* Header */}
        <header className="border-b bg-card px-6 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold">{sessionPlan.plan.planLabel}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                <span>Patient: {sessionPlan.plan.patientId}</span>
                <Separator orientation="vertical" className="h-4" />
                <Badge variant="secondary">{sessionPlan.plan.technique}</Badge>
                <Separator orientation="vertical" className="h-4" />
                <span>{sessionPlan.plan.beams.length} beam{sessionPlan.plan.beams.length !== 1 ? 's' : ''}</span>
                <Separator orientation="vertical" className="h-4" />
                <span>{sessionPlan.plan.totalMU.toFixed(0)} MU total</span>
                {sessionPlan.plan.treatmentMachineName && (
                  <>
                    <Separator orientation="vertical" className="h-4" />
                    <Badge variant="outline">{sessionPlan.plan.treatmentMachineName}</Badge>
                  </>
                )}
                {sessionPlan.plan.prescribedDose != null && (
                  <>
                    <Separator orientation="vertical" className="h-4" />
                    <span>
                      {sessionPlan.plan.dosePerFraction != null && sessionPlan.plan.numberOfFractions != null
                        ? `${sessionPlan.plan.dosePerFraction.toFixed(2)} Gy × ${sessionPlan.plan.numberOfFractions} fx = ${sessionPlan.plan.prescribedDose.toFixed(2)} Gy`
                        : `${sessionPlan.plan.prescribedDose.toFixed(2)} Gy prescribed`}
                    </span>
                  </>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="ghost"
                size="icon"
                onClick={handleClosePlan}
                aria-label="Back to home"
              >
                <Home className="h-5 w-5" />
              </Button>
              <Button variant="ghost" size="icon" asChild aria-label="Help and documentation">
                <Link to="/help">
                  <HelpCircle className="h-5 w-5" />
                </Link>
              </Button>
              <ThemeToggle />
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => setIsTagBrowserOpen(true)}
              >
                <FileCode2 className="h-4 w-4" />
                DICOM Tags
              </Button>
              <FileUploadZone
                onPlanLoaded={handlePlanLoaded}
                className="h-12 w-48 border-dashed p-2"
              />
              <RTStructUploadZone
                onStructuresLoaded={handleStructuresLoaded}
                onClear={() => {
                  setLoadedStructures(null);
                  setSelectedStructureIndex(null);
                  setStructRawBytes(null);
                  setStructFileName(null);
                }}
                className="h-12 w-48 border-dashed p-2"
              />
              {loadedStructures && loadedStructures.length > 0 && (
                <StructureSelector
                  structures={loadedStructures}
                  selectedIndex={selectedStructureIndex}
                  onSelect={setSelectedStructureIndex}
                  isocenter={planIsocenter}
                  className="w-56"
                />
              )}


            </div>
          </div>

          {structFoRCheck && structFoRCheck.status !== 'match' && (
            <div className="mt-3 flex items-center gap-2 rounded-md border border-[hsl(var(--status-warning))]/40 bg-[hsl(var(--status-warning))]/10 px-3 py-1.5 text-xs text-foreground">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[hsl(var(--status-warning))]" />
              <span>
                {structFoRCheck.status === 'mismatch'
                  ? 'Frame of Reference UID mismatch between RTPLAN and RTSTRUCT — target BEV projection may not align without a registration.'
                  : 'Frame of Reference UID missing in RTPLAN or RTSTRUCT — coordinate alignment cannot be verified.'}
              </span>
            </div>
          )}

          {/* Beam Selector */}
          {sessionPlan.plan.beams.length > 1 && (
            <div className="mt-4">
              <BeamSelector
                beams={sessionPlan.plan.beams}
                selectedBeamIndex={selectedBeamIndex}
                onBeamChange={handleBeamChange}
              />
            </div>
          )}
        </header>

        {/* Viewer Content */}
        <div className="flex-1 overflow-auto p-6">
          {currentBeam && currentCP && (
            <ControlPointPlaybackProvider
              currentIndex={currentCPIndex}
              totalPoints={totalCPs}
              isPlaying={isPlaying}
              setIndex={setCurrentCPIndex}
              togglePlay={handlePlayToggle}
              onPlaybackEnd={stopPlayback}
            >
            <div className="grid gap-6 lg:grid-cols-[1fr,360px]">
              {/* Left Column - Visualizations */}
              <div className="space-y-6 min-w-0" ref={chartContainerRef}>
                {/* Beam Summary Card */}
                <BeamSummaryCard
                  beam={currentBeam}
                  controlPointMetrics={sessionPlan.metrics.beamMetrics[selectedBeamIndex]?.controlPointMetrics || []}
                  beamMU={beamMU}
                  machineParams={deliveryParams}
                />


                {/* Control Point Navigator */}
                <ControlPointNavigator
                  currentIndex={currentCPIndex}
                  totalPoints={totalCPs}
                  isPlaying={isPlaying}
                  onIndexChange={setCurrentCPIndex}
                  onPlayToggle={handlePlayToggle}
                />



                {/* Gantry and Collimator Row */}
                <div className="grid gap-6 md:grid-cols-3">
                  {/* Gantry View */}
                  <FocusPanel
                    title="Gantry Position"
                    size={{ width: 160, height: 160 }}
                  >
                    {(size) => (
                      <GantryViewer
                        gantryAngle={currentCP.gantryAngle}
                        direction={currentCP.gantryRotationDirection}
                        size={size.width}
                      />
                    )}
                  </FocusPanel>

                  {/* Collimator View */}
                  <FocusPanel
                    title="Collimator & Jaws"
                    size={{ width: 160, height: 160 }}
                  >
                    {(size) => (
                      <CollimatorViewer
                        collimatorAngle={currentCP.beamLimitingDeviceAngle}
                        jawPositions={currentCP.jawPositions}
                        mlcAxis={currentBeam.mlcAxis}
                        size={size.width}
                      />
                    )}
                  </FocusPanel>

                  {/* MLC Aperture */}
                  <FocusPanel
                    title="MLC Aperture"
                    size={{ width: 200, height: 180 }}
                  >
                    {(size) => (
                      <MLCApertureViewer
                        mlcPositions={currentCP.mlcPositions}
                        leafWidths={currentBeam.mlcLeafWidths}
                        leafBoundaries={currentBeam.mlcLeafBoundaries}
                        mlcAxis={currentBeam.mlcAxis}
                        jawPositions={currentCP.jawPositions}
                        targetOutline={targetOutline}
                        apertureCentroid={currentCPMetrics?.centroidBEV}
                        width={size.width}
                        height={size.height}
                      />
                    )}
                  </FocusPanel>
                </div>

                {/* 3D treatment room */}
                <FocusPanel title="3D Treatment Room" size={{ width: 720, height: 400 }}>
                  {(size) => (
                    <Suspense
                      fallback={
                        <div className="flex items-center justify-center text-sm text-muted-foreground" style={size}>
                          Loading 3D room…
                        </div>
                      }
                    >
                      <LinacRoom3D
                        beam={currentBeam}
                        currentIndex={currentCPIndex}
                        width={size.width}
                        height={size.height}
                      />
                    </Suspense>
                  )}
                </FocusPanel>


                {/* Charts */}
                <div className="grid gap-6 md:grid-cols-2" data-chart-section="MU & Gantry Speed">
                  <CumulativeMUChart
                    controlPoints={currentBeam.controlPoints}
                    currentIndex={currentCPIndex}
                    totalMU={currentBeam.beamDose || sessionPlan.plan.totalMU / sessionPlan.plan.beams.length}
                    height={200}
                  />
                  <GantrySpeedChart
                    controlPoints={currentBeam.controlPoints}
                    currentIndex={currentCPIndex}
                    height={200}
                  />
                </div>

                {/* Aperture Centroid */}
                <div data-chart-section="Aperture Centroid">
                  <ApertureCentroidPanel
                    beam={currentBeam}
                    beamMetrics={currentBeamMetrics}
                    currentIndex={currentCPIndex}
                    patientPosition={currentBeam.patientPosition ?? sessionPlan.plan.patientPosition}
                    height={200}
                  />
                </div>

                {/* MU Distribution Section */}
                <Collapsible defaultOpen className="rounded-lg border bg-card" data-chart-section="MU Distribution">
                  <CollapsibleTrigger className="flex w-full items-center justify-between p-4 hover:bg-muted/50 [&[data-state=open]>svg]:rotate-180">
                    <h4 className="text-sm font-medium flex items-center gap-2">
                      <span className="w-1 h-4 bg-primary rounded-full" />
                      MU Distribution
                    </h4>
                    <ChevronDown className="h-4 w-4 shrink-0 transition-transform duration-200" />
                  </CollapsibleTrigger>
                  <CollapsibleContent className="px-4 pb-4">
                    <AngularDistributionChart
                      beam={currentBeam}
                      controlPointMetrics={sessionPlan.metrics.beamMetrics[selectedBeamIndex]?.controlPointMetrics || []}
                      currentIndex={currentCPIndex}
                      machineParams={deliveryParams}
                    />

                  </CollapsibleContent>
                </Collapsible>

                {/* Delivery Analysis Section */}
                <Collapsible defaultOpen className="rounded-lg border bg-card" data-chart-section="Delivery Analysis">
                  <CollapsibleTrigger className="flex w-full items-center justify-between p-4 hover:bg-muted/50 [&[data-state=open]>svg]:rotate-180">
                    <h4 className="text-sm font-medium flex items-center gap-2">
                      <span className="w-1 h-4 bg-primary rounded-full" />
                      Delivery Analysis
                    </h4>
                    <ChevronDown className="h-4 w-4 shrink-0 transition-transform duration-200" />
                  </CollapsibleTrigger>
                  <CollapsibleContent className="px-4 pb-4">
                    <DeliveryTimelineChart
                      beam={currentBeam}
                      controlPointMetrics={sessionPlan.metrics.beamMetrics[selectedBeamIndex]?.controlPointMetrics || []}
                      currentIndex={currentCPIndex}
                      machineParams={deliveryParams}
                    />

                  </CollapsibleContent>
                </Collapsible>

                {/* Complexity Analysis Section */}
                <Collapsible defaultOpen className="rounded-lg border bg-card" data-chart-section="Complexity Analysis">
                  <CollapsibleTrigger className="flex w-full items-center justify-between p-4 hover:bg-muted/50 [&[data-state=open]>svg]:rotate-180">
                    <h4 className="text-sm font-medium flex items-center gap-2">
                      <span className="w-1 h-4 bg-primary rounded-full" />
                      Complexity Analysis
                    </h4>
                    <ChevronDown className="h-4 w-4 shrink-0 transition-transform duration-200" />
                  </CollapsibleTrigger>
                  <CollapsibleContent className="px-4 pb-4">
                    <ComplexityHeatmap
                      beam={currentBeam}
                      controlPointMetrics={sessionPlan.metrics.beamMetrics[selectedBeamIndex]?.controlPointMetrics || []}
                      currentIndex={currentCPIndex}
                    />
                  </CollapsibleContent>
                </Collapsible>

                {/* Current Control Point Details */}
                <div className="rounded-lg border bg-card p-4">
                  <h4 className="mb-3 text-sm font-medium flex items-center gap-2">
                    <span className="w-1 h-4 bg-primary rounded-full" />
                    Control Point Details
                  </h4>
                  <div className="grid grid-cols-2 gap-4 text-sm md:grid-cols-6">
                    <div>
                      <span className="text-muted-foreground">Index</span>
                      <p className="font-mono font-semibold">{currentCP.index + 1}</p>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Gantry</span>
                      <p className="font-mono font-semibold">{currentCP.gantryAngle.toFixed(1)}°</p>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Collimator</span>
                      <p className="font-mono font-semibold">{currentCP.beamLimitingDeviceAngle.toFixed(1)}°</p>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Meterset</span>
                      <p className="font-mono font-semibold">{(currentCP.cumulativeMetersetWeight * 100).toFixed(1)}%</p>
                    </div>
                    <div>
                      <span className="text-muted-foreground">X Jaws</span>
                      <p className="font-mono font-semibold">
                        {isJawPresent(currentCP.jawPositions, 'x')
                          ? `${currentCP.jawPositions.x1.toFixed(1)} / ${currentCP.jawPositions.x2.toFixed(1)}`
                          : '—'}
                      </p>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Y Jaws</span>
                      <p className="font-mono font-semibold">
                        {isJawPresent(currentCP.jawPositions, 'y')
                          ? `${currentCP.jawPositions.y1.toFixed(1)} / ${currentCP.jawPositions.y2.toFixed(1)}`
                          : '—'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column - Metrics Panel */}
              <div>
                <MetricsPanel
                  metrics={sessionPlan.metrics}
                  plan={sessionPlan.plan}
                  currentBeamIndex={selectedBeamIndex}
                  chartContainerRef={chartContainerRef}
                />
              </div>
            </div>
            </ControlPointPlaybackProvider>
          )}
        </div>
      </div>
      <DicomTagBrowser
        open={isTagBrowserOpen}
        onOpenChange={setIsTagBrowserOpen}
        planBytes={sessionPlan.rawBytes ?? null}
        planFileName={sessionPlan.fileName}
        structBytes={structRawBytes}
        structFileName={structFileName}
        currentBeamNumber={currentBeam?.beamNumber ?? null}
        currentCPIndex={currentCP?.index ?? null}
      />
    </main>
  );
});
