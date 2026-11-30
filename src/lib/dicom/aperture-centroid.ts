/**
 * Aperture centroid calculation in BEV and absolute DICOM patient coordinates.
 *
 * Uses the exact same open-leaf and jaw clipping geometry as aperture area and
 * buildAperturePolygon, then maps the BEV centroid (mm at isocentre plane) back
 * to absolute DICOM patient coordinates (mm, LPS) via the IEC 61217 transform:
 *   MLC/Collimator -> Gantry -> Fixed room -> Patient Support (couch) -> Patient LPS + Isocentre.
 *
 * Educational tool: geometry is not clinically validated.
 */
import type { ControlPoint, ControlPointMetrics, MLCLeafPositions } from './types';

export type CentroidPoint2D = [number, number];
export type Point3D = [number, number, number];

export type PatientPosition =
  | 'HFS'
  | 'HFP'
  | 'FFS'
  | 'FFP'
  | 'HFDR'
  | 'HFDL'
  | 'FFDR'
  | 'FFDL';

export interface FrameOfReferenceCheck {
  status: 'match' | 'mismatch' | 'missing';
  uidA?: string;
  uidB?: string;
}

const DEG2RAD = Math.PI / 180;

function normalizePatientPosition(pos?: string | null): PatientPosition {
  const upper = (pos ?? '').trim().toUpperCase();
  switch (upper) {
    case 'HFS':
    case 'HFP':
    case 'FFS':
    case 'FFP':
    case 'HFDR':
    case 'HFDL':
    case 'FFDR':
    case 'FFDL':
      return upper;
    default:
      return 'HFS';
  }
}

/**
 * Map a relative DICOM patient LPS vector (dx, dy, dz) into IEC 61217 patient-support
 * axes (X_s, Y_s, Z_s) where at couch = 0°: +X = right facing gantry, +Y = toward gantry,
 * +Z = vertical upward. All 8 standard orientations are proper rotations (det = +1).
 */
export function patientToIecSupport(
  dx: number,
  dy: number,
  dz: number,
  patientPosition?: string | null
): Point3D {
  switch (normalizePatientPosition(patientPosition)) {
    case 'HFS':  return [ dx,  dz, -dy];
    case 'HFP':  return [-dx,  dz,  dy];
    case 'FFS':  return [-dx, -dz, -dy];
    case 'FFP':  return [ dx, -dz,  dy];
    case 'HFDR': return [ dy,  dz,  dx];
    case 'HFDL': return [-dy,  dz, -dx];
    case 'FFDR': return [-dy, -dz,  dx];
    case 'FFDL': return [ dy, -dz, -dx];
  }
}

/**
 * Exact inverse of patientToIecSupport: maps IEC 61217 patient-support axes
 * (X_s, Y_s, Z_s) back to relative DICOM patient LPS (dx, dy, dz).
 */
export function iecSupportToPatient(
  xs: number,
  ys: number,
  zs: number,
  patientPosition?: string | null
): Point3D {
  switch (normalizePatientPosition(patientPosition)) {
    case 'HFS':  return [ xs, -zs,  ys];
    case 'HFP':  return [-xs,  zs,  ys];
    case 'FFS':  return [-xs, -zs, -ys];
    case 'FFP':  return [ xs,  zs, -ys];
    case 'HFDR': return [ zs,  xs,  ys];
    case 'HFDL': return [-zs, -xs,  ys];
    case 'FFDR': return [ zs, -xs, -ys];
    case 'FFDL': return [-zs,  xs, -ys];
  }
}

/** Build effective leaf boundaries matching conformality.ts and metrics.ts. */
function resolveLeafBoundaries(
  nPairs: number,
  leafWidths: number[],
  leafBoundaries?: number[]
): number[] {
  if (leafBoundaries && leafBoundaries.length === nPairs + 1) {
    return leafBoundaries;
  }
  const widths = leafWidths.length === nPairs ? leafWidths : new Array(nPairs).fill(5);
  const total = widths.reduce((s, w) => s + (w || 5), 0);
  const bounds: number[] = [];
  let y = -total / 2;
  for (let i = 0; i <= nPairs; i++) {
    bounds.push(y);
    if (i < nPairs) y += widths[i] || 5;
  }
  return bounds;
}

/**
 * Area-weighted centroid (x, y) in mm of the open MLC + jaw aperture in the
 * BEV/MLC plane at the isocentre. Returns null for closed/empty apertures.
 */
export function calculateApertureCentroidBEV(
  mlcPositions: MLCLeafPositions,
  leafWidths: number[],
  jawPositions: { x1: number; x2: number; y1: number; y2: number },
  leafBoundaries?: number[]
): CentroidPoint2D | null {
  const { bankA, bankB } = mlcPositions;
  const n = Math.min(bankA.length, bankB.length);
  if (n === 0) return null;

  const bounds = resolveLeafBoundaries(n, leafWidths, leafBoundaries);
  const { x1, x2, y1, y2 } = jawPositions;
  const hasXJaw = x1 !== 0 || x2 !== 0;
  const hasYJaw = y1 !== 0 || y2 !== 0;

  let totalArea = 0;
  let sumX = 0;
  let sumY = 0;

  for (let i = 0; i < n; i++) {
    const yLow = hasYJaw ? Math.max(bounds[i], y1) : bounds[i];
    const yHigh = hasYJaw ? Math.min(bounds[i + 1], y2) : bounds[i + 1];
    const dy = yHigh - yLow;
    if (dy <= 0) continue;

    const a = hasXJaw ? Math.max(bankA[i], x1) : bankA[i];
    const b = hasXJaw ? Math.min(bankB[i], x2) : bankB[i];
    const dx = b - a;
    if (dx <= 0) continue;

    const area = dx * dy;
    totalArea += area;
    sumX += ((a + b) * 0.5) * area;
    sumY += ((yLow + yHigh) * 0.5) * area;
  }

  if (totalArea <= 0) return null;
  return [sumX / totalArea, sumY / totalArea];
}

/**
 * Map a 2D point in the BEV/MLC plane at the isocentre (z_g = 0) into absolute
 * DICOM patient coordinates (mm, LPS) using IEC 61217 rotations.
 */
export function bevPointToPatient(
  bevPoint: readonly [number, number],
  options: {
    gantryAngle: number;
    collimatorAngle?: number;
    patientSupportAngle?: number;
    isocenter?: readonly [number, number, number];
    patientPosition?: string | null;
  }
): Point3D {
  const [xb, yb] = bevPoint;
  const iso = options.isocenter ?? [0, 0, 0];

  // 1. Collimator -> Gantry (z_g = 0 at isocentre plane)
  const theta = (options.collimatorAngle ?? 0) * DEG2RAD;
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  const xg = xb * cosT - yb * sinT;
  const yg = xb * sinT + yb * cosT;

  // 2. Gantry -> IEC Fixed room (gantry rotates CW about +Y_f from feet)
  const g = options.gantryAngle * DEG2RAD;
  const cosG = Math.cos(g);
  const sinG = Math.sin(g);
  const xf = xg * cosG;
  const yf = yg;
  const zf = -xg * sinG;

  // 3. Fixed room -> Patient Support (inverse couch rotation about vertical +Z_f)
  const psi = (options.patientSupportAngle ?? 0) * DEG2RAD;
  const cosP = Math.cos(psi);
  const sinP = Math.sin(psi);
  const xs = xf * cosP + yf * sinP;
  const ys = -xf * sinP + yf * cosP;
  const zs = zf;

  // 4. IEC Patient Support -> DICOM Patient LPS + Isocentre
  const [dx, dy, dz] = iecSupportToPatient(xs, ys, zs, options.patientPosition);
  return [iso[0] + dx, iso[1] + dy, iso[2] + dz];
}

/** Compute BEV and (when isocentre is present) absolute patient centroid for a control point. */
export function calculateControlPointCentroid(
  cp: ControlPoint,
  leafWidths: number[],
  leafBoundaries?: number[],
  patientPosition?: string | null
): { centroidBEV: CentroidPoint2D | null; centroidPatient: Point3D | null } {
  const centroidBEV = calculateApertureCentroidBEV(
    cp.mlcPositions,
    leafWidths,
    cp.jawPositions,
    leafBoundaries
  );
  if (!centroidBEV) {
    return { centroidBEV: null, centroidPatient: null };
  }
  if (!cp.isocenterPosition) {
    return { centroidBEV, centroidPatient: null };
  }
  const centroidPatient = bevPointToPatient(centroidBEV, {
    gantryAngle: cp.gantryAngle,
    collimatorAngle: cp.beamLimitingDeviceAngle,
    patientSupportAngle: cp.patientSupportAngle,
    isocenter: cp.isocenterPosition,
    patientPosition,
  });
  return { centroidBEV, centroidPatient };
}

/** MU-weighted mean BEV and patient centroids across a beam's open control points. */
export function calculateBeamMeanCentroid(
  controlPointMetrics: ControlPointMetrics[]
): { meanCentroidBEV: CentroidPoint2D | null; meanCentroidPatient: Point3D | null } {
  let wBev = 0;
  let sx = 0;
  let sy = 0;
  let wPat = 0;
  let px = 0;
  let py = 0;
  let pz = 0;
  const fallbackW = controlPointMetrics.length > 0 ? 1 / controlPointMetrics.length : 0;

  for (const cpm of controlPointMetrics) {
    const w = cpm.metersetWeight > 1e-9 ? cpm.metersetWeight : fallbackW;
    if (cpm.centroidBEV) {
      wBev += w;
      sx += cpm.centroidBEV[0] * w;
      sy += cpm.centroidBEV[1] * w;
    }
    if (cpm.centroidPatient) {
      wPat += w;
      px += cpm.centroidPatient[0] * w;
      py += cpm.centroidPatient[1] * w;
      pz += cpm.centroidPatient[2] * w;
    }
  }

  return {
    meanCentroidBEV: wBev > 0 ? [sx / wBev, sy / wBev] : null,
    meanCentroidPatient: wPat > 0 ? [px / wPat, py / wPat, pz / wPat] : null,
  };
}

/** Check whether two DICOM objects share the same Frame of Reference UID (0020,0052). */
export function checkFrameOfReference(
  uidA?: string | null,
  uidB?: string | null
): FrameOfReferenceCheck {
  const a = uidA?.trim() || undefined;
  const b = uidB?.trim() || undefined;
  if (!a || !b) {
    return { status: 'missing', uidA: a, uidB: b };
  }
  return { status: a === b ? 'match' : 'mismatch', uidA: a, uidB: b };
}

export function centroidDistance3D(
  a?: readonly [number, number, number] | null,
  b?: readonly [number, number, number] | null
): number | null {
  if (!a || !b) return null;
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

export function centroidDeltaBEV(
  a?: readonly [number, number] | null,
  b?: readonly [number, number] | null
): CentroidPoint2D | null {
  if (!a || !b) return null;
  return [a[0] - b[0], a[1] - b[1]];
}

export function isocenterDelta(
  isoA?: readonly [number, number, number] | null,
  isoB?: readonly [number, number, number] | null
): { delta: Point3D; distance: number } | null {
  if (!isoA || !isoB) return null;
  const dx = isoA[0] - isoB[0];
  const dy = isoA[1] - isoB[1];
  const dz = isoA[2] - isoB[2];
  return { delta: [dx, dy, dz], distance: Math.hypot(dx, dy, dz) };
}