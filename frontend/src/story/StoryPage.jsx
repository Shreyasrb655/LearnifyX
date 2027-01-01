import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import '@fontsource/baloo-2/latin-500.css';
import '@fontsource/baloo-2/latin-700.css';
import './story.css';
import steveFile from './steve.riv?url';
import { LESSONS } from './lessons/index.js';
import { mountStory } from './player.js';
import { assessmentService } from '../services/assessmentService';
import { subjectEvaluationService } from '../services/subjectEvaluationService';
import { useAuth } from '../hooks/useAuth';
import { cancelSpeech, speak } from '../components/scene/voice/voice';
import { readVoiceSettings } from '../components/scene/voice/voiceSettings';

/** /story/:lessonId - one story lesson on the whole screen. Nothing here is saved as marks or progress. */
export default function StoryPage() {
  const { lessonId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const box = useRef(null);
  const [failed, setFailed] = useState(false);
  const known = Object.hasOwn(LESSONS, lessonId);
  const asked = Number(params.get('level'));
  const given = [0, 1, 2].includes(asked) && params.has('level') ? asked : 0;
  const userId = user?.id;
  // Where it starts is the server's decision (the same as for the other lessons of the topic), and the lesson waits for it. Without the
  // new evaluation it starts at the level in the address, or the first one.
  const [start, setStart] = useState(null); // { lessonId, level } | { failed: true }
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!known) return undefined;
    let alive = true; setStart(null);
    assessmentService.getEvaluationStatus().then(({ data }) => (data.subject_tests ? subjectEvaluationService.story().then((d) => d[lessonId]?.level ?? 0) : given))
      .then((level) => { if (alive) setStart({ lessonId, level }); }).catch(() => { if (alive) setStart({ failed: true }); });
    return () => { alive = false; };
  }, [known, lessonId, given, userId, tries]);
  const level = start?.lessonId === lessonId ? start.level : null;

  useEffect(() => {
    if (!known || level === null) return undefined;
    // The same voice and the same "muted" setting as the other lessons. The button here counts for this visit only.
    let on = !readVoiceSettings(userId).muted;
    const speech = { on: () => on, toggle() { on = !on; if (!on) cancelSpeech(); }, stop: cancelSpeech, speak: (t) => { if (on) speak(t); } };
    let m = null;
    try {
      m = mountStory(box.current, { lessonId, level, speech, steveSource: { src: steveFile }, onExit: () => navigate('/dashboard') });
      if (import.meta.env.DEV) window.__m = m;
    } catch (e) {
      console.error(e);
      setFailed(true);
    }
    return () => m?.destroy();
  }, [known, lessonId, level, navigate, userId]);

  if (!known || failed) {
    return (
      <div className="story">
        <h1>{known ? 'This lesson could not start' : 'There is no such lesson'}</h1>
        <button type="button" onClick={() => navigate('/dashboard')}>Back to the dashboard</button>
      </div>
    );
  }
  if (level === null) {
    return (
      <div className="story">
        {start?.failed
          ? <div role="alert"><h1>Your level could not be loaded</h1><p>The server did not answer. Try again, or start at the first level: you can change it at the top of the lesson.</p><button type="button" onClick={() => setTries((n) => n + 1)}>Try again</button> <button type="button" onClick={() => setStart({ lessonId, level: 0 })}>Start at the first level</button> <button type="button" onClick={() => navigate('/dashboard')}>Back to the dashboard</button></div>
          : <p role="status">Loading your level…</p>}
      </div>
    );
  }
  return <main ref={box} />;
}
