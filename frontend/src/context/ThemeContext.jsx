import React, { createContext, useCallback, useEffect, useLayoutEffect, useState } from 'react';

export const ThemeContext = createContext();

/**
 * Phase 1C A8: the admin pages' light / dark choice. Tailwind's `dark:` follows the class on <html> (see the
 * custom variant in index.css): `.dark` or `.light` once the teacher has pressed the moon button, and the computer's
 * own setting while there is no choice. The choice has its own key: the old `theme = 'light'` was written for
 * everybody without asking, so it is not read. Only the admin layout puts the class on <html> (adminThemeClass),
 * so student pages look as they always did. index.html sets it before the first paint.
 */
export const THEME_KEY = 'lx_admin_theme';

const readChoice = () => {
  try { const v = localStorage.getItem(THEME_KEY); return v === 'dark' || v === 'light' ? v : null; } catch { return null; }
};
const computerDark = () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches);

export const ThemeProvider = ({ children }) => {
  const [choice, setChoice] = useState(readChoice);
  const [system, setSystem] = useState(() => (computerDark() ? 'dark' : 'light'));

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!mq) return undefined;
    const onChange = () => setSystem(mq.matches ? 'dark' : 'light');
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  const theme = choice ?? system;
  // Saved only when the button is pressed.
  const toggleTheme = useCallback(() => {
    const next = theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem(THEME_KEY, next); } catch { /* storage blocked: the choice lasts for this page */ }
    setChoice(next);
  }, [theme]);

  return (
    <ThemeContext.Provider value={{ theme, choice, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};

/** For the admin layout: puts the teacher's choice on <html> while it is shown, and takes it off again on leaving. */
export function useAdminThemeClass(choice) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.remove('dark', 'light', 'student-switch');
    if (choice) root.classList.add(choice);
    return () => root.classList.remove('dark', 'light');
  }, [choice]);
}
