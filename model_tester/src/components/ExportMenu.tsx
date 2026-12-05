import { useEffect, useRef, useState } from 'react';
import {
  Braces,
  Check,
  ChevronDown,
  Download,
  FileArchive,
  FileCheck2,
  FileCode2,
  Globe,
  History,
  Image,
  Images,
  LayoutPanelTop,
  Loader2,
} from 'lucide-react';
import { withArticle } from '../lib/hungarian';

export type ExportKind =
  | 'png-card'
  | 'png-summary'
  | 'png-set-zip'
  | 'png-set-files'
  | 'html'
  | 'json'
  | 'junit';

interface Props {
  /** Exports of the run on screen. Absent when no run is on screen. */
  onExport?: (kind: ExportKind) => Promise<void> | void;
  /** The publishable dashboard of every stored run. */
  onDashboard?: () => Promise<void> | void;
  /** The whole stored history as one JSON. */
  onHistory?: () => Promise<void> | void;
  /** How many stored runs the dashboard would carry. */
  storedRuns?: number;
  disabled?: boolean;
  /** Progress while a set of images is being rendered. */
  progress?: { done: number; total: number } | null;
}

type MenuKind = ExportKind | 'dashboard' | 'history';

const ITEMS: Array<{
  kind: ExportKind;
  label: string;
  hint: string;
  icon: typeof Image;
}> = [
  {
    kind: 'png-card',
    label: 'PNG — összegző kártya',
    hint: '1200×~860, cikkbe illeszthető méretben. 2400px széles fájl.',
    icon: LayoutPanelTop,
  },
  {
    kind: 'png-summary',
    label: 'PNG — teljes összesítő',
    hint: 'Grafikonok, pontozótábla, gépadat, beállítások.',
    icon: Image,
  },
  {
    kind: 'png-set-zip',
    label: 'PNG csomag — ZIP',
    hint: 'Összesítő + tesztenként egy kép, egyetlen archívumban.',
    icon: FileArchive,
  },
  {
    kind: 'png-set-files',
    label: 'PNG csomag — külön fájlok',
    hint: 'Ugyanazok a képek, egyesével letöltve. A böngésző rákérdezhet.',
    icon: Images,
  },
  {
    kind: 'html',
    label: 'HTML — önálló',
    hint: 'Ugyanaz a kinézet, de kereshető és PDF-be nyomtatható.',
    icon: FileCode2,
  },
  {
    kind: 'json',
    label: 'JSON — nyers adat',
    hint: 'Minden futás, minden metrika. Későbbi összevetéshez.',
    icon: Braces,
  },
  {
    kind: 'junit',
    label: 'JUnit XML — CI-hoz',
    hint: 'Szempontonként egy teszteset, a minőségkapukkal. Jenkins, Azure DevOps, GitLab olvassa.',
    icon: FileCheck2,
  },
];

/**
 * One place to share from — the run on screen as images, HTML, JSON or JUnit,
 * and the stored history as a publishable dashboard. The two used to live on
 * different tabs, and the dashboard was found by those who already knew where
 * it was.
 */
export default function ExportMenu({
  onExport,
  onDashboard,
  onHistory,
  storedRuns = 0,
  disabled,
  progress,
}: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<MenuKind | null>(null);
  const [done, setDone] = useState<MenuKind | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey);
    // Keyboard users land on the first item, not back at the top of the page.
    menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const run = async (kind: MenuKind) => {
    setBusy(kind);
    setOpen(false);
    try {
      if (kind === 'dashboard') await onDashboard?.();
      else if (kind === 'history') await onHistory?.();
      else await onExport?.(kind);
      setDone(kind);
      setTimeout(() => setDone(null), 2500);
    } finally {
      setBusy(null);
    }
  };

  /** Up/down arrows move between items, as in any menu. */
  const onMenuKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
    items[next]?.focus();
  };

  const extras: Array<{ kind: MenuKind; label: string; hint: string; icon: typeof Image }> = [
    ...(onDashboard
      ? [
          {
            kind: 'dashboard' as const,
            label: 'Publikus dashboard',
            hint:
              storedRuns > 0
                ? `index.html + runs.json ${withArticle(storedRuns)} tárolt futásból — feltölthető bárhová.`
                : 'Előbb kell legalább egy befejezett, tárolt futás.',
            icon: Globe,
          },
        ]
      : []),
    ...(onHistory
      ? [
          {
            kind: 'history' as const,
            label: 'Teljes történet — JSON',
            hint: 'Minden tárolt futás egy fájlban, másik gépre vagy böngészőbe átvihető.',
            icon: History,
          },
        ]
      : []),
  ];

  const item = (it: { kind: MenuKind; label: string; hint: string; icon: typeof Image }, off = false) => (
    <button
      key={it.kind}
      type="button"
      role="menuitem"
      disabled={off}
      onClick={() => run(it.kind)}
      className="flex w-full items-start gap-3 border-b border-slate-800/60 px-3 py-2.5 text-left transition last:border-0 hover:bg-slate-800/60 focus:bg-slate-800/60 disabled:opacity-40"
    >
      <it.icon className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden />
      <span>
        <span className="block text-xs font-medium text-slate-200">{it.label}</span>
        <span className="block text-xs leading-snug text-muted">{it.hint}</span>
      </span>
    </button>
  );

  return (
    <div className="relative" ref={ref} data-export-hide>
      <button
        ref={buttonRef}
        type="button"
        disabled={disabled || busy !== null}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-lg border border-slate-800 px-3 py-2 text-sm text-slate-300 transition hover:border-slate-700 hover:text-slate-100 disabled:opacity-50"
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : done ? (
          <Check className="h-4 w-4 text-emerald-400" />
        ) : (
          <Download className="h-4 w-4" aria-hidden />
        )}
        {busy
          ? progress && progress.total > 0
            ? `Renderelés ${progress.done}/${progress.total}…`
            : 'Exportálás…'
          : done
            ? 'Mentve'
            : 'Megosztás'}
        <ChevronDown className="h-3 w-3" aria-hidden />
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Megosztás és exportálás"
          onKeyDown={onMenuKey}
          className="absolute right-0 z-20 mt-2 max-h-[80vh] w-80 overflow-y-auto rounded-xl border border-slate-800 bg-slate-900 shadow-2xl shadow-black/50"
        >
          {onExport && (
            <>
              <p className="border-b border-slate-800/60 px-3 pb-1.5 pt-2.5 text-[0.68rem] font-semibold uppercase tracking-wider text-muted">
                Ez a futás
              </p>
              {ITEMS.map((it) => item(it))}
            </>
          )}
          {extras.length > 0 && (
            <>
              <p className="border-b border-slate-800/60 px-3 pb-1.5 pt-2.5 text-[0.68rem] font-semibold uppercase tracking-wider text-muted">
                Az összes tárolt futás
              </p>
              {extras.map((it) => item(it, it.kind === 'dashboard' && storedRuns === 0))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
