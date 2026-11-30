// DICOM RT Plan Types aligned with UCoMX nomenclature

// ============================================================================
// Structure Types (RTSTRUCT)
// ============================================================================

export interface ContourSequence {
  points: [number, number, number][]; // List of [x, y, z] points in patient coordinates
  numberOfPoints: number;
}

export interface Structure {
  name: string;
  number: number;
  referenceROINumber?: number;
  roiDisplayColor?: [number, number, number]; // RGB
  frameOfReferenceUID?: string; // Referenced Frame of Reference UID (0020,0052 / 3006,0024)
  contours: ContourSequence[];
}

export interface MLCLeafPositions {
  bankA: number[]; // Leaf positions for Bank A (negative travel direction: X1 for MLCX, Y1 for MLCY)
  bankB: number[]; // Leaf positions for Bank B (positive travel direction: X2 for MLCX, Y2 for MLCY)
}

export type MLCAxis = 'X' | 'Y';

export interface JawPositions {
  x1: number;
  x2: number;
  y1: number;
  y2: number;
  /** Whether each jaw pair is physically declared in the DICOM RT Plan. */
  present?: { x: boolean; y: boolean };
  /** Whether each jaw pair's coordinates were estimated from open MLC leaves. */
  derived?: { x: boolean; y: boolean };
}

export interface ControlPoint {
  index: number;
  gantryAngle: number; // degrees
  gantryRotationDirection: 'CW' | 'CCW' | 'NONE';
  beamLimitingDeviceAngle: number; // collimator angle
  cumulativeMetersetWeight: number; // 0 to 1
  mlcPositions: MLCLeafPositions;
  jawPositions: JawPositions;
  isocenterPosition?: [number, number, number];
  patientSupportAngle?: number; // Table rotation (degrees)
  tableTopVertical?: number; // mm
  tableTopLongitudinal?: number; // mm
  tableTopLateral?: number; // mm
}

export interface Beam {
  beamNumber: number;
  beamName: string;
  beamDescription?: string;
  beamType: 'STATIC' | 'DYNAMIC';
  radiationType: string;
  treatmentDeliveryType: 'TREATMENT' | 'OPEN_PORTFILM' | 'TRMT_PORTFILM';
  numberOfControlPoints: number;
  controlPoints: ControlPoint[];
  beamMetersetUnits: string;
  finalCumulativeMetersetWeight: number;
  beamDose?: number;
  gantryAngleStart: number;
  gantryAngleEnd: number;
  isArc: boolean;
  mlcLeafWidths: number[]; // Width of each leaf pair in mm
  mlcLeafBoundaries: number[]; // N+1 boundary positions defining leaf pair edges (mm, centered at 0)
  numberOfLeaves: number;
  mlcAxis?: MLCAxis; // Leaf travel direction in IEC 61217 ('X' for MLCX, 'Y' for MLCY)
  sourceSkinDistance?: number;
  sourceAxisDistance?: number; // SAD in mm (DICOM 300A,00B4), defaults to 1000

  // Energy fields (DICOM 300A,0114)
  nominalBeamEnergy?: number; // Energy in MeV (e.g., 6, 10, 15 for photons)
  energyLabel?: string; // Clinical label (e.g., '6X', '10FFF', '9E')
  // Primary Fluence Mode Sequence (3002,0050): FluenceMode (3002,0051) / FluenceModeID (3002,0052)
  fluenceMode?: string; // 'STANDARD' | 'NON_STANDARD'
  fluenceModeID?: string; // e.g. 'FFF', 'SRS' (only when fluenceMode === 'NON_STANDARD')
  isFFF?: boolean; // Flattening-filter-free beam, derived from the fluence mode tags
  doseRateSet?: number; // Planned dose rate from the plan file (DICOM 300A,0115), MU/min
  treatmentMachineName?: string; // Treatment machine name per beam (DICOM 300A,00B2)
  patientPosition?: string; // Resolved PatientPosition (0018,5100), e.g. 'HFS', 'FFS'

}

export interface FractionGroup {
  fractionGroupNumber: number;
  numberOfFractionsPlanned: number;
  numberOfBeams: number;
  referencedBeams: {
    beamNumber: number;
    beamMeterset: number; // MU for this beam
  }[];
}

export interface DoseReference {
  doseReferenceNumber: number;
  doseReferenceStructureType: string; // 'SITE' | 'VOLUME' | 'COORDINATES' | 'POINT'
  doseReferenceDescription?: string;
  doseReferenceType: string; // 'TARGET' | 'ORGAN_AT_RISK'
  deliveryMaximumDose?: number; // Gy
  targetMinimumDose?: number; // Gy
  targetPrescriptionDose?: number; // Gy
  targetMaximumDose?: number; // Gy
}

export interface RTPlan {
  // Patient & Plan Identification
  patientId: string;
  patientName: string;
  planLabel: string;
  planName: string;
  planDate?: string;
  planTime?: string;
  
  // Plan Configuration
  rtPlanGeometry: 'PATIENT' | 'TREATMENT_DEVICE';
  planIntent?: 'CURATIVE' | 'PALLIATIVE' | 'PROPHYLACTIC' | 'VERIFICATION' | 'MACHINE_QA';
  frameOfReferenceUID?: string; // DICOM Frame of Reference UID (0020,0052)
  patientPosition?: string; // PatientPosition (0018,5100) from PatientSetupSequence (300A,0180)
  
  // Treatment Machine
  treatmentMachineName?: string;
  manufacturer?: string;
  institutionName?: string;
  
  // Beams & Fractions
  beams: Beam[];
  fractionGroups: FractionGroup[];
  doseReferences: DoseReference[];
  
  // Prescription
  prescribedDose?: number; // Total prescribed dose (Gy)
  dosePerFraction?: number; // Dose per fraction (Gy)
  numberOfFractions?: number; // Number of fractions planned
  
  // Derived Metrics
  totalMU: number;
  technique: 'VMAT' | 'IMRT' | 'CONFORMAL' | 'UNKNOWN';
  
  // Parsing metadata
  parseDate: Date;
  fileSize: number;
  sopInstanceUID: string;
}

// UCoMX Complexity Metrics
export interface ControlPointMetrics {
  controlPointIndex: number;
  apertureLSV: number; // Leaf Sequence Variability for this CP
  apertureAAV: number; // Aperture Area Variability
  apertureArea: number; // mm²
  leafTravel: number; // mm (from previous CP)
  metersetWeight: number;
  // Additional aperture analysis
  aperturePerimeter?: number; // mm
  smallApertureFlags?: {
    below2mm: boolean;
    below5mm: boolean;
    below10mm: boolean;
    below20mm: boolean;
  };
  // Plan Aperture Modulation (per control point)
  PAM?: number; // Aperture modulation at this control point [0, 1]
  // RTSTRUCT conformality (per control point, requires a target structure)
  TCOV?: number; // Target coverage fraction [0, 1]
  ATR?: number; // Aperture area / projected target area
  MARG?: number; // Mean aperture-edge to target-edge distance (mm)
  MARGMIN?: number; // Minimum aperture-edge to target-edge distance (mm)
  // Aperture centroid (mm)
  centroidBEV?: [number, number] | null; // Area-weighted [x, y] in BEV/MLC plane at isocentre
  centroidPatient?: [number, number, number] | null; // Absolute [x, y, z] in DICOM patient LPS
}


export interface BeamMetrics {
  beamNumber: number;
  beamName: string;
  
  // UCoMX Primary Metrics
  MCS: number; // Modulation Complexity Score
  LSV: number; // Leaf Sequence Variability (beam average)
  AAV: number; // Aperture Area Variability
  MFA: number; // Mean Field Area (cm²)
  LT: number; // Leaf Travel (mm)
  LTMCS: number; // Combined Leaf Travel + MCS
  
  // UCoMX Accuracy Metrics
  LG?: number; // Leaf Gap - average gap between opposing leaf pairs (mm)
  MAD?: number; // Mean Asymmetry Distance (mm)
  EFS?: number; // Equivalent Field Size (mm)
  psmall?: number; // Percentage of small fields (ratio 0-1)
  
  // Additional metrics
  beamMU: number;
  arcLength?: number; // degrees, for VMAT
  numberOfControlPoints: number;
  averageGantrySpeed?: number; // deg/s
  
  // Radiation type and energy (DICOM standard nomenclature)
  radiationType?: string; // 'PHOTON', 'ELECTRON', 'PROTON', 'NEUTRON', 'ION'
  nominalBeamEnergy?: number; // Energy in MeV
  energyLabel?: string; // Clinical label (e.g., '6X', '10FFF', '9E')
  fluenceMode?: string; // 'STANDARD' | 'NON_STANDARD' (3002,0051)
  fluenceModeID?: string; // e.g. 'FFF' (3002,0052)
  isFFF?: boolean; // Flattening-filter-free beam

  
  // UCoMX Deliverability Metrics
  MUCA?: number; // MU per Control Arc (MU/CP)
  LTMU?: number; // Leaf Travel per MU (mm/MU)
  LTNLMU?: number; // Leaf Travel per Leaf and MU (mm/(leaf·MU))
  LNA?: number; // Leaf Travel per Leaf and CA (mm/(leaf·CP))
  NL?: number; // Mean number of active leaves (2 × mean active leaf pairs)
  LTAL?: number; // Leaf Travel per Arc Length (mm/°)
  mDRV?: number; // Mean Dose Rate Variation (MU/min)
  GT?: number; // Gantry Travel (degrees)
  GS?: number; // Gantry Speed (deg/s)
  mGSV?: number; // Mean Gantry Speed Variation (deg/s)
  LS?: number; // Leaf Speed (mm/s)
  PA?: number; // Plan Area / BEV Area (cm²)
  JA?: number; // Jaw Area (cm²)
  PM?: number; // Plan Modulation (1 - MCS)
  TG?: number; // Tongue-and-Groove Index (ratio 0-1)
  MD?: number; // Modulation Degree
  MI?: number; // Modulation Index
  MCSv?: number; // MCS (VMAT variant): CA-based MU-weighted product of LSV·AAV per adjacent-CP interval (McNiven 2010)
  BJAR?: number; // Beam Jaw Area Ratio: MU-weighted mean(aperture area / jaw area) [0-1]
  LTNL?: number; // Leaf Travel per Leaf (no MU normalization) (mm/leaf) — equals beam LT
  
  // Delivery time metrics
  estimatedDeliveryTime?: number; // seconds
  MUperDegree?: number; // MU per degree of arc
  avgDoseRate?: number; // MU/min
  avgMLCSpeed?: number; // mm/s
  limitingFactor?: 'doseRate' | 'gantrySpeed' | 'mlcSpeed';
  maxDoseRateUsed?: number; // MU/min actually used for the delivery-time estimate
  doseRateSource?: 'plan' | 'preset'; // Where maxDoseRateUsed came from

  // Collimator info
  collimatorAngleStart?: number;

  collimatorAngleEnd?: number;
  
  // Beam geometry (from first control point)
  gantryAngleStart?: number;
  gantryAngleEnd?: number;
  patientSupportAngle?: number;
  isocenterPosition?: [number, number, number];
  tableTopVertical?: number;
  tableTopLongitudinal?: number;
  tableTopLateral?: number;
  
  // Additional complexity metrics
  SAS2?: number; // Small Aperture Score (2mm threshold) — sub-leaf-resolution apertures (SBRT)
  SAS5?: number; // Small Aperture Score (5mm threshold)
  SAS10?: number; // Small Aperture Score (10mm threshold)
  SAS20?: number; // Small Aperture Score (20mm threshold) — moderate apertures
  EM?: number; // Edge Metric
  PI?: number; // Plan Irregularity
  BAM?: number; // Beam Aperture Modulation (target-specific, weighted average of AM) [0, 1]
  TCOV?: number; // Target coverage fraction (MU-weighted) [0, 1]
  ATR?: number; // Aperture / projected target area ratio (MU-weighted)
  MARG?: number; // Mean aperture-to-target margin (mm, MU-weighted)
  MARGMIN?: number; // Minimum aperture-to-target margin across control points (mm)
  meanCentroidBEV?: [number, number] | null; // MU-weighted mean BEV centroid [x, y] (mm)
  meanCentroidPatient?: [number, number, number] | null; // MU-weighted mean patient centroid [x, y, z] (mm)

  
  // Per-control-point data
  controlPointMetrics: ControlPointMetrics[];
}

export interface PlanMetrics {
  planLabel: string;
  
  // Aggregate UCoMX Metrics (MU-weighted across beams)
  MCS: number;
  LSV: number;
  AAV: number;
  MFA: number; // cm²
  LT: number; // mm
  LTMCS: number;
  
  // UCoMX Accuracy Metrics (aggregate)
  LG?: number; // Average Leaf Gap (mm)
  MAD?: number; // Mean Asymmetry Distance (mm)
  EFS?: number; // Equivalent Field Size (mm)
  psmall?: number; // Percentage of small fields
  
  // Plan-level metrics
  totalMU: number;
  prescribedDose?: number; // Total prescribed dose (Gy)
  dosePerFraction?: number; // Dose per fraction (Gy)
  numberOfFractions?: number;
  MUperGy?: number; // MU per Gy
  
  // UCoMX Deliverability Metrics (aggregate)
  MUCA?: number; // MU per Control Arc
  LTMU?: number; // Leaf Travel per MU
  LTNLMU?: number; // Leaf Travel per Leaf and MU
  LNA?: number; // Leaf Travel per Leaf and CA
  LTAL?: number; // Leaf Travel per Arc Length
  mDRV?: number; // Mean Dose Rate Variation
  GT?: number; // Total Gantry Travel
  GS?: number; // Average Gantry Speed
  mGSV?: number; // Mean Gantry Speed Variation
  LS?: number; // Average Leaf Speed
  PA?: number; // Total Plan Area
  JA?: number; // Average Jaw Area
  PM?: number; // Plan Modulation
  TG?: number; // Tongue-and-Groove Index
  MD?: number; // Modulation Degree
  MI?: number; // Modulation Index
  MCSv?: number; // MCS (VMAT variant), MU-weighted across beams
  BJAR?: number; // Beam Jaw Area Ratio (MU-weighted across beams) [0-1]
  LTNL?: number; // Leaf Travel per Leaf, no MU normalization (mm/leaf), MU-weighted across beams
  PMU?: number; // Plan MU per fraction (MU/fraction)
  MUcGy?: number; // MU per cGy of prescription (MU/cGy)
  
  // Delivery time (aggregate)
  totalDeliveryTime?: number; // seconds
  
  // Additional complexity metrics (aggregate)
  SAS2?: number;
  SAS5?: number;
  SAS10?: number;
  SAS20?: number;
  EM?: number;
  PI?: number;
  PAM?: number; // Plan Aperture Modulation (target-specific, MU-weighted from all beams) [0, 1]
  TCOV?: number; // Target coverage fraction (MU-weighted across beams) [0, 1]
  ATR?: number; // Aperture / projected target area ratio (MU-weighted across beams)
  MARG?: number; // Mean aperture-to-target margin (mm)
  MARGMIN?: number; // Minimum aperture-to-target margin (mm)
  targetStructureName?: string; // ROI used for conformality metrics

  
  // Per-beam breakdown
  beamMetrics: BeamMetrics[];
  
  calculationDate: Date;
}

// Energy-specific dose rate configuration
export interface EnergyDoseRate {
  energy: string; // e.g., '6X', '10X', '6FFF', '10FFF', '6e'
  maxDoseRate: number; // MU/min for this energy
  isDefault?: boolean; // Used when the beam energy is unknown
}

// Machine delivery parameters for time estimation
export interface MachineDeliveryParams {
  maxDoseRate: number; // MU/min
  maxDoseRateFFF?: number; // MU/min for FFF beams (legacy fallback)
  energyDoseRates?: EnergyDoseRate[]; // Energy-specific rates (includes FFF entries)
  maxGantrySpeed: number; // deg/s
  maxMLCSpeed: number; // mm/s
  mlcType: 'MLCX' | 'MLCY' | 'DUAL';
  mlcModel?: string; // Human-readable MLC model name
}


// Parsing status
export type ParseStatus = 'pending' | 'parsing' | 'success' | 'error';

export interface ParseResult {
  status: ParseStatus;
  plan?: RTPlan;
  metrics?: PlanMetrics;
  error?: string;
  parseTimeMs?: number;
}

// Session plan storage
export interface SessionPlan {
  id: string;
  fileName: string;
  uploadTime: Date;
  plan: RTPlan;
  metrics: PlanMetrics;
  rawBytes?: Uint8Array;
}
