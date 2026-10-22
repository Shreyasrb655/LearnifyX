import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router';
import {
  Mail, Lock, User, AlertCircle, Eye, EyeOff, Hash, IdCard, GraduationCap,
  Layers, FlaskConical, Check, X, Loader2, BookOpen, Info, RotateCw, ClipboardCheck, ArrowRight,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { subjectService } from '../../services/subjectService';
import { AuthCard } from '../../components/design/AuthCard';
import { StepIndicator } from '../../components/design/StepIndicator';

// Mirrors the register API rules (backend/src/validators/authValidators.js)
const BRANCHES = ['CSE', 'CSAI', 'CSDS', 'CSBS', 'ISE', 'CE', 'CSE-AIML', 'CSE-IOT', 'CV', 'ECE', 'ME'];
const SEMESTERS = [1, 2, 3, 4, 5, 6, 7, 8];
const CYCLES = [
  { value: 'physics', label: 'Physics cycle' },
  { value: 'chemistry', label: 'Chemistry cycle' },
];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const PASSWORD_RULES = [
  { label: 'At least 8 characters', test: (p) => p.length >= 8 },
  { label: '1 uppercase letter', test: (p) => /[A-Z]/.test(p) },
  { label: '1 number', test: (p) => /[0-9]/.test(p) },
  { label: '1 special character', test: (p) => /[^A-Za-z0-9]/.test(p) },
];

const EMPTY_FORM = {
  first_name: '', last_name: '', email: '', age: '', branch: '', usn: '',
  semester: '', cycle: '', password: '', confirmPassword: '',
};

const needsCycle = (semester) => semester === '1' || semester === '2';

function validate(form) {
  const errors = {};
  if (!form.first_name.trim()) errors.first_name = 'First name is required';
  else if (form.first_name.trim().length > 100) errors.first_name = 'First name must be at most 100 characters';
  if (!form.last_name.trim()) errors.last_name = 'Last name is required';
  else if (form.last_name.trim().length > 100) errors.last_name = 'Last name must be at most 100 characters';
  if (!form.email.trim()) errors.email = 'Email is required';
  else if (!EMAIL_RE.test(form.email.trim())) errors.email = 'Please enter a valid email';
  if (form.age === '') errors.age = 'Age is required';
  else if (!/^\d+$/.test(String(form.age)) || Number(form.age) < 1) errors.age = 'Age must be a whole number of at least 1';
  if (!form.branch) errors.branch = 'Branch is required';
  if (!form.usn.trim()) errors.usn = 'USN is required';
  else if (form.usn.trim().length > 20) errors.usn = 'USN must be at most 20 characters';
  if (!form.semester) errors.semester = 'Semester is required';
  if (needsCycle(form.semester) && !form.cycle) errors.cycle = 'Cycle is required for semesters 1 and 2';
  if (!form.password) errors.password = 'Password is required';
  else if (!PASSWORD_RULES.every((r) => r.test(form.password))) errors.password = 'Password does not meet all the rules below';
  if (!form.confirmPassword) errors.confirmPassword = 'Please confirm your password';
  else if (form.confirmPassword !== form.password) errors.confirmPassword = 'Passwords do not match';
  return errors;
}

const inputClass = (hasError, withRightPad = false) =>
  `block w-full pl-10 ${withRightPad ? 'pr-10' : 'pr-3'} py-2.5 border rounded-xl bg-app-bg text-text-main placeholder-text-muted/50 focus:outline-none focus:ring-1 ${
    hasError
      ? 'border-red-500/60 focus:ring-red-500/60 focus:border-red-500/60'
      : 'border-card-border focus:ring-sage-accent focus:border-sage-accent'
  }`;

function Field({ label, icon: Icon, error, children }) {
  return (
    <div>
      <label className="block text-sm font-medium text-text-muted mb-1">{label}</label>
      <div className="relative">
        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
          <Icon className="h-5 w-5 text-text-muted" />
        </div>
        {children}
      </div>
      {error && <p className="mt-1 text-xs text-red-400">{error}</p>}
    </div>
  );
}

function SummaryRow({ label, value }) {
  return (
    <div className="flex justify-between gap-4 py-1.5">
      <dt className="text-text-muted">{label}</dt>
      <dd className="text-text-main font-medium text-right break-all">{value}</dd>
    </div>
  );
}

export default function RegisterPage() {
  const [step, setStep] = useState(1);
  const [form, setForm] = useState(EMPTY_FORM);
  const [touched, setTouched] = useState({});
  const [serverErrors, setServerErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [subjects, setSubjects] = useState([]);
  const [subjectsState, setSubjectsState] = useState('idle'); // idle | loading | ready | error
  const { register } = useAuth();
  const navigate = useNavigate();

  const errors = { ...validate(form), ...serverErrors };
  const showError = (field) => (touched[field] || serverErrors[field] ? errors[field] : undefined);

  const update = (field) => (e) => {
    const value = e.target.value;
    setForm((prev) => {
      const next = { ...prev, [field]: value };
      if (field === 'semester' && !needsCycle(value)) next.cycle = '';
      return next;
    });
    if (serverErrors[field]) {
      setServerErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };
  const blur = (field) => () => setTouched((prev) => ({ ...prev, [field]: true }));

  const loadSubjects = useCallback(async () => {
    setSubjectsState('loading');
    try {
      const data = await subjectService.getBySelection({
        branch: form.branch,
        semester: form.semester,
        ...(needsCycle(form.semester) ? { cycle: form.cycle } : {}),
      });
      setSubjects(data);
      setSubjectsState('ready');
    } catch {
      setSubjects([]);
      setSubjectsState('error');
    }
  }, [form.branch, form.semester, form.cycle]);

  useEffect(() => {
    if (step === 2) loadSubjects();
  }, [step, loadSubjects]);

  const handleContinue = (e) => {
    e.preventDefault();
    const currentErrors = validate(form);
    if (Object.keys(currentErrors).length > 0) {
      setTouched(Object.fromEntries(Object.keys(EMPTY_FORM).map((k) => [k, true])));
      return;
    }
    setSubmitError('');
    setStep(2);
  };

  const handleCreate = async () => {
    setSubmitError('');
    setSubmitting(true);
    try {
      const user = await register({
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        email: form.email.trim(),
        age: Number(form.age),
        branch: form.branch,
        usn: form.usn.trim(),
        semester: Number(form.semester),
        cycle: needsCycle(form.semester) ? form.cycle : null,
        password: form.password,
        confirmPassword: form.confirmPassword,
      });
      if (user.role === 'ADMIN') navigate('/admin/dashboard');
      // Students land on a confirmation step whose main action is the evaluation test.
      else setStep(3);
    } catch (err) {
      const status = err.response?.status;
      const message = err.response?.data?.errors?.[0]?.message || err.response?.data?.message || 'Registration failed. Please try again.';
      if (status === 409) {
        const field = /usn/i.test(message) ? 'usn' : 'email';
        setServerErrors({ [field]: message });
        setStep(1);
      } else {
        setSubmitError(message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const subjectsPanel = (
    <div className="rounded-2xl border border-card-border bg-app-bg/60 p-4 sm:p-5">
      <h4 className="text-xs font-bold uppercase tracking-wider text-text-muted mb-3 flex items-center gap-2">
        <BookOpen className="h-4 w-4 text-accent-2" /> Your subjects
      </h4>

      {subjectsState === 'loading' && (
        <div className="flex items-center justify-center gap-2 py-6 text-sm text-text-muted">
          <Loader2 className="h-5 w-5 animate-spin" /> Loading subjects...
        </div>
      )}

      {subjectsState === 'error' && (
        <div className="space-y-3 text-sm">
          <p className="text-red-400 flex items-start gap-2">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            {step === 3
              ? "We couldn't load your subjects. You can retry, or see them later on your dashboard."
              : "We couldn't load your subjects. You can retry, or create your account anyway and see them later."}
          </p>
          <button type="button" onClick={loadSubjects}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-card-border text-text-main hover:bg-card-bg transition-colors">
            <RotateCw className="h-4 w-4" /> Retry
          </button>
        </div>
      )}

      {subjectsState === 'ready' && subjects.length === 0 && (
        <p className="text-sm text-text-muted flex items-start gap-2">
          <Info className="h-4 w-4 mt-0.5 shrink-0 text-sage-accent" />
          No subjects are available for this selection yet. They'll be added soon.
        </p>
      )}

      {subjectsState === 'ready' && subjects.length > 0 && (
        <ul className="space-y-2 max-h-60 overflow-y-auto pr-2 custom-scrollbar">
          {subjects.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 text-sm text-text-main bg-card-bg border border-card-border rounded-xl px-3 py-2.5 hover:border-sage-accent/50 transition-colors">
              <span className="flex items-center gap-2.5 min-w-0">
                <span aria-hidden="true" className="shrink-0 h-2 w-2 rounded-full bg-gradient-to-br from-sage-accent to-accent-2" />
                <span>{s.name}</span>
              </span>
              {!!s.is_elective && (
                <span className="shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-accent-2/15 text-accent-2 border border-accent-2/35">
                  Elective
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  const SUBTITLES = {
    1: "Let's get you set up.",
    2: 'Check your details before we create your account.',
    3: `Welcome, ${form.first_name.trim()}! These are your ${form.branch} semester ${form.semester} subjects.`,
  };

  return (
    <AuthCard
      title={step === 3 ? "You're in!" : 'Create Account'}
      subtitle={SUBTITLES[step]}
      {...(step === 3 ? {} : { footerText: 'Already have an account?', footerLinkText: 'Sign In', footerLinkTo: '/login' })}
    >
      <StepIndicator currentStep={step} totalSteps={3} />

      {step === 1 && (
        <form onSubmit={handleContinue} noValidate className="space-y-4 animate-in fade-in slide-in-from-bottom-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="First name" icon={User} error={showError('first_name')}>
              <input type="text" autoComplete="given-name" placeholder="John"
                className={inputClass(!!showError('first_name'))}
                value={form.first_name} onChange={update('first_name')} onBlur={blur('first_name')} />
            </Field>
            <Field label="Last name" icon={User} error={showError('last_name')}>
              <input type="text" autoComplete="family-name" placeholder="Doe"
                className={inputClass(!!showError('last_name'))}
                value={form.last_name} onChange={update('last_name')} onBlur={blur('last_name')} />
            </Field>
          </div>

          <Field label="Email" icon={Mail} error={showError('email')}>
            <input type="email" autoComplete="email" placeholder="you@example.com"
              className={inputClass(!!showError('email'))}
              value={form.email} onChange={update('email')} onBlur={blur('email')} />
          </Field>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Age" icon={Hash} error={showError('age')}>
              <input type="number" min="1" step="1" inputMode="numeric" placeholder="19"
                className={inputClass(!!showError('age'))}
                value={form.age} onChange={update('age')} onBlur={blur('age')} />
            </Field>
            <Field label="USN" icon={IdCard} error={showError('usn')}>
              <input type="text" maxLength={20} placeholder="1XX24CS001"
                className={inputClass(!!showError('usn'))}
                value={form.usn} onChange={update('usn')} onBlur={blur('usn')} />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Branch" icon={GraduationCap} error={showError('branch')}>
              <select className={inputClass(!!showError('branch'))}
                value={form.branch} onChange={update('branch')} onBlur={blur('branch')}>
                <option value="">Select branch</option>
                {BRANCHES.map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
            </Field>
            <Field label="Semester" icon={Layers} error={showError('semester')}>
              <select className={inputClass(!!showError('semester'))}
                value={form.semester} onChange={update('semester')} onBlur={blur('semester')}>
                <option value="">Select semester</option>
                {SEMESTERS.map((s) => <option key={s} value={String(s)}>Semester {s}</option>)}
              </select>
            </Field>
          </div>

          {needsCycle(form.semester) && (
            <Field label="Cycle" icon={FlaskConical} error={showError('cycle')}>
              <select className={inputClass(!!showError('cycle'))}
                value={form.cycle} onChange={update('cycle')} onBlur={blur('cycle')}>
                <option value="">Select cycle</option>
                {CYCLES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </Field>
          )}

          <div>
            <Field label="Password" icon={Lock} error={showError('password')}>
              <input type={showPassword ? 'text' : 'password'} autoComplete="new-password" placeholder="••••••••"
                className={inputClass(!!showError('password'), true)}
                value={form.password} onChange={update('password')} onBlur={blur('password')} />
              <button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-text-muted hover:text-text-main transition-colors"
                onClick={() => setShowPassword(!showPassword)}>
                {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </Field>
            <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
              {PASSWORD_RULES.map((rule) => {
                const ok = rule.test(form.password);
                return (
                  <li key={rule.label} className={`flex items-center gap-1.5 text-xs ${ok ? 'text-sage-accent' : 'text-text-muted'}`}>
                    {ok ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
                    {rule.label}
                  </li>
                );
              })}
            </ul>
          </div>

          <Field label="Confirm password" icon={Lock} error={showError('confirmPassword')}>
            <input type={showConfirm ? 'text' : 'password'} autoComplete="new-password" placeholder="••••••••"
              className={inputClass(!!showError('confirmPassword'), true)}
              value={form.confirmPassword} onChange={update('confirmPassword')} onBlur={blur('confirmPassword')} />
            <button type="button" aria-label={showConfirm ? 'Hide password' : 'Show password'}
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-text-muted hover:text-text-main transition-colors"
              onClick={() => setShowConfirm(!showConfirm)}>
              {showConfirm ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
            </button>
          </Field>

          <button
            type="submit"
            className="w-full flex justify-center py-2.5 px-4 mt-6 border border-transparent rounded-full shadow-sm text-sm font-semibold text-btn-primary-text bg-btn-primary hover:bg-btn-primary/90 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-sage-accent focus:ring-offset-app-bg transition-colors"
          >
            Continue
          </button>
        </form>
      )}

      {step === 2 && (
        <div className="space-y-5 animate-in fade-in slide-in-from-right-4">
          {submitError && (
            <div className="bg-red-500/10 border border-red-500/50 text-red-400 p-3 rounded-xl flex items-start gap-2 text-sm">
              <AlertCircle className="h-5 w-5 shrink-0" />
              <p>{submitError}</p>
            </div>
          )}

          <div className="rounded-2xl border border-card-border bg-app-bg/60 p-4 sm:p-5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-text-muted mb-2">Your details</h4>
            <dl className="text-sm divide-y divide-card-border">
              <SummaryRow label="Name" value={`${form.first_name.trim()} ${form.last_name.trim()}`} />
              <SummaryRow label="Email" value={form.email.trim()} />
              <SummaryRow label="Age" value={form.age} />
              <SummaryRow label="Branch" value={form.branch} />
              <SummaryRow label="USN" value={form.usn.trim()} />
              <SummaryRow label="Semester" value={form.semester} />
              {needsCycle(form.semester) && (
                <SummaryRow label="Cycle" value={CYCLES.find((c) => c.value === form.cycle)?.label} />
              )}
            </dl>
          </div>

          {subjectsPanel}

          <div className="flex gap-3 pt-4 border-t border-card-border">
            <button
              type="button"
              onClick={() => { setSubmitError(''); setStep(1); }}
              disabled={submitting}
              className="flex-1 flex justify-center py-2.5 px-4 border border-card-border rounded-full shadow-sm text-sm font-medium text-text-main bg-card-bg hover:bg-card-bg/80 disabled:opacity-50 transition-colors"
            >
              Back
            </button>
            <button
              type="button"
              onClick={handleCreate}
              disabled={submitting}
              className="btn-gradient flex-[2] flex justify-center items-center gap-2 py-2.5 px-4 border border-transparent rounded-full shadow-sm text-sm font-semibold text-btn-primary-text bg-btn-primary hover:bg-btn-primary/90 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-sage-accent focus:ring-offset-app-bg disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {submitting ? 'Creating...' : 'Create Account'}
            </button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-5 animate-in fade-in slide-in-from-right-4">
          {subjectsPanel}

          <div className="rounded-2xl border border-sage-accent/40 bg-sage-accent/10 p-4 sm:p-5 flex gap-3">
            <ClipboardCheck className="h-5 w-5 shrink-0 text-sage-accent mt-0.5" />
            <p className="text-sm text-text-main">
              Next, take a short evaluation. It finds your weak and strong topics so Koji can build your personalized learning path.
            </p>
          </div>

          <div className="flex flex-col gap-3 pt-4 border-t border-card-border">
            <button
              type="button"
              onClick={() => navigate('/assessments/evaluation')}
              className="btn-gradient w-full flex justify-center items-center gap-2 py-2.5 px-4 border border-transparent rounded-full shadow-sm text-sm font-semibold text-btn-primary-text bg-btn-primary hover:bg-btn-primary/90 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-sage-accent focus:ring-offset-app-bg transition-colors"
            >
              Start your evaluation <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              className="w-full py-2 text-sm font-medium text-text-muted hover:text-text-main transition-colors"
            >
              Skip for now, go to dashboard
            </button>
          </div>
        </div>
      )}
    </AuthCard>
  );
}
