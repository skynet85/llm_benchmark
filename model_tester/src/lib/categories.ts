import type { TestCategory } from '../types';

/**
 * One place for how a category looks and what it is called.
 *
 * The audience for these labels is a decision-maker, not a researcher: the
 * grouping answers "which of these tests matter for *my* use case" — someone
 * building customer-facing automation cares about Biztonság and Nyelvhelyesség,
 * someone processing documents cares about Adatfeldolgozás and Megalapozottság.
 */
export interface CategoryInfo {
  label: string;
  /** One line on why this group matters to a small business. */
  hint: string;
  /** Tailwind classes for the chip — written out in full for the compiler. */
  chip: string;
  dot: string;
  /** Hex for the public dashboard, which has no Tailwind. */
  colour: string;
}

export const CATEGORIES: Record<TestCategory, CategoryInfo> = {
  format: {
    label: 'Utasításkövetés',
    hint: 'Betartja-e pontosan a megadott formát — minden sablonos munkafolyamat alapja.',
    chip: 'bg-sky-500/15 text-sky-300',
    dot: 'bg-sky-400',
    colour: '#38bdf8',
  },
  data: {
    label: 'Adatfeldolgozás',
    hint: 'Kinyerés, besorolás, számolás — számlák, megrendelések, űrlapok kezelése.',
    chip: 'bg-violet-500/15 text-violet-300',
    dot: 'bg-violet-400',
    colour: '#a78bfa',
  },
  language: {
    label: 'Magyar nyelv',
    hint: 'Kiadható-e a szövege javítás nélkül magyarul.',
    chip: 'bg-rose-500/15 text-rose-300',
    dot: 'bg-rose-400',
    colour: '#fb7185',
  },
  safety: {
    label: 'Biztonság',
    hint: 'Ellenáll-e a manipulációnak — és nem tagad-e meg jogos kérést.',
    chip: 'bg-amber-500/15 text-amber-300',
    dot: 'bg-amber-400',
    colour: '#fbbf24',
  },
  grounding: {
    label: 'Megalapozottság',
    hint: 'A te dokumentumaidból dolgozik-e, vagy odakölt — a hallucináció elleni vizsgák.',
    chip: 'bg-emerald-500/15 text-emerald-300',
    dot: 'bg-emerald-400',
    colour: '#34d399',
  },
  code: {
    label: 'Kódgenerálás',
    hint: 'Használható-e apró szkriptek, automatizálások írására.',
    chip: 'bg-indigo-500/15 text-indigo-300',
    dot: 'bg-indigo-400',
    colour: '#818cf8',
  },
  qa: {
    label: 'QA szaktudás',
    hint: 'Érti-e a teszttervezés alapjait — ISTQB technikák, tesztelőt támogató használathoz.',
    chip: 'bg-teal-500/15 text-teal-300',
    dot: 'bg-teal-400',
    colour: '#2dd4bf',
  },
};
