import { useCallback, useEffect, useMemo, useState } from 'react';
import { personaliseService } from '../../../services/personaliseService';
import { useAuth } from '../../../hooks/useAuth';
import SceneLesson from '../SceneLesson';
import { SCENES } from '../scenes/registry';
import { APPROACH_META, availableApproaches, buildPlan } from './approachPlan';

// Phase 11: the scene lesson, personalised. Asks the server which approach fits this student for this
// topic (rules over the learner profile, with the reason), builds that approach's plan and runs the
// scene engine on it. The student can switch approach or turn on exam-revision mode from the header.
// If the server can't be reached the lesson still opens, as discovery.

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

  const applyData = useCallback((data) => {
    const approach = canRun.includes(data?.choice?.approach) ? data.choice.approach : 'discovery';
    setState({ status: 'ready', data: { ...data, approach } });
  }, [canRun]);

  const start = useCallback((rev) => personaliseService.start(topic.id, { revision: rev })
    .then(applyData)
    .catch(() => setState({
      status: 'ready',
      data: { approach: 'discovery', choice: { approach: 'discovery', source: 'offline', reason: 'Discovery: personalisation is unavailable right now, so you explore the scene yourself' }, recommended: null, available: canRun.map((a) => ({ approach: a })) },
    })), [topic.id, applyData, canRun]);

  useEffect(() => { start(readRevision(userId)); }, [start, userId]);

  const onSwitch = useCallback(async (approach) => {
    setBusy(true);
    try {
      applyData(await personaliseService.switchApproach(topic.id, approach));
    } catch {
      setState((s) => ({ ...s, data: { ...s.data, approach, choice: { approach, source: 'student', reason: `${APPROACH_META[approach].label}: you chose this approach yourself` } } }));
    } finally {
      setBusy(false);
    }
  }, [topic.id, applyData]);

  const onRevision = useCallback(async (on) => {
    setRevision(on);
    try { localStorage.setItem(revisionKey(userId), on ? '1' : '0'); } catch { /* not remembered */ }
    setBusy(true);
    // Revision mode is a rule input: the server re-runs the rules with it (over any earlier choice).
    try {
      applyData(await personaliseService.start(topic.id, { revision: on }));
    } catch { /* keep the current approach */ }
    setBusy(false);
  }, [userId, topic.id, applyData]);

  const data = state.data;
  const approach = data?.approach ?? 'discovery';
  // personalise-fixes 1: the server's variant (guided worked examples for weak 45-61).
  const variant = approach === 'worked_example' ? data?.choice?.variant ?? null : null;
  const plan = useMemo(() => buildPlan(lesson, approach, SCENES, { variant }), [lesson, approach, variant]);

  const personal = useMemo(() => data && ({
    choice: data.choice,
    recommended: data.recommended,
    available: (data.available ?? []).filter((a) => canRun.includes(a.approach)),
    revision,
    busy,
    onSwitch,
    onRevision,
    onMission: (evt) => personaliseService.mission(topic.id, evt).catch(() => null),
    onMissionUnload: (evt) => personaliseService.missionOnUnload(topic.id, evt),
    onMisconception: (evt) => personaliseService.misconception(topic.id, evt),
  }), [data, canRun, revision, busy, onSwitch, onRevision, topic.id]);

  if (state.status === 'loading') {
    return (
      <div className="max-w-[1240px] mx-auto space-y-3" data-testid="personalise-loading" aria-busy="true">
        <div className="h-24 rounded-[28px] bg-card-bg animate-pulse" />
        <div className="h-[60vh] rounded-[28px] bg-card-bg animate-pulse" />
      </div>
    );
  }
  return <SceneLesson key={`${topic.id}:${approach}:${variant ?? ''}`} topic={topic} lesson={lesson} mastery={mastery} test={test} plan={plan} personal={personal} />;
}
