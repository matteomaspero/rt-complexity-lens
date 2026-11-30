import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  bevPointToPatient,
  calculateApertureCentroidBEV,
  calculateBeamMeanCentroid,
  calculateControlPointCentroid,
  centroidDeltaBEV,
  centroidDistance3D,
  checkFrameOfReference,
  iecSupportToPatient,
  isocenterDelta,
  patientToIecSupport,
} from '@/lib/dicom/aperture-centroid';
import { projectPatientPointToBEV } from '@/lib/dicom/conformality';
import { parseRTPlan } from '@/lib/dicom/parser';
import { calculatePlanMetrics } from '@/lib/dicom/metrics';
import { controlPointsToCSV, plansToJSON } from '@/lib/export-utils';
import type { ControlPoint } from '@/lib/dicom/types';

const makeCP = (over: Partial<ControlPoint> = {}): ControlPoint => ({
  index: 0,
  gantryAngle: 0,
  gantryRotationDirection: 'NONE',
  beamLimitingDeviceAngle: 0,
  cumulativeMetersetWeight: 1,
  mlcPositions: { bankA: [-20, -20], bankB: [20, 20] },
  jawPositions: { x1: -50, x2: 50, y1: -10, y2: 10 },
  isocenterPosition: [100, -50, 25],
  patientSupportAngle: 0,
  ...over,
});

describe('aperture centroid (BEV)', () => {
  it('returns [0, 0] for a symmetric open field', () => {
    const c = calculateApertureCentroidBEV(
      { bankA: [-20, -20], bankB: [20, 20] },
      [10, 10],
      { x1: -50, x2: 50, y1: -10, y2: 10 },
      [-10, 0, 10]
    );
    expect(c).not.toBeNull();
    expect(c![0]).toBeCloseTo(0, 9);
    expect(c![1]).toBeCloseTo(0, 9);
  });

  it('computes exact area-weighted shift for offset and asymmetric leaves', () => {
    // Leaf 0: y in [-10, 0] (h=10), x in [0, 20] (w=20, area=200, cx=10, cy=-5)
    // Leaf 1: y in [0, 10]  (h=10), x in [10, 50] (w=40, area=400, cx=30, cy=5)
    // Weighted cx = (200*10 + 400*30)/600 = 14000/600 = 23.3333...
    // Weighted cy = (200*(-5) + 400*5)/600 = 1000/600 = 1.6666...
    const c = calculateApertureCentroidBEV(
      { bankA: [0, 10], bankB: [20, 50] },
      [10, 10],
      { x1: -100, x2: 100, y1: -10, y2: 10 },
      [-10, 0, 10]
    );
    expect(c).not.toBeNull();
    expect(c![0]).toBeCloseTo(14000 / 600, 6);
    expect(c![1]).toBeCloseTo(1000 / 600, 6);
  });

  it('clips open leaves by X and Y jaws', () => {
    // Leaf spans [-20, 20] in Y, [-30, 30] in X; jaws clip to x in [0, 20], y in [-10, 0]
    const c = calculateApertureCentroidBEV(
      { bankA: [-30], bankB: [30] },
      [40],
      { x1: 0, x2: 20, y1: -10, y2: 0 },
      [-20, 20]
    );
    expect(c).toEqual([10, -5]);
  });

  it('returns null for a closed aperture', () => {
    const c = calculateApertureCentroidBEV(
      { bankA: [5, 0], bankB: [5, -1] },
      [10, 10],
      { x1: -50, x2: 50, y1: -10, y2: 10 },
      [-10, 0, 10]
    );
    expect(c).toBeNull();
  });
});

describe('BEV -> patient absolute transform (IEC 61217)', () => {
  it('maps [0, 0] to the isocentre for any gantry/collimator/couch angle', () => {
    const iso: [number, number, number] = [12.5, -34.0, 56.25];
    const p = bevPointToPatient([0, 0], {
      gantryAngle: 137,
      collimatorAngle: 42,
      patientSupportAngle: 315,
      isocenter: iso,
      patientPosition: 'HFS',
    });
    expect(p[0]).toBeCloseTo(iso[0], 9);
    expect(p[1]).toBeCloseTo(iso[1], 9);
    expect(p[2]).toBeCloseTo(iso[2], 9);
  });

  it('rotates +X_bev to posterior (+y_pat in HFS) at gantry 90°', () => {
    const p = bevPointToPatient([15, 20], {
      gantryAngle: 90,
      collimatorAngle: 0,
      patientSupportAngle: 0,
      isocenter: [0, 0, 0],
      patientPosition: 'HFS',
    });
    expect(p[0]).toBeCloseTo(0, 9);
    expect(p[1]).toBeCloseTo(15, 9);
    expect(p[2]).toBeCloseTo(20, 9);
  });

  it('rotates +X_bev to inferior (-z_pat in HFS) at couch 90° and gantry 0°', () => {
    const p = bevPointToPatient([10, 0], {
      gantryAngle: 0,
      collimatorAngle: 0,
      patientSupportAngle: 90,
      isocenter: [0, 0, 0],
      patientPosition: 'HFS',
    });
    expect(p[0]).toBeCloseTo(0, 9);
    expect(p[1]).toBeCloseTo(0, 9);
    expect(p[2]).toBeCloseTo(-10, 9);
  });

  it('flips X and Z signs between HFS and FFS', () => {
    const hfs = bevPointToPatient([12, 25], {
      gantryAngle: 0,
      isocenter: [0, 0, 0],
      patientPosition: 'HFS',
    });
    const ffs = bevPointToPatient([12, 25], {
      gantryAngle: 0,
      isocenter: [0, 0, 0],
      patientPosition: 'FFS',
    });
    expect(hfs).toEqual([12, 0, 25]);
    expect(ffs[0]).toBeCloseTo(-12, 9);
    expect(ffs[1]).toBeCloseTo(0, 9);
    expect(ffs[2]).toBeCloseTo(-25, 9);
  });

  it('round-trips exactly with projectPatientPointToBEV across orientations and angles', () => {
    const positions = ['HFS', 'HFP', 'FFS', 'FFP', 'HFDR', 'HFDL', 'FFDR', 'FFDL'] as const;
    const iso: [number, number, number] = [15, -40, 80];
    for (const pos of positions) {
      // Orientation pair is an exact inverse
      const iec = patientToIecSupport(7, -11, 19, pos);
      const back = iecSupportToPatient(iec[0], iec[1], iec[2], pos);
      expect(back[0]).toBeCloseTo(7, 9);
      expect(back[1]).toBeCloseTo(-11, 9);
      expect(back[2]).toBeCloseTo(19, 9);

      // Full BEV -> Patient -> BEV round trip (point lies in isocentre plane, depth = 0)
      const opts = {
        gantryAngle: 63,
        collimatorAngle: 27,
        patientSupportAngle: 35,
        isocenter: iso,
        patientPosition: pos,
      };
      const pat = bevPointToPatient([14.5, -22.25], opts);
      const bevBack = projectPatientPointToBEV(pat, opts);
      expect(bevBack[0]).toBeCloseTo(14.5, 6);
      expect(bevBack[1]).toBeCloseTo(-22.25, 6);
    }
  });

  it('returns null centroidPatient when isocentre is absent', () => {
    const cp = makeCP({ isocenterPosition: undefined });
    const res = calculateControlPointCentroid(cp, [10, 10], [-10, 0, 10], 'HFS');
    expect(res.centroidBEV).toEqual([0, 0]);
    expect(res.centroidPatient).toBeNull();
  });
});

describe('Frame of Reference check and comparison helpers', () => {
  it('detects match, mismatch, and missing UIDs', () => {
    expect(checkFrameOfReference('1.2.3', '1.2.3').status).toBe('match');
    expect(checkFrameOfReference('1.2.3', '1.2.4').status).toBe('mismatch');
    expect(checkFrameOfReference('1.2.3', undefined).status).toBe('missing');
    expect(checkFrameOfReference('', '1.2.3').status).toBe('missing');
  });

  it('computes 3D distance, BEV delta, and isocentre delta', () => {
    expect(centroidDistance3D([1, 2, 3], [4, 6, 3])).toBeCloseTo(5, 9);
    expect(centroidDeltaBEV([10, -4], [3, 2])).toEqual([7, -6]);
    const iso = isocenterDelta([10, 20, 30], [10, 17, 26]);
    expect(iso?.delta).toEqual([0, 3, 4]);
    expect(iso?.distance).toBeCloseTo(5, 9);
  });

  it('computes MU-weighted mean centroids for a beam', () => {
    const mean = calculateBeamMeanCentroid([
      {
        controlPointIndex: 0,
        apertureLSV: 1,
        apertureAAV: 1,
        apertureArea: 100,
        leafTravel: 0,
        metersetWeight: 0.25,
        centroidBEV: [0, 0],
        centroidPatient: [0, 0, 0],
      },
      {
        controlPointIndex: 1,
        apertureLSV: 1,
        apertureAAV: 1,
        apertureArea: 100,
        leafTravel: 0,
        metersetWeight: 0.75,
        centroidBEV: [20, 40],
        centroidPatient: [20, 0, 40],
      },
    ]);
    expect(mean.meanCentroidBEV).toEqual([15, 30]);
    expect(mean.meanCentroidPatient).toEqual([15, 0, 30]);
  });
});

describe('real DICOM RTPLAN parsing and export', () => {
  it('extracts FrameOfReferenceUID, PatientPosition, per-CP centroids and exports them', () => {
    const dcmPath = path.resolve('public/test-data/RP.TG119.CS_ETH_2A_#1.dcm');
    const buf = fs.readFileSync(dcmPath);
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const plan = parseRTPlan(ab, 'RP.TG119.CS_ETH_2A_#1.dcm');
    expect(plan.frameOfReferenceUID).toBeTruthy();
    expect(plan.patientPosition).toBe('HFS');

    const metrics = calculatePlanMetrics(plan);
    const treatmentBeam = metrics.beamMetrics.find((b) =>
      b.controlPointMetrics.some((c) => c.apertureArea > 0)
    );
    expect(treatmentBeam).toBeDefined();
    expect(treatmentBeam!.meanCentroidBEV).not.toBeNull();
    expect(treatmentBeam!.meanCentroidPatient).not.toBeNull();
    const openCP = treatmentBeam!.controlPointMetrics.find((c) => c.apertureArea > 0);
    expect(openCP?.centroidBEV).not.toBeNull();
    expect(openCP?.centroidPatient).not.toBeNull();

    const csv = controlPointsToCSV({ fileName: 'test.dcm', plan, metrics });
    expect(csv.split('\n')[0]).toContain('Centroid Patient Z (mm)');
    expect(csv.split('\n').length).toBeGreaterThan(10);

    const json = JSON.parse(plansToJSON([{ fileName: 'test.dcm', plan, metrics }], { exportType: 'single' }));
    expect(json.plans[0].frameOfReferenceUID).toBe(plan.frameOfReferenceUID);
    const treatmentIdx = metrics.beamMetrics.indexOf(treatmentBeam!);
    expect(json.plans[0].beamMetrics[treatmentIdx].controlPointCentroids.length).toBe(
      treatmentBeam!.controlPointMetrics.length
    );
  });
});