import { useCallback, type KeyboardEvent } from 'react';

export interface BeamPairShortcutHandlers {
  prevBeam: () => void;
  nextBeam: () => void;
  stepCP: (delta: number) => void;
  togglePlay: () => void;
}

/**
 * Keyboard handler for the focused comparison area:
 * `[` / `]` switch previous/next beam pair; `←` / `→` step CPs (Shift ×10); Space plays/pauses.
 */
export function useBeamPairShortcuts(handlers: BeamPairShortcutHandlers) {
  return useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"], [role="combobox"]')) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === '[') {
        e.preventDefault();
        handlers.prevBeam();
        return;
      }
      if (e.key === ']') {
        e.preventDefault();
        handlers.nextBeam();
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlers.stepCP(e.shiftKey ? -10 : -1);
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        handlers.stepCP(e.shiftKey ? 10 : 1);
        return;
      }
      if (e.key === ' ') {
        // Preserve native activation when a button or switch holds focus
        if (target?.closest('button, [role="switch"], [role="tab"]')) return;
        e.preventDefault();
        handlers.togglePlay();
      }
    },
    [handlers]
  );
}