import { describe, it, expect } from 'vitest';
import {
  matchBeams,
  stepBeamPairIndex,
  describeBeamPair,
} from '@/lib/comparison/beam-matcher';
import type { Beam } from '@/lib/dicom/types';

function makeBeam(overrides: Partial<Beam>): Beam {
  const cpCount = overrides.numberOfControlPoints ?? 10;
  const isArc = overrides.isArc ?? false;
  const start = overrides.gantryAngleStart ?? 0;
  const end = overrides.gantryAngleEnd ?? (isArc ? 180 : start);
  return {
    beamNumber: 1,
    beamName: 'Beam 1',
    beamType: isArc ? 'DYNAMIC' : 'STATIC',
    radiationType: 'PHOTON',
    treatmentDeliveryType: 'TREATMENT',
    numberOfControlPoints: cpCount,
    controlPoints: Array.from({ length: cpCount }, (_, i) => ({
      index: i,
      gantryAngle: isArc ? start + ((end - start) * i) / Math.max(1, cpCount - 1) : start,
      gantryRotationDirection: isArc ? 'CW' : 'NONE',
      beamLimitingDeviceAngle: 0,
      patientSupportAngle: 0,
      cumulativeMetersetWeight: i / Math.max(1, cpCount - 1),
      jawPositions: { x1: -50, x2: 50, y1: -50, y2: 50 },
      mlcPositions: { bankA: [-20], bankB: [20] },
    })),
    beamMetersetUnits: 'MU',
    finalCumulativeMetersetWeight: 1,
    beamDose: 200,
    gantryAngleStart: start,
    gantryAngleEnd: end,
    isArc,
    mlcLeafWidths: [5],
    mlcLeafBoundaries: [-2.5, 2.5],
    numberOfLeaves: 1,
    ...overrides,
  };
}

describe('stepBeamPairIndex', () => {
  it('wraps forward from the last beam pair back to 0', () => {
    expect(stepBeamPairIndex(2, 1, 3)).toBe(0);
    expect(stepBeamPairIndex(0, 1, 3)).toBe(1);
  });

  it('wraps backward from 0 to the last beam pair', () => {
    expect(stepBeamPairIndex(0, -1, 3)).toBe(2);
    expect(stepBeamPairIndex(2, -1, 3)).toBe(1);
  });

  it('returns 0 when the pair list is empty or has a single entry', () => {
    expect(stepBeamPairIndex(0, 1, 0)).toBe(0);
    expect(stepBeamPairIndex(0, -1, 1)).toBe(0);
  });
});

describe('matchBeams unified pairs and unmatched entries', () => {
  it('appends unmatched Plan A and Plan B beams after matched pairs', () => {
    const beamsA = [
      makeBeam({ beamNumber: 1, beamName: 'Arc 1', isArc: true, gantryAngleStart: 181, gantryAngleEnd: 179, numberOfControlPoints: 178 }),
      makeBeam({ beamNumber: 2, beamName: 'Field 2', isArc: false, gantryAngleStart: 80, numberOfControlPoints: 40 }),
      makeBeam({ beamNumber: 3, beamName: 'Extra A', isArc: false, gantryAngleStart: 200, numberOfControlPoints: 25 }),
    ];
    const beamsB = [
      makeBeam({ beamNumber: 1, beamName: 'Arc 1', isArc: true, gantryAngleStart: 181, gantryAngleEnd: 179, numberOfControlPoints: 178 }),
      makeBeam({ beamNumber: 2, beamName: 'Field 2', isArc: false, gantryAngleStart: 80, numberOfControlPoints: 35 }),
    ];

    const result = matchBeams(beamsA, beamsB);
    expect(result.matches).toHaveLength(2);
    expect(result.unmatchedA).toEqual([2]);
    expect(result.unmatchedB).toEqual([]);
    expect(result.pairs).toHaveLength(3);
    expect(result.pairs[2]).toEqual({
      indexA: 2,
      indexB: null,
      matchType: 'onlyA',
      confidence: 0,
    });

    const arcDesc = describeBeamPair(result.pairs[0], beamsA, beamsB);
    expect(arcDesc.label).toBe('Arc 1 ↔ Arc 1');
    expect(arcDesc.modality).toBe('VMAT');
    expect(arcDesc.gantrySummary).toBe('181°→179°');
    expect(arcDesc.cpSummary).toBe('178 CPs');

    const imrtDesc = describeBeamPair(result.pairs[1], beamsA, beamsB);
    expect(imrtDesc.label).toBe('Field 2 (G 80°) ↔ Field 2');
    expect(imrtDesc.modality).toBe('IMRT');
    expect(imrtDesc.cpSummary).toBe('40/35 CPs');

    const onlyADesc = describeBeamPair(result.pairs[2], beamsA, beamsB);
    expect(onlyADesc.label).toBe('Extra A (only in Plan A)');
    expect(onlyADesc.onlyIn).toBe('A');
    expect(onlyADesc.gantrySummary).toBe('G 200°');
  });

  it('includes Plan-B-only beams when Plan B has more fields than Plan A', () => {
    const beamsA = [
      makeBeam({ beamNumber: 1, beamName: 'F1', gantryAngleStart: 0, numberOfControlPoints: 20 }),
    ];
    const beamsB = [
      makeBeam({ beamNumber: 1, beamName: 'F1', gantryAngleStart: 0, numberOfControlPoints: 20 }),
      makeBeam({ beamNumber: 2, beamName: 'F2', gantryAngleStart: 120, numberOfControlPoints: 30 }),
    ];

    const result = matchBeams(beamsA, beamsB);
    expect(result.pairs).toHaveLength(2);
    expect(result.pairs[1]).toEqual({
      indexA: null,
      indexB: 1,
      matchType: 'onlyB',
      confidence: 0,
    });

    const onlyBDesc = describeBeamPair(result.pairs[1], beamsA, beamsB);
    expect(onlyBDesc.label).toBe('F2 (only in Plan B)');
    expect(onlyBDesc.onlyIn).toBe('B');
    expect(onlyBDesc.cpSummary).toBe('30 CPs');
  });
});