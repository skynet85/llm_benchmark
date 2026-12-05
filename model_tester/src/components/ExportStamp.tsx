import { useExportMode } from '../lib/exportContext';

interface Props {
  modelA: string;
  modelB: string;
  finishedAt: Date | null;
  settings: string;
}

/**
 * A one-line provenance strip, rendered only while exporting.
 *
 * Each test becomes its own image, and an image that travels on its own needs
 * to say which models it compares and under what settings — otherwise it is a
 * picture of numbers with no meaning attached.
 */
export default function ExportStamp({ modelA, modelB, finishedAt, settings }: Props) {
  if (useExportMode() === 'none') return null;

  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-1.5 text-[10px] text-muted">
      <span className="font-semibold text-muted">LM Studio benchmark</span>
      <span className="flex items-center gap-1.5">
        <span className="h-1.5 w-1.5 rounded-full bg-indigo-400" />
        <span className="font-mono text-muted">{modelA}</span>
      </span>
      {/* An empty B name is a single-model run: no „vs”. */}
      {modelB && (
        <>
          <span className="text-muted">vs</span>
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            <span className="font-mono text-muted">{modelB}</span>
          </span>
        </>
      )}
      <span className="font-mono">{settings}</span>
      <span className="ml-auto font-mono">
        {finishedAt ? finishedAt.toLocaleString('hu-HU') : ''}
      </span>
    </div>
  );
}
