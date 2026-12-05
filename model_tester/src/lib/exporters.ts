import type { toBlob } from 'html-to-image';

/**
 * The rasteriser, loaded on first use. html-to-image is only needed when
 * someone exports a picture — it has no business in the first page load.
 */
async function loadRasteriser(): Promise<typeof toBlob> {
  return (await import('html-to-image')).toBlob;
}
import { createZip, type ZipEntry } from './zip';

/**
 * Saving a run: PNG (looks exactly like the screen), standalone HTML (same
 * styling, but searchable and printable) and JSON (the raw numbers).
 *
 * The tricky part is not the rasteriser — it is preparing the DOM. On screen
 * the response panes are scroll boxes with a max height, so a naive screenshot
 * captures the first 26rem of each answer and quietly loses the rest. Every
 * exporter here un-clips those first and restores them afterwards.
 */

/* ------------------------------------------------------------ preparation - */

interface Restore {
  (): void;
}

/** Elements we always lift, even if the computed style is unavailable. */
const CLIP_SELECTOR = '.scroll-slim, [data-export-unclip]';

/**
 * Does this element hide part of its content behind a scrollbar?
 *
 * Detecting this by class name was a mistake: the scoreboard scrolls via
 * `overflow-x-auto` and had no marker class, so it kept its scrollbar — and its
 * last column and total row — in every exported image. Computed style is the
 * only reliable test.
 *
 * `overflow: hidden` is treated as clipping *only* when content actually
 * overflows. Cards use it purely to round their corners, and lifting those
 * would change the design for no reason.
 */
function isClipping(el: HTMLElement): boolean {
  if (el.matches(CLIP_SELECTOR)) return true;

  let style: CSSStyleDeclaration;
  try {
    style = getComputedStyle(el);
  } catch {
    return false;
  }

  const values = [style.overflow, style.overflowX, style.overflowY];
  if (values.some((v) => v === 'auto' || v === 'scroll')) return true;

  if (values.some((v) => v === 'hidden' || v === 'clip')) {
    return el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
  }

  return false;
}

/**
 * Removes height limits and scrolling so the full content is laid out, and
 * returns a function that puts every touched style back exactly as it was.
 */
export function unclipForExport(root: HTMLElement): Restore {
  const touched: Array<{ el: HTMLElement; cssText: string }> = [];

  const lift = (el: HTMLElement) => {
    touched.push({ el, cssText: el.style.cssText });
    el.style.maxHeight = 'none';
    el.style.maxWidth = 'none';
    el.style.height = 'auto';
    // All three longhands explicitly: an inline `overflow-x` declared after the
    // shorthand would otherwise survive and keep the scrollbar.
    el.style.overflow = 'visible';
    el.style.overflowX = 'visible';
    el.style.overflowY = 'visible';
  };

  for (const el of Array.from(root.querySelectorAll<HTMLElement>('*'))) {
    if (isClipping(el)) lift(el);
  }
  // The container itself may be the scrolling one.
  if (isClipping(root)) lift(root);

  return () => {
    for (const { el, cssText } of touched) el.style.cssText = cssText;
  };
}

/** Lets React flush the force-expanded tree and the browser re-layout. */
export function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

const BACKGROUND = '#020617'; // slate-950, matching the page

/** Breathing room added around a captured section, in CSS pixels. */
const CAPTURE_PADDING = 20;

/**
 * The true size of everything inside a node — including children that stick
 * out of it.
 *
 * `scrollWidth` is not enough: once the scroll panes are un-clipped, a wide
 * table can overflow its parent with `overflow: visible`, and an overflowing
 * child does not always grow the parent's scroll size. Measuring the actual
 * bounding boxes is the only reliable way, and getting this wrong is exactly
 * how the right-hand column ends up sliced off the image.
 */
export function measureContent(node: HTMLElement): { width: number; height: number } {
  const base = node.getBoundingClientRect();
  let right = base.right;
  let bottom = base.bottom;

  for (const el of Array.from(node.querySelectorAll<HTMLElement>('*'))) {
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) continue;
    if (rect.right > right) right = rect.right;
    if (rect.bottom > bottom) bottom = rect.bottom;
  }

  return {
    width: Math.ceil(Math.max(node.scrollWidth, right - base.left)),
    height: Math.ceil(Math.max(node.scrollHeight, bottom - base.top)),
  };
}

/**
 * Pins the node to an explicit size with padding, so the rasteriser measures
 * exactly what we intend to capture. Returns a restore function.
 */
function frameForCapture(
  node: HTMLElement,
  width: number,
  padding = CAPTURE_PADDING,
): Restore {
  const previous = node.style.cssText;
  node.style.width = `${width}px`;
  node.style.boxSizing = 'content-box';
  node.style.padding = `${padding}px`;
  node.style.backgroundColor = BACKGROUND;
  return () => {
    node.style.cssText = previous;
  };
}

/* --------------------------------------------------------------- download - */

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoking immediately can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function slug(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'model'
  );
}

export function timestamp(date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}` +
    `-${p(date.getHours())}${p(date.getMinutes())}`
  );
}

export function buildFilename(modelA: string, modelB: string, ext: string): string {
  return `lmstudio-benchmark_${slug(modelA)}_vs_${slug(modelB)}_${timestamp()}.${ext}`;
}

/* -------------------------------------------------------------------- PNG - */

/**
 * Browsers refuse to allocate canvases beyond roughly 2^25 pixels of area, and
 * a full report with every answer expanded is genuinely tall. Rather than
 * failing at the last moment we scale the pixel ratio down to fit.
 */
export function pickPixelRatio(width: number, height: number, desired = 2): number {
  const MAX_DIMENSION = 32_000;
  const MAX_AREA = 32_000_000;

  let ratio = desired;
  while (ratio > 0.5) {
    const w = width * ratio;
    const h = height * ratio;
    if (w <= MAX_DIMENSION && h <= MAX_DIMENSION && w * h <= MAX_AREA) return ratio;
    ratio -= 0.25;
  }
  return 0.5;
}

export interface PngResult {
  filename: string;
  bytes: number;
  width: number;
  height: number;
  pixelRatio: number;
}

export async function exportPng(
  node: HTMLElement,
  filename: string,
  options: {
    rasterise?: typeof toBlob;
    /**
     * Breathing room around the capture. Zero for elements that are already
     * designed as a finished graphic — the summary card draws its own border,
     * and an extra 20px of slate around it would only show up as a seam once
     * the image sits on a white page.
     */
    padding?: number;
    /** Upper bound on the scale factor; still clamped to what a canvas allows. */
    pixelRatio?: number;
  } = {},
): Promise<PngResult> {
  const rasterise = options.rasterise ?? (await loadRasteriser());
  const pad = options.padding ?? CAPTURE_PADDING;
  const restore = unclipForExport(node);
  let unframe: Restore = () => {};

  try {
    await nextFrame();

    const content = measureContent(node);
    unframe = frameForCapture(node, content.width, pad);
    await nextFrame();

    // The framed element is padded on both sides, and the canvas has to be
    // told about that or the padding eats into the picture.
    const width = content.width + pad * 2;
    const height = content.height + pad * 2;

    // Past this point no pixel ratio saves us: the canvas simply cannot be
    // allocated. Say so plainly and point at the format that does work.
    if (height > 32_000) {
      throw new Error(
        `a riport ${height} képpont magas, ez több mint amit a böngésző vászna elbír. ` +
          'Használd helyette a „HTML — önálló” formátumot, vagy csak az összesítőt.',
      );
    }

    const pixelRatio = pickPixelRatio(width, height, options.pixelRatio ?? 2);

    const blob = await rasterise(node, {
      pixelRatio,
      backgroundColor: BACKGROUND,
      width,
      height,
      cacheBust: true,
      style: { margin: '0', transform: 'none' },
    });

    if (!blob) throw new Error('A böngésző üres képet adott vissza.');
    triggerDownload(blob, filename);
    return { filename, bytes: blob.size, width, height, pixelRatio };
  } finally {
    unframe();
    restore();
  }
}

/* ------------------------------------------------- one image per section - */

export interface ExportSection {
  node: HTMLElement;
  /** Filename-safe name, without the numeric prefix or extension. */
  name: string;
}

/**
 * Finds the parts of the report that should become separate images.
 * Marked in the markup with `data-export-section="<name>"`, in DOM order.
 */
export function collectSections(root: HTMLElement): ExportSection[] {
  return Array.from(root.querySelectorAll<HTMLElement>('[data-export-section]')).map((node) => ({
    node,
    name: slug(node.dataset.exportSection || 'section'),
  }));
}

export interface SectionResult {
  filename: string;
  bytes: number;
  width: number;
  height: number;
}

export interface PngSetResult {
  files: SectionResult[];
  /** Set when the images were bundled instead of downloaded individually. */
  archive?: { filename: string; bytes: number };
  failures: Array<{ name: string; error: string }>;
}

async function rasteriseSection(
  section: ExportSection,
  rasterise: typeof toBlob,
): Promise<{ blob: Blob; width: number; height: number }> {
  const restore = unclipForExport(section.node);
  let unframe: Restore = () => {};

  try {
    await nextFrame();

    const content = measureContent(section.node);
    unframe = frameForCapture(section.node, content.width);
    await nextFrame();

    const width = content.width + CAPTURE_PADDING * 2;
    const height = content.height + CAPTURE_PADDING * 2;

    if (height > 32_000) {
      throw new Error(`a szakasz ${height} képpont magas, ez túllépi a böngésző vászonméret-korlátját`);
    }

    const blob = await rasterise(section.node, {
      pixelRatio: pickPixelRatio(width, height),
      backgroundColor: BACKGROUND,
      width,
      height,
      cacheBust: true,
      style: { margin: '0', transform: 'none' },
    });
    if (!blob) throw new Error('a böngésző üres képet adott vissza');
    return { blob, width, height };
  } finally {
    unframe();
    restore();
  }
}

/**
 * Renders each marked section to its own PNG.
 *
 * Splitting is not only about readability: a single image of a full run can
 * exceed the maximum canvas a browser will allocate, and then you get nothing.
 * Per-section images always fit.
 *
 * Delivered as one ZIP by default — browsers throttle or block a burst of
 * downloads, and nine separate "allow multiple downloads?" prompts is not a
 * good experience.
 */
export async function exportPngSet(
  sections: ExportSection[],
  baseName: string,
  options: { rasterise?: typeof toBlob; asZip?: boolean; onProgress?: (done: number, total: number) => void } = {},
): Promise<PngSetResult> {
  const rasterise = options.rasterise ?? (await loadRasteriser());
  const asZip = options.asZip ?? true;

  const files: SectionResult[] = [];
  const failures: PngSetResult['failures'] = [];
  const entries: ZipEntry[] = [];
  const blobs: Array<{ filename: string; blob: Blob }> = [];

  for (const [index, section] of sections.entries()) {
    options.onProgress?.(index, sections.length);
    const filename = `${String(index + 1).padStart(2, '0')}-${section.name}.png`;

    try {
      const { blob, width, height } = await rasteriseSection(section, rasterise);
      files.push({ filename, bytes: blob.size, width, height });
      if (asZip) {
        entries.push({ name: filename, data: new Uint8Array(await blob.arrayBuffer()) });
      } else {
        blobs.push({ filename, blob });
      }
    } catch (err) {
      // One unrenderable section should not cost you the other eight.
      failures.push({ name: filename, error: err instanceof Error ? err.message : String(err) });
    }
  }
  options.onProgress?.(sections.length, sections.length);

  if (asZip) {
    if (entries.length === 0) return { files, failures };
    const zipBytes = createZip(entries);
    const blob = new Blob([zipBytes as unknown as BlobPart], { type: 'application/zip' });
    const filename = `${baseName}.zip`;
    triggerDownload(blob, filename);
    return { files, failures, archive: { filename, bytes: blob.size } };
  }

  for (const { filename, blob } of blobs) {
    triggerDownload(blob, filename);
    // Browsers drop downloads fired too close together.
    await new Promise((resolve) => setTimeout(resolve, 350));
  }
  return { files, failures };
}

/* ------------------------------------------------------------------- HTML - */

/** Collects the app's own stylesheets so the snapshot looks identical offline. */
export function collectCss(doc: Document = document): string {
  const chunks: string[] = [];
  for (const sheet of Array.from(doc.styleSheets)) {
    try {
      const rules = (sheet as CSSStyleSheet).cssRules;
      if (!rules) continue;
      for (const rule of Array.from(rules)) chunks.push(rule.cssText);
    } catch {
      // Cross-origin stylesheet — unreadable by design. We only ship our own,
      // so in practice this never costs us anything.
    }
  }
  return chunks.join('\n');
}

/**
 * A single .html file containing the whole report: same CSS, every section
 * expanded, text still selectable and searchable, and printable to PDF.
 */
export function buildStandaloneHtml(node: HTMLElement, title: string, doc = document): string {
  const clone = node.cloneNode(true) as HTMLElement;

  // Buttons would be dead in a static file; keep their labels, drop the affordance.
  clone.querySelectorAll('button').forEach((btn) => {
    btn.setAttribute('disabled', 'true');
    btn.style.cursor = 'default';
  });
  clone.querySelectorAll('[data-export-hide]').forEach((el) => el.remove());
  // unclipForExport already wrote inline styles onto the live nodes before the
  // clone was taken, so the markup carries them. This is only a safety net for
  // anything that re-declares scrolling through a class.
  clone.querySelectorAll<HTMLElement>(CLIP_SELECTOR).forEach((el) => {
    el.style.maxHeight = 'none';
    el.style.overflow = 'visible';
  });

  return `<!doctype html>
<html lang="hu">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
${collectCss(doc)}
body { background:${BACKGROUND}; margin:0; padding:24px; }
/* A saved report is a document, not an app: nothing in it should scroll. */
.scroll-slim, [data-export-unclip], .overflow-x-auto, .overflow-y-auto, .overflow-auto {
  max-height: none !important;
  overflow: visible !important;
}
@media print { body { padding:0; } .no-print { display:none; } }
</style>
</head>
<body class="bg-slate-950 text-slate-200">
${clone.outerHTML}
</body>
</html>`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function exportHtml(
  node: HTMLElement,
  filename: string,
  title: string,
): Promise<{ filename: string; bytes: number }> {
  const restore = unclipForExport(node);
  try {
    await nextFrame();
    const html = buildStandaloneHtml(node, title);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    triggerDownload(blob, filename);
    return { filename, bytes: blob.size };
  } finally {
    restore();
  }
}

/* ------------------------------------------------------------------- JSON - */

export function exportJson(payload: unknown, filename: string): { filename: string; bytes: number } {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  triggerDownload(blob, filename);
  return { filename, bytes: blob.size };
}

/** Any text file — used for the generated static dashboard's index.html. */
export function exportText(
  content: string,
  filename: string,
  mime = 'text/plain;charset=utf-8',
): { filename: string; bytes: number } {
  const blob = new Blob([content], { type: mime });
  triggerDownload(blob, filename);
  return { filename, bytes: blob.size };
}

/** Browsers drop downloads fired too close together. */
export function pause(ms = 400): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
