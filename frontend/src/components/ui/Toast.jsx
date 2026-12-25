import React, { createContext, useContext, useState, useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { X, CheckCircle, AlertTriangle, Info, AlertCircle } from 'lucide-react';

const ToastContext = createContext(null);

/** Most toasts shown at once; older ones drop off. */
const MAX_TOASTS = 3;

/**
 * App toasts. class-fix Part 2: solid cards at the top of the screen (full width on phones, top
 * right from sm), above page content (z-[150]; the blocking test warning at z-[200] stays above),
 * auto-dismissed (default 5 s, paused while touched/hovered), tap to open (toast.onClick), swipe
 * sideways or up, or the close button, to dismiss. The stack moves down below any visible
 * [data-toast-avoid] element it would cover (the class-test Join buttons).
 */
export const ToastProvider = ({ children }) => {
  const [toasts, setToasts] = useState([]);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback((toast) => {
    const id = Math.random().toString(36).slice(2, 11);
    setToasts((prev) => [...prev, { id, ...toast }].slice(-MAX_TOASTS));
    return id;
  }, []);

  return (
    <ToastContext.Provider value={{ addToast, removeToast }}>
      {children}
      <ToastStack toasts={toasts} removeToast={removeToast} />
    </ToastContext.Provider>
  );
};

function ToastStack({ toasts, removeToast }) {
  const ref = useRef(null);
  const [shift, setShift] = useState(0);

  // Keep clear of [data-toast-avoid] elements (e.g. a Join button near the top of a phone screen).
  // Measured from offsetTop/offsetHeight, which ignore the transform (and its transition).
  const place = useCallback(() => {
    const el = ref.current;
    if (!el || !toasts.length) { setShift(0); return; }
    const top = el.offsetTop; const bottom = top + el.offsetHeight;
    const left = el.offsetLeft; const right = left + el.offsetWidth;
    let need = 0;
    for (const a of document.querySelectorAll('[data-toast-avoid]')) {
      const r = a.getBoundingClientRect();
      if (!r.width || !r.height || r.bottom <= 0 || r.top >= window.innerHeight) continue;
      if (r.left < right && r.right > left && r.top < bottom + need && r.bottom > top) need = Math.max(need, r.bottom + 8 - top);
    }
    // Moving below would run off the screen: there is no room, so leave it where it is.
    if (bottom + need > window.innerHeight - 8) need = 0;
    setShift((s) => (Math.abs(s - need) > 1 ? need : s));
  }, [toasts.length]);

  useLayoutEffect(() => { place(); }, [place, toasts]);
  useEffect(() => {
    if (!toasts.length) return undefined;
    const opts = { passive: true, capture: true };
    window.addEventListener('scroll', place, opts);
    window.addEventListener('resize', place);
    const t = setInterval(place, 500);
    return () => { window.removeEventListener('scroll', place, opts); window.removeEventListener('resize', place); clearInterval(t); };
  }, [toasts.length, place]);

  return (
    <div ref={ref} role="region" aria-label="Notifications" aria-live="polite" data-testid="toast-stack"
      style={{ transform: shift ? `translateY(${shift}px)` : undefined, top: 'max(0.5rem, env(safe-area-inset-top))' }}
      className="pointer-events-none fixed inset-x-2 z-[150] flex flex-col gap-2 transition-transform duration-200 sm:inset-x-auto sm:right-4 sm:!top-20 sm:w-[380px]">
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onRemove={() => removeToast(toast.id)} />
      ))}
    </div>
  );
}

const ICONS = {
  success: <CheckCircle className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />,
  error: <AlertCircle className="h-5 w-5 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />,
  warning: <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />,
  info: <Info className="h-5 w-5 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />,
};
// Solid backgrounds (no transparency), a coloured edge says the kind.
const EDGE = { success: 'border-l-emerald-500', error: 'border-l-red-500', warning: 'border-l-amber-500', info: 'border-l-blue-500' };

const ToastItem = ({ toast, onRemove }) => {
  const type = toast.type || 'info';
  const duration = toast.duration === 0 ? 0 : (toast.duration || 5000);
  const [drag, setDrag] = useState({ x: 0, y: 0 });
  const [leaving, setLeaving] = useState(false);
  const start = useRef(null);
  const paused = useRef(false);
  const left = useRef(duration);

  // Auto-dismiss, paused while the toast is being touched or hovered.
  useEffect(() => {
    if (!duration) return undefined;
    let last = Date.now();
    const t = setInterval(() => {
      const now = Date.now();
      if (!paused.current) left.current -= now - last;
      last = now;
      if (left.current <= 0) { clearInterval(t); onRemove(); }
    }, 200);
    return () => clearInterval(t);
  }, [duration, onRemove]);

  const dismiss = () => { setLeaving(true); setTimeout(onRemove, 150); };
  const onPointerDown = (e) => {
    if (e.target.closest('button')) return;
    start.current = { x: e.clientX, y: e.clientY, moved: false };
    paused.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e) => {
    if (!start.current) return;
    const dx = e.clientX - start.current.x;
    const dy = Math.min(0, e.clientY - start.current.y); // up only
    if (Math.abs(dx) > 6 || dy < -6) start.current.moved = true;
    setDrag({ x: dx, y: dy });
  };
  const onPointerUp = () => {
    if (!start.current) return;
    const { moved } = start.current;
    start.current = null;
    paused.current = false;
    if (Math.abs(drag.x) > 80 || drag.y < -40) { dismiss(); return; }
    setDrag({ x: 0, y: 0 });
    if (!moved && toast.onClick) { toast.onClick(); onRemove(); }
  };

  const clickable = Boolean(toast.onClick);
  return (
    <div
      role={type === 'error' || type === 'warning' ? 'alert' : 'status'}
      data-testid="toast" data-type={type}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
      onMouseEnter={() => { paused.current = true; }} onMouseLeave={() => { paused.current = false; }}
      style={{ transform: `translate(${drag.x}px, ${drag.y}px)`, opacity: leaving ? 0 : 1 - Math.min(0.6, Math.abs(drag.x) / 250), touchAction: 'none' }}
      className={`pointer-events-auto flex w-full select-none items-start gap-3 rounded-xl border border-l-4 border-slate-200 bg-white p-3 pr-1 text-slate-900 shadow-xl ring-1 ring-black/5 transition-opacity dark:border-slate-700 dark:bg-slate-800 dark:text-white ${EDGE[type]} ${clickable ? 'cursor-pointer' : ''}`}>
      <span className="pt-0.5">{ICONS[type]}</span>
      <div className="min-w-0 flex-1 py-0.5">
        {toast.title && <h4 className="line-clamp-2 text-sm font-bold leading-snug">{toast.title}</h4>}
        {toast.message && <p className="line-clamp-2 text-sm leading-snug text-slate-600 dark:text-slate-300">{toast.message}</p>}
      </div>
      <button type="button" onClick={dismiss} aria-label="Dismiss notification" data-testid="toast-close"
        className="-my-1.5 grid h-11 w-11 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-white">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
};

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used within ToastProvider');
  return context;
};
