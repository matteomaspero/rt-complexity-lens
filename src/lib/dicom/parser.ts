import * as dicomParser from 'dicom-parser';
import type { RTPlan, Beam, ControlPoint, FractionGroup, MLCLeafPositions, DoseReference, Structure } from './types';

// DICOM Tags for RT Plan
const TAGS = {
  // Patient
  PatientID: 'x00100020',
  PatientName: 'x00100010',
  
  // Plan
  RTPlanLabel: 'x300a0002',
  RTPlanName: 'x300a0003',
  RTPlanDate: 'x300a0006',
  RTPlanTime: 'x300a0007',
  RTPlanGeometry: 'x300a000c',
  
  // Instance
  SOPInstanceUID: 'x00080018',
  Manufacturer: 'x00080070',
  InstitutionName: 'x00080080',
  FrameOfReferenceUID: 'x00200052',
  
  // Sequences
  BeamSequence: 'x300a00b0',
  PatientSetupSequence: 'x300a0180',
  PatientSetupNumber: 'x300a0182',
  PatientPosition: 'x00185100',
  ReferencedPatientSetupNumber: 'x300c006a',
  FractionGroupSequence: 'x300a0070',
  ControlPointSequence: 'x300a0111',
  BeamLimitingDeviceSequence: 'x300a00b6',
  BeamLimitingDevicePositionSequence: 'x300a011a',
  ReferencedBeamSequence: 'x300c0004',
  
  // Beam attributes
  BeamNumber: 'x300a00c0',
  BeamName: 'x300a00c2',
  BeamDescription: 'x300a00c3',
  SourceAxisDistance: 'x300a00b4',

  BeamType: 'x300a00c4',
  RadiationType: 'x300a00c6',
  TreatmentDeliveryType: 'x300a00ce',
  NumberOfControlPoints: 'x300a0110',
  NominalBeamEnergy: 'x300a0114',
  DoseRateSet: 'x300a0115',
  PrimaryFluenceModeSequence: 'x30020050',
  FluenceMode: 'x30020051',
  FluenceModeID: 'x30020052',
  TreatmentMachineName: 'x300a00b2',
  FinalCumulativeMetersetWeight: 'x300a010e',

  
  // Control Point attributes
  ControlPointIndex: 'x300a0112',
  GantryAngle: 'x300a011e',
  GantryRotationDirection: 'x300a011f',
  BeamLimitingDeviceAngle: 'x300a0120',
  CumulativeMetersetWeight: 'x300a0134',
  IsocenterPosition: 'x300a012c',
  
  // Beam Limiting Device
  RTBeamLimitingDeviceType: 'x300a00b8',
  NumberOfLeafJawPairs: 'x300a00bc',
  LeafPositionBoundaries: 'x300a00be',
  LeafJawPositions: 'x300a011c',
  
  // Patient/Table Position
  PatientSupportAngle: 'x300a0122',
  TableTopVerticalPosition: 'x300a0128',
  TableTopLongitudinalPosition: 'x300a0129',
  TableTopLateralPosition: 'x300a012a',
  
  // Fraction Group
  FractionGroupNumber: 'x300a0071',
  NumberOfFractionsPlanned: 'x300a0078',
  NumberOfBeams: 'x300a0080',
  BeamMeterset: 'x300a0086',
  ReferencedBeamNumber: 'x300c0006',
  
  // Dose Reference Sequence
  DoseReferenceSequence: 'x300a0010',
  DoseReferenceNumber: 'x300a0012',
  DoseReferenceStructureType: 'x300a0014',
  DoseReferenceDescription: 'x300a0016',
  DoseReferenceType: 'x300a0020',
  DeliveryMaximumDose: 'x300a0023',
  TargetMinimumDose: 'x300a0025',
  TargetPrescriptionDose: 'x300a0026',
  TargetMaximumDose: 'x300a0027',
};

function getString(dataSet: dicomParser.DataSet, tag: string): string {
  try {
    return dataSet.string(tag) || '';
  } catch {
    return '';
  }
}

function getFloat(dataSet: dicomParser.DataSet, tag: string): number {
  try {
    const val = dataSet.floatString(tag);
    return val !== undefined ? val : 0;
  } catch {
    return 0;
  }
}

function getInt(dataSet: dicomParser.DataSet, tag: string): number {
  try {
    const val = dataSet.intString(tag);
    return val !== undefined ? val : 0;
  } catch {
    return 0;
  }
}

function getFloatArray(dataSet: dicomParser.DataSet, tag: string): number[] {
  try {
    const element = dataSet.elements[tag];
    if (!element) return [];
    
    const result: number[] = [];
    const numValues = element.length / 8; // DS values are typically 8 bytes each max
    
    // Try parsing as string first (DS VR)
    const str = dataSet.string(tag);
    if (str) {
      return str.split('\\').map(v => parseFloat(v.trim())).filter(v => !isNaN(v));
    }
    
    return result;
  } catch {
    return [];
  }
}

function parseMLCPositions(
  dataSet: dicomParser.DataSet,
  beamDataSet: dicomParser.DataSet
): MLCLeafPositions {
  const result: MLCLeafPositions = { bankA: [], bankB: [] };

  try {
    const bldpSeq = dataSet.elements[TAGS.BeamLimitingDevicePositionSequence];
    if (!bldpSeq || !bldpSeq.items) return result;

    let primaryA: number[] = [];
    let primaryB: number[] = [];
    const stackedA: number[] = [];
    const stackedB: number[] = [];

    for (const item of bldpSeq.items) {
      const itemDataSet = item.dataSet;
      if (!itemDataSet) continue;

      const deviceType = getString(itemDataSet, TAGS.RTBeamLimitingDeviceType);
      if (!['MLCX', 'MLCY', 'MLCX1', 'MLCX2', 'MLCY1', 'MLCY2'].includes(deviceType)) continue;

      const positions = getFloatArray(itemDataSet, TAGS.LeafJawPositions);
      if (positions.length === 0) continue;

      const halfLength = Math.floor(positions.length / 2);
      const a = positions.slice(0, halfLength);
      const b = positions.slice(halfLength);
      if (deviceType === 'MLCX' || deviceType === 'MLCY') {
        primaryA = a;
        primaryB = b;
      } else {
        stackedA.push(...a);
        stackedB.push(...b);
      }
    }

    if (primaryA.length > 0) {
      result.bankA = primaryA;
      result.bankB = primaryB;
    } else if (stackedA.length > 0) {
      result.bankA = stackedA;
      result.bankB = stackedB;
    }
  } catch {
    // Silent fallback - MLC positions will use empty default
  }

  return result;
}

function parseJawPositions(dataSet: dicomParser.DataSet): { x1: number; x2: number; y1: number; y2: number } {
  const result = { x1: 0, x2: 0, y1: 0, y2: 0 };
  
  try {
    const bldpSeq = dataSet.elements[TAGS.BeamLimitingDevicePositionSequence];
    if (!bldpSeq || !bldpSeq.items) return result;
    
    for (const item of bldpSeq.items) {
      const itemDataSet = item.dataSet;
      if (!itemDataSet) continue;
      
      const deviceType = getString(itemDataSet, TAGS.RTBeamLimitingDeviceType);
      const positions = getFloatArray(itemDataSet, TAGS.LeafJawPositions);
      
      if (deviceType === 'X' || deviceType === 'ASYMX') {
        if (positions.length >= 2) {
          result.x1 = positions[0];
          result.x2 = positions[1];
        }
      } else if (deviceType === 'Y' || deviceType === 'ASYMY') {
        if (positions.length >= 2) {
          result.y1 = positions[0];
          result.y2 = positions[1];
        }
      }
    }
  } catch {
    // Silent fallback - jaw positions will use zero defaults
  }
  
  return result;
}

function parseControlPoint(
  cpDataSet: dicomParser.DataSet,
  beamDataSet: dicomParser.DataSet,
  index: number,
  previousCP?: ControlPoint
): ControlPoint {
  const gantryAngle = getFloat(cpDataSet, TAGS.GantryAngle);
  const hasGantryAngle = cpDataSet.elements[TAGS.GantryAngle] !== undefined;
  
  const gantryRotDir = getString(cpDataSet, TAGS.GantryRotationDirection);
  const hasRotDir = cpDataSet.elements[TAGS.GantryRotationDirection] !== undefined;
  
  const collAngle = getFloat(cpDataSet, TAGS.BeamLimitingDeviceAngle);
  const hasCollAngle = cpDataSet.elements[TAGS.BeamLimitingDeviceAngle] !== undefined;
  
  const cumulativeMW = getFloat(cpDataSet, TAGS.CumulativeMetersetWeight);
  
  // Parse MLC positions (may inherit from previous CP)
  let mlcPositions = parseMLCPositions(cpDataSet, beamDataSet);
  if (mlcPositions.bankA.length === 0 && previousCP) {
    mlcPositions = previousCP.mlcPositions;
  }
  
  // Parse jaw positions (may inherit from previous CP)
  let jawPositions = parseJawPositions(cpDataSet);
  if (jawPositions.x1 === 0 && jawPositions.x2 === 0 && previousCP) {
    jawPositions = previousCP.jawPositions;
  }
  
  // For Elekta/Monaco plans that lack X jaws (ASYMX), derive X extent from MLC positions
  // so that the collimator viewer can display a meaningful field rectangle
  if (jawPositions.x1 === 0 && jawPositions.x2 === 0 && mlcPositions.bankA.length > 0) {
    // Filter to only OPEN leaf pairs (where bankB[i] - bankA[i] > threshold)
    // to avoid using closed leaves at field periphery
    const OPEN_LEAF_THRESHOLD = 0.5; // mm - minimum opening to consider leaf "open"
    const openLeafPairs = mlcPositions.bankA
      .map((a, i) => ({ a, b: mlcPositions.bankB[i] }))
      .filter(pair => pair.b - pair.a > OPEN_LEAF_THRESHOLD);
    
    // Only apply derivation if at least 2 leaves are open
    if (openLeafPairs.length >= 2) {
      const mlcMin = Math.min(...openLeafPairs.map(p => p.a));
      const mlcMax = Math.max(...openLeafPairs.map(p => p.b));
      // Additional safety check: field opening should be > 1mm
      if (mlcMax - mlcMin > 1) {
        jawPositions = { ...jawPositions, x1: mlcMin, x2: mlcMax };
      }
    }
  }
  
  // Similarly, if Y jaws are missing, derive from MLC leaf boundaries via beam definition
  if (jawPositions.y1 === 0 && jawPositions.y2 === 0 && mlcPositions.bankA.length > 0) {
    // Use beam-level leaf boundaries indexed by open leaves to estimate Y extent
    const OPEN_LEAF_THRESHOLD = 0.5;
    const openLeafIndices = mlcPositions.bankA
      .map((a, i) => i)
      .filter(i => mlcPositions.bankB[i] - mlcPositions.bankA[i] > OPEN_LEAF_THRESHOLD);
    
    if (openLeafIndices.length >= 2) {
      const bldSeq = beamDataSet.elements[TAGS.BeamLimitingDeviceSequence];
      if (bldSeq && bldSeq.items) {
        // Some plans (e.g. MRIdian) have multiple MLCX entries with different
        // boundary arrays. Prefer the one whose leaf count matches the actual
        // MLC bank length to avoid using an unrelated definition.
        const candidates: { boundaries: number[]; matches: boolean }[] = [];
        for (const item of bldSeq.items) {
          const itemDS = item.dataSet;
          if (!itemDS) continue;
          const deviceType = getString(itemDS, TAGS.RTBeamLimitingDeviceType);
          if (deviceType === 'MLCX' || deviceType === 'MLCY') {
            const boundaries = getFloatArray(itemDS, TAGS.LeafPositionBoundaries);
            if (boundaries.length > 1) {
              candidates.push({
                boundaries,
                matches: boundaries.length - 1 === mlcPositions.bankA.length,
              });
            }
          }
        }
        const chosen = candidates.find(c => c.matches) ?? candidates[0];
        if (chosen && openLeafIndices.length > 0) {
          const minLeafIdx = Math.min(...openLeafIndices);
          const maxLeafIdx = Math.max(...openLeafIndices);
          const y1 = chosen.boundaries[minLeafIdx];
          const y2 = chosen.boundaries[maxLeafIdx + 1];
          if (y2 !== undefined && y1 !== undefined && y2 - y1 > 1) {
            jawPositions = { ...jawPositions, y1, y2 };
          }
        }
      }
    }
  }
  
  // Parse isocenter position (may inherit from previous CP)
  let isocenterPosition: [number, number, number] | undefined;
  const isocenterArr = getFloatArray(cpDataSet, TAGS.IsocenterPosition);
  if (isocenterArr.length === 3) {
    isocenterPosition = [isocenterArr[0], isocenterArr[1], isocenterArr[2]];
  } else if (previousCP?.isocenterPosition) {
    isocenterPosition = previousCP.isocenterPosition;
  }
  
  // Parse patient support (table) angle (may inherit from previous CP)
  const patientSupportAngle = cpDataSet.elements[TAGS.PatientSupportAngle] !== undefined
    ? getFloat(cpDataSet, TAGS.PatientSupportAngle)
    : previousCP?.patientSupportAngle;
  
  // Parse table top positions (may inherit from previous CP)
  const tableTopVertical = cpDataSet.elements[TAGS.TableTopVerticalPosition] !== undefined
    ? getFloat(cpDataSet, TAGS.TableTopVerticalPosition)
    : previousCP?.tableTopVertical;
  
  const tableTopLongitudinal = cpDataSet.elements[TAGS.TableTopLongitudinalPosition] !== undefined
    ? getFloat(cpDataSet, TAGS.TableTopLongitudinalPosition)
    : previousCP?.tableTopLongitudinal;
  
  const tableTopLateral = cpDataSet.elements[TAGS.TableTopLateralPosition] !== undefined
    ? getFloat(cpDataSet, TAGS.TableTopLateralPosition)
    : previousCP?.tableTopLateral;
  
  // Map DICOM rotation direction to internal representation
  // DICOM uses "CC" for counter-clockwise, we use "CCW" internally
  const mapRotationDirection = (dir: string): 'CW' | 'CCW' | 'NONE' => {
    if (dir === 'CW') return 'CW';
    if (dir === 'CC' || dir === 'CCW') return 'CCW';
    return 'NONE';
  };

  return {
    index,
    gantryAngle: hasGantryAngle ? gantryAngle : (previousCP?.gantryAngle ?? 0),
    gantryRotationDirection: hasRotDir 
      ? mapRotationDirection(gantryRotDir) 
      : (previousCP?.gantryRotationDirection ?? 'NONE'),
    beamLimitingDeviceAngle: hasCollAngle ? collAngle : (previousCP?.beamLimitingDeviceAngle ?? 0),
    cumulativeMetersetWeight: cumulativeMW,
    mlcPositions,
    jawPositions,
    isocenterPosition,
    patientSupportAngle,
    tableTopVertical,
    tableTopLongitudinal,
    tableTopLateral,
  };
}

function getLeafWidths(beamDataSet: dicomParser.DataSet): { widths: number[]; boundaries: number[]; numLeaves: number } {
  try {
    const bldSeq = beamDataSet.elements[TAGS.BeamLimitingDeviceSequence];
    if (!bldSeq || !bldSeq.items) return { widths: [], boundaries: [], numLeaves: 60 };
    
    let primary: { widths: number[]; boundaries: number[]; numLeaves: number } | null = null;
    const stackedWidths: number[] = [];
    let stackedBoundaries: number[] = [];
    let stackedPairs = 0;

    for (const item of bldSeq.items) {
      const itemDataSet = item.dataSet;
      if (!itemDataSet) continue;

      const deviceType = getString(itemDataSet, TAGS.RTBeamLimitingDeviceType);
      if (!['MLCX', 'MLCY', 'MLCX1', 'MLCX2', 'MLCY1', 'MLCY2'].includes(deviceType)) continue;

      const numPairs = getInt(itemDataSet, TAGS.NumberOfLeafJawPairs);
      const boundaries = getFloatArray(itemDataSet, TAGS.LeafPositionBoundaries);
      const widths: number[] = [];
      for (let i = 1; i < boundaries.length; i++) {
        widths.push(Math.abs(boundaries[i] - boundaries[i - 1]));
      }

      if (deviceType === 'MLCX' || deviceType === 'MLCY') {
        // First MLCX/MLCY wins (matches legacy behavior for MRIdian-style
        // plans that emit multiple MLCX definitions).
        if (!primary) primary = { widths, boundaries, numLeaves: numPairs || widths.length };
      } else {
        stackedWidths.push(...widths);
        if (stackedBoundaries.length === 0) {
          stackedBoundaries = [...boundaries];
        } else if (boundaries.length > 1) {
          const last = stackedBoundaries[stackedBoundaries.length - 1];
          for (let i = 1; i < boundaries.length; i++) {
            stackedBoundaries.push(last + (boundaries[i] - boundaries[0]));
          }
        }
        stackedPairs += numPairs || widths.length;
      }
    }

    if (primary) return primary;
    if (stackedWidths.length > 0) {
      return {
        widths: stackedWidths,
        boundaries: stackedBoundaries,
        numLeaves: stackedPairs || stackedWidths.length,
      };
    }
  } catch {
    // Silent fallback - will use default Millennium 120 configuration
  }
  
  // Default: Varian Millennium 120 leaf configuration (60 pairs × 5mm, centered)
  const defaultWidths = Array(60).fill(5);
  const defaultBoundaries: number[] = [];
  let pos = -150; // 60 × 5mm = 300mm total, centered at 0
  for (let i = 0; i <= 60; i++) {
    defaultBoundaries.push(pos);
    pos += 5;
  }
  return { widths: defaultWidths, boundaries: defaultBoundaries, numLeaves: 60 };
}

/**
 * Read Primary Fluence Mode Sequence (3002,0050).
 * NON_STANDARD + FluenceModeID (e.g. 'FFF', 'SRS') marks an unflattened beam.
 */
function parseFluenceMode(beamDataSet: dicomParser.DataSet): {
  fluenceMode?: string;
  fluenceModeID?: string;
  isFFF: boolean;
} {
  const seq = beamDataSet.elements[TAGS.PrimaryFluenceModeSequence];
  const item = seq?.items?.[0]?.dataSet;
  if (!item) return { isFFF: false };

  const fluenceMode = getString(item, TAGS.FluenceMode)?.trim().toUpperCase() || undefined;
  const fluenceModeID = getString(item, TAGS.FluenceModeID)?.trim().toUpperCase() || undefined;
  const isFFF = fluenceMode === 'NON_STANDARD' && !!fluenceModeID && /FFF/.test(fluenceModeID);

  return { fluenceMode, fluenceModeID, isFFF };
}

/**
 * Generate clinical energy label from radiation type and energy value
 * Per DICOM standard nomenclature:
 * - Photons: 6X, 10X, 15X, 6FFF, 10FFF (X = MV, FFF = Flattening Filter Free)
 * - Electrons: 6E, 9E, 12E, 15E, 18E (E = MeV)
 * - Protons/Ions: Numeric MeV value
 *
 * FFF is taken from the Primary Fluence Mode tags; the beam name is only a
 * fallback for exports that omit (3002,0050).
 */
function generateEnergyLabel(
  radiationType: string,
  energy: number | undefined,
  beamName: string,
  isFFFFromTag?: boolean
): string | undefined {
  if (energy === undefined || energy === 0) return undefined;
  
  const upperRadType = radiationType.toUpperCase();
  
  if (upperRadType === 'PHOTON') {
    const isFFF = isFFFFromTag ?? /FFF/i.test(beamName);
    return isFFF ? `${Math.round(energy)}FFF` : `${Math.round(energy)}X`;
  }

  
  if (upperRadType === 'ELECTRON') {
    return `${Math.round(energy)}E`;
  }
  
  if (upperRadType === 'PROTON' || upperRadType === 'ION' || upperRadType === 'NEUTRON') {
    return `${Math.round(energy)} MeV`;
  }
  
  // Default: just show energy with unit
  return `${Math.round(energy)} MeV`;
}

function parseBeam(
  beamDataSet: dicomParser.DataSet,
  patientSetupMap?: Map<number, string>,
  defaultPatientPosition?: string
): Beam {
  const beamNumber = getInt(beamDataSet, TAGS.BeamNumber);
  const beamName = getString(beamDataSet, TAGS.BeamName) || `Beam ${beamNumber}`;
  const beamType = getString(beamDataSet, TAGS.BeamType) as 'STATIC' | 'DYNAMIC';
  const numCPs = getInt(beamDataSet, TAGS.NumberOfControlPoints);
  const finalMW = getFloat(beamDataSet, TAGS.FinalCumulativeMetersetWeight);
  const radiationType = getString(beamDataSet, TAGS.RadiationType) || 'PHOTON';
  const treatmentMachineName = getString(beamDataSet, TAGS.TreatmentMachineName) || undefined;
  const refSetupNum = beamDataSet.elements[TAGS.ReferencedPatientSetupNumber]
    ? getInt(beamDataSet, TAGS.ReferencedPatientSetupNumber)
    : undefined;
  const patientPosition =
    (refSetupNum !== undefined ? patientSetupMap?.get(refSetupNum) : undefined) ??
    defaultPatientPosition;
  
  const { widths, boundaries, numLeaves } = getLeafWidths(beamDataSet);
  
  // Parse control points
  const controlPoints: ControlPoint[] = [];
  const cpSeq = beamDataSet.elements[TAGS.ControlPointSequence];
  
  // Extract nominal beam energy from first control point (per DICOM standard)
  let nominalBeamEnergy: number | undefined;
  // Planned dose rate (300A,0115): first non-zero value across control points
  let doseRateSet: number | undefined;
  
  if (cpSeq && cpSeq.items) {
    for (let i = 0; i < cpSeq.items.length; i++) {
      const cpItem = cpSeq.items[i];
      if (cpItem.dataSet) {
        // Get energy from first control point
        if (i === 0) {
          const energy = getFloat(cpItem.dataSet, TAGS.NominalBeamEnergy);
          if (energy > 0) {
            nominalBeamEnergy = energy;
          }
        }

        if (doseRateSet === undefined) {
          const dr = getFloat(cpItem.dataSet, TAGS.DoseRateSet);
          if (dr > 0) doseRateSet = dr;
        }
        
        const previousCP = i > 0 ? controlPoints[i - 1] : undefined;
        const cp = parseControlPoint(cpItem.dataSet, beamDataSet, i, previousCP);
        controlPoints.push(cp);
      }
    }
  }
  
  // Fluence mode (3002,0050) — authoritative FFF flag
  const { fluenceMode, fluenceModeID, isFFF } = parseFluenceMode(beamDataSet);

  // Generate clinical energy label
  const energyLabel = generateEnergyLabel(
    radiationType,
    nominalBeamEnergy,
    beamName,
    fluenceMode ? isFFF : undefined
  );

  
  // Determine if arc based on gantry rotation direction and angle span
  const gantryAngles = controlPoints.map(cp => cp.gantryAngle);
  const gantryStart = gantryAngles[0] ?? 0;
  const gantryEnd = gantryAngles[gantryAngles.length - 1] ?? 0;
  
  // Primary indicator: rotation direction from first control point
  const hasGantryRotation = controlPoints.length > 0 &&
    (controlPoints[0].gantryRotationDirection === 'CW' ||
     controlPoints[0].gantryRotationDirection === 'CCW');
  
  // Fallback: cumulative gantry span across all control points
  const gantrySpan = (() => {
    if (controlPoints.length < 2) return 0;
    let totalSpan = 0;
    for (let i = 1; i < gantryAngles.length; i++) {
      let d = Math.abs(gantryAngles[i] - gantryAngles[i - 1]);
      if (d > 180) d = 360 - d;
      totalSpan += d;
    }
    return totalSpan;
  })();
  
  const isArc = hasGantryRotation || gantrySpan > 5;
  
  return {
    beamNumber,
    beamName,
    beamDescription: getString(beamDataSet, TAGS.BeamDescription),
    beamType,
    radiationType,
    treatmentDeliveryType: 'TREATMENT',
    numberOfControlPoints: numCPs || controlPoints.length,
    controlPoints,
    beamMetersetUnits: 'MU',
    finalCumulativeMetersetWeight: finalMW || 1,
    gantryAngleStart: gantryStart,
    gantryAngleEnd: gantryEnd,
    isArc,
    mlcLeafWidths: widths,
    mlcLeafBoundaries: boundaries,
    numberOfLeaves: numLeaves,
    sourceAxisDistance: getFloat(beamDataSet, TAGS.SourceAxisDistance) || undefined,
    nominalBeamEnergy,
    energyLabel,
    fluenceMode,
    fluenceModeID,
    isFFF,
    doseRateSet,
    treatmentMachineName,
    patientPosition,

  };
}

function parseFractionGroup(fgDataSet: dicomParser.DataSet): FractionGroup {
  const fgNumber = getInt(fgDataSet, TAGS.FractionGroupNumber);
  const numFractions = getInt(fgDataSet, TAGS.NumberOfFractionsPlanned);
  const numBeams = getInt(fgDataSet, TAGS.NumberOfBeams);
  
  const referencedBeams: { beamNumber: number; beamMeterset: number }[] = [];
  
  const refBeamSeq = fgDataSet.elements[TAGS.ReferencedBeamSequence];
  if (refBeamSeq && refBeamSeq.items) {
    for (const item of refBeamSeq.items) {
      if (item.dataSet) {
        referencedBeams.push({
          beamNumber: getInt(item.dataSet, TAGS.ReferencedBeamNumber),
          beamMeterset: getFloat(item.dataSet, TAGS.BeamMeterset),
        });
      }
    }
  }
  
  return {
    fractionGroupNumber: fgNumber,
    numberOfFractionsPlanned: numFractions,
    numberOfBeams: numBeams,
    referencedBeams,
  };
}

function determineTechnique(beams: Beam[]): 'VMAT' | 'IMRT' | 'CONFORMAL' | 'UNKNOWN' {
  if (beams.length === 0) return 'UNKNOWN';
  
  const hasArcs = beams.some(b => b.isArc);
  const hasMultipleCPs = beams.some(b => b.numberOfControlPoints > 2);
  
  if (hasArcs && hasMultipleCPs) return 'VMAT';
  if (hasMultipleCPs) return 'IMRT';
  if (beams.length > 0) return 'CONFORMAL';
  
  return 'UNKNOWN';
}

function parseDoseReferences(dataSet: dicomParser.DataSet): DoseReference[] {
  const doseRefs: DoseReference[] = [];
  const drSeq = dataSet.elements[TAGS.DoseReferenceSequence];
  if (!drSeq || !drSeq.items) return doseRefs;
  
  for (const item of drSeq.items) {
    if (!item.dataSet) continue;
    const ds = item.dataSet;
    
    const prescDose = getFloat(ds, TAGS.TargetPrescriptionDose);
    const minDose = getFloat(ds, TAGS.TargetMinimumDose);
    const maxDose = getFloat(ds, TAGS.TargetMaximumDose);
    const delivMaxDose = getFloat(ds, TAGS.DeliveryMaximumDose);
    
    doseRefs.push({
      doseReferenceNumber: getInt(ds, TAGS.DoseReferenceNumber),
      doseReferenceStructureType: getString(ds, TAGS.DoseReferenceStructureType),
      doseReferenceDescription: getString(ds, TAGS.DoseReferenceDescription) || undefined,
      doseReferenceType: getString(ds, TAGS.DoseReferenceType),
      deliveryMaximumDose: delivMaxDose || undefined,
      targetMinimumDose: minDose || undefined,
      targetPrescriptionDose: prescDose || undefined,
      targetMaximumDose: maxDose || undefined,
    });
  }
  
  return doseRefs;
}

const IMPLICIT_VR_LE = '1.2.840.10008.1.2';
const EXPLICIT_VR_LE = '1.2.840.10008.1.2.1';

function hasPart10Header(byteArray: Uint8Array): boolean {
  if (byteArray.length < 132) return false;
  return (
    byteArray[128] === 0x44 && // D
    byteArray[129] === 0x49 && // I
    byteArray[130] === 0x43 && // C
    byteArray[131] === 0x4d // M
  );
}

/**
 * Parse a DICOM byte array tolerantly.
 *
 * Some TPS exports (e.g. Elekta Monaco) write a raw dataset with no Part-10
 * preamble / file-meta group. Those files are still valid DICOM data, so fall
 * back to an explicit transfer syntax instead of rejecting them.
 */
export function readDicomDataSet(byteArray: Uint8Array): dicomParser.DataSet {
  const attempts: Array<() => dicomParser.DataSet> = hasPart10Header(byteArray)
    ? [() => dicomParser.parseDicom(byteArray)]
    : [
        () => dicomParser.parseDicom(byteArray, { TransferSyntaxUID: IMPLICIT_VR_LE }),
        () => dicomParser.parseDicom(byteArray, { TransferSyntaxUID: EXPLICIT_VR_LE }),
      ];

  let lastError: unknown;
  for (const attempt of attempts) {
    try {
      return attempt();
    } catch (err) {
      lastError = err;
    }
  }

  const detail = lastError instanceof Error ? lastError.message : String(lastError);
  throw new Error(
    `Unable to read DICOM data: the file is neither a DICOM Part-10 file nor a readable raw dataset (${detail})`
  );
}

export function parseRTPlan(arrayBuffer: ArrayBuffer, fileName: string): RTPlan {
  const byteArray = new Uint8Array(arrayBuffer);
  const dataSet = readDicomDataSet(byteArray);

  const sopClass = getString(dataSet, 'x00080016') || '';
  const modality = (getString(dataSet, 'x00080060') || '').trim().toUpperCase();
  if (sopClass === '1.2.840.10008.5.1.4.1.1.481.3' || modality === 'RTSTRUCT') {
    throw new Error('This file is an RT Structure Set, not an RT Plan. Upload it in the conformality (RTSTRUCT) panel.');
  }
  if (!dataSet.elements[TAGS.BeamSequence] && !dataSet.elements['x300a03a2']) {
    throw new Error('No beam data found — this does not appear to be a DICOM RT Plan.');
  }

  
  // Parse PatientSetupSequence (300A,0180) for PatientPosition (0018,5100)
  const patientSetupMap = new Map<number, string>();
  let defaultPatientPosition: string | undefined;
  const psSeq = dataSet.elements[TAGS.PatientSetupSequence];
  if (psSeq && psSeq.items) {
    for (const item of psSeq.items) {
      if (!item.dataSet) continue;
      const pos = getString(item.dataSet, TAGS.PatientPosition).replace(/\0/g, '').trim();
      if (!pos) continue;
      if (!defaultPatientPosition) defaultPatientPosition = pos;
      if (item.dataSet.elements[TAGS.PatientSetupNumber]) {
        patientSetupMap.set(getInt(item.dataSet, TAGS.PatientSetupNumber), pos);
      }
    }
  }
  const frameOfReferenceUID = getString(dataSet, TAGS.FrameOfReferenceUID).replace(/\0/g, '').trim() || undefined;

  // Parse beams
  const beams: Beam[] = [];
  const beamSeq = dataSet.elements[TAGS.BeamSequence];
  if (beamSeq && beamSeq.items) {
    for (const item of beamSeq.items) {
      if (item.dataSet) {
        beams.push(parseBeam(item.dataSet, patientSetupMap, defaultPatientPosition));
      }
    }
  }
  
  // Parse fraction groups
  const fractionGroups: FractionGroup[] = [];
  const fgSeq = dataSet.elements[TAGS.FractionGroupSequence];
  if (fgSeq && fgSeq.items) {
    for (const item of fgSeq.items) {
      if (item.dataSet) {
        fractionGroups.push(parseFractionGroup(item.dataSet));
      }
    }
  }
  
  // Calculate total MU
  let totalMU = 0;
  if (fractionGroups.length > 0) {
    totalMU = fractionGroups[0].referencedBeams.reduce(
      (sum, rb) => sum + rb.beamMeterset,
      0
    );
  }
  
  // Parse dose references
  const doseReferences = parseDoseReferences(dataSet);
  
  // Extract prescription info
  const targetRef = doseReferences.find(
    dr => dr.doseReferenceType === 'TARGET' && dr.targetPrescriptionDose
  );
  const prescribedDose = targetRef?.targetPrescriptionDose;
  const numberOfFractions = fractionGroups[0]?.numberOfFractionsPlanned || undefined;
  const dosePerFraction = prescribedDose && numberOfFractions
    ? prescribedDose / numberOfFractions
    : undefined;
  
  // Assign beam doses from fraction groups
  for (const beam of beams) {
    const refBeam = fractionGroups[0]?.referencedBeams.find(
      rb => rb.beamNumber === beam.beamNumber
    );
    if (refBeam) {
      beam.beamDose = refBeam.beamMeterset;
    }
  }
  
  // Anonymize patient info and sensitive metadata
  const rawPatientId = getString(dataSet, TAGS.PatientID);
  const anonymizedId = rawPatientId 
    ? `${rawPatientId.slice(0, 2)}***${rawPatientId.slice(-2)}`
    : 'Anonymous';
  
  // Mask institution name for privacy
  const rawInstitution = getString(dataSet, TAGS.InstitutionName);
  const anonymizedInstitution = rawInstitution 
    ? `${rawInstitution.slice(0, 3)}***` 
    : undefined;
  
  return {
    patientId: anonymizedId,
    patientName: 'Anonymized',
    planLabel: getString(dataSet, TAGS.RTPlanLabel) || fileName,
    planName: getString(dataSet, TAGS.RTPlanName) || fileName,
    planDate: undefined, // Anonymized - dates can be identifying
    planTime: undefined, // Anonymized - times can be identifying
    rtPlanGeometry: 'PATIENT',
    frameOfReferenceUID,
    patientPosition: defaultPatientPosition,
    treatmentMachineName: beams[0] ? getString(dataSet, TAGS.TreatmentMachineName) : undefined,
    manufacturer: getString(dataSet, TAGS.Manufacturer),
    institutionName: anonymizedInstitution,
    beams,
    fractionGroups,
    doseReferences,
    prescribedDose,
    dosePerFraction,
    numberOfFractions,
    totalMU,
    technique: determineTechnique(beams),
    parseDate: new Date(),
    fileSize: arrayBuffer.byteLength,
    sopInstanceUID: getString(dataSet, TAGS.SOPInstanceUID),
  };
}

/**
 * Parse an RTSTRUCT DICOM file and extract structures (ROIs)
 * @param arrayBuffer - ArrayBuffer containing DICOM file data
 * @param fileName - Original file name for labeling
 * @returns Map of structure names to Structure objects
 */
export function parseRTSTRUCT(arrayBuffer: ArrayBuffer, fileName: string = ''): Map<string, Structure> {
  try {
    const byteArray = new Uint8Array(arrayBuffer);
    const dataSet = readDicomDataSet(byteArray);
    
    const structures = new Map<string, Structure>();
    
    // DICOM tags for RTSTRUCT
    const ROI_CONTOUR_SEQ = 'x30060039';
    const REFERENCED_ROI_NUM = 'x30060084';
    const CONTOUR_SEQ = 'x30060040';
    const CONTOUR_DATA = 'x30060050';
    const STRUCTURE_SET_ROI_SEQ = 'x30060020';
    const ROI_NUMBER = 'x30060022'; // (3006,0022) ROI Number
    const ROI_NAME = 'x30060026'; // (3006,0026) ROI Name
    const REF_FOR_SEQ = 'x30060010'; // (3006,0010) Referenced Frame of Reference Sequence
    const REF_FOR_UID = 'x30060024'; // (3006,0024) Referenced Frame of Reference UID (per ROI)
    const FOR_UID = 'x00200052'; // (0020,0052) Frame of Reference UID

    const cleanName = (value: string): string =>
      value.replace(/\0/g, '').trim();

    // File-level Frame of Reference UID (fallback when ROI-level tag is absent)
    let fileFrameOfReferenceUID = cleanName(getString(dataSet, FOR_UID));
    if (!fileFrameOfReferenceUID) {
      const refForSeq = dataSet.elements[REF_FOR_SEQ];
      if (refForSeq?.items) {
        for (const item of refForSeq.items) {
          if (!item.dataSet) continue;
          const uid = cleanName(getString(item.dataSet, FOR_UID));
          if (uid) {
            fileFrameOfReferenceUID = uid;
            break;
          }
        }
      }
    }

    // Build map of ROI numbers to names and per-ROI Frame of Reference UIDs
    const roiNameMap = new Map<number, string>();
    const roiFoRMap = new Map<number, string>();
    try {
      const ssRoiSeq = dataSet.elements[STRUCTURE_SET_ROI_SEQ];
      if (ssRoiSeq && ssRoiSeq.items) {
        for (const item of ssRoiSeq.items) {
          const roiNum = parseInt(getString(item.dataSet, ROI_NUMBER)) || 0;
          const roiName = cleanName(getString(item.dataSet, ROI_NAME) || '') || `ROI_${roiNum}`;
          roiNameMap.set(roiNum, roiName);
          const roiUid = cleanName(getString(item.dataSet, REF_FOR_UID));
          if (roiUid) roiFoRMap.set(roiNum, roiUid);
        }
      }
    } catch (e) {
      console.warn('Failed to parse StructureSetROISequence:', e);
    }
    
    // Parse contours
    try {
      const roiContourSeq = dataSet.elements[ROI_CONTOUR_SEQ];
      if (roiContourSeq && roiContourSeq.items) {
        for (const item of roiContourSeq.items) {
          const refROINum = parseInt(getString(item.dataSet, REFERENCED_ROI_NUM)) || 0;
          const baseName = roiNameMap.get(refROINum) || `ROI_${refROINum}`;
          // Distinct ROIs may share a name; keep both instead of overwriting
          let structName = baseName;
          let suffix = 2;
          while (structures.has(structName)) {
            structName = `${baseName} (${suffix})`;
            suffix += 1;
          }

          
          const contours = [];
          const contourSeq = item.dataSet.elements[CONTOUR_SEQ];
          if (contourSeq && contourSeq.items) {
            for (const contourItem of contourSeq.items) {
              const contourData = getFloatArray(contourItem.dataSet, CONTOUR_DATA);
              // Convert flat array to [x, y, z] tuples
              const points: [number, number, number][] = [];
              for (let i = 0; i < contourData.length; i += 3) {
                if (i + 2 < contourData.length) {
                  points.push([
                    contourData[i],
                    contourData[i + 1],
                    contourData[i + 2],
                  ]);
                }
              }
              if (points.length > 0) {
                contours.push({
                  points,
                  numberOfPoints: points.length,
                });
              }
            }
          }
          
          if (contours.length > 0) {
            const uid = roiFoRMap.get(refROINum) || fileFrameOfReferenceUID || undefined;
            structures.set(structName, {
              name: structName,
              number: refROINum,
              referenceROINumber: refROINum,
              frameOfReferenceUID: uid,
              contours,
            });
          }
        }
      }
    } catch (e) {
      console.warn('Failed to parse ROI contours:', e);
    }
    
    return structures;
  } catch (error) {
    console.error('Failed to parse RTSTRUCT:', error);
    return new Map();
  }
}

/**
 * Get a structure by name from parsed structures (case-insensitive)
 */
export function getStructureByName(structures: Map<string, Structure>, label: string): Structure | undefined {
  // Try exact match first
  if (structures.has(label)) {
    return structures.get(label);
  }
  
  // Try case-insensitive match
  const labelLower = label.toLowerCase();
  for (const [name, struct] of structures) {
    if (name.toLowerCase() === labelLower) {
      return struct;
    }
  }
  
  // Try partial match
  for (const [name, struct] of structures) {
    if (name.toLowerCase().includes(labelLower)) {
      return struct;
    }
  }
  
  return undefined;
}

/**
 * Helper to get float array from DICOM element
 */
function getFloatArrayFromElement(element: any, tag: string): number[] {
  const el = element.elements?.[tag];
  if (!el) return [];
  
  if (el.vr === 'DS') {
    // Decimal String
    const value = el.value || [];
    return Array.isArray(value) ? value.map(v => parseFloat(v)) : [];
  } else if (el.vr === 'FD') {
    // Floating point double
    return el.value || [];
  }
  return [];
}
