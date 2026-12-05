import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useExportExpanded } from '../lib/exportContext';

/**
 * One fold of the appendix: provenance that makes the measurement credible —
 * run report, machine, charts, VRAM log — but that nobody reads before the
 * decision. Closed by default, open in every export.
 */
export default function AppendixSection({
  id,
  title,
  hint,
  children,
}: {
  id: string;
  title: string;
  hint: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const expanded = useExportExpanded() || open;
  return (
    <section id={id} className="scroll-mt-4 rounded-2xl border border-slate-800/80 bg-slate-900/30" data-appendix={id}>
      <h3>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={expanded}
          aria-controls={`${id}-tartalom`}
          className="flex w-full items-start gap-2 px-4 py-3 text-left transition hover:bg-slate-800/30"
        >
          {expanded ? (
            <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden />
          ) : (
            <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden />
          )}
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-slate-200">{title}</span>
            <span className="block text-xs font-normal text-muted">{hint}</span>
          </span>
        </button>
      </h3>
      {expanded && (
        <div id={`${id}-tartalom`} className="space-y-4 border-t border-slate-800/70 p-3 sm:p-4">
          {children}
        </div>
      )}
    </section>
  );
}
