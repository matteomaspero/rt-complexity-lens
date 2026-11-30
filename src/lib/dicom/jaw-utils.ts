import type { Beam, JawPositions, MLCAxis } from './types';

/** Resolve a beam's MLC leaf-travel axis ('X' for MLCX, 'Y' for MLCY). */
export function getMLCAxis(beam?: Pick<Beam, 'mlcAxis'> | null): MLCAxis {
  return beam?.mlcAxis === 'Y' ? 'Y' : 'X';
}

/** Whether a jaw pair is physically present in the DICOM RT Plan. */
export function isJawPresent(jaws: JawPositions, axis: 'x' | 'y'): boolean {
  if (jaws.present !== undefined) {
    return jaws.present[axis];
  }
  return axis === 'x'
    ? jaws.x1 !== 0 || jaws.x2 !== 0
    : jaws.y1 !== 0 || jaws.y2 !== 0;
}

/** Whether a jaw pair's bounds were estimated from open MLC leaves. */
export function isJawDerived(jaws: JawPositions, axis: 'x' | 'y'): boolean {
  return Boolean(jaws.derived?.[axis]);
}

/** Whether usable bounds (real or MLC-derived) exist for an axis. */
export function hasJawAxisBounds(jaws: JawPositions, axis: 'x' | 'y'): boolean {
  const available = isJawPresent(jaws, axis) || isJawDerived(jaws, axis);
  if (!available) return false;
  return axis === 'x' ? jaws.x2 > jaws.x1 : jaws.y2 > jaws.y1;
}

/**
 * Return jaw clipping limits split into leaf-travel axis and leaf-stack axis.
 * - MLCX: travel = X jaws, stack = Y jaws.
 * - MLCY: travel = Y jaws, stack = X jaws.
 * A null entry means no jaw (real or derived) constrains that axis.
 */
export function getAxisJawClip(
  jaws: JawPositions,
  mlcAxis: MLCAxis = 'X',
  realOnly = false
): { travel: [number, number] | null; stack: [number, number] | null } {
  const useX = realOnly
    ? isJawPresent(jaws, 'x')
    : isJawPresent(jaws, 'x') || isJawDerived(jaws, 'x');
  const useY = realOnly
    ? isJawPresent(jaws, 'y')
    : isJawPresent(jaws, 'y') || isJawDerived(jaws, 'y');

  const xPair: [number, number] | null = useX ? [jaws.x1, jaws.x2] : null;
  const yPair: [number, number] | null = useY ? [jaws.y1, jaws.y2] : null;

  return mlcAxis === 'Y'
    ? { travel: yPair, stack: xPair }
    : { travel: xPair, stack: yPair };
}

/** Resolve N+1 leaf boundary coordinates (mm) from explicit boundaries or leaf widths. */
export function resolveLeafBoundaries(
  nPairs: number,
  leafWidths: number[],
  leafBoundaries?: number[]
): number[] {
  if (leafBoundaries && leafBoundaries.length === nPairs + 1) {
    return leafBoundaries;
  }
  const defaultWidth = 5;
  let total = 0;
  for (let i = 0; i < nPairs; i++) {
    total += leafWidths[i] || defaultWidth;
  }
  const bounds: number[] = [];
  let pos = -total / 2;
  for (let i = 0; i <= nPairs; i++) {
    bounds.push(pos);
    if (i < nPairs) pos += leafWidths[i] || defaultWidth;
  }
  return bounds;
}

/** Human-readable summary of a beam's collimator hardware setup. */
export function describeCollimatorSetup(
  beam: Pick<Beam, 'mlcAxis' | 'controlPoints'>
): string {
  const axis = getMLCAxis(beam);
  const mlcLabel = axis === 'Y' ? 'MLCY' : 'MLCX';
  const firstCP = beam.controlPoints[0];
  if (!firstCP) return mlcLabel;
  const hasX = isJawPresent(firstCP.jawPositions, 'x');
  const hasY = isJawPresent(firstCP.jawPositions, 'y');
  if (hasX && hasY) return `${mlcLabel} + X & Y jaws`;
  if (hasX) return `${mlcLabel} + X jaws`;
  if (hasY) return `${mlcLabel} + Y jaws`;
  return `${mlcLabel} only (no jaws)`;
}