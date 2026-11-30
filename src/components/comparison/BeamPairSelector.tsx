import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { Beam } from '@/lib/dicom/types';
import {
  describeBeamPair,
  stepBeamPairIndex,
  type BeamPairEntry,
} from '@/lib/comparison/beam-matcher';

interface BeamPairSelectorProps {
  entries: BeamPairEntry[];
  beamsA: Beam[];
  beamsB: Beam[];
  selectedIndex: number;
  onSelect: (index: number) => void;
}

export function BeamPairSelector({
  entries,
  beamsA,
  beamsB,
  selectedIndex,
  onSelect,
}: BeamPairSelectorProps) {
  if (entries.length === 0) return null;

  const safeIndex = Math.min(Math.max(selectedIndex, 0), entries.length - 1);
  const current = describeBeamPair(entries[safeIndex], beamsA, beamsB);
  const canStep = entries.length > 1;

  return (
    <div className="space-y-2 rounded-lg border bg-card px-3 py-2.5">
      <div className="flex items-center gap-1.5">
        <span className="shrink-0 text-xs font-medium text-muted-foreground">Beam / Arc</span>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-8 w-8 shrink-0"
          disabled={!canStep}
          onClick={() => onSelect(stepBeamPairIndex(safeIndex, -1, entries.length))}
          aria-label="Previous beam pair"
          title="Previous beam pair ([)"
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>

        <Select
          value={String(safeIndex)}
          onValueChange={(value) => onSelect(Number(value))}
        >
          <SelectTrigger className="h-8 min-w-0 flex-1 text-xs" aria-label="Select beam or arc pair">
            <SelectValue>
              <span className="truncate">{current.label}</span>
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {entries.map((entry, idx) => {
              const info = describeBeamPair(entry, beamsA, beamsB);
              return (
                <SelectItem key={idx} value={String(idx)} className="text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{info.label}</span>
                    <span className="text-muted-foreground">
                      · {info.modality} · {info.gantrySummary} · {info.cpSummary}
                    </span>
                  </div>
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>

        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-8 w-8 shrink-0"
          disabled={!canStep}
          onClick={() => onSelect(stepBeamPairIndex(safeIndex, 1, entries.length))}
          aria-label="Next beam pair"
          title="Next beam pair (])"
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="secondary" className="text-[11px] font-normal">
            {current.modality}
          </Badge>
          <span className="font-mono">{current.gantrySummary}</span>
          <span>·</span>
          <span className="font-mono">{current.cpSummary}</span>
        </div>
        {canStep && (
          <span className="font-mono" title="Shortcuts when focused: [ / ] beam, ← / → CP, Space play">
            {safeIndex + 1} / {entries.length} · [ / ]
          </span>
        )}
      </div>
    </div>
  );
}