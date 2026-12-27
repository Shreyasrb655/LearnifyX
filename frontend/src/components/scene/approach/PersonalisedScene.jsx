import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { personaliseService } from '../../../services/personaliseService';
import { useAuth } from '../../../hooks/useAuth';
import SceneLesson from '../SceneLesson';
import { SCENES } from '../scenes/registry';
import { APPROACH_META, availableApproaches, buildCheck, buildPlan, chapterOf } from './approachPlan';

// Phase 11: the scene lesson, personalised. Asks the server which approach fits this student for this
// topic (rules over the learner profile, with the reason), builds that approach's plan and runs the
// scene engine on it. The student can switch approach or turn on exam-revision mode from the header.
// If the server can't be reached the lesson still opens, as discovery.
// ?chapter=<id> opens the lesson at one idea, ?check=1 opens "Check yourself" (links from "What to do next").
// ?chapter=<id>&help=<approach> (P3-01): the help after a repeated mistake, that one idea taught another way for this visit
// only. The student's own approach is not changed and nothing is sent to the server; Back returns to where they were.

const revisionKey = (userId) => `learnifyx.revision.${userId ?? 'anon'}`;
const readRevision = (userId) => {
  try { return localStorage.getItem(revisionKey(userId)) === '1'; } catch { return false; }
};

export default function PersonalisedScene({ topic, lesson, mastery, test }) {
  const userId = useAuth().user?.id;
  const canRun = useMemo(() => availableApproaches(lesson), [lesson]);
  const [revision, setRevision] = useState(() => readRevision(userId));
  const [state, setState] = useState({ status: 'loading', data: null });
  const [busy, setBusy] = useState(false);
  // P3-01: where the student was when they asked for help (see onHelp).
  const [resumeAt, setResumeAt] = useState(null);
  const [params, setParams] = useSearchParams();

  const applyData = useCallback((data) => {
    const approach = canRun.includes(data?.choice?.approach) ? data.choice.approach : 'discovery';
    setState({ status: 'ready', data: { ...data, approach } });
  }, [canRun]);

  const start = useCallback((rev) => personaliseService.start(userId, topic.id, { revision: rev })
    .then(applyData)
    .catch(() => setState({
      status: 'ready',
      data: { approach: 'discovery', choice: { approach: 'discovery', source: 'offline', reason: 'Discovery: personalisation is unavailable right now, so you explore the scene yourself' }, recommended: null, available: canRun.map((a) => ({ approach: a })) },
    })), [userId, topic.id, applyData, canRun]);

  useEffect(() => { start(readRevision(userId)); }, [start, userId]);

  // The link the student has gone on from: the lesson takes it out of the address, the router still knows it.
  const leftLink = useRef(null);
  const location = useLocation();
  const at = location.key; // the same link pressed again opens it again
  const navigate = useNavigate();
  const onLeftLink = useCallback(() => { leftLink.current = at; }, [at]);

  const onSwitch = useCallback(async (approach) => {
    // The switcher opens the approach at its own place: a help visit (P3-01) ends here too.
    if (approach === 'recap_drill' || leftLink.current === at || params.get('help')) setParams({}, { replace: true });
    setResumeAt(null);
    setBusy(true);
    try {
      applyData(await personaliseService.switchApproach(userId, topic.id, approach));
    } catch {
      setState((s) => ({ ...s, data: { ...s.data, approach, choice: { approach, source: 'student', reason: `${APPROACH_META[approach].label}: you chose this approach yourself` } } }));
    } finally {
      setBusy(false);
    }
  }, [userId, topic.id, applyData, setParams, at, params]);

  const onRevision = useCallback(async (on) => {
    if (on || leftLink.current === at) setParams({}, { replace: true }); // like a switch to the recap: a link to one idea would keep showing that idea
    setRevision(on);
    try { localStorage.setItem(revisionKey(userId), on ? '1' : '0'); } catch { /* not remembered */ }
    setBusy(true);
    // Revision mode is a rule input: the server re-runs the rules with it (over any earlier choice).
    try {
      applyData(await personaliseService.start(userId, topic.id, { revision: on }));
    } catch { /* keep the current approach */ }
    setBusy(false);
  }, [userId, topic.id, applyData, setParams, at]);

  const data = state.data;
  const approach = data?.approach ?? 'discovery';
  // personalise-fixes 1: the server's variant (guided worked examples for weak 45-61).
  const variant = approach === 'worked_example' ? data?.choice?.variant ?? null : null;
  const check = useMemo(() => buildCheck(lesson, SCENES), [lesson]);
  const checking = Boolean(check) && params.get('check') === '1';
  const lessonPlan = useMemo(() => buildPlan(lesson, approach, SCENES, { variant }), [lesson, approach, variant]);
  const idea = checking ? null : params.get('chapter');
  // P3-01: a help visit. An unknown approach, or one this lesson does not have (or the recap, which has no chapter for one idea): ignored.
  const helpWanted = params.get('help');
  const help = idea && !checking && helpWanted !== 'recap_drill' && canRun.includes(helpWanted) && (lesson.scene?.chapters ?? []).some((c) => c.id === idea) ? helpWanted : null;
  // A recap has no chapter for one idea: a link to an idea shows it as a worked example then, for this visit only.
  const oneIdea = Boolean(idea) && lessonPlan.approach === 'recap_drill' && (lesson.scene?.chapters ?? []).some((c) => c.id === idea);
  const helpPlan = useMemo(() => (help ? buildPlan(lesson, help, SCENES, { variant: null }) : null), [help, lesson]);
  const plan = useMemo(() => (checking ? check : helpPlan ?? (oneIdea ? buildPlan(lesson, 'worked_example', SCENES) : lessonPlan)), [checking, check, helpPlan, oneIdea, lesson, lessonPlan]);
  const startAt = idea ? chapterOf(lesson, plan, idea) : -1;
  // "What to do next" asks the server after every step has been saved (an earlier one can be the slower one).
  const lastStep = useRef(null);
  const saved = useCallback(() => lastStep.current, []);

  // P3-01: where the student was when they asked for help, so coming back opens that approach, chapter and step with the scene
  // as it was. In memory only (after a refresh the chapter starts again). The lesson takes it once (onResumed).
  const onHelp = useCallback((helpApproach, helpIdea, here) => {
    setResumeAt({ approach, variant, shown: plan.approach, ...here });
    setParams({ chapter: helpIdea, help: helpApproach }, { state: { help: true } }); // a new history entry: Back returns too
  }, [approach, variant, plan.approach, setParams]);
  const helpBack = useCallback(() => {
    if (location.state?.help) navigate(-1);
    else setParams({}, { replace: true }); // the help was opened by a link or a refresh lost the entry before it: the student's own place
  }, [location.state, navigate, setParams]);
  const onResumed = useCallback(() => setResumeAt(null), []);
  // Only into the plan it was taken from: a recap shows a linked idea as a worked example, and without the link it is a recap again, with other chapters.
  const resume = !help && !checking && resumeAt?.approach === approach && resumeAt?.variant === variant && resumeAt.shown === plan.approach ? resumeAt : null;

  const personal = useMemo(() => data && ({
    choice: help ? { ...data.choice, approach: plan.approach, variant: null, reason: help === 'worked_example' ? 'Steve shows you this idea step by step' : 'The same idea, taught another way' }
      : oneIdea ? { ...data.choice, approach: plan.approach, variant: null, reason: 'Steve shows you this idea first, then you try it' } : data.choice,
    recommended: data.recommended,
    available: (data.available ?? []).filter((a) => canRun.includes(a.approach)),
    revision,
    busy,
    onSwitch,
    onRevision,
    onLeftLink,
    onHelp: help ? null : onHelp, // no help visit from inside a help visit: its own choices restart the chapter or go back
    help: help ? { approach: help, back: helpBack } : null,
    onResumed,
    canCheck: Boolean(check),
    saved,
    onMission: (evt) => { const sent = personaliseService.mission(userId, topic.id, evt); lastStep.current = Promise.all([lastStep.current, sent]); return sent; },
    onMissionUnload: (evt) => personaliseService.missionOnUnload(userId, topic.id, evt),
    onMisconception: (evt) => personaliseService.misconception(userId, topic.id, evt),
  }), [data, canRun, revision, busy, onSwitch, onRevision, onLeftLink, onHelp, help, helpBack, onResumed, topic.id, userId, check, saved, oneIdea, plan.approach]);

  if (state.status === 'loading') {
    return (
      <div className="max-w-[1240px] mx-auto space-y-3" data-testid="personalise-loading" aria-busy="true">
        <div className="h-24 rounded-[28px] bg-card-bg animate-pulse" />
        <div className="h-[60vh] rounded-[28px] bg-card-bg animate-pulse" />
      </div>
    );
  }
  // help and the variant are in the key: guided to full worked example keeps the approach's name, and must still open a new lesson.
  const key = checking || startAt >= 0 ? `${topic.id}:${checking ? 'check' : help ? `help-${help}` : approach}:${help ? '' : variant ?? ''}:${at}` : `${topic.id}:${approach}:${variant ?? ''}`;
  return <SceneLesson key={key} topic={topic} lesson={lesson} mastery={mastery} test={test} plan={plan} personal={personal} startAt={startAt >= 0 ? startAt : null} resume={resume} />;
}
