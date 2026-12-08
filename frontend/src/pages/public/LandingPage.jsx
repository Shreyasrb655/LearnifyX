import React from 'react';
import { Link } from 'react-router';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, GraduationCap, ListChecks, TrendingUp } from 'lucide-react';
import LandingSlides from '../../components/landing/LandingSlides.jsx';
import SteveCharacter from '../../components/steve/SteveCharacter.jsx';
import { topicVars } from '../../components/scene/topicTheme';

// Phase 15 Part 2: the three steps wear lesson topic colours (SQL, Bayes, ML), like path nodes.
const STEP_TOPICS = [42, 49, 50];

const STEPS = [
  {
    title: 'Sign up',
    description: 'Tell us your branch, semester and cycle, and your subjects are matched to you automatically.',
    icon: GraduationCap,
  },
  {
    title: 'Take a quick diagnostic',
    description: 'A short quiz on your subjects shows what you already know and where the gaps are.',
    icon: ListChecks,
  },
  {
    title: 'Follow your path',
    description: 'Get recommendations on what to study next and watch your progress grow with every quiz.',
    icon: TrendingUp,
  },
];

const EASE = [0.22, 1, 0.36, 1];

// Fade-up that runs on mount (hero) or when scrolled into view (sections).
function useFadeUp() {
  const reduceMotion = useReducedMotion();
  return (delay = 0, onScroll = false) => {
    if (reduceMotion) return {};
    const target = { opacity: 1, y: 0, transition: { duration: 0.6, delay, ease: EASE } };
    return onScroll
      ? { initial: { opacity: 0, y: 24 }, whileInView: target, viewport: { once: true, amount: 0.3 } }
      : { initial: { opacity: 0, y: 16 }, animate: target };
  };
}

// Faint geometric outlines that drift slowly behind the hero.
const SHAPES = [
  { kind: 'ring', className: 'top-[6%] left-[2%] w-16 h-16', drift: { y: [0, -18, 0], rotate: [0, 20, 0] }, d: 14 },
  { kind: 'square', className: 'top-[22%] right-[8%] w-10 h-10', drift: { y: [0, 16, 0], rotate: [12, 57, 12] }, d: 18 },
  { kind: 'plus', className: 'bottom-[8%] left-[3%] w-8 h-8', drift: { y: [0, -14, 0], rotate: [0, 90, 0] }, d: 20 },
  { kind: 'triangle', className: 'bottom-[12%] right-[38%] w-12 h-12', drift: { y: [0, 12, 0], rotate: [0, -25, 0] }, d: 16 },
  { kind: 'ring', className: 'top-[8%] left-[46%] w-6 h-6', drift: { y: [0, 10, 0] }, d: 12 },
];

function ShapeSvg({ kind }) {
  const common = { fill: 'none', strokeWidth: 2, vectorEffect: 'non-scaling-stroke' };
  if (kind === 'ring') return <svg viewBox="0 0 40 40" className="w-full h-full"><circle cx="20" cy="20" r="17" stroke="var(--color-sage-accent)" {...common} /></svg>;
  if (kind === 'square') return <svg viewBox="0 0 40 40" className="w-full h-full"><rect x="4" y="4" width="32" height="32" rx="6" stroke="var(--color-accent-2)" {...common} /></svg>;
  if (kind === 'plus') return <svg viewBox="0 0 40 40" className="w-full h-full"><path d="M20 4v32M4 20h32" stroke="var(--color-accent-2)" strokeLinecap="round" {...common} /></svg>;
  return <svg viewBox="0 0 40 40" className="w-full h-full"><path d="M20 5 36 34H4Z" stroke="var(--color-sage-accent)" strokeLinejoin="round" {...common} /></svg>;
}

function FloatingShapes() {
  const reduceMotion = useReducedMotion();
  return SHAPES.map((s, i) => (
    <motion.div
      key={i}
      aria-hidden="true"
      className={`absolute pointer-events-none opacity-25 hidden sm:block ${s.className}`}
      animate={reduceMotion ? undefined : s.drift}
      transition={{ duration: s.d, repeat: Infinity, ease: 'easeInOut' }}
    >
      <ShapeSvg kind={s.kind} />
    </motion.div>
  ));
}

const LandingPage = () => {
  const fadeUp = useFadeUp();

  return (
    <div className="flex flex-col min-h-[calc(100vh-4rem)]">
      {/* Slides */}
      <section className="relative overflow-hidden flex-1 flex items-center py-14 sm:py-20 lg:py-24 bg-gradient-to-b from-sidebar-bg via-app-bg to-app-bg">
        <div aria-hidden="true" className="absolute inset-0 bg-dot-grid opacity-50 [mask-image:radial-gradient(ellipse_at_center,black_40%,transparent_80%)]" />
        <div aria-hidden="true" className="absolute -top-40 -left-32 w-[32rem] h-[32rem] rounded-full bg-sage-accent/20 blur-3xl" />
        <div aria-hidden="true" className="absolute top-1/4 right-[-8rem] w-[34rem] h-[34rem] rounded-full bg-accent-2/20 blur-3xl" />
        <div aria-hidden="true" className="absolute bottom-[-12rem] left-1/3 w-[26rem] h-[26rem] rounded-full bg-sage-accent/10 blur-3xl" />
        <FloatingShapes />

        <motion.div {...fadeUp(0)} className="relative w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <LandingSlides />
        </motion.div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="relative py-20 sm:py-28 scroll-mt-20 overflow-hidden bg-sidebar-bg border-y border-card-border">
        <div aria-hidden="true" className="absolute inset-0 bg-dot-grid opacity-30" />
        <div aria-hidden="true" className="absolute top-1/3 -left-40 w-[28rem] h-[28rem] rounded-full bg-sage-accent/10 blur-3xl" />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div {...fadeUp(0, true)} className="max-w-2xl mb-14">
            <p className="text-sm font-bold uppercase tracking-widest text-accent-ink">How it works</p>
            <h2 className="mt-3 text-4xl sm:text-5xl font-black text-text-main tracking-tight leading-[1.05]">From sign-up to your own study path.</h2>
          </motion.div>
          {/* Phase 15 Part 2: the steps are a learning path. Coins in lesson topic colours sit on a
              dashed trail (down the left on phones, across the top from md), each with its card. */}
          <ol className="game-surface relative grid gap-6 md:grid-cols-3 md:gap-8">
            <span aria-hidden="true" className="absolute left-[1.85rem] top-8 bottom-8 border-l-4 border-dashed border-card-border md:hidden" />
            <span aria-hidden="true" className="absolute hidden md:block left-[16%] right-[16%] top-[2.1rem] border-t-4 border-dashed border-card-border" />
            {STEPS.map((step, i) => (
              <motion.li key={step.title} {...fadeUp(i * 0.12, true)} style={topicVars(STEP_TOPICS[i])}
                className="relative flex gap-4 md:flex-col md:items-center md:gap-5">
                <span className="relative block shrink-0">
                  {i === 0 && (
                    // .path-tag sets position: relative, so an outer span does the placing
                    <span className="absolute -top-9 left-1/2 -translate-x-1/2 hidden md:block">
                      <span className="path-tag block px-2.5 py-0.5 text-xs uppercase tracking-wider">Start</span>
                    </span>
                  )}
                  <span className={`path-node game-grad h-[3.75rem] w-[3.75rem] text-2xl font-black ${i === 0 ? 'game-glow' : ''}`}>{i + 1}</span>
                </span>
                <div className="game-card min-w-0 flex-1 p-5 md:w-full md:text-center">
                  <h3 className="font-extrabold text-text-main flex items-center gap-2 md:justify-center">
                    <step.icon className="w-4 h-4 text-accent-ink" aria-hidden="true" />
                    {step.title}
                  </h3>
                  <p className="mt-1 text-sm text-text-muted leading-relaxed">{step.description}</p>
                </div>
              </motion.li>
            ))}
          </ol>
        </div>
      </section>

      {/* Final call to action */}
      <section className="px-4 sm:px-6 lg:px-8 py-20 sm:py-28">
        <motion.div
          {...fadeUp(0, true)}
          className="game-surface game-hero relative max-w-5xl mx-auto"
        >
          <div className="relative px-6 py-12 sm:px-12 sm:py-16 text-center">
            <SteveCharacter mood="happy" size={96} className="mx-auto mb-4" />
            <h2 className="relative text-3xl sm:text-5xl font-black text-white tracking-tight leading-[1.05]">
              Your semester, <span className="underline decoration-yellow-300 decoration-[6px] underline-offset-[10px]">sorted.</span>
            </h2>
            <p className="relative mt-5 max-w-xl mx-auto text-lg text-white">
              Create your free account and get your subjects, quizzes and progress in one place.
            </p>
            <div className="relative mt-8 flex flex-col sm:flex-row gap-3 sm:gap-4 justify-center items-stretch sm:items-center">
              <Link
                to="/register"
                className="game-btn game-btn-light group !px-8 !py-4 text-base"
              >
                Create account
                <ArrowRight className="w-5 h-5 transition-transform motion-safe:group-hover:translate-x-1" />
              </Link>
              <Link
                to="/login"
                className="inline-flex items-center justify-center px-8 py-4 text-base font-bold text-white rounded-2xl border-2 border-b-4 border-white/70 hover:bg-white/10 transition-colors"
              >
                Sign in
              </Link>
            </div>
          </div>
        </motion.div>
      </section>
    </div>
  );
};

export default LandingPage;
