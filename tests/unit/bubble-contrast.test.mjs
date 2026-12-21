// personalise-fixes 7: every Steve bubble variant keeps its text at WCAG AA (4.5:1) against every
// colour its background can show: each gradient stop and the solid fallback under the gradient.
// The scene surface is always light (color-scheme: light), so the app's light and dark themes give
// the bubble the same colours.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync(new URL('../../frontend/src/components/scene/sceneTheme.css', import.meta.url), 'utf8');

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lum = (rgb) => {
  const [r, g, b] = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const over = (fg, alpha, bg) => fg.map((v, i) => v * alpha + bg[i] * (1 - alpha));

/** The declarations of one exact selector (first match). */
function rule(selector) {
  const at = css.indexOf(`${selector} {`);
  assert.ok(at >= 0, `missing rule ${selector}`);
  return css.slice(css.indexOf('{', at) + 1, css.indexOf('}', at));
}
const colours = (decls) => (decls.match(/#[0-9a-f]{6}\b/gi) ?? []);
const tokens = Object.fromEntries([...css.matchAll(/--(color-scene-[\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]));

test('vibrant bubble: white and dimmed-white words pass on both stops and on the fallback', () => {
  const d = rule('.scene-vibrant .steve-bubble');
  const grad = colours(d.match(/linear-gradient\(([^)]*)\)/)[1]);
  const fallback = d.match(/background-color:\s*(#[0-9a-f]{6})/i)?.[1];
  assert.ok(fallback, 'the gradient has a solid fallback colour');
  assert.equal(grad.length, 2);
  for (const bg of [...grad, fallback].map(hex)) {
    assert.ok(ratio([255, 255, 255], bg) >= 4.5, `white on ${bg}`);
    assert.ok(ratio(over([255, 255, 255], 0.88, bg), bg) >= 4.5, `dimmed white on ${bg}`);
  }
  // the bubble's tail matches the fallback
  assert.match(rule('.scene-vibrant .steve-bubble::after'), new RegExp(fallback, 'i'));
});

test('vibrant bubble: no child keeps a light-card text colour (the "Steve suggests" label)', () => {
  assert.match(css, /\.scene-vibrant \.steve-bubble :where\([^)]*\bp\b[^)]*\bspan\b[^)]*\) \{ color: inherit; \}/);
});

test('nudge bubble: dark ink passes on both amber stops', () => {
  for (const sel of ['.steve-bubble.tone-nudge', '.scene-vibrant .steve-bubble.tone-nudge']) {
    const d = rule(sel);
    const grad = colours(d.match(/linear-gradient\(([^)]*)\)/)[1]).map(hex);
    const ink = hex(d.match(/color:\s*(#[0-9a-f]{6})/i)[1]);
    const dim = hex(rule(`${sel} .cap-word.cap-dim`).match(/#[0-9a-f]{6}/i)[0]);
    for (const bg of grad) {
      assert.ok(ratio(ink, bg) >= 4.5, `${sel} ink`);
      assert.ok(ratio(dim, bg) >= 4.5, `${sel} dim ink`);
    }
  }
});

test('plain (non-vibrant) bubble: scene ink on the pastel fill, and the app card bubble', () => {
  const fill = hex(tokens['color-scene-special-fill']);
  assert.ok(ratio(hex(tokens['color-scene-ink']), fill) >= 4.5);
  assert.ok(ratio(hex(tokens['color-scene-ink-soft']), fill) >= 4.5);
  // SteveCompanion's bubble inside a scene: card-bg -> scene panel, text-main -> scene ink
  assert.ok(ratio(hex(tokens['color-scene-ink']), hex(tokens['color-scene-panel'])) >= 4.5);
});
