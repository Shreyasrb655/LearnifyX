/**
 * Small, safe markdown renderer for lesson content and Steve replies.
 * Builds React elements only (no innerHTML), so any HTML in the text is shown as text.
 * Supports: paragraphs, line breaks, "-"/"*" bullet lists, "1." numbered lists, ### headings,
 * **bold**, *italic* / _italic_, `inline code`, $inline math$, and backslash escapes (e.g. A\* -> A*).
 */

// The math group catches Steve's occasional LaTeX ($P(H | E)$) and shows it as plain inline math.
const INLINE = /(\\[\\`*_{}[\]()#+\-.!>$])|(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*\s][^*]*\*)|(_[^_\s][^_]*_)|(\$[^$\n]+\$)/g;

function renderInline(text, keyPrefix = '') {
  const out = [];
  let last = 0;
  let i = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const [tok, escape, code, bold, star, under, math] = m;
    const key = `${keyPrefix}${i++}`;
    if (escape) out.push(tok.slice(1));
    else if (code) out.push(<code key={key} className="px-1.5 py-0.5 rounded bg-app-bg border border-card-border font-mono text-[0.9em]">{tok.slice(1, -1)}</code>);
    else if (bold) out.push(<strong key={key} className="font-semibold text-text-main">{renderInline(tok.slice(2, -2), `${key}-`)}</strong>);
    else if (star || under) out.push(<em key={key}>{renderInline(tok.slice(1, -1), `${key}-`)}</em>);
    else if (math) out.push(<span key={key} className="font-mono text-[0.95em] text-accent-ink">{tok.slice(1, -1).replace(/\\(cdot|times)/g, (_, op) => (op === 'cdot' ? '·' : '×'))}</span>);
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function withBreaks(text, keyPrefix) {
  return text.split('\n').flatMap((line, i) => (i ? [<br key={`${keyPrefix}br${i}`} />, ...renderInline(line, `${keyPrefix}${i}-`)] : renderInline(line, `${keyPrefix}${i}-`)));
}

const BULLET = /^\s*[-*•]\s+/;
const NUMBERED = /^\s*\d+[.)]\s+/;

export default function Markdown({ children, className = '' }) {
  const text = String(children ?? '').replace(/\r\n/g, '\n').trim();
  if (!text) return null;

  // Group consecutive lines into blocks: list runs, headings, and paragraphs.
  const blocks = [];
  for (const line of text.split('\n')) {
    const type = BULLET.test(line) ? 'ul' : NUMBERED.test(line) ? 'ol' : /^#{1,4}\s+/.test(line) ? 'h' : line.trim() ? 'p' : 'blank';
    const prev = blocks[blocks.length - 1];
    if (type === 'blank') blocks.push({ type: 'blank' });
    else if (prev && prev.type === type && type !== 'h') prev.lines.push(line);
    else blocks.push({ type, lines: [line] });
  }

  return (
    <div className={`space-y-3 leading-relaxed ${className}`}>
      {blocks.map((b, bi) => {
        const key = `b${bi}`;
        if (b.type === 'blank') return null;
        if (b.type === 'h') return <p key={key} className="font-semibold text-text-main">{renderInline(b.lines[0].replace(/^#{1,4}\s+/, ''), key)}</p>;
        if (b.type === 'ul' || b.type === 'ol') {
          const List = b.type;
          return (
            <List key={key} className={`pl-5 space-y-1 ${b.type === 'ul' ? 'list-disc' : 'list-decimal'} marker:text-accent-ink`}>
              {b.lines.map((l, li) => <li key={li}>{renderInline(l.replace(b.type === 'ul' ? BULLET : NUMBERED, ''), `${key}-${li}-`)}</li>)}
            </List>
          );
        }
        return <p key={key}>{withBreaks(b.lines.join('\n'), key)}</p>;
      })}
    </div>
  );
}
