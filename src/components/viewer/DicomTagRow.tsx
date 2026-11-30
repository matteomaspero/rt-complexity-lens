import { useState } from 'react';
import { ChevronRight, ChevronDown, Copy, Link2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { getDisplayValue, type DicomTagNode } from '@/lib/dicom/tag-tree';

interface DicomTagRowProps {
  node: DicomTagNode;
  depth: number;
  expandedIds: Set<string>;
  highlightedId: string | null;
  showIdentifiers: boolean;
  onToggle: (id: string) => void;
  onCopy: (text: string, label: string) => void;
}

export function DicomTagRow({
  node,
  depth,
  expandedIds,
  highlightedId,
  showIdentifiers,
  onToggle,
  onCopy,
}: DicomTagRowProps) {
  const [showPreview, setShowPreview] = useState(false);
  const hasChildren = Boolean(node.children && node.children.length > 0);
  const isExpanded = hasChildren && expandedIds.has(node.id);
  const isHighlighted = highlightedId === node.id;
  const isMasked = Boolean(node.isIdentifier && !showIdentifiers && node.value.length > 0);
  const displayValue = getDisplayValue(node, showIdentifiers);
  const isUnknown = node.isPrivate || node.keyword === 'Unknown Tag';

  return (
    <>
      <div
        data-tag-id={node.id}
        style={{ paddingLeft: `${depth * 16 + 8}px` }}
        className={cn(
          'group flex items-start gap-2 border-b border-border/50 py-1.5 pr-3 text-xs transition-colors hover:bg-muted/50',
          node.isSequenceItem && 'bg-muted/30',
          isHighlighted && 'bg-primary/15 ring-1 ring-inset ring-primary/40'
        )}
      >
        {hasChildren ? (
          <button
            type="button"
            onClick={() => onToggle(node.id)}
            className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label={isExpanded ? `Collapse ${node.keyword}` : `Expand ${node.keyword}`}
          >
            {isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          </button>
        ) : (
          <span className="h-4 w-4 shrink-0" />
        )}

        <span
          className={cn(
            'shrink-0 font-mono text-[11px]',
            node.isSequenceItem ? 'text-primary font-medium' : 'text-muted-foreground'
          )}
        >
          {node.tag}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span
              className={cn(
                'font-medium break-all',
                isUnknown && 'italic text-muted-foreground',
                node.isSequenceItem && 'text-foreground'
              )}
            >
              {node.keyword}
            </span>
            <Badge variant="outline" className="h-4 px-1 font-mono text-[10px] font-normal">
              {node.vr}
            </Badge>
            {isMasked ? (
              <Badge variant="secondary" className="h-4 px-1.5 font-mono text-[10px]">
                Masked
              </Badge>
            ) : (
              <span className="font-mono text-[11px] text-foreground/90 break-all">
                {displayValue || <span className="text-muted-foreground italic">empty</span>}
              </span>
            )}
            {node.isLargeOrBinary && node.previewValue && (
              <button
                type="button"
                onClick={() => setShowPreview((p) => !p)}
                className="text-[11px] text-primary underline hover:no-underline"
              >
                {showPreview ? 'Hide preview' : 'Show first values'}
              </button>
            )}
          </div>
          {showPreview && node.previewValue && (
            <div className="mt-1 rounded bg-muted px-2 py-1 font-mono text-[11px] text-muted-foreground break-all">
              {node.previewValue}
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-0.5 opacity-60 transition-opacity group-hover:opacity-100">
          {!node.isSequence && !node.isSequenceItem && !isMasked && displayValue && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-6 w-6"
              onClick={() => onCopy(displayValue, 'Value')}
              aria-label={`Copy value of ${node.keyword}`}
              title="Copy value"
            >
              <Copy className="h-3 w-3" />
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-6 w-6"
            onClick={() => onCopy(node.path, 'Tag path')}
            aria-label={`Copy path of ${node.keyword}`}
            title={`Copy path: ${node.path}`}
          >
            <Link2 className="h-3 w-3" />
          </Button>
        </div>
      </div>

      {isExpanded &&
        node.children?.map((child) => (
          <DicomTagRow
            key={child.id}
            node={child}
            depth={depth + 1}
            expandedIds={expandedIds}
            highlightedId={highlightedId}
            showIdentifiers={showIdentifiers}
            onToggle={onToggle}
            onCopy={onCopy}
          />
        ))}
    </>
  );
}