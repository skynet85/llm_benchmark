import { createContext, useContext } from 'react';

/**
 * How much to unfold while an export is running.
 *
 * - `none`     — normal interactive rendering.
 * - `image`    — expand answers and reasoning, but keep the 3000-token haystack
 *                prompt truncated. A PNG with every prompt in full would be
 *                tens of thousands of pixels tall and hit the browser's canvas
 *                limit; the full prompt is in the HTML and JSON exports anyway.
 * - `document` — expand absolutely everything. Used for the HTML snapshot,
 *                which has no height limit.
 */
export type ExportMode = 'none' | 'image' | 'document';

export const ExportExpandContext = createContext<ExportMode>('none');

export function useExportMode(): ExportMode {
  return useContext(ExportExpandContext);
}

/** True whenever collapsible sections should render open. */
export function useExportExpanded(): boolean {
  return useContext(ExportExpandContext) !== 'none';
}
