import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  buildDicomTagTree,
  exportTagTreeToJson,
  filterTagTree,
  findBeamControlPointPath,
  getDisplayValue,
  type DicomTagNode,
} from '@/lib/dicom/tag-tree';

const DEMO_PLAN_PATH = path.resolve(process.cwd(), 'public/test-data/RP.TG119.PR_ETH_7F.dcm');
const demoBytes = new Uint8Array(fs.readFileSync(DEMO_PLAN_PATH));

function encodeExplicitElement(
  group: number,
  elem: number,
  vr: string,
  payload: Uint8Array
): Uint8Array {
  const isLong = vr === 'OB' || vr === 'OW' || vr === 'OF' || vr === 'SQ' || vr === 'UT' || vr === 'UN';
  const paddedLen = payload.length % 2 === 1 ? payload.length + 1 : payload.length;
  const out = new Uint8Array((isLong ? 12 : 8) + paddedLen);
  const view = new DataView(out.buffer);
  view.setUint16(0, group, true);
  view.setUint16(2, elem, true);
  out[4] = vr.charCodeAt(0);
  out[5] = vr.charCodeAt(1);
  if (isLong) {
    view.setUint16(6, 0, true);
    view.setUint32(8, paddedLen, true);
    out.set(payload, 12);
  } else {
    view.setUint16(6, paddedLen, true);
    out.set(payload, 8);
  }
  return out;
}

function buildSyntheticExplicitLE(elements: Array<{
  group: number;
  elem: number;
  vr: string;
  payload: Uint8Array;
}>): Uint8Array {
  const preamble = new Uint8Array(132);
  preamble.set([0x44, 0x49, 0x43, 0x4d], 128);
  const tsBytes = new TextEncoder().encode('1.2.840.10008.1.2.1');
  const tsEl = encodeExplicitElement(0x0002, 0x0010, 'UI', tsBytes);
  const metaLenBuf = new Uint8Array(4);
  new DataView(metaLenBuf.buffer).setUint32(0, tsEl.length, true);
  const metaLenEl = encodeExplicitElement(0x0002, 0x0000, 'UL', metaLenBuf);

  const chunks: Uint8Array[] = [preamble, metaLenEl, tsEl];
  for (const { group, elem, vr, payload } of elements) {
    chunks.push(encodeExplicitElement(group, elem, vr, payload));
  }
  const total = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

describe('buildDicomTagTree & tag-tree helpers', () => {
  it('walks nested BeamSequence -> ControlPointSequence from a real demo RTPLAN', () => {
    const { nodes, totalTags } = buildDicomTagTree(demoBytes);
    expect(totalTags).toBeGreaterThan(50);

    const beamSeq = nodes.find((n) => n.tagKey === '300A,00B0');
    expect(beamSeq?.keyword).toBe('BeamSequence');
    expect(beamSeq?.vr).toBe('SQ');
    expect(beamSeq?.children?.length).toBeGreaterThan(0);

    const txBeam = beamSeq?.children?.find((b) =>
      b.children?.some((c) => c.tagKey === '300A,00C0' && Number(c.value) === 1)
    );
    expect(txBeam?.isSequenceItem).toBe(true);
    const cpSeq = txBeam?.children?.find((c) => c.tagKey === '300A,0111');
    expect(cpSeq?.keyword).toBe('ControlPointSequence');
    expect(cpSeq?.children?.length).toBeGreaterThan(0);

    // Large LeafJawPositions arrays summarize length and offer a preview
    const firstCp = cpSeq?.children?.[0];
    const bldpSeq = firstCp?.children?.find((c) => c.tagKey === '300A,011A');
    const mlcItem = bldpSeq?.children?.find((item) =>
      item.children?.some((c) => c.tagKey === '300A,011C' && c.isLargeOrBinary)
    );
    const leafTag = mlcItem?.children?.find((c) => c.tagKey === '300A,011C');
    expect(leafTag?.isLargeOrBinary).toBe(true);
    expect(leafTag?.value).toContain('values');
    expect(leafTag?.previewValue).toBeTruthy();
  });

  it('decodes US, FL, FD, AT and OB values via VR-aware decoding', () => {
    const usBuf = new Uint8Array(4);
    new DataView(usBuf.buffer).setUint16(0, 12, true);
    new DataView(usBuf.buffer).setUint16(2, 34, true);

    const flBuf = new Uint8Array(4);
    new DataView(flBuf.buffer).setFloat32(0, 1.5, true);

    const fdBuf = new Uint8Array(8);
    new DataView(fdBuf.buffer).setFloat64(0, 2.25, true);

    const atBuf = new Uint8Array(4);
    new DataView(atBuf.buffer).setUint16(0, 0x300a, true);
    new DataView(atBuf.buffer).setUint16(2, 0x011e, true);

    const obBuf = new Uint8Array([0xde, 0xad, 0xbe, 0xef]);

    const raw = buildSyntheticExplicitLE([
      { group: 0x0028, elem: 0x0010, vr: 'US', payload: usBuf },
      { group: 0x300a, elem: 0x0140, vr: 'FL', payload: flBuf },
      { group: 0x0018, elem: 0x9074, vr: 'FD', payload: fdBuf },
      { group: 0x0020, elem: 0x9165, vr: 'AT', payload: atBuf },
      { group: 0x7fe0, elem: 0x0010, vr: 'OB', payload: obBuf },
    ]);

    const { nodes } = buildDicomTagTree(raw);
    const byKey = (k: string): DicomTagNode | undefined => nodes.find((n) => n.tagKey === k);
    expect(byKey('0028,0010')?.value).toBe('12, 34');
    expect(byKey('300A,0140')?.value).toBe('1.5');
    expect(byKey('0018,9074')?.value).toBe('2.25');
    expect(byKey('0020,9165')?.value).toBe('(300A,011E)');
    expect(byKey('7FE0,0010')?.isLargeOrBinary).toBe(true);
    expect(byKey('7FE0,0010')?.previewValue).toBe('DE AD BE EF');
  });

  it('masks patient identifiers by default and hides them from search & JSON export until revealed', () => {
    const { nodes } = buildDicomTagTree(demoBytes);
    const pidNode = nodes.find((n) => n.tagKey === '0010,0020');
    expect(pidNode?.isIdentifier).toBe(true);
    expect(pidNode?.value.length).toBeGreaterThan(0);

    expect(getDisplayValue(pidNode!, false)).toBe('[Masked]');
    expect(getDisplayValue(pidNode!, true)).toBe(pidNode!.value);

    const realId = pidNode!.value;
    const maskedSearch = filterTagTree(nodes, realId, false);
    expect(maskedSearch.nodes.some((n) => n.tagKey === '0010,0020')).toBe(false);

    const revealedSearch = filterTagTree(nodes, realId, true);
    expect(revealedSearch.nodes.some((n) => n.tagKey === '0010,0020')).toBe(true);

    const maskedJson = exportTagTreeToJson(nodes, false);
    expect(maskedJson).toContain('[Masked]');
    const revealedJson = exportTagTreeToJson(nodes, true);
    expect(revealedJson).toContain(realId);
  });

  it('filters by tag hex or keyword and auto-expands matching ancestor branches', () => {
    const { nodes } = buildDicomTagTree(demoBytes);

    const byTag = filterTagTree(nodes, '300a,0115', false);
    expect(byTag.matchCount).toBeGreaterThan(0);
    expect(byTag.expandedIds.has('300A,00B0')).toBe(true);

    const byKeyword = filterTagTree(nodes, 'DoseRateSet', false);
    expect(byKeyword.matchCount).toBe(byTag.matchCount);
  });

  it('resolves the jump path to the active beam and control point', () => {
    const { nodes } = buildDicomTagTree(demoBytes);
    const beamSeq = nodes.find((n) => n.tagKey === '300A,00B0');
    const secondBeam = beamSeq?.children?.[1];
    const beamNumNode = secondBeam?.children?.find((c) => c.tagKey === '300A,00C0');
    const beamNum = Number(beamNumNode?.value);

    const { expandIds, targetId } = findBeamControlPointPath(nodes, beamNum, 1);
    expect(targetId).toBeTruthy();
    expect(expandIds).toContain('300A,00B0');
    expect(expandIds).toContain(secondBeam!.id);
    expect(expandIds).toContain(targetId!);
  });
});