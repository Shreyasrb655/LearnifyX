import React, { useCallback, useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  BookOpen, Bot, ChevronLeft, ChevronRight, Flame, Lightbulb, Medal, Sparkles, Target, Trophy,
} from 'lucide-react';

const AUTO_ADVANCE_MS = 6500;
const SWIPE_THRESHOLD = 60;
const EASE = [0.22, 1, 0.36, 1];

// Small "Sample" tag so the mock visuals are never mistaken for real data.
function SampleTag() {
  return (
    <span className="absolute top-4 right-4 text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-app-bg/70 text-text-muted border border-card-border">
      Sample
    </span>
  );
}

function VisualCard({ children }) {
  return (
    <div className="relative mx-auto w-full max-w-sm">
      <div aria-hidden="true" className="absolute -inset-6 rounded-[2rem] bg-gradient-to-br from-sage-accent/30 to-accent-2/30 blur-2xl" />
      <div className="relative rounded-3xl border border-card-border bg-card-bg p-5 sm:p-6 shadow-2xl shadow-black/40 ring-1 ring-white/5">
        <SampleTag />
        {children}
      </div>
    </div>
  );
}

function SyllabusVisual() {
  return (
    <VisualCard>
      <p className="text-xs font-bold uppercase tracking-wider text-text-muted">Your syllabus</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {['ISE', 'Semester 4'].map((chip) => (
          <span key={chip} className="text-xs font-semibold px-2.5 py-1 rounded-full border border-sage-accent/40 bg-sage-accent/10 text-text-main">{chip}</span>
        ))}
      </div>
      <div className="mt-5 space-y-2.5">
        {[
          { name: 'Database Management Systems', pct: 68 },
          { name: 'Artificial Intelligence', pct: 42 },
        ].map((s) => (
          <div key={s.name} className="rounded-xl border border-card-border bg-app-bg/60 px-3 py-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-text-main">
              <BookOpen className="h-4 w-4 shrink-0 text-accent-2" />
              <span className="truncate">{s.name}</span>
            </div>
            <div className="mt-2 h-1.5 rounded-full bg-app-bg overflow-hidden">
              <div className="h-full rounded-full bg-gradient-to-r from-sage-accent to-accent-2" style={{ width: `${s.pct}%` }} />
            </div>
          </div>
        ))}
      </div>
    </VisualCard>
  );
}

function SteveVisual() {
  return (
    <VisualCard>
      <div className="flex items-center gap-2.5">
        <span className="h-9 w-9 rounded-full flex items-center justify-center bg-gradient-to-br from-sage-accent to-accent-2">
          <Bot className="h-5 w-5 text-white" />
        </span>
        <div>
          <p className="text-sm font-extrabold text-text-main">Steve</p>
          <p className="text-xs text-text-muted">Normalization · DBMS</p>
        </div>
      </div>
      <div className="mt-5 space-y-3 text-sm">
        <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-sage-accent/20 border border-sage-accent/30 px-3 py-2 text-text-main">
          I'm stuck on this 3NF question.
        </p>
        <div className="max-w-[90%] rounded-2xl rounded-bl-md bg-app-bg/70 border border-card-border px-3 py-2 text-text-main">
          <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-accent-2">
            <Lightbulb className="h-3.5 w-3.5" /> Hint
          </p>
          <p className="mt-1 text-text-muted">Look for a non-key column that depends on another non-key column.</p>
        </div>
      </div>
    </VisualCard>
  );
}

function GapsVisual() {
  return (
    <VisualCard>
      <p className="text-xs font-bold uppercase tracking-wider text-text-muted">Your evaluation</p>
      <p className="mt-2 text-lg font-extrabold text-text-main">Topic strengths</p>
      <div className="mt-4 space-y-3">
        {[
          { name: 'ER modelling', pct: 86, strong: true },
          { name: 'SQL queries', pct: 71, strong: true },
          { name: 'Normalization', pct: 38, strong: false },
          { name: 'Transactions', pct: 29, strong: false },
        ].map((t) => (
          <div key={t.name}>
            <div className="flex justify-between text-xs">
              <span className="text-text-main font-semibold">{t.name}</span>
              <span className={t.strong ? 'text-positive font-bold' : 'text-accent-2 font-bold'}>{t.strong ? 'Strong' : 'Focus'}</span>
            </div>
            <div className="mt-1.5 h-1.5 rounded-full bg-app-bg overflow-hidden">
              <div className={`h-full rounded-full ${t.strong ? 'bg-positive' : 'bg-accent-2'}`} style={{ width: `${t.pct}%` }} />
            </div>
          </div>
        ))}
      </div>
      <p className="mt-4 flex items-center gap-1.5 text-xs font-semibold text-text-muted">
        <Target className="h-3.5 w-3.5 text-accent-2" /> Next up: Normalization
      </p>
    </VisualCard>
  );
}

function RewardsVisual() {
  return (
    <VisualCard>
      <div className="flex items-center justify-between gap-3 pr-14">
        <p className="text-lg font-extrabold text-text-main">Level 7</p>
        <span className="inline-flex items-center gap-1 text-sm font-bold text-text-main">
          <Flame className="h-4 w-4 text-accent-2" /> 12-day streak
        </span>
      </div>
      <div className="mt-3">
        <div className="flex justify-between text-xs text-text-muted">
          <span>XP</span><span className="font-semibold text-text-main">1,840 / 2,000</span>
        </div>
        <div className="mt-1.5 h-2 rounded-full bg-app-bg overflow-hidden">
          <div className="h-full w-[92%] rounded-full bg-gradient-to-r from-sage-accent to-accent-2" />
        </div>
      </div>
      <p className="mt-5 text-xs font-bold uppercase tracking-wider text-text-muted">Badges</p>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {[
          { label: 'First quiz', icon: Medal },
          { label: 'Topic master', icon: Trophy },
          { label: 'New Steve skin', icon: Sparkles },
        ].map((b) => (
          <div key={b.label} className="flex flex-col items-center gap-1.5 rounded-xl border border-card-border bg-app-bg/60 px-2 py-3 text-center">
            <b.icon className="h-5 w-5 text-accent-2" />
            <span className="text-[11px] font-semibold leading-tight text-text-main">{b.label}</span>
          </div>
        ))}
      </div>
    </VisualCard>
  );
}

const SLIDES = [
  {
    title: 'Learn your syllabus, your way',
    description: 'LearnifyX adapts to you: interactive, Brilliant-style learning mapped to your exact branch and semester.',
    Visual: SyllabusVisual,
  },
  {
    title: 'Meet Steve, your AI tutor',
    description: "Steve explains every topic with worked examples, drops hints when you're stuck, and keeps it fun, grounded in your actual coursework.",
    Visual: SteveVisual,
  },
  {
    title: 'A quick test that finds your gaps',
    description: 'A short, mixed-format evaluation pinpoints your weak and strong topics, then builds a personalized learning path.',
    Visual: GapsVisual,
  },
  {
    title: 'Earn XP, unlock rewards',
    description: 'Track progress, keep streaks, earn badges, and unlock new Steve skins as you master topics.',
    Visual: RewardsVisual,
  },
];

// Carousel: auto-advances (paused on hover/focus, off for reduced motion),
// with arrows, dots, arrow keys and swipe. All slides share one grid cell so
// the height never jumps between slides.
const LandingSlides = () => {
  const reduceMotion = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [paused, setPaused] = useState(false);
  const count = SLIDES.length;

  const goTo = useCallback((next, dir) => {
    setDirection(dir);
    setIndex(((next % count) + count) % count);
  }, [count]);
  const next = useCallback(() => goTo(index + 1, 1), [goTo, index]);
  const prev = useCallback(() => goTo(index - 1, -1), [goTo, index]);

  useEffect(() => {
    if (reduceMotion || paused) return undefined;
    const id = setTimeout(next, AUTO_ADVANCE_MS);
    return () => clearTimeout(id);
  }, [index, paused, reduceMotion, next]);

  const onKeyDown = (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); next(); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); prev(); }
  };

  const onDragEnd = (_e, info) => {
    if (info.offset.x < -SWIPE_THRESHOLD) next();
    else if (info.offset.x > SWIPE_THRESHOLD) prev();
  };

  const arrowClass = 'h-11 w-11 shrink-0 inline-flex items-center justify-center rounded-full border border-card-border bg-card-bg/70 backdrop-blur text-text-main hover:border-sage-accent/60 hover:bg-card-bg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-sage-accent';

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label="What LearnifyX does"
      tabIndex={0}
      onKeyDown={onKeyDown}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="relative focus:outline-none"
    >
      <motion.div
        drag="x"
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.25}
        dragMomentum={false}
        onDragEnd={onDragEnd}
        className="grid grid-cols-[minmax(0,1fr)] cursor-grab active:cursor-grabbing"
      >
        {SLIDES.map((slide, i) => {
          const active = i === index;
          return (
            <motion.div
              key={slide.title}
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} of ${count}`}
              aria-hidden={!active}
              initial={false}
              animate={{ opacity: active ? 1 : 0, x: active || reduceMotion ? 0 : (i < index ? -40 : 40) * direction }}
              transition={{ duration: reduceMotion ? 0 : 0.5, ease: EASE }}
              className={`[grid-area:1/1] grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[1.15fr_1fr] gap-10 lg:gap-12 items-center ${active ? '' : 'pointer-events-none invisible'}`}
            >
              <div className="text-center lg:text-left select-none min-w-0">
                <p className="text-sm font-bold uppercase tracking-widest text-accent-2">
                  {String(i + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}
                </p>
                <h2 className="mt-4 text-3xl min-[400px]:text-4xl sm:text-5xl lg:text-6xl font-black text-text-main tracking-tight leading-[1.05] break-words">
                  {slide.title}
                </h2>
                <p className="mt-5 max-w-xl mx-auto lg:mx-0 text-lg sm:text-xl text-text-muted leading-relaxed">
                  {slide.description}
                </p>
              </div>
              <div className="select-none">
                <slide.Visual />
              </div>
            </motion.div>
          );
        })}
      </motion.div>

      <div className="mt-10 sm:mt-12 flex items-center justify-center lg:justify-start gap-4">
        <button type="button" onClick={prev} aria-label="Previous slide" className={arrowClass}>
          <ChevronLeft className="h-5 w-5" />
        </button>
        <div className="flex items-center gap-2">
          {SLIDES.map((slide, i) => (
            <button
              key={slide.title}
              type="button"
              onClick={() => goTo(i, i > index ? 1 : -1)}
              aria-label={`Go to slide ${i + 1}: ${slide.title}`}
              aria-current={i === index ? 'true' : undefined}
              className="p-1.5 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-sage-accent"
            >
              <span className={`block h-2 rounded-full transition-all duration-300 ${i === index ? 'w-8 bg-gradient-to-r from-sage-accent to-accent-2' : 'w-2 bg-card-border hover:bg-text-muted'}`} />
            </button>
          ))}
        </div>
        <button type="button" onClick={next} aria-label="Next slide" className={arrowClass}>
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
};

export default LandingSlides;
