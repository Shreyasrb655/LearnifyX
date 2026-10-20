import React from 'react';
import { Link } from 'react-router';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ArrowRight, Brain, Target, Sparkles, CheckCircle2, GraduationCap, ListChecks, TrendingUp, ChevronDown,
} from 'lucide-react';

const FEATURES = [
  {
    title: 'Adaptive Learning',
    description: 'Content adjusts to your performance, so you spend time on what you have not mastered yet.',
    icon: Brain,
  },
  {
    title: 'Goal Oriented',
    description: 'Recommendations point you to the next topic worth studying, one clear step at a time.',
    icon: Target,
  },
  {
    title: 'Real-time Progress',
    description: 'Instant quiz feedback and progress tracking show how far you have come in every subject.',
    icon: CheckCircle2,
  },
];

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

// Static mock of the student view, clearly labelled as a sample.
function HeroPreview() {
  return (
    <div className="relative mx-auto w-full max-w-sm">
      <div aria-hidden="true" className="absolute -inset-6 rounded-[2rem] bg-gradient-to-br from-sage-accent/30 to-accent-2/30 blur-2xl" />
      <div className="relative rounded-3xl border border-card-border bg-card-bg p-6 shadow-2xl shadow-black/40 ring-1 ring-white/5">
        <span className="absolute top-4 right-4 text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-app-bg/70 text-text-muted border border-card-border">
          Sample
        </span>
        <p className="text-xs font-bold uppercase tracking-wider text-text-muted">Database Management Systems</p>
        <p className="mt-2 text-xl font-extrabold text-text-main">Quiz 2 · Normalization</p>
        <div className="mt-5 space-y-2.5">
          {[
            { label: '3NF removes transitive dependencies', ok: true },
            { label: 'BCNF allows partial dependencies', ok: false },
            { label: 'A candidate key is minimal', ok: true },
          ].map((q) => (
            <div key={q.label} className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 text-sm ${q.ok ? 'border-sage-accent/40 bg-sage-accent/10 text-text-main' : 'border-card-border bg-app-bg/60 text-text-muted'}`}>
              <span className={`h-5 w-5 shrink-0 rounded-full flex items-center justify-center ${q.ok ? 'bg-sage-accent text-white' : 'border border-card-border'}`}>
                {q.ok && <CheckCircle2 className="h-3.5 w-3.5" />}
              </span>
              {q.label}
            </div>
          ))}
        </div>
        <div className="mt-5">
          <div className="flex justify-between text-xs text-text-muted">
            <span>Subject progress</span><span className="font-semibold text-text-main">68%</span>
          </div>
          <div className="mt-2 h-2 rounded-full bg-app-bg overflow-hidden">
            <div className="h-full w-[68%] rounded-full bg-gradient-to-r from-sage-accent to-accent-2" />
          </div>
        </div>
      </div>
    </div>
  );
}

const LandingPage = () => {
  const fadeUp = useFadeUp();

  return (
    <div className="flex flex-col min-h-[calc(100vh-4rem)]">
      {/* Hero */}
      <section className="relative overflow-hidden flex-1 flex items-center py-16 sm:py-20 lg:py-28 bg-gradient-to-b from-sidebar-bg via-app-bg to-app-bg">
        <div aria-hidden="true" className="absolute inset-0 bg-dot-grid opacity-50 [mask-image:radial-gradient(ellipse_at_center,black_40%,transparent_80%)]" />
        <div aria-hidden="true" className="absolute -top-40 -left-32 w-[32rem] h-[32rem] rounded-full bg-sage-accent/20 blur-3xl" />
        <div aria-hidden="true" className="absolute top-1/4 right-[-8rem] w-[34rem] h-[34rem] rounded-full bg-accent-2/20 blur-3xl" />
        <div aria-hidden="true" className="absolute bottom-[-12rem] left-1/3 w-[26rem] h-[26rem] rounded-full bg-sage-accent/10 blur-3xl" />
        <FloatingShapes />

        <div className="relative w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-[1.15fr_1fr] gap-14 lg:gap-12 items-center">
          <div className="text-center lg:text-left">
            <motion.div {...fadeUp(0)} className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-accent-2/40 bg-accent-2/10 text-sm font-semibold text-text-main mb-7">
              <Sparkles className="w-4 h-4 text-accent-2" />
              Welcome to the future of learning
            </motion.div>

            <motion.h1 {...fadeUp(0.08)} className="text-5xl sm:text-6xl lg:text-7xl font-black text-text-main tracking-tight leading-[0.98] mb-7">
              Learn smarter.<br />
              <span className="bg-gradient-to-r from-sage-accent to-accent-2 bg-clip-text text-transparent">Learn your way.</span>
            </motion.h1>

            <motion.p {...fadeUp(0.16)} className="max-w-xl mx-auto lg:mx-0 text-lg sm:text-xl text-text-muted mb-10 leading-relaxed">
              Personalized learning that adapts to your pace. Master your semester through intelligent quizzes, focused materials and real-time feedback.
            </motion.p>

            <motion.div {...fadeUp(0.24)} className="flex flex-col sm:flex-row gap-3 sm:gap-4 justify-center lg:justify-start items-stretch sm:items-center">
              <Link
                to="/register"
                className="group inline-flex items-center justify-center gap-2 px-8 py-4 text-base font-bold text-white rounded-xl bg-gradient-to-r from-sage-accent to-accent-2 shadow-lg shadow-accent-2/25 transition-all hover:brightness-110 hover:shadow-xl hover:shadow-accent-2/30 motion-safe:hover:-translate-y-0.5"
              >
                Start Learning Free
                <ArrowRight className="w-5 h-5 transition-transform motion-safe:group-hover:translate-x-1" />
              </Link>
              <Link
                to="/login"
                className="inline-flex items-center justify-center px-8 py-4 text-base font-semibold text-text-main rounded-xl border border-card-border bg-card-bg/60 backdrop-blur hover:bg-card-bg hover:border-sage-accent/50 transition-colors"
              >
                Sign In
              </Link>
            </motion.div>

            <motion.div {...fadeUp(0.3)} className="mt-7">
              <a href="#how-it-works" className="group inline-flex items-center gap-1.5 text-sm font-semibold text-text-muted hover:text-text-main transition-colors">
                See how it works
                <ChevronDown className="w-4 h-4 text-accent-2 transition-transform motion-safe:group-hover:translate-y-0.5" />
              </a>
            </motion.div>
          </div>

          <motion.div {...fadeUp(0.2)}>
            <HeroPreview />
          </motion.div>
        </div>
      </section>

      {/* Benefits */}
      <section className="relative py-20 sm:py-28 bg-sidebar-bg border-y border-card-border overflow-hidden">
        <div aria-hidden="true" className="absolute -top-24 right-1/4 w-96 h-64 rounded-full bg-accent-2/10 blur-3xl" />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div {...fadeUp(0, true)} className="max-w-2xl mb-14">
            <p className="text-sm font-bold uppercase tracking-widest text-accent-2">Why LearnifyX</p>
            <h2 className="mt-3 text-4xl sm:text-5xl font-black text-text-main tracking-tight leading-[1.05]">Platform Benefits</h2>
            <p className="mt-4 text-lg text-text-muted">Everything you need to accelerate your learning journey.</p>
          </motion.div>

          <div className="grid md:grid-cols-3 gap-6">
            {FEATURES.map((feature, i) => (
              <motion.div key={feature.title} {...fadeUp(i * 0.1, true)}>
                <div className="group relative h-full p-7 rounded-2xl bg-card-bg border border-card-border shadow-lg shadow-black/20 transition-all duration-300 hover:border-sage-accent/50 hover:shadow-xl hover:shadow-sage-accent/10 motion-safe:hover:-translate-y-1">
                <div className="w-12 h-12 rounded-xl flex items-center justify-center mb-6 bg-gradient-to-br from-sage-accent to-accent-2 shadow-lg shadow-accent-2/20">
                  <feature.icon className="w-6 h-6 text-white" />
                </div>
                <h3 className="text-xl font-extrabold text-text-main mb-3">{feature.title}</h3>
                <p className="text-text-muted leading-relaxed">{feature.description}</p>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="relative py-20 sm:py-28 scroll-mt-20 overflow-hidden">
        <div aria-hidden="true" className="absolute inset-0 bg-dot-grid opacity-30" />
        <div aria-hidden="true" className="absolute top-1/3 -left-40 w-[28rem] h-[28rem] rounded-full bg-sage-accent/10 blur-3xl" />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div {...fadeUp(0, true)} className="max-w-2xl mb-14">
            <p className="text-sm font-bold uppercase tracking-widest text-sage-accent">How it works</p>
            <h2 className="mt-3 text-4xl sm:text-5xl font-black text-text-main tracking-tight leading-[1.05]">From sign-up to your own study path.</h2>
          </motion.div>
          <ol className="grid md:grid-cols-3 gap-6">
            {STEPS.map((step, i) => (
              <motion.li key={step.title} {...fadeUp(i * 0.12, true)} className="relative flex gap-4 p-6 rounded-2xl border border-card-border bg-card-bg/70 backdrop-blur transition-colors hover:border-accent-2/50">
                <span className="shrink-0 h-10 w-10 rounded-full flex items-center justify-center text-sm font-black text-white bg-gradient-to-br from-sage-accent to-accent-2">
                  {i + 1}
                </span>
                <div>
                  <h3 className="font-extrabold text-text-main flex items-center gap-2">
                    <step.icon className="w-4 h-4 text-accent-2" />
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
      <section className="px-4 sm:px-6 lg:px-8 pb-20 sm:pb-28">
        <motion.div
          {...fadeUp(0, true)}
          className="relative max-w-5xl mx-auto overflow-hidden rounded-3xl p-[1px] bg-gradient-to-r from-sage-accent to-accent-2"
        >
          <div className="relative rounded-[calc(1.5rem-1px)] bg-card-bg px-6 py-12 sm:px-12 sm:py-16 text-center overflow-hidden">
            <div aria-hidden="true" className="absolute inset-0 bg-dot-grid opacity-40" />
            <div aria-hidden="true" className="absolute -top-24 left-1/2 -translate-x-1/2 w-96 h-48 rounded-full bg-accent-2/25 blur-3xl" />
            <h2 className="relative text-3xl sm:text-5xl font-black text-text-main tracking-tight leading-[1.05]">
              Your semester, <span className="bg-gradient-to-r from-sage-accent to-accent-2 bg-clip-text text-transparent">sorted.</span>
            </h2>
            <p className="relative mt-4 max-w-xl mx-auto text-lg text-text-muted">
              Create your free account and get your subjects, quizzes and progress in one place.
            </p>
            <Link
              to="/register"
              className="group relative mt-8 inline-flex items-center justify-center gap-2 px-8 py-4 text-base font-bold text-white rounded-xl bg-gradient-to-r from-sage-accent to-accent-2 shadow-lg shadow-accent-2/25 transition-all hover:brightness-110 motion-safe:hover:-translate-y-0.5"
            >
              Start Learning Free
              <ArrowRight className="w-5 h-5 transition-transform motion-safe:group-hover:translate-x-1" />
            </Link>
          </div>
        </motion.div>
      </section>
    </div>
  );
};

export default LandingPage;
