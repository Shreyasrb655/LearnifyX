import { useLayoutEffect, useRef } from 'react';

/**
 * Phase 13: wraps a <table> so that on phones and tablets (< 1024 px) each row becomes a card of
 * "label: value" lines instead of a table you scroll sideways. Labels come from the table's
 * header cells, copied onto each body cell as data-label after every render. Wider screens keep
 * the normal table (and the wrapper's own classes, e.g. overflow-x-auto). keepHead leaves the
 * header row visible on phones as a wrapped row (for sortable headers).
 */
export default function StackTable({ className = '', keepHead = false, children }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    for (const table of root.querySelectorAll('table')) {
      const heads = [...table.querySelectorAll('thead tr:last-child th')].map((th) => th.innerText.trim());
      for (const tr of table.querySelectorAll('tbody tr')) {
        let col = 0;
        for (const td of tr.children) {
          const label = td.hasAttribute('colspan') && Number(td.getAttribute('colspan')) > 1 ? '' : (heads[col] ?? '');
          if (td.dataset.label !== label) td.dataset.label = label;
          col += Number(td.getAttribute('colspan') || 1);
        }
      }
    }
  });
  return (
    <div ref={ref} className={`stack-table ${keepHead ? 'stack-keep-head' : ''} ${className}`}>
      {children}
    </div>
  );
}
