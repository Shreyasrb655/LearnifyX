/**
 * Phase 12: which YouTube channels to trust. REPUTABLE channels get a small ranking bonus (and the
 * catalogue is picked only from them); DENIED channels and compilation/re-upload videos never show.
 */
export const REPUTABLE = [
  'neso academy', 'gate smashers', 'freecodecamp.org', 'alex the analyst', 'maven analytics', 'database star',
  'becoming a data scientist', 'fireship', 'kenji explains', 'programming with mosh', 'bro code', 'codebasics', 'socratica',
  'decomplexify', 'cmu database group', "jenny's lectures cs it", 'statquest with josh starmer', '3blue1brown',
  'dr. trefor bazett', 'veritasium', 'bbc ideas', 'mit opencourseware', 'steve brunton', 'khan academy', 'mahesh huddar',
  'julia galef', 'ted-ed', 'crashcourse', 'ritvikmath', 'zedstatistics', 'serrano.academy', 'ibm technology', 'computerphile',
  'nptel iit bombay', 'nptel', 'nptel-noc iitm', 'stanford online', 'harvard online', 'mathematicalmonk', 'the organic chemistry tutor',
  'krista king', 'ashley hodgson', 'very normal', 'luke barousse', 'techtfq', 'ankit bansal', 'kudvenkat', 'stanford cs221',
  'mit 6.034', 'cs50', 'sentdex', 'deeplearningai', 'google for developers', 'john levine', 'abdul bari', 'william fiset',
  'reducible', 'simplilearn', 'edureka!', 'intellipaat', 'great learning', 'tutorialspoint', 'geeksforgeeks',
  'studytonight', 'sudhakar atchala', '5 minutes engineering', 'nptelhrd', 'nptel iit delhi', 'nptel-courses', 'knowledgegate by sanchit sir',
  'dave churchill', 'cs 188 (artificial intelligence) at uc berkeley', 'trevtutor', 'krish naik', 'dr. daniel soper', "ghislain fourny's lectures",
  'geeksforgeeks gate english', 'lucid software', 'apna college', 'udacity', 'kilian weinberger', 'caltech', 'stanford',
  'bytebytego', 'hussein nasser', 'be a better dev', 'sebastian lague', 'tbs education', 'education 4u', 'easy engineering classes', 'knowledge gate', 'sundeep saradhi kanthety',
];

// Re-upload / compilation channels (seen in the fallback: KNOWLEDGE TREE re-uploads IIT lectures).
export const DENIED_CHANNELS = ['knowledge tree'];
const COMPILATION_WORDS = ['compilation', 're-upload', 'reupload', 're upload', 'all lectures', 'full playlist', 'mashup'];

const norm = (s) => String(s || '').trim().toLowerCase();
export const isReputable = (channel) => REPUTABLE.includes(norm(channel));
export function isDenied(channel, title = '') {
  const c = norm(channel);
  const t = norm(title);
  return DENIED_CHANNELS.includes(c) || COMPILATION_WORDS.some((w) => c.includes(w) || t.includes(w));
}

/** YouTube Shorts: under 2 minutes or tagged #shorts. */
export function isShort(durationSec, title = '', description = '') {
  return (durationSec != null && durationSec < 120) || /#shorts?\b/i.test(`${title} ${description}`);
}

// English only: titles that say they are in another language.
const OTHER_LANGUAGES = ['hindi', 'tamil', 'telugu', 'kannada', 'malayalam', 'bangla', 'bengali', 'marathi', 'urdu', 'gujarati', 'in arabic', 'español', 'espanol'];
export const isNonEnglish = (title = '') => OTHER_LANGUAGES.some((w) => String(title).toLowerCase().includes(w));
