import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Search, X, Eye, EyeOff, Download, Crosshair, ChevronsDownUp, FileCode2 } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { toast } from 'sonner';
import {
  buildDicomTagTree,
  exportTagTreeToJson,
  filterTagTree,
  findBeamControlPointPath,
} from '@/lib/dicom/tag-tree';
import { DicomTagRow } from './DicomTagRow';

interface DicomTagBrowserProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  planBytes: Uint8Array | null;
  planFileName: string | null;
  structBytes: Uint8Array | null;
  structFileName: string | null;
  currentBeamNumber?: number | null;
  currentCPIndex?: number | null;
}

type SourceTab = 'plan' | 'struct';

export function DicomTagBrowser({
  open,
  onOpenChange,
  planBytes,
  planFileName,
  structBytes,
  structFileName,
  currentBeamNumber,
  currentCPIndex,
}: DicomTagBrowserProps) {
  const [activeSource, setActiveSource] = useState<SourceTab>('plan');
  const [search, setSearch] = useState('');
  const [showIdentifiers, setShowIdentifiers] = useState(false);
  const [manualExpanded, setManualExpanded] = useState<Set<string>>(() => new Set());
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const treeContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (activeSource === 'struct' && !structBytes) setActiveSource('plan');
  }, [activeSource, structBytes]);

  const activeBytes = activeSource === 'struct' ? structBytes : planBytes;
  const activeFileName = activeSource === 'struct' ? structFileName : planFileName;

  useEffect(() => {
    setManualExpanded(new Set());
    setHighlightedId(null);
  }, [activeBytes]);

  const parsed = useMemo(() => {
    if (!open || !activeBytes) return null;
    try {
      return { tree: buildDicomTagTree(activeBytes), error: null as string | null };
    } catch (err) {
      return { tree: null, error: err instanceof Error ? err.message : 'Unable to read DICOM tags' };
    }
  }, [open, activeBytes]);

  const filtered = useMemo(() => {
    if (!parsed?.tree) return { nodes: [], expandedIds: new Set<string>(), matchCount: 0 };
    return filterTagTree(parsed.tree.nodes, search, showIdentifiers);
  }, [parsed, search, showIdentifiers]);

  const effectiveExpanded = useMemo(() => {
    if (!search.trim()) return manualExpanded;
    const merged = new Set(manualExpanded);
    filtered.expandedIds.forEach((id) => merged.add(id));
    return merged;
  }, [search, manualExpanded, filtered.expandedIds]);

  const handleToggle = useCallback((id: string) => {
    setManualExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleSourceSwitch = useCallback((src: SourceTab) => {
    setActiveSource(src);
    setManualExpanded(new Set());
    setHighlightedId(null);
  }, []);

  const handleJumpToCurrent = useCallback(() => {
    if (!parsed?.tree || currentBeamNumber == null || currentCPIndex == null) return;
    setActiveSource('plan');
    setSearch('');
    const { expandIds, targetId } = findBeamControlPointPath(
      parsed.tree.nodes,
      currentBeamNumber,
      currentCPIndex
    );
    if (!targetId) {
      toast.error('Could not locate current beam / control point in DICOM tags');
      return;
    }
    setManualExpanded((prev) => {
      const next = new Set(prev);
      expandIds.forEach((id) => next.add(id));
      return next;
    });
    setHighlightedId(targetId);
    requestAnimationFrame(() => {
      const el = treeContainerRef.current?.querySelector(`[data-tag-id="${CSS.escape(targetId)}"]`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }, [parsed, currentBeamNumber, currentCPIndex]);

  const handleCopy = useCallback((text: string, label: string) => {
    navigator.clipboard.writeText(text).then(
      () => toast.success(`${label} copied to clipboard`),
      () => toast.error('Could not copy to clipboard')
    );
  }, []);

  const handleExportJson = useCallback(() => {
    if (!parsed?.tree) return;
    const json = exportTagTreeToJson(parsed.tree.nodes, showIdentifiers);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const base = (activeFileName ?? 'dicom').replace(/\.dcm$/i, '');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${base}_tags.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${base}_tags.json`);
  }, [parsed, showIdentifiers, activeFileName]);

  const canJump = activeSource === 'plan' && currentBeamNumber != null && currentCPIndex != null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 p-0 sm:max-w-3xl lg:max-w-4xl"
      >
        <SheetHeader className="border-b px-5 py-4 pr-12">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <FileCode2 className="h-5 w-5 shrink-0 text-primary" />
              <SheetTitle className="truncate">DICOM Tags</SheetTitle>
              {parsed?.tree && (
                <Badge variant="secondary" className="font-mono text-xs">
                  {parsed.tree.totalTags.toLocaleString()} tags
                </Badge>
              )}
            </div>
            <div className="flex items-center gap-1 rounded-md border bg-muted/40 p-0.5">
              <Button
                type="button"
                variant={activeSource === 'plan' ? 'secondary' : 'ghost'}
                size="sm"
                className="h-7 px-2.5 text-xs"
                onClick={() => handleSourceSwitch('plan')}
                disabled={!planBytes}
              >
                RT Plan
              </Button>
              <Button
                type="button"
                variant={activeSource === 'struct' ? 'secondary' : 'ghost'}
                size="sm"
                className="h-7 px-2.5 text-xs"
                onClick={() => handleSourceSwitch('struct')}
                disabled={!structBytes}
              >
                RT Structure Set
              </Button>
            </div>
          </div>
          <SheetDescription className="truncate text-xs">
            {activeFileName ?? 'No DICOM file loaded'}
          </SheetDescription>
        </SheetHeader>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-2 border-b bg-muted/20 px-5 py-2.5">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tag (e.g. 3002,0050), keyword, or value..."
              className="h-8 pl-8 pr-8 text-xs"
              aria-label="Search DICOM tags"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2 top-2 text-muted-foreground hover:text-foreground"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          {search.trim() && (
            <span className="text-xs text-muted-foreground">
              {filtered.matchCount} match{filtered.matchCount === 1 ? '' : 'es'}
            </span>
          )}
          {canJump && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 text-xs"
              onClick={handleJumpToCurrent}
            >
              <Crosshair className="h-3.5 w-3.5" />
              Beam {currentBeamNumber} · CP {currentCPIndex}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            onClick={() => setShowIdentifiers((v) => !v)}
          >
            {showIdentifiers ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {showIdentifiers ? 'Mask IDs' : 'Show IDs'}
          </Button>
          {manualExpanded.size > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 gap-1 text-xs"
              onClick={() => {
                setManualExpanded(new Set());
                setHighlightedId(null);
              }}
            >
              <ChevronsDownUp className="h-3.5 w-3.5" />
              Collapse
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            onClick={handleExportJson}
            disabled={!parsed?.tree}
          >
            <Download className="h-3.5 w-3.5" />
            JSON
          </Button>
        </div>

        {/* Tag Tree */}
        <ScrollArea className="flex-1">
          <div ref={treeContainerRef} className="min-w-0">
            {parsed?.error && (
              <div className="p-6 text-sm text-destructive">{parsed.error}</div>
            )}
            {!activeBytes && (
              <div className="p-6 text-sm text-muted-foreground">
                Raw DICOM bytes are unavailable for this file. Reload the file to inspect tags.
              </div>
            )}
            {parsed?.tree && filtered.nodes.length === 0 && (
              <div className="p-6 text-center text-sm text-muted-foreground">
                No tags match "{search}".
              </div>
            )}
            {filtered.nodes.map((node) => (
              <DicomTagRow
                key={node.id}
                node={node}
                depth={0}
                expandedIds={effectiveExpanded}
                highlightedId={highlightedId}
                showIdentifiers={showIdentifiers}
                onToggle={handleToggle}
                onCopy={handleCopy}
              />
            ))}
          </div>
        </ScrollArea>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-muted/20 px-5 py-2.5 text-[11px] text-muted-foreground">
          <span>Processed locally in your browser — no DICOM data leaves this device.</span>
          <span>Educational & research tool — not clinically validated.</span>
        </div>
      </SheetContent>
    </Sheet>
  );
}