import { Link } from 'react-router';
import { BookOpen } from 'lucide-react';

const SIZES = {
  sm: { mark: 'p-1.5 rounded-lg', icon: 'w-4 h-4', word: 'text-lg' },
  md: { mark: 'p-2 rounded-lg', icon: 'w-5 h-5', word: 'text-xl' },
  lg: { mark: 'p-2.5 rounded-xl', icon: 'w-6 h-6', word: 'text-2xl' },
};

// The one LearnifyX logo: blue -> violet book mark plus wordmark. Pass `to` to make it a home link.
// wordmarkClassName: extra classes for the word (e.g. hide it on the narrowest phones).
export default function Logo({ size = 'md', to, wordmark = true, className = '', wordmarkClassName = '', onClick }) {
  const s = SIZES[size] ?? SIZES.md;
  const content = (
    <>
      <span className={`inline-flex shrink-0 bg-gradient-to-br from-sage-accent to-accent-2 shadow-lg shadow-sage-accent/20 transition-transform motion-safe:group-hover:scale-105 ${s.mark}`}>
        <BookOpen className={`${s.icon} text-white`} aria-hidden="true" />
      </span>
      {wordmark && <span className={`${s.word} font-extrabold tracking-tight text-text-main ${wordmarkClassName}`}>LearnifyX</span>}
    </>
  );
  const classes = `inline-flex items-center gap-2.5 group ${className}`;

  if (!to) return <span className={classes}>{content}</span>;
  return (
    <Link to={to} onClick={onClick} className={classes} aria-label="LearnifyX home">
      {content}
    </Link>
  );
}
