import { Suspense, lazy, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { Sparkles, Target, TrendingUp, GraduationCap } from 'lucide-react';
import { NEW_DESIGN } from '../../newdesign/flag.js';
import Logo from './Logo.jsx';
import SteveCharacter from '../steve/SteveCharacter.jsx';
import { topicVars } from '../scene/topicTheme';

const NewAuth = NEW_DESIGN ? lazy(() => import('../../newdesign/AuthShell.jsx')) : null; // the same forms in the new design

// Phase 15 Part 2: the highlight icons are path-node coins in lesson topic colours.
const HIGHLIGHT_TOPICS = [42, 49, 43, 47];

const HIGHLIGHTS = [
  {
    icon: Sparkles,
    title: 'Adaptive learning paths',
    body: "Recommendations shift with what you've mastered and what still needs work.",
  },
  {
    icon: Target,
    title: 'Quizzes that teach',
    body: 'Topic quizzes with instant results show exactly where to focus next.',
  },
  {
    icon: TrendingUp,
    title: 'Progress you can see',
    body: 'Track scores and completion across every subject in your semester.',
  },
  {
    icon: GraduationCap,
    title: 'Built for your syllabus',
    body: 'Subjects matched to your branch, semester and cycle from day one.',
  },
];

const ROTATE_MS = 4500;

// Logo links home since auth pages have no top nav. On the gradient panel the word is white.
function Brand({ compact = false }) {
  return <Logo size={compact ? 'sm' : 'lg'} to="/" wordmarkClassName="!text-white" />;
}

// The panel's gradient: the Search lesson's deep violet -> sky pair (white text is AA on it).
const PANEL_TOPIC = 46;

// Static mock of a progress card, clearly labelled as a sample.
function SamplePreview() {
  return (
    <div className="game-card relative p-5 shadow-xl shadow-black/30">
      <span className="absolute top-3 right-3 text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-app-bg/70 text-text-muted border border-card-border">
        Sample
      </span>
      <p className="text-xs text-text-muted">Data Structures · Quiz 3</p>
      <p className="mt-1 text-lg font-semibold text-text-main">8 / 10 correct</p>
      <div className="mt-3 h-2 rounded-full bg-app-bg overflow-hidden">
        <div className="h-full w-4/5 rounded-full bg-gradient-to-r from-sage-accent to-accent-2" />
      </div>
      <p className="mt-3 text-xs text-text-muted">
        Next up: <span className="text-text-main font-medium">Binary search trees</span>
      </p>
    </div>
  );
}

// Phase 15 Part 2: the brand panel is a topic-gradient panel, and the four highlights are a
// learning path: coins in lesson topic colours joined by a dashed trail, the current one lit up.
function BrandPanel() {
  const reduceMotion = useReducedMotion();
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (reduceMotion) return undefined;
    const id = setInterval(() => setActive((i) => (i + 1) % HIGHLIGHTS.length), ROTATE_MS);
    return () => clearInterval(id);
  }, [reduceMotion]);

  return (
    <aside className="game-grad hidden lg:block relative overflow-clip" style={topicVars(PANEL_TOPIC)}>
      <div aria-hidden="true" className="absolute inset-0 pointer-events-none bg-[radial-gradient(90%_70%_at_100%_0%,rgb(255_255_255/0.16),transparent_60%)]" />
      <div aria-hidden="true" className="absolute inset-0 bg-dot-grid opacity-25 pointer-events-none" />
      <div className="sticky top-0 min-h-screen flex flex-col justify-center gap-9 px-12 xl:px-16 py-12">
        <div>
          <div className="flex items-center justify-between gap-6 max-w-md">
            <Brand />
            <SteveCharacter mood="happy" size={96} className="shrink-0 drop-shadow-xl" />
          </div>
          <h2 className="mt-6 text-5xl xl:text-6xl font-black text-white leading-[1.02] tracking-tight">
            Learn smarter,<br />
            <span className="underline decoration-yellow-300 decoration-[6px] underline-offset-[10px]">not longer.</span>
          </h2>
          <p className="mt-6 max-w-md text-lg text-white leading-relaxed">
            Study plans that adapt to you, quizzes that show what to revise, and progress you can actually see.
          </p>
        </div>

        <ol className="relative space-y-2 max-w-md">
          {/* the trail between the coins */}
          <span aria-hidden="true" className="absolute left-[1.95rem] top-6 bottom-6 border-l-4 border-dashed border-white/45" />
          {HIGHLIGHTS.map((h, i) => {
            const Icon = h.icon;
            const on = reduceMotion || i === active;
            return (
              <li key={h.title} className="relative" style={topicVars(HIGHLIGHT_TOPICS[i])}>
                <AnimatePresence>
                  {!reduceMotion && i === active && (
                    <motion.div
                      layoutId="highlight-bg"
                      className="absolute inset-0 rounded-2xl bg-black/25"
                      transition={{ type: 'spring', stiffness: 260, damping: 30 }}
                    />
                  )}
                </AnimatePresence>
                <div className="relative flex gap-4 px-3.5 py-3">
                  <span className={`path-node shrink-0 h-12 w-12 !border-b-4 transition-colors duration-500 ${on ? 'game-grad ring-4 ring-white/80' : 'bg-white text-slate-700'}`}>
                    <Icon className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="font-extrabold text-white">{h.title}</p>
                    <p className="text-sm leading-relaxed text-white">{h.body}</p>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>

        <div className="max-w-xs hidden [@media(min-height:1000px)]:block">
          <SamplePreview />
        </div>
      </div>
    </aside>
  );
}

export function AuthCard(props) {
  return NewAuth ? <Suspense fallback={<div className="min-h-screen" />}><NewAuth {...props} /></Suspense> : <OldAuthCard {...props} />;
}

function OldAuthCard({ title, subtitle, children, footerText, footerLinkText, footerLinkTo }) {
  return (
    <div className="flex-1 w-full grid grid-cols-[minmax(0,1fr)] lg:grid-cols-2 bg-app-bg">
      <BrandPanel />

      <div className="relative flex flex-col items-center justify-start lg:justify-center px-4 py-6 sm:px-8 lg:py-12 overflow-clip">
        <div aria-hidden="true" className="absolute inset-0 bg-dot-grid opacity-30 pointer-events-none lg:hidden" />
        <div aria-hidden="true" className="absolute -top-24 right-0 w-72 h-72 rounded-full bg-accent-2/15 blur-3xl pointer-events-none" />
        <div aria-hidden="true" className="absolute -bottom-32 -left-24 w-80 h-80 rounded-full bg-sage-accent/10 blur-3xl pointer-events-none" />
        <div aria-hidden="true" className="absolute top-1/2 right-[-6rem] w-56 h-56 rounded-full bg-sage-accent/[0.07] blur-3xl pointer-events-none" />
        {/* Mobile / tablet: the brand panel collapses to a gradient strip with Steve */}
        <div className="lg:hidden game-hero relative w-full max-w-md mb-5 px-4 py-4" style={topicVars(PANEL_TOPIC)}>
          <div className="relative flex items-center justify-between gap-3">
            <div className="min-w-0">
              <Brand compact />
              <p className="mt-3 text-2xl font-black text-white leading-[1.1] tracking-tight">
                Learn smarter,{' '}
                <span className="underline decoration-yellow-300 decoration-4 underline-offset-[6px]">not longer.</span>
              </p>
            </div>
            <SteveCharacter mood="happy" size={64} className="shrink-0" />
          </div>
        </div>

        <div className="auth-scope game-card relative w-full max-w-md min-w-0 overflow-hidden p-5 pt-7 sm:p-8 sm:pt-10 shadow-2xl shadow-black/40">
          <span aria-hidden="true" className="game-grad-bright absolute inset-x-0 top-0 h-2" style={topicVars(PANEL_TOPIC)} />
          <div>
            <h1 className="text-2xl sm:text-3xl font-black text-text-main tracking-tight">{title}</h1>
            {subtitle && <p className="mt-2 text-sm text-text-muted">{subtitle}</p>}
          </div>

          <div className="mt-6">{children}</div>

          {(footerText || footerLinkText) && (
            <div className="mt-6 pt-6 border-t border-card-border text-center">
              <p className="text-sm text-text-muted">
                {footerText}{' '}
                <Link to={footerLinkTo} className="font-semibold text-accent-ink hover:text-accent-ink/80 underline-offset-4 hover:underline transition-colors">
                  {footerLinkText}
                </Link>
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
