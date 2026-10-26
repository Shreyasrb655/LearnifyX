import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Flame, Medal, Sparkles } from 'lucide-react';
import { rewardService } from '../../services/rewardService';

/** Dashboard row: total XP, current streak and badge count. Renders nothing if rewards can't load. */
export default function RewardsStrip() {
  const [rewards, setRewards] = useState(null);

  useEffect(() => {
    let cancelled = false;
    rewardService.get().then((r) => !cancelled && setRewards(r)).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (!rewards) return null;
  const earned = rewards.badges.filter((b) => b.earned).length;
  const nextSkin = rewards.skins.find((s) => !s.unlocked);

  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
      <div className="bg-card-bg border border-card-border rounded-2xl p-5 flex items-center gap-4">
        <div className="w-11 h-11 rounded-full bg-sage-accent/15 flex items-center justify-center shrink-0">
          <Sparkles className="h-5 w-5 text-accent-ink" />
        </div>
        <div className="min-w-0">
          <p className="text-2xl font-bold text-text-main tabular-nums">{rewards.total_xp} XP</p>
          <p className="text-xs text-text-muted">
            {nextSkin ? `${nextSkin.xp_required - rewards.total_xp} XP to unlock ${nextSkin.name} for Steve` : 'Every Steve look unlocked'}
          </p>
        </div>
      </div>
      <div className="bg-card-bg border border-card-border rounded-2xl p-5 flex items-center gap-4">
        <div className="w-11 h-11 rounded-full bg-orange-500/15 flex items-center justify-center shrink-0">
          <Flame className="h-5 w-5 text-orange-400" />
        </div>
        <div className="min-w-0">
          <p className="text-2xl font-bold text-text-main tabular-nums">
            {rewards.current_streak} day{rewards.current_streak === 1 ? '' : 's'}
          </p>
          <p className="text-xs text-text-muted">Current streak · best {rewards.longest_streak}</p>
        </div>
      </div>
      <Link to="/profile" className="bg-card-bg border border-card-border rounded-2xl p-5 flex items-center gap-4 hover:border-sage-accent/50 transition-colors">
        <div className="w-11 h-11 rounded-full bg-yellow-500/15 flex items-center justify-center shrink-0">
          <Medal className="h-5 w-5 text-yellow-400" />
        </div>
        <div className="min-w-0">
          <p className="text-2xl font-bold text-text-main tabular-nums">{earned}/{rewards.badges.length}</p>
          <p className="text-xs text-text-muted">Badges earned · view all</p>
        </div>
      </Link>
    </div>
  );
}
