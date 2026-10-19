import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { BookOpen, Sparkles, Target, TrendingUp, GraduationCap } from 'lucide-react';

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

// Slow-drifting blurred shapes behind the brand panel.
function FloatingShapes({ still }) {
  const shapes = [
    { className: 'w-72 h-72 -top-16 -left-20 bg-sage-accent/20', x: [0, 30, 0], y: [0, 24, 0], d: 18 },
    { className: 'w-56 h-56 bottom-10 -right-16 bg-brand-500/15', x: [0, -24, 0], y: [0, -30, 0], d: 22 },
    { className: 'w-40 h-40 top-1/2 left-1/3 bg-btn-primary/5', x: [0, 18, 0], y: [0, -16, 0], d: 16 },
  ];
  return shapes.map((s, i) => (
    <motion.div
      key={i}
      aria-hidden="true"
      className={`absolute rounded-full blur-3xl pointer-events-none ${s.className}`}
      animate={still ? undefined : { x: s.x, y: s.y }}
      transition={{ duration: s.d, repeat: Infinity, ease: 'easeInOut' }}
    />
  ));
}

function Mark() {
  return (
    <span className="inline-flex p-2.5 rounded-xl bg-sage-accent/15 border border-sage-accent/25">
      <BookOpen className="w-6 h-6 text-sage-accent" />
    </span>
  );
}

// Static mock of a progress card, clearly labelled as a sample.
function SamplePreview() {
  return (
    <div className="relative rounded-2xl border border-card-border bg-card-bg/80 backdrop-blur p-5 shadow-xl shadow-black/30">
      <span className="absolute top-3 right-3 text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-app-bg/70 text-text-muted border border-card-border">
        Sample
      </span>
      <p className="text-xs text-text-muted">Data Structures · Quiz 3</p>
      <p className="mt-1 text-lg font-semibold text-text-main">8 / 10 correct</p>
      <div className="mt-3 h-2 rounded-full bg-app-bg overflow-hidden">
        <div className="h-full w-4/5 rounded-full bg-sage-accent" />
      </div>
      <p className="mt-3 text-xs text-text-muted">
        Next up: <span className="text-text-main font-medium">Binary search trees</span>
      </p>
    </div>
  );
}

function BrandPanel() {
  const reduceMotion = useReducedMotion();
  const [active, setActive] = useState(0);

  useEffect(() => {
    if (reduceMotion) return undefined;
    const id = setInterval(() => setActive((i) => (i + 1) % HIGHLIGHTS.length), ROTATE_MS);
    return () => clearInterval(id);
  }, [reduceMotion]);

  return (
    <aside className="hidden lg:block relative overflow-clip bg-sidebar-bg border-r border-card-border">
      <FloatingShapes still={reduceMotion} />
      <div className="sticky top-16 min-h-[calc(100vh-4rem)] flex flex-col justify-center gap-8 px-12 xl:px-16 py-10">
        <div>
          <div className="flex items-center gap-3">
            <Mark />
            <span className="text-2xl font-bold text-text-main tracking-tight">LearnifyX</span>
          </div>
          <h2 className="mt-6 text-4xl font-extrabold text-text-main leading-tight tracking-tight">
            Learn smarter,<br />
            <span className="text-sage-accent">not longer.</span>
          </h2>
          <p className="mt-4 max-w-md text-text-muted leading-relaxed">
            Study plans that adapt to you, quizzes that show what to revise, and progress you can actually see.
          </p>
        </div>

        <ul className="space-y-1 max-w-md">
          {HIGHLIGHTS.map((h, i) => {
            const Icon = h.icon;
            const on = !reduceMotion && i === active;
            return (
              <li key={h.title} className="relative">
                <AnimatePresence>
                  {on && (
                    <motion.div
                      layoutId="highlight-bg"
                      className="absolute inset-0 rounded-2xl bg-card-bg border border-sage-accent/30"
                      transition={{ type: 'spring', stiffness: 260, damping: 30 }}
                    />
                  )}
                </AnimatePresence>
                <div className="relative flex gap-4 px-3.5 py-3">
                  <span className={`shrink-0 h-10 w-10 rounded-xl flex items-center justify-center transition-colors duration-500 ${on ? 'bg-sage-accent text-btn-primary-text' : 'bg-card-bg text-sage-accent border border-card-border'}`}>
                    <Icon className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="font-semibold text-text-main">{h.title}</p>
                    <p className={`text-sm leading-relaxed transition-colors duration-500 ${on || reduceMotion ? 'text-text-muted' : 'text-text-muted/70'}`}>{h.body}</p>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>

        <div className="max-w-xs hidden [@media(min-height:1000px)]:block">
          <SamplePreview />
        </div>
      </div>
    </aside>
  );
}

export function AuthCard({ title, subtitle, children, footerText, footerLinkText, footerLinkTo }) {
  return (
    <div className="flex-1 w-full grid lg:grid-cols-2 bg-app-bg">
      <BrandPanel />

      <div className="relative flex flex-col items-center justify-start lg:justify-center px-4 py-6 sm:px-8 lg:py-12">
        {/* Mobile / tablet: brand panel collapses to a slim tagline strip */}
        <div className="lg:hidden w-full max-w-md mb-4 flex items-center gap-3 rounded-2xl border border-card-border bg-sidebar-bg px-4 py-3">
          <span className="shrink-0 h-8 w-8 rounded-lg bg-sage-accent/15 flex items-center justify-center">
            <Sparkles className="h-4 w-4 text-sage-accent" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-text-main leading-tight">Learn smarter, not longer.</p>
            <p className="text-xs text-text-muted truncate">Adaptive paths, quizzes and progress tracking</p>
          </div>
        </div>

        <div className="auth-scope relative w-full max-w-md bg-card-bg border border-card-border p-6 sm:p-8 rounded-3xl shadow-2xl shadow-black/40">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-text-main tracking-tight">{title}</h1>
            {subtitle && <p className="mt-2 text-sm text-text-muted">{subtitle}</p>}
          </div>

          <div className="mt-6">{children}</div>

          {(footerText || footerLinkText) && (
            <div className="mt-6 pt-6 border-t border-card-border text-center">
              <p className="text-sm text-text-muted">
                {footerText}{' '}
                <Link to={footerLinkTo} className="font-semibold text-sage-accent hover:text-sage-accent/80 underline-offset-4 hover:underline transition-colors">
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
