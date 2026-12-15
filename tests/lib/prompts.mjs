// A prompt that leans on another question cannot be read alone.
export const LEANS_ON = /\b(above|below|previous|earlier|preceding|last|next|following|same)\s+(question|task|item|graph|table|example|one|tree|crowd)\b|\b(question|task|item|Q)\s*#?\d+\b|\bas (before|in the last)\b|\bsee (above|below)\b|^Visual: same/i;
