import { useEffect, useState } from 'react';
import { Check, Lock, Medal, Sparkles } from 'lucide-react';
import { rewardService } from '../../services/rewardService';
import { skinFor } from '../steve/steveSkins';
import SteveCharacter from '../steve/SteveCharacter';
import { steveEvents } from '../steve/steveBus';

/** Profile section: badges (earned vs locked) and the Steve skin picker (six character designs). */
export default function RewardsPanel() {
  const [rewards, setRewards] = useState(null);
  const [saving, setSaving] = useState(null); // skin key being saved
  const [error, setError] = useState('');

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

  return (
    <div className="space-y-8">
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

      <section className="bg-card-bg border border-card-border rounded-3xl p-6 sm:p-8">
        <div className="flex items-center justify-between gap-4 mb-1">
          <h2 className="flex items-center gap-2 text-xl font-bold text-text-main">
            <Sparkles className="h-5 w-5 text-accent-ink" /> Steve's look
          </h2>
          <span className="text-sm text-text-muted tabular-nums">{rewards.total_xp} XP</span>
        </div>
        <p className="text-sm text-text-muted mb-6">Earn XP from tests to unlock new characters. Whichever you pick, he's still Steve.</p>
        {error && <p className="text-sm text-red-400 mb-4">{error}</p>}
        <ul className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {rewards.skins.map((s) => {
            const { label, kind, look } = skinFor(s.key);
            const toGo = s.xp_required - rewards.total_xp;
            return (
              <li key={s.key}>
                <button type="button" onClick={() => pick(s)} disabled={!s.unlocked || saving !== null}
                  aria-pressed={s.selected} aria-label={`${label}, ${kind}${s.unlocked ? '' : `, locked: unlocks at ${s.xp_required} XP`}`}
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
                    {s.selected ? 'Equipped' : s.unlocked ? (saving === s.key ? 'Saving…' : 'Unlocked · tap to equip') : `Unlocks at ${s.xp_required} XP · ${toGo} to go`}
                  </p>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
