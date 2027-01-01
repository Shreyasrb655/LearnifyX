// The lesson player. It owns the steps, the controls, the code and the tables. Steve's words never touch the controls.
import { Stage, el } from './kit.js'; import { steve, MOOD } from './steve.js'; import { levelOf } from './logic.js'; import { LESSONS } from './lessons/index.js';
export const LEVELS = ["Doesn't know it yet", 'Average', 'Strong'];
const STEPS = [['question', 'Question'], ['watch', 'Watch'], ['predict', 'Predict'], ['doit', 'Do it'], ['exam', 'Exam words'], ['check', 'Check']];
const TUNE = { [MOOD.happy]: [[523, 0], [784, 0.1, 0.25]], [MOOD.oops]: [[262, 0, 0.18], [196, 0.14, 0.28]], [MOOD.party]: [[523, 0], [659, 0.11], [784, 0.22], [1047, 0.33, 0.45]] };

export function mountStory(root, { lessonId, level = 0, onExit, steveSource, speech }) {
  const lesson = LESSONS[lessonId]; let lv = level; let now = null; let gone = false; let note = ''; let ear;
  root.innerHTML = `<div class="story" data-world="${lessonId}"><header><button class="back">Back</button><div class="name"><h1>${lesson.title}</h1><p>${lesson.subject}</p></div><ol class="track">${STEPS.map(([k, t]) => `<li><button data-step="${k}">${t}</button></li>`).join('')}</ol><label class="lv">Taught for<select>${LEVELS.map((t, i) => `<option value="${i}">${t}</option>`).join('')}</select></label><button class="voice"></button></header>
  <div class="scene"><svg class="stage" role="group" aria-label="Lesson picture"></svg><div class="steve"></div><div class="talk" aria-live="polite"></div></div>
  <div class="strip"><div class="do" role="group" aria-label="What you can do"></div><div class="aid"><button class="hint">Hint</button><button class="again">Start this step again</button></div></div>
  <div class="dock"><div class="code"></div><div class="panel"></div></div><p class="src">${lesson.source}</p></div>`;
  const $ = (s) => root.querySelector(s); const st = new Stage($('.stage')); const s = steve($('.steve'), steveSource); const narrow = () => innerWidth < 860; let hintFn = () => ''; let busy = 0; let frozen = false; let list = [];
  const wake = () => { try { ear ??= new (window.AudioContext || window.webkitAudioContext)(); ear.resume?.(); } catch { /* no sound then */ } }; root.addEventListener('pointerdown', wake);
  const tone = (m) => { if (!ear || !speech.on()) return; for (const [f, at, len = 0.16] of TUNE[m] ?? []) { const o = ear.createOscillator(); const v = ear.createGain(); const t = ear.currentTime + at; o.type = 'triangle'; o.frequency.value = f; v.gain.setValueAtTime(0.0001, t); v.gain.exponentialRampToValueAtTime(0.1, t + 0.015); v.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(v).connect(ear.destination); o.start(t); o.stop(t + len + 0.02); } };
  const draw = () => { for (const b of root.querySelectorAll('.do button')) b.disabled = busy > 0; };
  const p = {
    st, lesson, data: {}, get level() { return lv; }, get narrow() { return narrow(); }, $,
    /** Steve speaks. Only the bubble, the voice and his face change. */
    say(t, m = MOOD.talk) { const b = $('.talk'); b.textContent = t; b.classList.remove('in'); void b.offsetWidth; b.classList.add('in'); s.feel(m); tone(m); speech.speak(t); },
    /** The controls of this moment: [text, function, main?]. They stay until the lesson itself sets new ones. */
    actions(l) { list = l; $('.do').replaceChildren(...l.map(([t, f, main]) => { const b = document.createElement('button'); b.textContent = t; if (main) b.className = 'main'; b.onclick = () => { if (!busy && list === l) f(); }; return b; })); draw(); },
    /** While something moves, the controls wait, but they stay where they are. */
    async hold(f) { if (busy) return undefined; busy += 1; draw(); const me = now; const r = await f(); if (me === now) { busy -= 1; draw(); } return r; },
    get busy() { return busy > 0 || frozen; },
    hint(f) { hintFn = typeof f === 'function' ? f : () => f; },
    code(lines, hot = []) { const h = [hot].flat(); $('.code').innerHTML = !lines.length ? '' : `<code>${lines.map((t, i) => { const pad = t.length - t.trimStart().length; return `<span class="${h.includes(i) ? 'hot' : ''}" style="margin-left:${pad * 0.55}em">${t.trim().replace('<', '&lt;')}</span>`; }).join('')}</code>`; },
    panel(h) { $('.panel').innerHTML = h; },
    /** Steve shows something. Each Next plays one thing, then waits. */
    script(parts, end, label = 'Next') { let i = 0; const next = () => p.hold(async () => { const f = parts[i]; i += 1; await f(); if (i >= parts.length) end(); else if (gone === false) p.actions([[label, next, true]]); }); p.actions([[label, next, true]]); return next; },
    /** Three mistakes at the same place: the result, then where to look, then Steve shows it. */
    slips() { let n = 0; return { right() { n = 0; }, wrong(a, b, c) { n += 1; if (n === 1) a(); else if (n === 2) b(); else { n = 0; c(); } } }; },
    /** This step is done. */
    finish(t, more = []) { doneSteps.add(now); track(); if (t) p.say(t, MOOD.party); const i = STEPS.findIndex(([k]) => k === now); p.actions([[now === 'exam' ? 'Start the check' : 'Continue', () => open(STEPS[i + 1][0]), true], ...more]); },
    open: (k) => open(k), setLevel(n) { lv = n; $('select').value = n; },
  };
  const doneSteps = new Set(); const may = (k) => doneSteps.has(k) || k === now || (lv === 2 && ['question', 'watch', 'predict', 'doit'].includes(k)) || (k === 'question') || doneSteps.has(STEPS[STEPS.findIndex(([x]) => x === k) - 1]?.[0]);
  const track = () => { for (const b of root.querySelectorAll('[data-step]')) { const k = b.dataset.step; b.disabled = !may(k); b.classList.toggle('done', doneSteps.has(k)); if (k === now) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); } };
  function open(k) { if (gone) return; now = k; redraw = null; busy = 0; frozen = false; speech.stop(); st.clear(); p.turn = (p.turn ?? 0) + 1; p.panel(''); p.code([]); p.actions([]); hintFn = () => ''; track(); $('.story').dataset.step = k; $('.hint').hidden = k === 'check'; if (k === 'check') check(); else lesson[k](p); }

  // ---- The knowledge check: new data, no hints, nothing is judged until the end.
  // Where the student is in the check lives here and not in the picture, so a new layout only draws it again.
  let form = 0; let redraw = null; function check() {
    const qs = lesson.check(p, form); const res = []; let i = 0; let a = null;
    const ask = (kept) => { redraw = () => ask(a.save()); st.clear(); const q = qs[i]; a = q.show(p, kept); const give = (ok) => { res.push({ q, ok }); i += 1; if (i < qs.length) ask(); else end(); }; note = `Question ${i + 1} of ${qs.length}`; if (!kept) p.say(`${note}. ${q.ask}`, MOOD.think); p.actions([['Submit answer', () => { if (!a.ready()) { p.say(a.missing ?? 'Give an answer first.', MOOD.point); return; } give(Boolean(a.right())); }, true], ...(a.extra ?? []), ["I don't know yet", () => give(false)]]); };
    const end = () => { redraw = null; const right = res.filter((r) => r.ok).length; const reasoned = res.some((r) => r.ok && r.q.reason); const L = levelOf(lesson.kind, right, reasoned); doneSteps.add('check'); track(); st.clear(); qs[0].show(p); frozen = true; p.code([]); p.panel(`<h2>${L}</h2><p>${right} of ${qs.length} right. This check is practice, so it is not saved as marks.</p><ol class="res">${res.map((r) => `<li class="${r.ok ? 'ok' : 'no'}"><b>${r.ok ? 'Right' : 'Not yet'}:</b> ${r.q.short}${r.ok ? '' : `<br>${r.q.why}`}</li>`).join('')}</ol>`);
      if (L === 'Understood') st.rain(70); p.say({ Understood: 'You understood it. You solved new problems without my help.', Average: reasoned ? 'Good start. Read the lines marked "Not yet", then practise those.' : 'The answers are mostly right. The questions that ask for a reason are still open.', 'Needs support': 'This needs one more round. We look at it again in small steps.' }[L], L === 'Understood' ? MOOD.party : MOOD.cheer); const again = ['New questions', () => { form += 1; open('check'); }]; p.actions(L === 'Understood' ? [['Finish lesson', onExit, true], again] : [[L === 'Average' ? 'Practise again' : 'Learn it again', () => { if (L !== 'Average') p.setLevel(0); open(L === 'Average' ? 'doit' : 'watch'); }, true], again]); };
    ask();
  }
  $('.back').onclick = onExit; $('.hint').onclick = () => { const t = hintFn(); if (t) p.say(t, MOOD.point); }; $('.again').onclick = () => open(now); $('select').value = lv; $('select').onchange = (e) => { lv = Number(e.target.value); doneSteps.clear(); open(lv === 2 ? 'doit' : 'question'); };
  for (const b of root.querySelectorAll('[data-step]')) b.onclick = () => open(b.dataset.step); const vb = () => { $('.voice').textContent = speech.on() ? 'Voice on' : 'Voice off'; }; $('.voice').onclick = () => { speech.toggle(); vb(); }; vb();
  let was = narrow(); const size = () => { if (was === narrow()) return; was = narrow(); redraw?.(); }; // the other steps keep their picture, and with it what the student has done; the next picture has the new layout
  addEventListener('resize', size); root.firstChild.classList.toggle('calm', st.calm); open(lv === 2 ? 'doit' : 'question');
  return { player: p, destroy() { gone = true; removeEventListener('resize', size); root.removeEventListener('pointerdown', wake); speech.stop(); s.destroy(); st.destroy(); try { ear?.close(); } catch { /* closed already */ } root.replaceChildren(); } };
}
export { el };
