import { useEffect, useState } from 'react';
import { Check, CheckCircle2, Flame, Lock, Medal, Sparkles, Target, Trophy } from 'lucide-react';
import { rewardService } from '../../services/rewardService';
import { skinFor } from '../steve/steveSkins';
import SteveCharacter from '../steve/SteveCharacter';
import { steveEvents } from '../steve/steveBus';
import { useSteve } from '../steve/steveContext';
import { ProgressBar } from '../ui/ProgressBar';
import XpJourney from './XpJourney';

/**
 * Profile rewards showcase: the equipped Steve with level and the XP journey, quests with live
 * progress, the skin picker (unlocked vs locked with its condition) and badges.
 */
export default function RewardsShowcase() {
  const [rewards, setRewards] = useState(null);
  const [saving, setSaving] = useState(null); // skin key being saved
  const [error, setError] = useState('');
  const mood = useSteve()?.mood ?? 'idle';

  useEffect(() => {
    let cancelled = false;
    rewardService.get().then((r) => !cancelled && setRewards(r)).catch(() => !cancelled && setError("Couldn't load your rewards."));
    return () => {
      cancelled = true;
    };
  }, []);

  const pick = async (skin) => {
    if (!skin.unlocked || skin.selected || saving) return;
    setSaving(skin.key);
    setError('');
    try {
      setRewards(await rewardService.selectSkin(skin.key));
      steveEvents.rewardsChanged();
    } catch (err) {
      setError(err.response?.data?.message ?? "Couldn't change Steve's look.");
    } finally {
      setSaving(null);
    }
  };

  if (!rewards) {
    return error
      ? <p className="text-sm text-red-400">{error}</p>
      : <div className="h-64 bg-card-bg border border-card-border rounded-3xl animate-pulse" />;
  }

  const { level } = rewards;
  const equipped = skinFor(rewards.selected_skin);
  const questsDone = rewards.quests.filter((q) => q.completed).length;
  // Active quests first, then completed ones.
  const quests = [...rewards.quests].sort((a, b) => Number(a.completed) - Number(b.completed));

  return (
    <div className="space-y-8">
      {/* Hero: equipped Steve, level, XP journey */}
      <section className="relative overflow-hidden bg-card-bg border border-card-border rounded-3xl p-6 sm:p-8">
        <div className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-accent-2/15 blur-3xl" />
        <div className="relative flex flex-col sm:flex-row sm:items-center gap-6">
          <div className={`shrink-0 self-center rounded-3xl p-3 ${equipped.look.tint}`}>
            <SteveCharacter mood={mood} size={128} />
          </div>
          <div className="flex-1 min-w-0">
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent-ink">
              <Trophy className="h-4 w-4" /> Your journey with Steve
            </p>
            <h2 className="mt-1 text-3xl font-extrabold text-text-main">Level {level.level}</h2>
            <p className="text-sm text-text-muted">
              <span className="tabular-nums">{rewards.total_xp}</span> XP · Steve is wearing his {equipped.label} look
            </p>
            <div className="mt-3">
              <div className="flex justify-between text-xs text-text-muted mb-1 tabular-nums">
                <span>Level {level.level} · {level.level_xp} XP</span>
                <span>Level {level.level + 1} · {level.next_level_xp} XP</span>
              </div>
              <ProgressBar progress={level.progress_pct} height="h-3" color="bg-gradient-to-r from-sage-accent to-accent-2" className="!bg-card-border" />
            </div>
            <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-orange-500/15 text-orange-400">
                <Flame className="h-3.5 w-3.5" /> {rewards.current_streak}-day streak · best {rewards.longest_streak}
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-positive/10 text-positive">
                <Target className="h-3.5 w-3.5" /> {questsDone} of {rewards.quests.length} quests
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-yellow-500/15 text-yellow-400">
                <Medal className="h-3.5 w-3.5" /> {rewards.badges.filter((b) => b.earned).length} of {rewards.badges.length} badges
              </span>
            </div>
          </div>
        </div>
        <div className="relative mt-6 pt-6 border-t border-card-border">
          <h3 className="text-sm font-semibold text-text-main mb-3">XP journey</h3>
          <XpJourney rewards={rewards} />
        </div>
      </section>

      {/* Quests */}
      <section className="bg-card-bg border border-card-border rounded-3xl p-6 sm:p-8">
        <div className="flex items-center justify-between gap-4 mb-1">
          <h2 className="flex items-center gap-2 text-xl font-bold text-text-main">
            <Target className="h-5 w-5 text-positive" /> Quests
          </h2>
          <span className="text-sm text-text-muted">{questsDone} of {rewards.quests.length} complete</span>
        </div>
        <p className="text-sm text-text-muted mb-5">Goals that fill up as you learn. Each pays out once.</p>
        <ul className="space-y-3">
          {quests.map((q) => (
            <li key={q.key} className={`rounded-2xl border p-4 ${q.completed ? 'border-positive/40 bg-positive/5' : 'border-card-border'}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 font-semibold text-sm text-text-main">
                    {q.completed && <CheckCircle2 className="h-4 w-4 text-positive shrink-0" />} {q.name}
                  </p>
                  <p className="text-xs text-text-muted">{q.description}</p>
                </div>
                <span className={`shrink-0 text-xs font-semibold px-2.5 py-1 rounded-full ${q.completed ? 'bg-positive/15 text-positive' : 'bg-sage-accent/15 text-accent-ink'}`}>
                  +{q.xp} XP{q.badge ? ' + badge' : ''}
                </span>
              </div>
              <div className="mt-3 flex items-center gap-3">
                <ProgressBar progress={(q.progress / q.target) * 100} color={q.completed ? 'bg-positive' : 'bg-sage-accent'} className="!bg-card-border" />
                <span className="text-xs text-text-muted tabular-nums shrink-0">{q.progress}/{q.target}</span>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* Skins */}
      <section className="bg-card-bg border border-card-border rounded-3xl p-6 sm:p-8">
        <div className="flex items-center justify-between gap-4 mb-1">
          <h2 className="flex items-center gap-2 text-xl font-bold text-text-main">
            <Sparkles className="h-5 w-5 text-accent-ink" /> Steve's look
          </h2>
          <span className="text-sm text-text-muted tabular-nums">{rewards.skins.filter((s) => s.unlocked).length} of {rewards.skins.length} unlocked</span>
        </div>
        <p className="text-sm text-text-muted mb-6">Each level up to 6 unlocks a new character. Whichever you pick, he's still Steve.</p>
        {error && <p className="text-sm text-red-400 mb-4">{error}</p>}
        <ul className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {rewards.skins.map((s) => {
            const { label, kind, look } = skinFor(s.key);
            const toGo = s.xp_required - rewards.total_xp;
            return (
              <li key={s.key}>
                <button type="button" onClick={() => pick(s)} disabled={!s.unlocked || saving !== null}
                  aria-pressed={s.selected} aria-label={`${label}, ${kind}${s.unlocked ? '' : `, locked: unlocks at level ${s.level_required}`}`}
                  className={`w-full text-left rounded-2xl border p-4 transition-colors ${s.selected ? 'border-sage-accent ring-1 ring-sage-accent' : 'border-card-border'} ${s.unlocked ? 'hover:border-sage-accent/50' : 'cursor-not-allowed'}`}>
                  <div className={`relative h-24 rounded-xl flex items-center justify-center mb-3 ${look.tint}`}>
                    <SteveCharacter skin={s.key} mood={s.selected ? 'wave' : 'idle'} size={68}
                      className={s.unlocked ? '' : 'grayscale opacity-40'} />
                    {s.selected ? (
                      <Check className="absolute top-2 right-2 h-4 w-4 text-accent-ink" />
                    ) : !s.unlocked && (
                      <Lock className="absolute top-2 right-2 h-4 w-4 text-text-muted" />
                    )}
                  </div>
                  <p className="font-semibold text-sm text-text-main">{label}</p>
                  <p className="text-xs text-text-muted">{kind}</p>
                  <p className={`text-xs mt-1 ${s.unlocked ? 'text-accent-ink' : 'text-text-muted'}`}>
                    {s.selected ? 'Equipped' : s.unlocked ? (saving === s.key ? 'Saving…' : 'Unlocked · tap to equip')
                      : `Unlocks at level ${s.level_required} (${s.xp_required} XP) · ${toGo} to go`}
                  </p>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Badges */}
      <section className="bg-card-bg border border-card-border rounded-3xl p-6 sm:p-8">
        <div className="flex items-center justify-between gap-4 mb-6">
          <h2 className="flex items-center gap-2 text-xl font-bold text-text-main">
            <Medal className="h-5 w-5 text-yellow-400" /> Badges
          </h2>
          <span className="text-sm text-text-muted">{rewards.badges.filter((b) => b.earned).length} of {rewards.badges.length} earned</span>
        </div>
        <ul className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {rewards.badges.map((b) => (
            <li key={b.key}
              className={`rounded-2xl border p-4 ${b.earned ? 'border-yellow-500/40 bg-yellow-500/5' : 'border-card-border opacity-60'}`}>
              <div className={`w-10 h-10 rounded-full flex items-center justify-center mb-3 ${b.earned ? 'bg-yellow-500/15' : 'bg-card-border'}`}>
                {b.earned ? <Medal className="h-5 w-5 text-yellow-400" /> : <Lock className="h-4 w-4 text-text-muted" />}
              </div>
              <p className="font-semibold text-text-main text-sm">{b.name}</p>
              <p className="text-xs text-text-muted mt-0.5">{b.description}</p>
              {b.earned && b.earned_at && (
                <p className="text-xs text-yellow-400/80 mt-2">Earned {new Date(b.earned_at).toLocaleDateString()}</p>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
