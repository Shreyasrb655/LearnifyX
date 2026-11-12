// Shared look and copy for lesson-flow step cards.

export const MAX_TRIES = 3;

// Steve's bubble only reacts; the card carries the actual hint, praise and explanation, so the two
// never show the same text.
export const CORRECT_REACTIONS = ['Nice one!', 'You got it!', 'Spot on!'];
export const WRONG_REACTION = 'Not quite. The hint on the card points the way.';
export const REVIEW_REACTION = 'Read the explanation on the card. Want to talk it through?';
export const PREDICT_RIGHT_REACTION = 'Good instinct!';
export const PREDICT_WRONG_REACTION = 'Interesting guess. See what really happens.';

// Keeps feedback clear of the fixed Back/Continue bar when it scrolls into view.
export const clearOfBar = { scrollMarginBottom: 'calc(var(--flow-bar-h, 88px) + 16px)', scrollMarginTop: '80px' };

export const card = 'bg-card-bg border border-card-border rounded-2xl p-6 sm:p-8';
export const eyebrow = 'flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-accent-ink mb-3';
export const primaryButton = 'px-6 py-2.5 rounded-full bg-sage-accent text-btn-primary-text font-semibold hover:bg-sage-accent/90 disabled:opacity-40 disabled:cursor-not-allowed';
