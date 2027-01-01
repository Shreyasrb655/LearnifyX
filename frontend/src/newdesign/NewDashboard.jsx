import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { ArrowRight, Info, MessageCircle, Play, Target } from 'lucide-react';
import { BeginnerNotice, EvaluationHero, NextVideo } from '../components/dashboard/gameBits';
import { ProgressStrip, UpNext } from '../components/dashboard/PathDashboard';
import { shortSubject, subjectPlan, useActiveSubject } from '../components/dashboard/SubjectPath';
import { TopicIcon } from '../components/dashboard/topicIcons';
import { knowledgeLabel } from '../components/dashboard/useDashboardData';
import { useNoScore } from '../components/evaluation/evaluationGateContext';
import KnowledgeUpdating from '../components/knowledge/KnowledgeUpdating';
import { useNextStep } from '../components/scene/approach/NextSteps';
import { stepLink } from '../components/scene/approach/nextStep';
import { useSteve } from '../components/steve/steveContext';
import { STORY_OF } from '../evaluation/levels.js';
import { STORY_LESSONS } from '../story/flag.js';
import { chosenSubjectName } from '../services/subjectChoice.js';
import RivePic from './RivePic.jsx';
import { lookOf, varsOf } from './topics.js';

const WAVE = (n) => { const x = (i) => ((i + 0.5) / n) * 1000; const y = (i) => (i % 2 ? 24 : 72); let d = `M${x(0)} ${y(0)}`; for (let i = 1; i < n; i += 1) { const m = (x(i - 1) + x(i)) / 2; d += ` C${m} ${y(i - 1)} ${m} ${y(i)} ${x(i)} ${y(i)}`; } return d; };

/** The dashboard of the new design. Every number and level on it comes from the same data as the present dashboard (d). */
export default function NewDashboard({ greeting, d, liveCard = null, evaluationCard = null, levels = {} }) {
  const { list, active, pick } = useActiveSubject(d.subjects, d.next?.topic_id, chosenSubjectName(useLocation().search)); const own = subjectPlan(d.upNext, active);
  const plan = { next: d.loading ? null : own.next && d.withLevel(own.next), upNext: own.upNext.map(d.withLevel) };
  const [seen, setSeen] = useState(null); const topics = active?.topics ?? []; const looking = topics.find((t) => t.topic_id === seen); const topic = looking ?? topics.find((t) => t.topic_id === plan.next?.topic_id) ?? null;
  const today = topic && topic.topic_id === plan.next?.topic_id; const look = lookOf(topic?.name); const noScore = useNoScore(); const steve = useSteve();
  const step = useNextStep(today ? topic.topic_id : null); const go = step && /^(practise|learn)$/.test(step.next.kind) ? stepLink(step) : null;
  const story = STORY_LESSONS ? topics.map((t) => STORY_OF[t.name] && { id: STORY_OF[t.name][0], title: STORY_OF[t.name][1], topic: t.name }).find(Boolean) : null; const [deep, setDeep] = useState(false); const tree = topic?.name === 'Problem Solving and Search';
  return (
    <div className="nd-dash" style={varsOf(look)} data-dashboard="new" data-active-subject={active?.id ?? ''}>
      <div className="nd-head"><div><h1>{greeting}</h1><p>{today ? 'Here is your next lesson.' : looking ? 'You are looking ahead. Your next lesson stays the same.' : 'Pick a topic to get started.'}</p></div>
        {list.length > 1 && <div className="nd-switch" role="group" aria-label="Subject">{list.map((s) => <button key={s.id} type="button" aria-pressed={s.id === active?.id} title={s.name} onClick={() => { pick(s.id); setSeen(null); setDeep(false); }}>{shortSubject(s.name)}</button>)}</div>}</div>
      {d.gateNotice && <p className="nd-note" role="status"><Info aria-hidden="true" /> {d.gateNotice}</p>}
      {d.beginner && <BeginnerNotice />}<KnowledgeUpdating stale={d.stale} />{liveCard}
      {!d.canLearn && <EvaluationHero />}
      <div className="nd-row">
        <section className="nd-hero" aria-labelledby="nd-topic" aria-busy={d.loading}>
          <div>{d.loading && !topic ? <p role="status">Steve is picking your next lesson…</p> : topic ? <>
            <span className="nd-level">{knowledgeLabel(topic.knowledge, topic.level, noScore(topic.topic_id))}</span>
            <h2 id="nd-topic">{topic.name}</h2>
            {today && go && <p className="nd-next"><Target aria-hidden="true" /> Next: {step.next.title}</p>}
            {today && !go && plan.next?.reason && <p>{plan.next.reason}</p>}
            {d.canLearn && <div className="nd-do"><Link className="cta" to={(today && go?.to) || `/topics/${topic.topic_id}`}><Play fill="currentColor" aria-hidden="true" /> {today ? 'Start lesson' : 'Open this lesson'}</Link>{looking && !today && <button type="button" onClick={() => setSeen(null)}>Back to my next lesson</button>}</div>}
          </> : <h2 id="nd-topic">{topics.length ? 'Every topic here is strong' : 'No lessons for your semester yet'}</h2>}</div>
          {topic && look.file && <RivePic key={`${topic.topic_id}${deep}`} src={look.file} animation={tree && deep ? 'Depth' : 'Drift'} label={`Animation for ${topic.name}`} />}
          {tree && <div className="nd-tree" role="group" aria-label="Order of the search">{['BFS', 'DFS'].map((x, i) => <button key={x} type="button" aria-pressed={deep === Boolean(i)} onClick={() => setDeep(Boolean(i))}>{x}</button>)}</div>}
        </section>
        <section className="nd-think"><h2>Think first</h2><p>{look.ask}</p>{steve?.openPanel && <button type="button" onClick={steve.openPanel}><MessageCircle aria-hidden="true" /> Talk about it with Steve</button>}</section>
      </div>
      {story && <section className="nd-bar" data-testid="story-shelf"><div><h2>Play: {story.title}</h2><p>{levels[story.id] ? `Your level: ${levels[story.id].name}. ` : ''}Practice only, not saved as marks.</p></div><div className="nd-do"><Link className="cta" to={`/story/${story.id}`} aria-label={`Play the lesson: ${story.title}`}>Play the lesson <ArrowRight aria-hidden="true" /></Link><Link to="/story/sort">Extra: Bubble sort</Link></div></section>}
      {topics.length > 0 && <section className="nd-map" aria-labelledby="nd-path"><h2 id="nd-path">Your learning path</h2>
        <ol style={{ '--n': topics.length }}><svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true"><path d={WAVE(topics.length)} /><path className="dash" d={WAVE(topics.length)} /></svg>
          {topics.map((t) => { const l = lookOf(t.name); const on = t.topic_id === topic?.topic_id; return <li key={t.topic_id} style={varsOf(l)}><button type="button" aria-pressed={on} aria-label={`${t.name}. ${knowledgeLabel(t.knowledge, t.level, noScore(t.topic_id))}`} onClick={() => { setSeen(t.topic_id); setDeep(false); }}><i><TopicIcon topicId={t.topic_id} aria-hidden="true" /></i><b>{l.short || t.name}</b><small>{knowledgeLabel(t.knowledge, t.level, noScore(t.topic_id)).replace('Your level: ', '')}</small>{t.topic_id === plan.next?.topic_id && <em>Next</em>}</button></li>; })}
        </ol></section>}
      <div className="nd-two">{d.canLearn && !d.loading && plan.upNext.length > 0 && <div className="nd-card"><UpNext key={active?.id} items={plan.upNext} /></div>}<div className="nd-stack">{evaluationCard}{d.rewards && <ProgressStrip rewards={d.rewards} />}{d.canLearn && topic && <NextVideo key={topic.topic_id} topicId={topic.topic_id} topicName={topic.name} compact />}</div></div>
    </div>
  );
}
