// logic-fixes 3.5: the app stores and compares instants (UTC) and shows India time (IST) to everyone.
export const IST = 'Asia/Kolkata';

const part = (d, opts) => new Intl.DateTimeFormat('en-IN', { timeZone: IST, hour12: false, ...opts }).format(new Date(d));

/** "Thu 10 Dec, 14:30 IST" */
export const fmtIstWhen = (d) => `${part(d, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} IST`;
/** "14:30" / "14:30:05" */
export const fmtIstTime = (d, seconds = false) => part(d, { hour: '2-digit', minute: '2-digit', ...(seconds ? { second: '2-digit' } : {}) });

/** <input type="datetime-local"> value ("2026-12-12T14:30") for an instant, as IST wall-clock. */
export const toIstInput = (d) => {
  const t = new Date(new Date(d).getTime() + 330 * 60000); // IST has no daylight saving: always UTC+5:30
  t.setUTCSeconds(0, 0);
  return t.toISOString().slice(0, 16);
};
/** The instant a datetime-local value means when typed as IST. */
export const fromIstInput = (v) => new Date(`${v}:00+05:30`);
