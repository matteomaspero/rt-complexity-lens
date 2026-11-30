import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { MLCAxis } from '@/lib/dicom/types';
import { resolveLeafBoundaries } from '@/lib/dicom/jaw-utils';

/** Iso-plane mm -> scene metres at the MLC plane (0.45 m from source, SAD 1 m). */
export const MLC_PLANE_SCALE = 0.00045;
const LEAF_LENGTH_MM = 150;
const LEAF_HEIGHT = 0.03;

interface MlcLeaves3DProps {
  bankA: number[];
  bankB: number[];
  leafWidths: number[];
  leafBoundaries?: number[];
  mlcAxis?: MLCAxis;
  colorA: string;
  colorB: string;
}

export function MlcLeaves3D({
  bankA,
  bankB,
  leafWidths,
  leafBoundaries,
  mlcAxis = 'X',
  colorA,
  colorB,
}: MlcLeaves3DProps) {
  const n = Math.min(bankA.length, bankB.length);
  const refA = useRef<THREE.InstancedMesh>(null);
  const refB = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const offsets = useMemo(() => {
    if (n === 0) return [];
    const bounds = resolveLeafBoundaries(n, leafWidths, leafBoundaries);
    return Array.from({ length: n }, (_, i) => {
      const low = bounds[i];
      const high = bounds[i + 1];
      return { c: (low + high) / 2, w: high - low };
    });
  }, [leafWidths, leafBoundaries, n]);

  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const s = MLC_PLANE_SCALE;
    const q = new THREE.Quaternion();
    offsets.forEach(({ c, w }, i) => {
      const depth = Math.max(w - 0.4, 0.5) * s;
      if (mlcAxis === 'Y') {
        // MLCY (e.g. Elekta Unity): leaves stack along IEC X (scene +x) and travel along IEC Y (scene -z).
        const x = c * s;
        const az = -(bankA[i] - LEAF_LENGTH_MM / 2) * s;
        m.compose(new THREE.Vector3(x, 0, az), q, new THREE.Vector3(depth, LEAF_HEIGHT, LEAF_LENGTH_MM * s));
        refA.current?.setMatrixAt(i, m);
        const bz = -(bankB[i] + LEAF_LENGTH_MM / 2) * s;
        m.compose(new THREE.Vector3(x, 0, bz), q, new THREE.Vector3(depth, LEAF_HEIGHT, LEAF_LENGTH_MM * s));
        refB.current?.setMatrixAt(i, m);
      } else {
        // MLCX: leaves stack along IEC Y (scene -z) and travel along IEC X (scene +x).
        const z = -c * s;
        const ax = (bankA[i] - LEAF_LENGTH_MM / 2) * s;
        m.compose(new THREE.Vector3(ax, 0, z), q, new THREE.Vector3(LEAF_LENGTH_MM * s, LEAF_HEIGHT, depth));
        refA.current?.setMatrixAt(i, m);
        const bx = (bankB[i] + LEAF_LENGTH_MM / 2) * s;
        m.compose(new THREE.Vector3(bx, 0, z), q, new THREE.Vector3(LEAF_LENGTH_MM * s, LEAF_HEIGHT, depth));
        refB.current?.setMatrixAt(i, m);
      }
    });
    if (refA.current) refA.current.instanceMatrix.needsUpdate = true;
    if (refB.current) refB.current.instanceMatrix.needsUpdate = true;
  }, [bankA, bankB, offsets, mlcAxis]);

  if (n === 0) return null;
  return (
    <>
      <instancedMesh key={`a${n}`} ref={refA} args={[geometry, undefined, n]}>
        <meshStandardMaterial color={colorA} metalness={0.5} roughness={0.4} />
      </instancedMesh>
      <instancedMesh key={`b${n}`} ref={refB} args={[geometry, undefined, n]}>
        <meshStandardMaterial color={colorB} metalness={0.5} roughness={0.4} />
      </instancedMesh>
    </>
  );
}
