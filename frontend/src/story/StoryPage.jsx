import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import '@fontsource/baloo-2/latin-500.css';
import '@fontsource/baloo-2/latin-700.css';
import './story.css';
import steveFile from './steve.riv?url';
import { LESSONS } from './lessons/index.js';
import { mountStory } from './player.js';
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
  const level = [0, 1, 2].includes(asked) ? asked : 0;
  const userId = user?.id;

  useEffect(() => {
    if (!known) return undefined;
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
  return <main ref={box} />;
}
