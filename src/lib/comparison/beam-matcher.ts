import type { Beam, BeamMetrics } from '@/lib/dicom/types';

export interface BeamMatch {
  indexA: number;
  indexB: number;
  matchType: 'exact' | 'gantry' | 'mu' | 'index' | 'unmatched';
  confidence: number;
}

export interface BeamPairEntry {
  /** Index in Plan A beams, or null when only present in Plan B. */
  indexA: number | null;
  /** Index in Plan B beams, or null when only present in Plan A. */
  indexB: number | null;
  matchType: BeamMatch['matchType'] | 'onlyA' | 'onlyB';
  confidence: number;
}

export interface MatchResult {
  matches: BeamMatch[];
  unmatchedA: number[];
  unmatchedB: number[];
  /** Unified ordered list of matched pairs followed by Plan-A-only and Plan-B-only entries. */
  pairs: BeamPairEntry[];
}

export function buildBeamPairs(
  matches: BeamMatch[],
  unmatchedA: number[],
  unmatchedB: number[]
): BeamPairEntry[] {
  return [
    ...matches.map((m) => ({
      indexA: m.indexA,
      indexB: m.indexB,
      matchType: m.matchType,
      confidence: m.confidence,
    })),
    ...unmatchedA.map((idx) => ({
      indexA: idx,
      indexB: null,
      matchType: 'onlyA' as const,
      confidence: 0,
    })),
    ...unmatchedB.map((idx) => ({
      indexA: null,
      indexB: idx,
      matchType: 'onlyB' as const,
      confidence: 0,
    })),
  ];
}

/** Wrap-around beam pair navigation index. */
export function stepBeamPairIndex(current: number, delta: number, total: number): number {
  if (total <= 0) return 0;
  return (((current + delta) % total) + total) % total;
}

export type BeamModality = 'VMAT' | 'IMRT' | 'Static';

export function getBeamModality(beam: Beam): BeamModality {
  if (beam.isArc) return 'VMAT';
  if (beam.controlPoints.length > 2 || beam.beamType === 'DYNAMIC') return 'IMRT';
  return 'Static';
}

export function formatBeamGantry(beam: Beam): string {
  const start = Math.round(beam.gantryAngleStart);
  if (beam.isArc) {
    const end = Math.round(beam.gantryAngleEnd);
    return `${start}°→${end}°`;
  }
  return `G ${start}°`;
}

export interface BeamPairDescription {
  label: string;
  modality: string;
  gantrySummary: string;
  cpSummary: string;
  onlyIn: 'A' | 'B' | null;
}

export function describeBeamPair(
  entry: BeamPairEntry,
  beamsA: Beam[],
  beamsB: Beam[]
): BeamPairDescription {
  const beamA = entry.indexA !== null ? beamsA[entry.indexA] ?? null : null;
  const beamB = entry.indexB !== null ? beamsB[entry.indexB] ?? null : null;

  if (beamA && beamB) {
    const modA = getBeamModality(beamA);
    const modB = getBeamModality(beamB);
    const modality = modA === modB ? modA : `${modA} / ${modB}`;
    const gA = formatBeamGantry(beamA);
    const gB = formatBeamGantry(beamB);
    const gantrySummary = gA === gB ? gA : `${gA} / ${gB}`;
    const cpA = beamA.numberOfControlPoints;
    const cpB = beamB.numberOfControlPoints;
    const cpSummary = cpA === cpB ? `${cpA} CPs` : `${cpA}/${cpB} CPs`;
    const nameA = beamA.isArc ? beamA.beamName : `${beamA.beamName} (${gA})`;
    return {
      label: `${nameA} ↔ ${beamB.beamName}`,
      modality,
      gantrySummary,
      cpSummary,
      onlyIn: null,
    };
  }

  const active = beamA ?? beamB;
  const side: 'A' | 'B' = beamA ? 'A' : 'B';
  if (!active) {
    return { label: '—', modality: '', gantrySummary: '', cpSummary: '', onlyIn: null };
  }
  return {
    label: `${active.beamName} (only in Plan ${side})`,
    modality: getBeamModality(active),
    gantrySummary: formatBeamGantry(active),
    cpSummary: `${active.numberOfControlPoints} CPs`,
    onlyIn: side,
  };
}

/**
 * Match beams between two plans using multiple strategies:
 * 1. Exact name match
 * 2. Gantry range match
 * 3. MU-weighted similarity
 * 4. Index-based fallback
 */
export function matchBeams(
  beamsA: Beam[],
  beamsB: Beam[]
): MatchResult {
  const matches: BeamMatch[] = [];
  const usedA = new Set<number>();
  const usedB = new Set<number>();

  // Strategy 1: Exact name match
  for (let i = 0; i < beamsA.length; i++) {
    if (usedA.has(i)) continue;
    
    for (let j = 0; j < beamsB.length; j++) {
      if (usedB.has(j)) continue;
      
      if (beamsA[i].beamName.toLowerCase() === beamsB[j].beamName.toLowerCase()) {
        matches.push({
          indexA: i,
          indexB: j,
          matchType: 'exact',
          confidence: 1.0,
        });
        usedA.add(i);
        usedB.add(j);
        break;
      }
    }
  }

  // Strategy 2: Gantry range match
  for (let i = 0; i < beamsA.length; i++) {
    if (usedA.has(i)) continue;
    const a = beamsA[i];
    
    for (let j = 0; j < beamsB.length; j++) {
      if (usedB.has(j)) continue;
      const b = beamsB[j];
      
      // Match if gantry start/end are within 5 degrees and same direction
      const startDiff = Math.abs(a.gantryAngleStart - b.gantryAngleStart);
      const endDiff = Math.abs(a.gantryAngleEnd - b.gantryAngleEnd);
      const sameDirection = a.controlPoints[0]?.gantryRotationDirection === 
                           b.controlPoints[0]?.gantryRotationDirection;
      
      if (startDiff < 5 && endDiff < 5 && sameDirection) {
        matches.push({
          indexA: i,
          indexB: j,
          matchType: 'gantry',
          confidence: 0.9 - (startDiff + endDiff) / 100,
        });
        usedA.add(i);
        usedB.add(j);
        break;
      }
    }
  }

  // Strategy 3: MU similarity (within 20%)
  for (let i = 0; i < beamsA.length; i++) {
    if (usedA.has(i)) continue;
    const a = beamsA[i];
    const muA = a.beamDose || 0;
    
    let bestMatch = -1;
    let bestDiff = Infinity;
    
    for (let j = 0; j < beamsB.length; j++) {
      if (usedB.has(j)) continue;
      const b = beamsB[j];
      const muB = b.beamDose || 0;
      
      if (muA === 0 && muB === 0) continue;
      
      const diff = Math.abs(muA - muB) / Math.max(muA, muB);
      if (diff < 0.2 && diff < bestDiff) {
        bestDiff = diff;
        bestMatch = j;
      }
    }
    
    if (bestMatch >= 0) {
      matches.push({
        indexA: i,
        indexB: bestMatch,
        matchType: 'mu',
        confidence: 0.7 - bestDiff,
      });
      usedA.add(i);
      usedB.add(bestMatch);
    }
  }

  // Strategy 4: Index-based fallback for remaining beams
  const remainingA = beamsA.map((_, i) => i).filter(i => !usedA.has(i));
  const remainingB = beamsB.map((_, i) => i).filter(i => !usedB.has(i));
  
  const pairCount = Math.min(remainingA.length, remainingB.length);
  for (let k = 0; k < pairCount; k++) {
    matches.push({
      indexA: remainingA[k],
      indexB: remainingB[k],
      matchType: 'index',
      confidence: 0.3,
    });
    usedA.add(remainingA[k]);
    usedB.add(remainingB[k]);
  }

  // Collect unmatched beams
  const unmatchedA = beamsA.map((_, i) => i).filter(i => !usedA.has(i));
  const unmatchedB = beamsB.map((_, i) => i).filter(i => !usedB.has(i));

  // Sort matches by indexA for consistent ordering
  matches.sort((a, b) => a.indexA - b.indexA);

  return {
    matches,
    unmatchedA,
    unmatchedB,
    pairs: buildBeamPairs(matches, unmatchedA, unmatchedB),
  };
}

/**
 * Match beams using metrics (when only BeamMetrics are available)
 */
export function matchBeamMetrics(
  metricsA: BeamMetrics[],
  metricsB: BeamMetrics[]
): MatchResult {
  const matches: BeamMatch[] = [];
  const usedA = new Set<number>();
  const usedB = new Set<number>();

  // Exact name match
  for (let i = 0; i < metricsA.length; i++) {
    if (usedA.has(i)) continue;
    
    for (let j = 0; j < metricsB.length; j++) {
      if (usedB.has(j)) continue;
      
      if (metricsA[i].beamName.toLowerCase() === metricsB[j].beamName.toLowerCase()) {
        matches.push({
          indexA: i,
          indexB: j,
          matchType: 'exact',
          confidence: 1.0,
        });
        usedA.add(i);
        usedB.add(j);
        break;
      }
    }
  }

  // Index-based fallback
  const remainingA = metricsA.map((_, i) => i).filter(i => !usedA.has(i));
  const remainingB = metricsB.map((_, i) => i).filter(i => !usedB.has(i));
  
  const pairCount = Math.min(remainingA.length, remainingB.length);
  for (let k = 0; k < pairCount; k++) {
    matches.push({
      indexA: remainingA[k],
      indexB: remainingB[k],
      matchType: 'index',
      confidence: 0.3,
    });
    usedA.add(remainingA[k]);
    usedB.add(remainingB[k]);
  }

  const unmatchedA = metricsA.map((_, i) => i).filter(i => !usedA.has(i));
  const unmatchedB = metricsB.map((_, i) => i).filter(i => !usedB.has(i));

  matches.sort((a, b) => a.indexA - b.indexA);

  return {
    matches,
    unmatchedA,
    unmatchedB,
    pairs: buildBeamPairs(matches, unmatchedA, unmatchedB),
  };
}
