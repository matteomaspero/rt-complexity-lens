import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { Structure } from '@/lib/dicom/types';
import { pickDefaultTargetIndex } from '@/lib/dicom/conformality';

interface StructureContextType {
  structures: Structure[] | null;
  fileName: string | null;
  rawBytes: Uint8Array | null;
  selectedIndex: number | null;
  selectedStructure: Structure | undefined;
  setStructures: (
    structures: Structure[],
    fileName: string,
    isocenter?: [number, number, number] | null,
    rawBytes?: Uint8Array | null
  ) => void;
  setSelectedIndex: (index: number | null) => void;
  clearStructures: () => void;
}

const StructureContext = createContext<StructureContextType | undefined>(undefined);

export function StructureProvider({ children }: { children: React.ReactNode }) {
  const [structures, setStructuresState] = useState<Structure[] | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [rawBytes, setRawBytes] = useState<Uint8Array | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const setStructures = useCallback(
    (
      next: Structure[],
      name: string,
      isocenter?: [number, number, number] | null,
      bytes?: Uint8Array | null
    ) => {
      setStructuresState(next);
      setFileName(name);
      setRawBytes(bytes ?? null);
      setSelectedIndex(next.length > 0 ? pickDefaultTargetIndex(next, isocenter) : null);
    },
    []
  );


  const clearStructures = useCallback(() => {
    setStructuresState(null);
    setFileName(null);
    setRawBytes(null);
    setSelectedIndex(null);
  }, []);

  const selectedStructure =
    structures && selectedIndex !== null ? structures[selectedIndex] : undefined;

  const value = useMemo(
    () => ({
      structures,
      fileName,
      rawBytes,
      selectedIndex,
      selectedStructure,
      setStructures,
      setSelectedIndex,
      clearStructures,
    }),
    [structures, fileName, rawBytes, selectedIndex, selectedStructure, setStructures, clearStructures]
  );

  return <StructureContext.Provider value={value}>{children}</StructureContext.Provider>;
}

export function useStructures() {
  const context = useContext(StructureContext);
  if (!context) {
    throw new Error('useStructures must be used within a StructureProvider');
  }
  return context;
}
