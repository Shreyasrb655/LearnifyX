// The story lessons are off unless the build or the dev server is started with VITE_STORY_LESSONS=on.
export const STORY_LESSONS = import.meta.env.VITE_STORY_LESSONS === 'on';
