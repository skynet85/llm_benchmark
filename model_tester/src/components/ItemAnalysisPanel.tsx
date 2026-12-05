import { useState } from 'react';
import { Loader2, Microscope } from 'lucide-react';
import { CATEGORIES } from '../lib/categories';
import type { RunMeta, RunPayload } from '../lib/history';
import { itemAnalysis, MIN_OBSERVATIONS_FOR_FLAG, type ItemAnalysis, type ItemStat } from '../lib/itemAnalysis';

/**
 * Item analysis over the stored history — which criteria discriminate, which
 * measure nothing, and which nobody passes (hard, or a wrong key).
 *
 * Loads payloads on demand: they hold every answer and chain of thought, and
 * listing the history must not deserialise megabytes nobody asked for.
 */
interface Props {
  metas: RunMeta[];
  loadPayload: (id: string) => Promise<RunPayload | undefined>;
}

type View = 'suspect' | 'ceiling' | 'split' | 'all';

const VIEWS: Array<{ key: View; label: string; hint: string }> = [
  { key: 'suspect', label: 'Senki sem teljesíti', hint: 'Nehéz — vagy rossz a kulcs. Ezeket érdemes átnézni.' },
  { key: 'ceiling', label: 'Mindenki teljesíti', hint: 'Nem választ szét: ingyenpont, ami hígítja a többit.' },
  { key: 'split', label: 'Szétválasztó', hint: 'Ahol a két modell eltért — ezeken múlnak az összevetések.' },
  { key: 'all', label: 'Mind', hint: 'Minden szempont' },
];

function pick(items: ItemStat[], view: View): ItemStat[] {
  const sorted = [...items].sort((a, b) => b.splitRuns - a.splitRuns || a.rate - b.rate);
  if (view === 'suspect') return sorted.filter((i) => i.flag === 'padló');
  if (view === 'ceiling') return sorted.filter((i) => i.flag === 'plafon');
  if (view === 'split') return sorted.filter((i) => i.splitRuns > 0);
  return sorted;
}

export default function ItemAnalysisPanel({ metas, loadPayload }: Props) {
  const [result, setResult] = useState<ItemAnalysis | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>('suspect');

  const analyse = async () => {
    setBusy(true);
    setError(null);
    try {
      const payloads = (await Promise.all(metas.map((m) => loadPayload(m.id)))).filter(
        (p): p is RunPayload => Boolean(p),
      );
      const analysis = itemAnalysis(payloads);
      setResult(analysis);
      // Open on the most telling group that is not empty: the view used to
      // open on „Senki sem teljesíti (0)” — an empty list as the first answer.
      const first = (['suspect', 'split', 'ceiling'] as const).find(
        (v) => pick(analysis.items, v).length > 0,
      );
      setView(first ?? 'all');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const rows = result ? pick(result.items, view) : [];
  const count = (v: View) => (result ? pick(result.items, v).length : 0);

  return (
    <section className="rounded-2xl border border-slate-800/80 bg-slate-900/40 p-5" aria-labelledby="item-analysis-title">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="item-analysis-title" className="text-sm font-semibold text-slate-200">
          Tételelemzés
        </h2>
        <button
          type="button"
          onClick={() => void analyse()}
          disabled={busy || metas.length === 0}
          className="flex items-center gap-1.5 rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 transition hover:border-slate-600 disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" /> : <Microscope className="h-3.5 w-3.5" />}
          {result ? 'Újraszámolás' : `Elemzés ${metas.length} futásból`}
        </button>
      </div>
      <p className="mt-1 text-xs leading-snug text-muted">
        Szempontonként: milyen arányban teljesült az összes tárolt futásban, és hányszor választotta szét a
        két modellt. Egy régi futás csak azoknál a teszteknél számít, amelyeknek a promptja azóta nem
        változott; a válaszokat a mai validátorok pontozzák. Jelzés csak legalább {MIN_OBSERVATIONS_FOR_FLAG}{' '}
        megfigyelésnél.
      </p>
      {error && <p className="mt-2 text-xs text-rose-300">{error}</p>}

      {result && (
        <>
          <p className="mt-3 text-xs text-muted" data-testid="item-summary">
            {result.usedRuns} futás · {result.items.length} szempont
            {result.staleTests > 0 && ` · ${result.staleTests} régi tesztfuttatás kimaradt (azóta változott a prompt)`}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {VIEWS.map((v) => (
              <button
                key={v.key}
                type="button"
                title={v.hint}
                onClick={() => setView(v.key)}
                className={`rounded-md border px-2 py-1 text-xs transition ${
                  view === v.key ? 'border-indigo-500/60 bg-indigo-500/10 text-indigo-200' : 'border-slate-800 text-muted hover:border-slate-700'
                }`}
              >
                {v.label} ({count(v.key)})
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[0.72rem] text-muted">{VIEWS.find((v) => v.key === view)?.hint}</p>
          {rows.length === 0 ? (
            <p className="mt-3 text-xs text-muted">Nincs ilyen szempont.</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-muted">
                  <tr>
                    <th className="py-1 pr-3 font-medium">Teszt</th>
                    <th className="py-1 pr-3 font-medium">Szempont</th>
                    <th className="py-1 pr-3 text-right font-medium">Teljesült</th>
                    <th className="py-1 pr-3 text-right font-medium">Szétválasztott</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((i) => (
                    <tr key={`${i.testKey}/${i.criterion}`} className="border-t border-slate-800/70" data-item-flag={i.flag ?? ''}>
                      <td className="py-1.5 pr-3">
                        <span className={`mr-1.5 rounded px-1 py-px text-[0.68rem] ${CATEGORIES[i.category].chip}`}>
                          {i.testId}.
                        </span>
                        <span className="text-slate-300">{i.testTitle}</span>
                      </td>
                      <td className="py-1.5 pr-3 text-muted">{i.criterion}</td>
                      <td className="py-1.5 pr-3 text-right font-mono text-slate-300">
                        {i.passed}/{i.observations} · {Math.round(i.rate * 100)}%
                      </td>
                      <td className="py-1.5 pr-3 text-right font-mono text-muted">
                        {i.pairedRuns ? `${i.splitRuns}/${i.pairedRuns}` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
