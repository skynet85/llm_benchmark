import { useMemo } from 'react';

interface Segment {
  type: 'text' | 'code';
  lang?: string;
  body: string;
}

/**
 * Splits a raw completion into plain-text and fenced-code segments.
 * Deliberately not a full markdown parser — we want the model's output shown
 * as-is, with code merely made legible.
 */
export function parseSegments(raw: string): Segment[] {
  const segments: Segment[] = [];
  const fence = /```([a-zA-Z0-9_+-]*)\n?([\s\S]*?)```/g;
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = fence.exec(raw)) !== null) {
    if (match.index > cursor) {
      segments.push({ type: 'text', body: raw.slice(cursor, match.index) });
    }
    segments.push({ type: 'code', lang: match[1] || 'text', body: match[2] });
    cursor = match.index + match[0].length;
  }
  if (cursor < raw.length) segments.push({ type: 'text', body: raw.slice(cursor) });

  return segments.filter((s) => s.body.trim().length > 0);
}

export default function ResponseRenderer({ content }: { content: string }) {
  const segments = useMemo(() => parseSegments(content), [content]);

  if (segments.length === 0) {
    return <p className="text-sm italic text-muted">(üres válasz)</p>;
  }

  return (
    <div className="space-y-3">
      {segments.map((seg, i) =>
        seg.type === 'code' ? (
          <div key={i} className="overflow-hidden rounded-lg border border-slate-800 bg-slate-950">
            <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/60 px-3 py-1.5">
              <span className="font-mono text-[0.72rem] uppercase tracking-wider text-muted">
                {seg.lang}
              </span>
            </div>
            <pre className="scroll-slim overflow-x-auto p-3" tabIndex={0} aria-label={`${seg.lang} kód`}>
              <code className="font-mono text-xs leading-relaxed text-slate-300">{seg.body}</code>
            </pre>
          </div>
        ) : (
          <p
            key={i}
            className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-slate-300"
          >
            {seg.body.trim()}
          </p>
        ),
      )}
    </div>
  );
}
