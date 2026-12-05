import { Suspense, lazy, useMemo, useState } from 'react';
import {
  Check,
  Database,
  Download,
  Eye,
  Globe,
  Link2Off,
  ListX,
  Loader2,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
// Recharts arrives with the history view, not with the first page load.
const ModelTrend = lazy(() => import('./ModelTrend'));
import ItemAnalysisPanel from './ItemAnalysisPanel';
import RunComparison from './RunComparison';
import { formatBytes, type RunMeta, type RunPayload, type StorageUsage } from '../lib/history';
import { num } from '../lib/verdict';

interface Props {
  metas: RunMeta[];
  loading: boolean;
  error: string | null;
  /** A completed action (import, dashboard export) — said in a success tone, not as a warning. */
  notice?: string | null;
  usage: StorageUsage;
  /** Today's fingerprint of the tests a stored run used — older runs may differ. */
  fingerprintFor: (meta: RunMeta) => string;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
  onExport: () => void;
  onImport: (file: File) => void;
  onNote: (id: string, note: string) => void;
  /** Empty array = every stored run. */
  onExportDashboard: (ids: string[]) => void;
  /** Loads one stored run's payload — the item analysis reads every answer. */
  loadPayload: (id: string) => Promise<RunPayload | undefined>;
}

type Filter = 'all' | 'complete' | 'partial' | 'controlled';

const FILTERS: Array<{ key: Filter; label: string; hint: string }> = [
  { key: 'all', label: 'Mind', hint: 'Minden tárolt futás' },
  { key: 'complete', label: 'Teljes', hint: 'Ahol a teljes feladatkészlet lefutott' },
  { key: 'partial', label: 'Részleges', hint: 'Ahol feladatok maradtak ki' },
  { key: 'controlled', label: 'Kontrollált', hint: 'Ahol a két slot azonos paraméterekkel futott' },
];

function ScoreCell({ pct, earned, possible }: { pct: number; earned: number; possible: number }) {
  const tone = pct >= 90 ? 'text-emerald-300' : pct >= 60 ? 'text-amber-300' : 'text-red-300';
  return (
    <span className={`font-mono text-xs ${tone}`}>
      {num(pct, 0)}%
      <span className="ml-1 text-muted">
        {earned}/{possible}
      </span>
    </span>
  );
}

/**
 * The stored runs.
 *
 * The list is deliberately opinionated about what it shows next to each run:
 * whether the suite matches the one loaded now, whether tests were skipped, and
 * whether the two slots ran on identical parameters. Those three facts decide
 * whether a stored number can be compared with anything else, and a history that
 * hides them is a history that invites bad comparisons.
 */
export default function HistoryPanel({
  metas,
  loading,
  error,
  notice,
  usage,
  fingerprintFor,
  onOpen,
  onDelete,
  onClearAll,
  onExport,
  onImport,
  onNote,
  onExportDashboard,
  loadPayload,
}: Props) {
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [draftNote, setDraftNote] = useState('');

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return metas.filter((m) => {
      if (filter === 'complete' && m.skipped.length > 0) return false;
      if (filter === 'partial' && m.skipped.length === 0) return false;
      if (filter === 'controlled' && !m.controlled) return false;
      if (!needle) return true;
      return (
        m.modelA.toLowerCase().includes(needle) ||
        m.modelB.toLowerCase().includes(needle) ||
        (m.note ?? '').toLowerCase().includes(needle)
      );
    });
  }, [metas, filter, query]);

  const pair = selected
    .map((id) => metas.find((m) => m.id === id))
    .filter((m): m is RunMeta => Boolean(m));

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      // Two at a time: a diff of three runs is a table, not a comparison.
      return prev.length >= 2 ? [prev[1], id] : [...prev, id];
    });
  };

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-200">
            <Database className="h-4 w-4 text-indigo-400" />
            Futások története
          </h2>
          <span className="font-mono text-xs text-muted">
            {metas.length} futás · {formatBytes(usage.usedBytes)}
            {usage.quotaBytes ? ` / ${formatBytes(usage.quotaBytes)}` : ''}
          </span>

          <div className="ml-auto flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => onExportDashboard(selected)}
              disabled={metas.length === 0}
              title="Statikus, publikálható felület: index.html + runs.json"
              className="flex items-center gap-1.5 rounded-md border border-indigo-500/40 bg-indigo-500/10 px-2 py-1 text-xs text-indigo-200 transition hover:bg-indigo-500/20 disabled:opacity-40"
            >
              <Globe className="h-3 w-3" />
              Publikus dashboard
              {selected.length > 0 && ` (${selected.length})`}
            </button>
            <button
              type="button"
              onClick={onExport}
              disabled={metas.length === 0}
              title="A teljes történet mentése egyetlen JSON fájlba"
              className="flex items-center gap-1.5 rounded-md border border-slate-800 px-2 py-1 text-xs text-muted transition hover:border-slate-700 hover:text-slate-200 disabled:opacity-40"
            >
              <Download className="h-3 w-3" /> Történet mentése
            </button>
            <label className="flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-800 px-2 py-1 text-xs text-muted transition hover:border-slate-700 hover:text-slate-200">
              <Upload className="h-3 w-3" /> Betöltés
              <input
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onImport(file);
                  e.target.value = '';
                }}
              />
            </label>
            <button
              type="button"
              onClick={onClearAll}
              disabled={metas.length === 0}
              className="flex items-center gap-1.5 rounded-md border border-slate-800 px-2 py-1 text-xs text-muted transition hover:border-red-500/40 hover:text-red-300 disabled:opacity-40"
            >
              <Trash2 className="h-3 w-3" /> Mind törlése
            </button>
          </div>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="flex gap-1.5">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                title={f.hint}
                onClick={() => setFilter(f.key)}
                className={`rounded-md border px-2.5 py-1 text-xs transition ${
                  filter === f.key
                    ? 'border-indigo-500/40 bg-indigo-500/10 text-indigo-200'
                    : 'border-slate-800 text-muted hover:border-slate-700 hover:text-slate-300'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Keresés modellnévben vagy megjegyzésben…"
              className="w-full rounded-lg border border-slate-800 bg-slate-900/80 py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder:text-muted outline-none transition focus:border-indigo-500/70"
            />
          </div>

          <span className="font-mono text-xs text-muted">
            {selected.length > 0
              ? `${selected.length}/2 kijelölve összevetéshez`
              : metas.length > 1
                ? 'Jelölj ki két futást az összevetéshez'
                : ''}
          </span>
        </div>

        {error && (
          <p role="alert" className="mb-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
            {error}
          </p>
        )}
        {notice && !error && (
          <p
            role="status"
            data-testid="history-notice"
            className="mb-3 flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200"
          >
            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            {notice}
          </p>
        )}

        {loading ? (
          <p className="flex items-center gap-2 py-6 text-xs text-muted">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Történet betöltése…
          </p>
        ) : visible.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 p-8 text-center">
            <p className="text-sm text-muted">
              {metas.length === 0
                ? 'Még nincs tárolt futás. Minden befejezett benchmark automatikusan ide kerül.'
                : 'Erre a szűrésre nincs találat.'}
            </p>
          </div>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[860px] text-left">
              <thead>
                <tr className="border-b border-slate-800 text-[0.72rem] uppercase tracking-wide text-muted">
                  <th className="w-8 px-2 py-2">
                    <span className="sr-only">Kijelölés összevetéshez</span>
                  </th>
                  <th className="px-3 py-2 font-medium">Időpont</th>
                  <th className="px-3 py-2 font-medium">Modellek</th>
                  <th className="px-3 py-2 font-medium">Minőség</th>
                  <th className="px-3 py-2 font-medium">Sebesség</th>
                  <th className="px-3 py-2 font-medium">Token</th>
                  <th className="px-3 py-2 font-medium">Jelzések</th>
                  <th className="w-20 px-3 py-2">
                    <span className="sr-only">Műveletek</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((m) => {
                  const current = fingerprintFor(m);
                  const staleSuite = m.suiteFingerprint !== current;
                  return (
                    <tr
                      key={m.id}
                      className={`border-b border-slate-800/50 transition last:border-0 ${
                        selected.includes(m.id) ? 'bg-indigo-500/5' : 'hover:bg-slate-800/20'
                      }`}
                    >
                      <td className="px-2 py-2">
                        <input
                          type="checkbox"
                          checked={selected.includes(m.id)}
                          onChange={() => toggleSelect(m.id)}
                          title="Kijelölés összevetéshez (legfeljebb kettő)"
                          aria-label={`Kijelölés összevetéshez: ${new Date(m.finishedAt).toLocaleString('hu-HU')}, ${m.modelA}${m.modelB ? ` vs ${m.modelB}` : ''}`}
                          className="h-3.5 w-3.5 cursor-pointer rounded border-slate-700 bg-slate-900 accent-indigo-500"
                        />
                      </td>

                      <td className="px-3 py-2">
                        <span className="block font-mono text-xs text-slate-300">
                          {new Date(m.finishedAt).toLocaleString('hu-HU')}
                        </span>
                        {editing === m.id ? (
                          <input
                            autoFocus
                            value={draftNote}
                            onChange={(e) => setDraftNote(e.target.value)}
                            onBlur={() => {
                              onNote(m.id, draftNote);
                              setEditing(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') e.currentTarget.blur();
                              if (e.key === 'Escape') setEditing(null);
                            }}
                            placeholder="megjegyzés…"
                            className="mt-1 w-40 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-xs text-slate-200 outline-none"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditing(m.id);
                              setDraftNote(m.note ?? '');
                            }}
                            className="mt-0.5 text-xs italic text-muted transition hover:text-slate-200"
                          >
                            {m.note || '+ megjegyzés'}
                          </button>
                        )}
                      </td>

                      <td className="px-3 py-2">
                        <span className="block truncate font-mono text-xs text-indigo-300">
                          {m.modelA}
                        </span>
                        {m.modelB ? (
                          <span className="block truncate font-mono text-xs text-emerald-300">{m.modelB}</span>
                        ) : (
                          <span className="block text-[0.72rem] text-muted">egymodelles mérés</span>
                        )}
                      </td>

                      <td className="px-3 py-2">
                        <span className="block">
                          <ScoreCell {...m.scoreA} />
                        </span>
                        {m.modelB && (
                          <span className="block">
                            <ScoreCell {...m.scoreB} />
                          </span>
                        )}
                      </td>

                      <td className="px-3 py-2 font-mono text-xs text-muted">
                        <span className="block">{num(m.tokensPerSecondA, 1)} t/mp</span>
                        {m.modelB && <span className="block">{num(m.tokensPerSecondB, 1)} t/mp</span>}
                      </td>

                      <td className="px-3 py-2 font-mono text-xs text-muted">
                        <span className="block">{num(m.completionTokensA)}</span>
                        {m.modelB && <span className="block">{num(m.completionTokensB)}</span>}
                      </td>

                      <td className="px-3 py-2">
                        <span className="flex flex-wrap gap-1">
                          {m.skipped.length > 0 && (
                            <span
                              title={`Kihagyva: ${m.skipped.join(', ')}`}
                              className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[0.72rem] text-amber-300"
                            >
                              <ListX className="h-3 w-3" />
                              {m.testCount}/{m.suiteSize}
                            </span>
                          )}
                          {!m.controlled && (
                            <span
                              title="A két slot eltérő paraméterekkel futott"
                              className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[0.72rem] text-amber-300"
                            >
                              <Link2Off className="h-3 w-3" />
                              eltérő
                            </span>
                          )}
                          {!m.deterministic && (
                            <span
                              title="temperature > 0 — a mintavétel is hozzáad a szóráshoz"
                              className="rounded bg-slate-800 px-1.5 py-0.5 text-[0.72rem] text-muted"
                            >
                              mintavételes
                            </span>
                          )}
                          {staleSuite && (
                            <span
                              title={`Más feladatkészlet (${m.suiteFingerprint}), mint ugyanezek a tesztek most (${current})`}
                              className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[0.72rem] text-muted"
                            >
                              {m.suiteFingerprint}
                            </span>
                          )}
                          {(m.failuresA > 0 || m.failuresB > 0) && (
                            <span
                              title="Sikertelen kérések a futásban"
                              className="rounded bg-red-500/15 px-1.5 py-0.5 text-[0.72rem] text-red-300"
                            >
                              {m.failuresA + m.failuresB} hiba
                            </span>
                          )}
                        </span>
                      </td>

                      <td className="px-3 py-2">
                        <span className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => onOpen(m.id)}
                            title="A teljes riport visszaállítása"
                            aria-label={`Futás megnyitása: ${m.modelA}${m.modelB ? ` vs ${m.modelB}` : ''}`}
                            className="rounded-md border border-slate-800 p-1.5 text-muted transition hover:border-slate-700 hover:text-slate-200"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDelete(m.id)}
                            title="Futás törlése"
                            aria-label={`Futás törlése: ${m.modelA}${m.modelB ? ` vs ${m.modelB}` : ''}`}
                            className="rounded-md border border-slate-800 p-1.5 text-muted transition hover:border-red-500/40 hover:text-red-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <p className="mt-4 text-xs leading-snug text-muted">
          A történet a böngésző IndexedDB tárában él, és <span className="font-medium">originhez
          kötött</span>: a Dockerben futó felület (<span className="font-mono">:8080</span>) és a
          fejlesztői szerver (<span className="font-mono">:5173</span>) külön történetet lát. A
          „Történet mentése” gombbal a teljes tartalom egyetlen JSON-ba írható, és a másik oldalon
          betölthető.
        </p>
      </section>

      {pair.length === 2 && (
        <RunComparison a={pair[0]} b={pair[1]} onClear={() => setSelected([])} loadPayload={loadPayload} />
      )}

      <Suspense fallback={<p className="text-xs text-muted">Trenddiagram betöltése…</p>}>
        <ModelTrend metas={metas} />
      </Suspense>

      <ItemAnalysisPanel metas={metas} loadPayload={loadPayload} />
    </div>
  );
}
