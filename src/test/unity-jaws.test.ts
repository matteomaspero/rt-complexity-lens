import { describe, it, expect } from 'vitest';
import { parseRTPlan } from '@/lib/dicom/parser';
import { calculatePlanMetrics } from '@/lib/dicom/metrics';
import { calculateApertureCentroidBEV } from '@/lib/dicom/aperture-centroid';
import { buildAperturePolygon, multiPolygonArea } from '@/lib/dicom/conformality';
import { isJawPresent, isJawDerived, describeCollimatorSetup } from '@/lib/dicom/jaw-utils';
import type { ControlPoint } from '@/lib/dicom/types';

/** Minimal Implicit VR Little Endian DICOM writer for synthetic RTPLAN fixtures. */
function encodeElem(group: number, element: number, payload: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + payload.length);
  const view = new DataView(out.buffer);
  view.setUint16(0, group, true);
  view.setUint16(2, element, true);
  view.setUint32(4, payload.length, true);
  out.set(payload, 8);
  return out;
}

function encodeStr(group: number, element: number, value: string): Uint8Array {
  const padded = value.length % 2 === 0 ? value : `${value} `;
  const bytes = new Uint8Array(padded.length);
  for (let i = 0; i < padded.length; i++) bytes[i] = padded.charCodeAt(i);
  return encodeElem(group, element, bytes);
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

function encodeSeq(group: number, element: number, items: Uint8Array[][]): Uint8Array {
  const encodedItems = items.map((elems) => encodeElem(0xfffe, 0xe000, concatBytes(elems)));
  return encodeElem(group, element, concatBytes(encodedItems));
}

function toArrayBuffer(u8: Uint8Array): ArrayBuffer {
  return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer;
}

function buildUnityPlanBuffer(): ArrayBuffer {
  // Anonymised 6-leaf MLCY + ASYMX layout mirroring Elekta Unity geometry:
  // X boundaries: [-60, -40, -20, 0, 20, 40, 60]
  // Leaves 0 & 5 sit outside ASYMX [-47.8, 14.2] (leaf 5 is [40,60]) and are parked at [100, 104].
  // Open exposed leaves: 0 (partial [-47.8,-40]), 1..3 (inside [-40, 14.2]).
  const cp0Bldp = [
    [encodeStr(0x300a, 0x00b8, 'ASYMX'), encodeStr(0x300a, 0x011c, '-47.8\\14.2')],
    [
      encodeStr(0x300a, 0x00b8, 'MLCY'),
      encodeStr(0x300a, 0x011c, '100\\-60\\-66\\-40\\100\\100\\104\\-10\\-2\\-20\\104\\104'),
    ],
  ];
  // CP1 omits ASYMX so X jaws must inherit from CP0; MLCY moves slightly.
  const cp1Bldp = [
    [
      encodeStr(0x300a, 0x00b8, 'MLCY'),
      encodeStr(0x300a, 0x011c, '100\\-50\\-60\\-30\\100\\100\\104\\-10\\-5\\-15\\104\\104'),
    ],
  ];
  // CP2 narrows ASYMX to [-26.4, 14.2] (now leaf 0 [-60,-40] is completely behind X1).
  const cp2Bldp = [
    [encodeStr(0x300a, 0x00b8, 'ASYMX'), encodeStr(0x300a, 0x011c, '-26.4\\14.2')],
    [
      encodeStr(0x300a, 0x00b8, 'MLCY'),
      encodeStr(0x300a, 0x011c, '100\\-50\\-60\\-30\\100\\100\\104\\-10\\-5\\-15\\104\\104'),
    ],
  ];

  const beam = [
    encodeStr(0x300a, 0x00c0, '1'),
    encodeStr(0x300a, 0x00c2, 'Unity_1'),
    encodeStr(0x300a, 0x00c4, 'STATIC'),
    encodeStr(0x300a, 0x00c6, 'PHOTON'),
    encodeStr(0x300a, 0x00b4, '1435'),
    encodeStr(0x300a, 0x0110, '3'),
    encodeStr(0x300a, 0x010e, '1.0'),
    encodeSeq(0x300a, 0x00b6, [
      [encodeStr(0x300a, 0x00b8, 'ASYMX'), encodeStr(0x300a, 0x00bc, '1')],
      [
        encodeStr(0x300a, 0x00b8, 'MLCY'),
        encodeStr(0x300a, 0x00bc, '6'),
        encodeStr(0x300a, 0x00be, '-60\\-40\\-20\\0\\20\\40\\60'),
      ],
    ]),
    encodeSeq(0x300a, 0x0111, [
      [
        encodeStr(0x300a, 0x0112, '0'),
        encodeStr(0x300a, 0x011e, '205'),
        encodeStr(0x300a, 0x0120, '0'),
        encodeStr(0x300a, 0x0134, '0.0'),
        encodeStr(0x300a, 0x012c, '0\\0\\0'),
        encodeSeq(0x300a, 0x011a, cp0Bldp),
      ],
      [
        encodeStr(0x300a, 0x0112, '1'),
        encodeStr(0x300a, 0x0134, '0.5'),
        encodeSeq(0x300a, 0x011a, cp1Bldp),
      ],
      [
        encodeStr(0x300a, 0x0112, '2'),
        encodeStr(0x300a, 0x0134, '1.0'),
        encodeSeq(0x300a, 0x011a, cp2Bldp),
      ],
    ]),
  ];

  const bytes = concatBytes([
    encodeStr(0x0008, 0x0060, 'RTPLAN'),
    encodeStr(0x300a, 0x0002, 'UNITY_SYNTH'),
    encodeSeq(0x300a, 0x00b0, [beam]),
    encodeSeq(0x300a, 0x0070, [
      [
        encodeStr(0x300a, 0x0071, '1'),
        encodeStr(0x300a, 0x0078, '5'),
        encodeStr(0x300a, 0x0080, '1'),
        encodeSeq(0x300c, 0x0004, [
          [encodeStr(0x300c, 0x0006, '1'), encodeStr(0x300a, 0x0086, '200')],
        ]),
      ],
    ]),
  ]);
  return toArrayBuffer(bytes);
}

function buildMonacoAsymYBuffer(): ArrayBuffer {
  // Elekta Monaco Agility-style ASYMY + MLCX where Y jaws move from CP0 to CP1 and no ASYMX exists.
  const beam = [
    encodeStr(0x300a, 0x00c0, '1'),
    encodeStr(0x300a, 0x00c2, 'Monaco_1'),
    encodeStr(0x300a, 0x00c4, 'DYNAMIC'),
    encodeStr(0x300a, 0x00c6, 'PHOTON'),
    encodeStr(0x300a, 0x0110, '2'),
    encodeStr(0x300a, 0x010e, '1.0'),
    encodeSeq(0x300a, 0x00b6, [
      [encodeStr(0x300a, 0x00b8, 'ASYMY'), encodeStr(0x300a, 0x00bc, '1')],
      [
        encodeStr(0x300a, 0x00b8, 'MLCX'),
        encodeStr(0x300a, 0x00bc, '4'),
        encodeStr(0x300a, 0x00be, '-100\\-50\\0\\50\\100'),
      ],
    ]),
    encodeSeq(0x300a, 0x0111, [
      [
        encodeStr(0x300a, 0x0112, '0'),
        encodeStr(0x300a, 0x011e, '310'),
        encodeStr(0x300a, 0x011f, 'CC'),
        encodeStr(0x300a, 0x0120, '0'),
        encodeStr(0x300a, 0x0134, '0.0'),
        encodeSeq(0x300a, 0x011a, [
          [encodeStr(0x300a, 0x00b8, 'ASYMY'), encodeStr(0x300a, 0x011c, '-50\\90')],
          [encodeStr(0x300a, 0x00b8, 'MLCX'), encodeStr(0x300a, 0x011c, '-30\\-38\\-20\\-10\\20\\28\\15\\5')],
        ]),
      ],
      [
        encodeStr(0x300a, 0x0112, '1'),
        encodeStr(0x300a, 0x011e, '307.5'),
        encodeStr(0x300a, 0x0134, '1.0'),
        encodeSeq(0x300a, 0x011a, [
          [encodeStr(0x300a, 0x00b8, 'ASYMY'), encodeStr(0x300a, 0x011c, '-73.5\\90')],
          [encodeStr(0x300a, 0x00b8, 'MLCX'), encodeStr(0x300a, 0x011c, '-48\\-40\\-20\\-10\\30\\28\\15\\5')],
        ]),
      ],
    ]),
  ];

  const bytes = concatBytes([
    encodeStr(0x0008, 0x0060, 'RTPLAN'),
    encodeStr(0x300a, 0x0002, 'MONACO_ASYMY'),
    encodeSeq(0x300a, 0x00b0, [beam]),
  ]);
  return toArrayBuffer(bytes);
}

describe('Elekta Unity (ASYMX + MLCY) and Monaco (ASYMY + MLCX) jaw handling', () => {
  it('parses Unity ASYMX + MLCY with exact X jaws, independent inheritance, and MLCY-axis Y derivation', () => {
    const plan = parseRTPlan(buildUnityPlanBuffer(), 'unity.dcm');
    const beam = plan.beams[0];

    expect(beam.mlcAxis).toBe('Y');
    expect(describeCollimatorSetup(beam)).toBe('MLCY + X jaws');

    const [cp0, cp1, cp2] = beam.controlPoints;
    // CP0: real ASYMX [-47.8, 14.2], no real Y jaw
    expect(cp0.jawPositions.x1).toBeCloseTo(-47.8, 3);
    expect(cp0.jawPositions.x2).toBeCloseTo(14.2, 3);
    expect(isJawPresent(cp0.jawPositions, 'x')).toBe(true);
    expect(isJawPresent(cp0.jawPositions, 'y')).toBe(false);
    expect(isJawDerived(cp0.jawPositions, 'x')).toBe(false);
    expect(isJawDerived(cp0.jawPositions, 'y')).toBe(true);
    // CP0 exposed leaves are 0..3; leaf 0 is [-60,-40] clipped by -47.8 so it is exposed (at [100,104])
    // Leaf 5 [40,60] is behind X2=14.2 and excluded
    expect(cp0.jawPositions.y1).toBeCloseTo(-66, 3);

    // CP1: inherits real X jaws from CP0 independently
    expect(cp1.jawPositions.x1).toBeCloseTo(-47.8, 3);
    expect(cp1.jawPositions.x2).toBeCloseTo(14.2, 3);
    expect(isJawPresent(cp1.jawPositions, 'x')).toBe(true);
    expect(isJawPresent(cp1.jawPositions, 'y')).toBe(false);

    // CP2: X1 moves to -26.4; leaf 0 [-60,-40] and leaves 4-5 [20,60] are all behind X jaws,
    // so derived Y comes solely from leaves 1..3: min=-60, max=-5 (no parked 104!)
    expect(cp2.jawPositions.x1).toBeCloseTo(-26.4, 3);
    expect(cp2.jawPositions.x2).toBeCloseTo(14.2, 3);
    expect(isJawPresent(cp2.jawPositions, 'x')).toBe(true);
    expect(isJawPresent(cp2.jawPositions, 'y')).toBe(false);
    expect(cp2.jawPositions.y1).toBeCloseTo(-60, 3);
    expect(cp2.jawPositions.y2).toBeCloseTo(-5, 3);
  });

  it('preserves moving ASYMY jaws across control points when ASYMX is absent (Monaco)', () => {
    const plan = parseRTPlan(buildMonacoAsymYBuffer(), 'monaco.dcm');
    const beam = plan.beams[0];

    expect(beam.mlcAxis).toBe('X');
    expect(describeCollimatorSetup(beam)).toBe('MLCX + Y jaws');

    const [cp0, cp1] = beam.controlPoints;
    expect(cp0.jawPositions.y1).toBeCloseTo(-50, 3);
    expect(cp0.jawPositions.y2).toBeCloseTo(90, 3);
    expect(isJawPresent(cp0.jawPositions, 'y')).toBe(true);
    expect(isJawPresent(cp0.jawPositions, 'x')).toBe(false);
    expect(isJawDerived(cp0.jawPositions, 'x')).toBe(true);
    // CP0: leaf 0 [-100,-50] does not overlap (-50, 90), so derived X comes from leaves 1..3: [-38, 28]
    expect(cp0.jawPositions.x1).toBeCloseTo(-38, 3);
    expect(cp0.jawPositions.x2).toBeCloseTo(28, 3);

    // CP1: ASYMY moved to -73.5 and must NOT be overwritten by CP0's -50
    expect(cp1.jawPositions.y1).toBeCloseTo(-73.5, 3);
    expect(cp1.jawPositions.y2).toBeCloseTo(90, 3);
    expect(isJawPresent(cp1.jawPositions, 'y')).toBe(true);
    expect(isJawPresent(cp1.jawPositions, 'x')).toBe(false);
    expect(cp1.jawPositions.x1).toBeCloseTo(-48, 3);
    expect(cp1.jawPositions.x2).toBeCloseTo(30, 3);
  });

  it('clips MLCY aperture area, polygon, centroid, and BJAR along X jaws and Y leaves', () => {
    // Pure analytic MLCY rectangle:
    // Leaf boundaries along X: [-40, -20, 0, 20, 40] (4 leaves × 20mm)
    // Real ASYMX = [-10, 20] -> exposes right half of leaf 1 [-10, 0] (10mm) and full leaf 2 [0, 20] (20mm)
    // Leaves 0 & 3 are parked behind ASYMX at [90, 100] and must NOT affect area, polygon, or centroid.
    // Open leaves 1 & 2 span Y = [-30, 10] (height 40mm).
    // Expected aperture = [X: -10..20] × [Y: -30..10] -> width 30mm, height 40mm -> area = 1200 mm², centroid = (5, -10).
    const cp: ControlPoint = {
      index: 0,
      gantryAngle: 0,
      gantryRotationDirection: 'NONE',
      beamLimitingDeviceAngle: 0,
      cumulativeMetersetWeight: 1,
      mlcPositions: {
        bankA: [90, -30, -30, 90],
        bankB: [100, 10, 10, 100],
      },
      jawPositions: {
        x1: -10,
        x2: 20,
        y1: -30,
        y2: 10,
        present: { x: true, y: false },
        derived: { x: false, y: true },
      },
    };
    const boundaries = [-40, -20, 0, 20, 40];
    const widths = [20, 20, 20, 20];

    const centroid = calculateApertureCentroidBEV(cp.mlcPositions, widths, cp.jawPositions, boundaries, 'Y');
    expect(centroid).not.toBeNull();
    expect(centroid![0]).toBeCloseTo(5, 3);
    expect(centroid![1]).toBeCloseTo(-10, 3);

    const poly = buildAperturePolygon(cp, boundaries, widths, 'Y');
    expect(multiPolygonArea(poly)).toBeCloseTo(1200, 3);

    const plan = parseRTPlan(buildUnityPlanBuffer(), 'unity.dcm');
    const metrics = calculatePlanMetrics(plan);
    const bm = metrics.beamMetrics[0];
    // CP2 exposed X=[-26.4..14.2] (leaves 1 [-26.4,-20]=6.4mm, 2 [-20,0]=20mm, 3 [0,14.2]=14.2mm)
    // gaps: leaf 1: 40mm, leaf 2: 55mm, leaf 3: 15mm
    // exact area = 6.4*40 + 20*55 + 14.2*15 = 256 + 1100 + 213 = 1569 mm²
    expect(bm.controlPointMetrics[2].apertureArea).toBeCloseTo(1569, 2);
    expect(bm.BJAR).toBeGreaterThan(0);
    expect(bm.BJAR).toBeLessThanOrEqual(1);
  });
});