import { Lock } from 'lucide-react';
import SteveCharacter from '../steve/SteveCharacter';
import { skinFor } from '../steve/steveSkins';

/**
 * The XP journey: a track of level nodes from GET /rewards level_curve, filled up to the student's
 * XP. Levels that unlock a Steve skin show that character. Below it: XP to the next level and the
 * next skin unlock.
 */
export default function XpJourney({ rewards }) {
  const { level, level_curve: curve, total_xp: xp } = rewards;
  const nextSkin = rewards.skins.find((s) => !s.unlocked);
  // Fill: whole segments for reached levels, plus the share of the current one.
  const segments = curve.length - 1;
  const fill = Math.min(100, ((level.level - 1 + level.progress_pct / 100) / segments) * 100);

  return (
    <div>
      <div className="relative px-4 pt-2 pb-1 overflow-x-auto custom-scrollbar" tabIndex={0} role="region" aria-label="Levels and the looks they unlock">
        <div className="relative min-w-[30rem]">
          <div className="absolute left-5 right-5 top-5 h-1.5 rounded-full bg-card-border" />
          <div className="absolute left-5 top-5 h-1.5 rounded-full bg-gradient-to-r from-sage-accent to-accent-2 transition-[width] duration-700"
            style={{ width: `calc((100% - 2.5rem) * ${fill / 100})` }} />
          <ol className="relative flex justify-between">
            {curve.map((node) => {
              const reached = xp >= node.xp;
              const current = node.level === level.level;
              return (
                <li key={node.level} className="flex flex-col items-center w-10">
                  <span className={`h-11 w-11 rounded-full flex items-center justify-center border-2 text-sm font-bold tabular-nums ${
                    current ? 'border-accent-2 bg-accent-2 text-white ring-4 ring-accent-2/25'
                      : reached ? 'border-sage-accent bg-sage-accent text-white' : 'border-card-border bg-app-bg text-text-muted'}`}
                    aria-label={`Level ${node.level}${current ? ', current' : reached ? ', reached' : ''}`}>
                    {node.level}
                  </span>
                  <span className="mt-1 text-[11px] text-text-muted tabular-nums">{node.xp}</span>
                  {node.skin && node.level > 1 && (
                    <span className="relative mt-1" title={`${skinFor(node.skin).label} unlocks at level ${node.level}`}>
                      <SteveCharacter skin={node.skin} mood="idle" size={30} className={reached ? '' : 'grayscale opacity-50'} />
                      {!reached && <Lock className="absolute -right-1 -top-1 h-3 w-3 text-text-muted" />}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap justify-between gap-2 text-sm">
        <span className="text-text-main font-medium">
          <span className="tabular-nums">{level.xp_to_next}</span> XP to level {level.level + 1}
        </span>
        <span className="text-text-muted">
          {nextSkin
            ? <>Next look: <span className="text-text-main font-medium">{skinFor(nextSkin.key).label}</span> at level {nextSkin.level_required} ({nextSkin.xp_required - xp} XP to go)</>
            : 'Every look unlocked'}
        </span>
      </div>
    </div>
  );
}
