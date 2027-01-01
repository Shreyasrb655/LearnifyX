import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import '@fontsource/baloo-2/latin-500.css';
import '@fontsource/baloo-2/latin-700.css';
import './evaluation.css';
import steveFile from '../story/steve.riv?url';
import { MOOD, steve } from '../story/steve.js';
import { STORY_LESSONS } from '../story/flag.js';
import { useSteveChatLock } from '../components/steve/steveContext';
import { useEvaluationGate } from '../components/evaluation/evaluationGateContext';
import { subjectEvaluationService as service } from '../services/subjectEvaluationService';
import { BARS, STORY_OF, isReady } from './levels.js';
import { chosenSubjectName } from '../services/subjectChoice.js';
import Visual from './Visual.jsx';

const TIP = { set: 'Tap everything that fits. Tap again to take it back.', order: 'Tap them one after the other. Tap again to take one back.', place: 'Tap a card, then tap the place where it belongs.', slider: 'Move the slider to your answer.' };
const TAUGHT = { dont_know: 'Steve starts from the beginning and shows every step.', average: 'You try it yourself, and Steve helps when you need it.', strong: 'You start with a harder problem.' };
const MOVED = 'Your evaluation was updated on another page. We have restored your latest progress.';
const messageOf = (e) => e.response?.data?.message ?? 'The server did not answer. Your answer is still here. Try again.';

/** Steve asks. He never says whether an answer was right, and he gives no hints. */
function Steve({ children, mood = MOOD.talk, say }) {
  const box = useRef(null); const s = useRef(null);
  useEffect(() => { s.current = steve(box.current, { src: steveFile }); return () => s.current?.destroy(); }, []);
  useEffect(() => { s.current?.feel(mood); }, [mood, say]);
  return <div className="ev-steve"><div ref={box} className="ev-steve-pic" /><div className="ev-talk" aria-live="polite">{children}</div></div>;
}

function Chooser({ data, open, busy }) {
  const chosen = chosenSubjectName(useLocation().search); const has = data.subjects.some((s) => s.name === chosen); // first in the list, but the student starts it
  const first = data.subjects.every((s) => s.state === 'new');
  return (
    <>
      <Steve><h1>{first ? 'Show me what you know already' : 'Your evaluation tests'}</h1><p>I ask up to 3 questions about each topic. Then I know how to teach it to you. This is not for marks, and it does not change your learning score.</p></Steve>
      {chosen && !has && <p className="ev-note" role="status">There is no evaluation test for {chosen} in your semester. These are your subjects.</p>}
      <ul className="ev-subjects">
        {[...data.subjects].sort((a, b) => (b.name === chosen) - (a.name === chosen)).map((s) => (
          <li key={s.id} className={s.name === chosen ? 'chosen' : ''}>
            <h2>{s.name}</h2>{s.name === chosen && <p><b>You chose this subject.</b></p>}
            <p>{s.topics} topics, at most {s.max_questions} questions. No time limit.</p>
            {s.state === 'in_progress' && <p>You have answered {s.answered} so far.</p>}
            <div className="ev-do">
              <button type="button" className={s.state === 'done' ? '' : 'main'} disabled={busy} onClick={() => open(s.id)}>{{ new: 'Start the test', in_progress: 'Go on with the test', done: 'Take it again' }[s.state]}</button>
              {s.result && <button type="button" className="main" onClick={() => open(s.id, s)}>See your levels</button>}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

function Test({ t, send, busy, error, note }) {
  const q = t.question; const [answer, setAnswer] = useState(undefined); const [sure, setSure] = useState(null); // 'unsure' | 'end'
  const last = t.topics_done === t.topics_total - 1;
  const again = (f) => () => { setSure(null); f(); };
  return (
    <>
      <div className="ev-top">
        <p><b>{t.subject}</b> Topic {t.topics_done + 1} of {t.topics_total}: {q.topic}, question {q.no} of up to {q.of}</p>
        <ol aria-hidden="true">{t.topic_names.map((n, i) => <li key={n} className={i < t.topics_done ? 'done' : i === t.topics_done ? 'now' : ''} />)}</ol>
      </div>
      <Steve mood={q.no === 1 ? MOOD.point : MOOD.think} say={t.answered}><h1 className="ask">{q.ask}</h1><p>{q.visual.count === 1 ? 'Tap one. Another tap changes your choice.' : q.visual.count ? `Tap ${q.visual.count}. Tap again to take one back.` : TIP[q.mode]}</p></Steve>
      <div className={`ev-scene ${q.visual.kind}`}><Visual q={q} answer={answer} onChange={setAnswer} /></div>
      {error && <p className="ev-error" role="alert">{error}</p>}
      {note && <p className="ev-note" role="status">{note}</p>}
      <div className="ev-bar">
        {sure
          ? <><p>{sure === 'unsure' ? last ? 'Skip the rest of this topic and finish the test? Your answers so far are used to choose your starting level.' : 'Skip the rest of this topic? Your answers so far are used to choose your starting level.' : 'End the test now? Your saved answers stay. Topics that you have not reached start from the beginning.'}</p><div className="ev-do"><button type="button" onClick={() => setSure(null)}>No, go back</button><button type="button" className="main" disabled={busy} onClick={again(() => send(sure))}>{sure === 'end' ? 'Yes, end the test' : last ? 'Yes, finish' : 'Yes, next topic'}</button></div></>
          : <><div className="ev-do"><button type="button" disabled={busy} onClick={() => setSure('unsure')}>I don&apos;t know this</button><button type="button" className="main" disabled={busy || !isReady(q, answer)} onClick={() => send('answer', answer)}>{busy ? 'Saving…' : 'Save and go on'}</button></div><button type="button" className="ev-quiet" disabled={busy} onClick={() => setSure('end')}>End the test now</button></>}
      </div>
    </>
  );
}

function Result({ subject, result, back, other }) {
  const { status, failed, refresh } = useEvaluationGate(); const [trying, setTrying] = useState(false); const shut = Boolean(status?.required); // the lessons open when the server's answer is here
  const retry = async () => { setTrying(true); await refresh(); setTrying(false); };
  return (
    <>
      <Steve mood={MOOD.party}><h1>Now I know how to teach you {subject}</h1><p>These levels only decide how the lessons start. Your learning score has not changed.</p></Steve>
      <ul className="ev-levels" data-testid="evaluation-levels">
        {result.topics.map((t) => {
          const story = STORY_LESSONS ? STORY_OF[t.name] : null;
          return (
            <li key={t.topic_id} data-level={t.level}>
              <div><h2>{t.name}</h2><p className="lv"><span aria-hidden="true">{[0, 1, 2].map((i) => <i key={i} className={i <= BARS[t.level] ? 'on' : ''} />)}</span><b>{t.level_name}</b></p></div>
              <p>{TAUGHT[t.level]}</p>
              {t.known.length > 0 && <p><b>You solved:</b> {t.known.join(', ')}</p>}
              {t.learn.length > 0 && <p><b>To learn:</b> {t.learn.join(', ')}</p>}
              {!shut && <div className="ev-do">{story && <Link className="main" to={`/story/${story[0]}`}>Play {story[1]}</Link>}<Link to={`/topics/${t.topic_id}`}>Open the lesson</Link></div>}
            </li>
          );
        })}
      </ul>
      {shut && <p className="ev-note" role="status">Your result is saved. {failed && !trying ? 'Opening your lessons takes longer than usual.' : 'Opening your lessons…'} {failed && <button type="button" disabled={trying} onClick={retry}>{trying ? 'Trying…' : 'Try again'}</button>}</p>}
      <div className="ev-bar end"><div className="ev-do">{!shut && <Link className="main" to="/dashboard">Go to my dashboard</Link>}{other && <button type="button" onClick={back}>Next: {other.name}</button>}{!other && <button type="button" onClick={back}>All tests</button>}</div></div>
    </>
  );
}

/** /assessments/evaluation when the new evaluation is switched on (SubjectEvaluation in AppRouter decides). */
export default function SubjectEvaluationPage() {
  const { refresh } = useEvaluationGate();
  useSteveChatLock('evaluation'); // StudentLayout hides him here too: no help during the test, and one Steve on the page
  const [data, setData] = useState(null); const [t, setT] = useState(null); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [note, setNote] = useState(''); const [tries, setTries] = useState(0); const working = useRef(false); const top = useRef(null);
  const load = useCallback(() => service.overview().then((d) => { setData(d); setError(''); }).catch((e) => setError(messageOf(e))), []);
  useEffect(() => { load(); }, [load]);
  const step = t ? `${t.id}:${t.answered}:${t.status}` : 'choose';
  useEffect(() => { top.current?.scrollIntoView({ block: 'start' }); if (step !== 'choose') top.current?.focus({ preventScroll: true }); }, [step]);

  const run = async (f) => {
    if (working.current) return; // a double tap sends one answer
    working.current = true; setBusy(true); setError(''); setNote('');
    // The result is shown first: it is saved, whatever happens to the two requests after it.
    try { const next = await f(); setT(next); setTries((n) => n + 1); if (next.changed) setNote(MOVED); if (next.status === 'completed') { refresh(); load(); } } catch (e) { setError(messageOf(e)); } finally { working.current = false; setBusy(false); }
  };
  const open = (id, done) => (done ? setT({ id: `r${id}`, subject_id: id, subject: done.name, status: 'completed', result: done.result }) : run(() => service.start(id)));
  const send = (what, answer) => run(() => (what === 'end' ? service.finish(t.id, t.answered) : what === 'unsure' ? service.unsure(t.id, t.answered) : service.answer(t.id, t.answered, answer)));

  return (
    <section ref={top} tabIndex={-1} className="ev" data-world={t && /Intelligence/.test(t.subject) ? 'ai' : 'dbms'} aria-label="Evaluation test">
      {!data && !error && <p role="status">Loading the evaluation test…</p>}
      {!t && error && <p className="ev-error" role="alert">{error} {!data && <button type="button" onClick={load}>Try again</button>}</p>}
      {data && !t && <Chooser data={data} open={open} busy={busy} />}
      {t?.status === 'in_progress' && <Test key={`${t.id}:${t.answered}:${tries}`} t={t} send={send} busy={busy} error={error} note={note} />}
      {t?.status === 'completed' && <Result subject={t.subject} result={t.result} other={data?.subjects.find((s) => s.id !== t.subject_id && s.state !== 'done')} back={() => { setT(null); load(); }} />}
    </section>
  );
}
