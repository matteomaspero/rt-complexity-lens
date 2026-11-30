import type * as dicomParser from 'dicom-parser';
import { readDicomDataSet } from './parser';
import { formatTagHex, lookupTag, normalizeTagKey } from './tag-dictionary';

export interface DicomTagNode {
  id: string;
  tag: string;
  tagKey: string;
  path: string;
  keyword: string;
  vr: string;
  length: number;
  value: string;
  previewValue?: string;
  isLargeOrBinary?: boolean;
  isIdentifier?: boolean;
  isPrivate?: boolean;
  isSequence?: boolean;
  isSequenceItem?: boolean;
  itemIndex?: number;
  children?: DicomTagNode[];
}

export interface DicomTagTreeResult {
  nodes: DicomTagNode[];
  totalTags: number;
  truncated: boolean;
}

const STRING_VRS = new Set([
  'AE', 'AS', 'CS', 'DA', 'DS', 'DT', 'IS', 'LO', 'LT',
  'PN', 'SH', 'ST', 'TM', 'UC', 'UI', 'UR', 'UT',
]);
const BINARY_VRS = new Set(['OB', 'OW', 'OF', 'OD', 'OL', 'UN']);
const MAX_INLINE_CHARS = 140;
const MAX_INLINE_ITEMS = 12;
const PREVIEW_ITEMS = 12;
const PREVIEW_HEX_BYTES = 16;

function safeString(ds: dicomParser.DataSet, tag: string): string {
  try {
    return (ds.string(tag) ?? '').trim();
  } catch {
    return '';
  }
}

function decodeNumericArray(
  ds: dicomParser.DataSet,
  rawTag: string,
  vr: string,
  length: number
): { value: string; previewValue?: string; isLargeOrBinary?: boolean } {
  const bytesPerItem = vr === 'FD' ? 8 : vr === 'FL' || vr === 'UL' || vr === 'SL' || vr === 'AT' ? 4 : 2;
  const count = Math.floor(length / bytesPerItem);
  if (count <= 0) return { value: '' };

  const readItem = (idx: number): string => {
    if (vr === 'US') return String(ds.uint16(rawTag, idx) ?? '');
    if (vr === 'SS') return String(ds.int16(rawTag, idx) ?? '');
    if (vr === 'UL') return String(ds.uint32(rawTag, idx) ?? '');
    if (vr === 'SL') return String(ds.int32(rawTag, idx) ?? '');
    if (vr === 'FL') {
      const v = ds.float(rawTag, idx);
      return v !== undefined ? Number(v.toPrecision(6)).toString() : '';
    }
    if (vr === 'FD') {
      const v = ds.double(rawTag, idx);
      return v !== undefined ? Number(v.toPrecision(8)).toString() : '';
    }
    if (vr === 'AT') {
      const g = ds.uint16(rawTag, idx * 2) ?? 0;
      const e = ds.uint16(rawTag, idx * 2 + 1) ?? 0;
      return `(${g.toString(16).padStart(4, '0').toUpperCase()},${e.toString(16).padStart(4, '0').toUpperCase()})`;
    }
    return '';
  };

  const take = Math.min(count, PREVIEW_ITEMS);
  const items: string[] = [];
  for (let i = 0; i < take; i++) items.push(readItem(i));

  if (count > MAX_INLINE_ITEMS) {
    return {
      value: `${count} ${vr} values (${length} bytes)`,
      previewValue: `${items.join(', ')}, …`,
      isLargeOrBinary: true,
    };
  }
  return { value: items.join(', ') };
}

function decodeBinaryPreview(ds: dicomParser.DataSet, el: dicomParser.Element): {
  value: string;
  previewValue?: string;
  isLargeOrBinary: boolean;
} {
  if (el.length <= 0) return { value: '0 bytes', isLargeOrBinary: true };
  const start = el.dataOffset;
  const end = Math.min(ds.byteArray.length, start + Math.min(el.length, PREVIEW_HEX_BYTES));
  const bytes = ds.byteArray.slice(start, end);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' ');
  const suffix = el.length > PREVIEW_HEX_BYTES ? ' …' : '';
  return {
    value: `Binary (${el.length.toLocaleString()} bytes)`,
    previewValue: hex + suffix,
    isLargeOrBinary: true,
  };
}

function decodeElementValue(
  ds: dicomParser.DataSet,
  rawTag: string,
  el: dicomParser.Element,
  vr: string
): { value: string; previewValue?: string; isLargeOrBinary?: boolean } {
  if (el.length === 0) return { value: '' };
  if (vr === 'US' || vr === 'SS' || vr === 'UL' || vr === 'SL' || vr === 'FL' || vr === 'FD' || vr === 'AT') {
    return decodeNumericArray(ds, rawTag, vr, el.length);
  }
  if (BINARY_VRS.has(vr)) {
    return decodeBinaryPreview(ds, el);
  }
  if (STRING_VRS.has(vr)) {
    const raw = (vr === 'LT' || vr === 'ST' || vr === 'UT' ? ds.text(rawTag) : ds.string(rawTag)) ?? '';
    const trimmed = raw.replace(/\0+$/g, '').trim();
    const parts = trimmed.includes('\\') ? trimmed.split('\\') : null;
    if (parts && parts.length > MAX_INLINE_ITEMS) {
      return {
        value: `${parts.length} values (${el.length.toLocaleString()} bytes)`,
        previewValue: `${parts.slice(0, PREVIEW_ITEMS).join('\\')}\\…`,
        isLargeOrBinary: true,
      };
    }
    if (trimmed.length > MAX_INLINE_CHARS) {
      return {
        value: `Text (${el.length.toLocaleString()} bytes)`,
        previewValue: `${trimmed.slice(0, MAX_INLINE_CHARS)}…`,
        isLargeOrBinary: true,
      };
    }
    return { value: trimmed };
  }
  return decodeBinaryPreview(ds, el);
}

function describeSequenceItem(parentTagKey: string, itemDs: dicomParser.DataSet, index: number): string {
  if (parentTagKey === '300A,00B0') {
    const num = safeString(itemDs, 'x300a00c0');
    const name = safeString(itemDs, 'x300a00c2');
    return `Beam ${num || index + 1}${name ? ` — ${name}` : ''}`;
  }
  if (parentTagKey === '300A,0111') {
    const cpIdx = safeString(itemDs, 'x300a0112');
    const gantry = safeString(itemDs, 'x300a011e');
    return `Control Point ${cpIdx !== '' ? cpIdx : index}${gantry ? ` (G ${gantry}°)` : ''}`;
  }
  if (parentTagKey === '3006,0020') {
    const num = safeString(itemDs, 'x30060022');
    const name = safeString(itemDs, 'x30060026');
    return `ROI ${num || index + 1}${name ? ` — ${name}` : ''}`;
  }
  if (parentTagKey === '3006,0039') {
    const ref = safeString(itemDs, 'x30060084');
    return `ROI Contour #${ref || index + 1}`;
  }
  if (parentTagKey === '300A,0070') {
    const num = safeString(itemDs, 'x300a0071');
    return `Fraction Group ${num || index + 1}`;
  }
  if (parentTagKey === '300A,0010') {
    const num = safeString(itemDs, 'x300a0012');
    const desc = safeString(itemDs, 'x300a0016');
    return `Dose Reference ${num || index + 1}${desc ? ` — ${desc}` : ''}`;
  }
  if (parentTagKey === '300A,00B6' || parentTagKey === '300A,011A') {
    const dev = safeString(itemDs, 'x300a00b8');
    return dev ? `${dev} (#${index + 1})` : `Item #${index + 1}`;
  }
  return `Item #${index + 1}`;
}

export function buildDicomTagTree(
  bytes: Uint8Array,
  options?: { maxDepth?: number; maxItemsPerSequence?: number }
): DicomTagTreeResult {
  const maxDepth = options?.maxDepth ?? 8;
  const maxItemsPerSequence = options?.maxItemsPerSequence ?? 500;
  const dataSet = readDicomDataSet(bytes);
  let totalTags = 0;
  let truncated = false;

  const walk = (ds: dicomParser.DataSet, idPrefix: string, pathPrefix: string, depth: number): DicomTagNode[] => {
    const rawTags = Object.keys(ds.elements).sort();
    const result: DicomTagNode[] = [];

    for (const rawTag of rawTags) {
      const el = ds.elements[rawTag];
      if (!el) continue;
      totalTags += 1;

      const tagKey = normalizeTagKey(rawTag);
      const tag = formatTagHex(tagKey);
      const info = lookupTag(tagKey);
      const isSequence = Array.isArray(el.items) || el.vr === 'SQ' || info.vr === 'SQ';
      const vr = el.vr ?? info.vr ?? (isSequence ? 'SQ' : 'UN');
      const id = idPrefix ? `${idPrefix}/${tagKey}` : tagKey;
      const seg = info.isPrivate || info.keyword === 'Unknown Tag' ? tag : info.keyword;
      const path = pathPrefix ? `${pathPrefix}.${seg}` : seg;

      if (isSequence) {
        const items = el.items ?? [];
        const children: DicomTagNode[] = [];
        if (depth < maxDepth) {
          const limit = Math.min(items.length, maxItemsPerSequence);
          for (let i = 0; i < limit; i++) {
            const item = items[i];
            if (!item?.dataSet) continue;
            const itemId = `${id}/[${i}]`;
            const itemPath = `${path}[${i}]`;
            children.push({
              id: itemId,
              tag: `Item #${i + 1}`,
              tagKey: `ITEM_${i}`,
              path: itemPath,
              keyword: describeSequenceItem(tagKey, item.dataSet, i),
              vr: 'ITEM',
              length: item.length,
              value: `${Object.keys(item.dataSet.elements).length} tags`,
              isSequenceItem: true,
              itemIndex: i,
              children: walk(item.dataSet, itemId, itemPath, depth + 1),
            });
          }
          if (items.length > maxItemsPerSequence) {
            truncated = true;
          }
        } else if (items.length > 0) {
          truncated = true;
        }
        result.push({
          id,
          tag,
          tagKey,
          path,
          keyword: info.keyword,
          vr: 'SQ',
          length: el.length,
          value: `${items.length} item${items.length === 1 ? '' : 's'}`,
          isPrivate: info.isPrivate,
          isSequence: true,
          children,
        });
      } else {
        const decoded = decodeElementValue(ds, rawTag, el, vr);
        result.push({
          id,
          tag,
          tagKey,
          path,
          keyword: info.keyword,
          vr,
          length: el.length,
          value: decoded.value,
          previewValue: decoded.previewValue,
          isLargeOrBinary: decoded.isLargeOrBinary,
          isIdentifier: info.isIdentifier,
          isPrivate: info.isPrivate,
        });
      }
    }
    return result;
  };

  return { nodes: walk(dataSet, '', '', 0), totalTags, truncated };
}

export function getDisplayValue(node: DicomTagNode, showIdentifiers: boolean): string {
  if (node.isIdentifier && !showIdentifiers && node.value.length > 0) {
    return '[Masked]';
  }
  return node.value;
}

export function filterTagTree(
  nodes: DicomTagNode[],
  query: string,
  showIdentifiers: boolean
): { nodes: DicomTagNode[]; expandedIds: Set<string>; matchCount: number } {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return { nodes, expandedIds: new Set(), matchCount: 0 };

  const compactQuery = trimmed.replace(/[(),\s]/g, '');
  const expandedIds = new Set<string>();
  let matchCount = 0;

  const matchesSelf = (node: DicomTagNode): boolean => {
    const visibleVal = getDisplayValue(node, showIdentifiers).toLowerCase();
    const compactTag = node.tagKey.replace(',', '').toLowerCase();
    return (
      node.tag.toLowerCase().includes(trimmed) ||
      node.tagKey.toLowerCase().includes(trimmed) ||
      (compactQuery.length >= 4 && compactTag.includes(compactQuery)) ||
      node.keyword.toLowerCase().includes(trimmed) ||
      visibleVal.includes(trimmed)
    );
  };

  const prune = (list: DicomTagNode[]): DicomTagNode[] => {
    const kept: DicomTagNode[] = [];
    for (const node of list) {
      const selfMatch = matchesSelf(node);
      const childMatches = node.children ? prune(node.children) : [];
      if (selfMatch) matchCount += 1;
      if (childMatches.length > 0) {
        expandedIds.add(node.id);
      }
      if (selfMatch || childMatches.length > 0) {
        kept.push(
          childMatches.length > 0 ? { ...node, children: childMatches } : node
        );
      }
    }
    return kept;
  };

  return { nodes: prune(nodes), expandedIds, matchCount };
}

export function findBeamControlPointPath(
  nodes: DicomTagNode[],
  beamNumber: number,
  cpIndex: number
): { expandIds: string[]; targetId: string | null } {
  const beamSeq = nodes.find((n) => n.tagKey === '300A,00B0');
  if (!beamSeq?.children?.length) return { expandIds: [], targetId: null };

  const beamItem =
    beamSeq.children.find((item) =>
      item.children?.some((c) => c.tagKey === '300A,00C0' && Number(c.value) === beamNumber)
    ) ?? beamSeq.children[0];
  if (!beamItem) return { expandIds: [beamSeq.id], targetId: beamSeq.id };

  const cpSeq = beamItem.children?.find((c) => c.tagKey === '300A,0111');
  if (!cpSeq?.children?.length) {
    return { expandIds: [beamSeq.id, beamItem.id], targetId: beamItem.id };
  }

  const cpItem =
    cpSeq.children.find((item) =>
      item.children?.some((c) => c.tagKey === '300A,0112' && Number(c.value) === cpIndex)
    ) ?? cpSeq.children[cpIndex] ?? cpSeq.children[0];

  const expandIds = [beamSeq.id, beamItem.id, cpSeq.id];
  if (cpItem) expandIds.push(cpItem.id);
  return { expandIds, targetId: cpItem?.id ?? cpSeq.id };
}

export function exportTagTreeToJson(nodes: DicomTagNode[], showIdentifiers: boolean): string {
  const serialize = (list: DicomTagNode[]): unknown[] =>
    list.map((n) => {
      const base: Record<string, unknown> = {
        tag: n.tag,
        keyword: n.keyword,
        vr: n.vr,
        length: n.length,
        value: getDisplayValue(n, showIdentifiers),
      };
      if (n.previewValue) base.preview = n.previewValue;
      if (n.children && n.children.length > 0) base.children = serialize(n.children);
      return base;
    });
  return JSON.stringify(serialize(nodes), null, 2);
}