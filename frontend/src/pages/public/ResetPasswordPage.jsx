import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Lock, AlertCircle, CheckCircle2, Eye, EyeOff } from 'lucide-react';
import api from '../../services/api.js';
import { AuthCard } from '../../components/design/AuthCard';

const INPUT_CLASS =
  'block w-full pl-10 pr-10 py-2.5 border border-card-border rounded-xl bg-app-bg text-text-main placeholder-text-muted/50 focus:outline-none focus:ring-1 focus:ring-sage-accent focus:border-sage-accent';

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const navigate = useNavigate();

  // 'checking' -> 'ready' | 'invalid'; 'ready' -> 'done' after a successful reset.
  const [linkState, setLinkState] = useState(token ? 'checking' : 'invalid');
  const [formData, setFormData] = useState({ newPassword: '', confirmPassword: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(token ? '' : 'This reset link is incomplete. Please request a new one.');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    api
      .post('/auth/verify-reset-token', { token })
      .then(() => !cancelled && setLinkState('ready'))
      .catch((err) => {
        if (cancelled) return;
        setLinkState('invalid');
        const data = err.response?.data;
        setError(data?.errors?.[0]?.message || data?.message || 'This reset link is invalid or has expired. Please request a new one.');
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    if (linkState !== 'done') return;
    const timer = setTimeout(() => navigate('/login'), 2500);
    return () => clearTimeout(timer);
  }, [linkState, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (formData.newPassword !== formData.confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    setLoading(true);
    try {
      await api.post('/auth/reset-password', { token, newPassword: formData.newPassword });
      setLinkState('done');
    } catch (err) {
      const data = err.response?.data;
      setError(data?.errors?.[0]?.message || data?.message || 'Failed to reset password. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthCard
      title="Reset Password"
      subtitle="Choose a new password for your account."
      footerText="Remembered it?"
      footerLinkText="Back to Sign In"
      footerLinkTo="/login"
    >
      {linkState === 'checking' && <p className="text-sm text-text-muted">Checking your reset link...</p>}

      {linkState === 'invalid' && (
        <div className="space-y-4">
          <div className="bg-red-500/10 border border-red-500/50 text-red-400 p-3 rounded-xl flex items-start gap-2 text-sm">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <p>{error}</p>
          </div>
          <Link to="/forgot-password" className="tap-link block text-sm font-medium text-accent-ink hover:underline">
            Request a new reset link
          </Link>
        </div>
      )}

      {linkState === 'done' && (
        <div className="bg-sage-accent/10 border border-sage-accent/40 text-text-main p-4 rounded-xl flex items-start gap-3 text-sm">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-accent-ink" />
          <p>Your password has been reset. Taking you to sign in...</p>
        </div>
      )}

      {linkState === 'ready' && (
        <form onSubmit={handleSubmit} className="space-y-6">
          {error && (
            <div className="bg-red-500/10 border border-red-500/50 text-red-400 p-3 rounded-xl flex items-start gap-2 text-sm">
              <AlertCircle className="h-5 w-5 shrink-0" />
              <p>{error}</p>
            </div>
          )}

          <div className="space-y-4">
            {[
              ['newPassword', 'New password'],
              ['confirmPassword', 'Confirm new password'],
            ].map(([field, label]) => (
              <div key={field}>
                <label htmlFor={`reset-${field}`} className="block text-sm font-medium text-text-muted mb-1">{label}</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <Lock className="h-5 w-5 text-text-muted" />
                  </div>
                  <input
                    id={`reset-${field}`}
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    className={INPUT_CLASS}
                    placeholder="••••••••"
                    value={formData[field]}
                    onChange={(e) => setFormData({ ...formData, [field]: e.target.value })}
                  />
                  {field === 'newPassword' && (
                    <button
                      type="button"
                      className="absolute inset-y-0 right-0 pr-3 flex items-center text-text-muted hover:text-text-main transition-colors"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                    </button>
                  )}
                </div>
              </div>
            ))}
            <p className="text-xs text-text-muted">
              At least 8 characters, with an uppercase letter, a number and a special character.
            </p>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full flex justify-center py-2.5 px-4 border border-transparent rounded-full shadow-sm text-sm font-semibold text-btn-primary-text bg-btn-primary hover:bg-btn-primary/90 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-sage-accent focus:ring-offset-app-bg disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {loading ? 'Resetting...' : 'Reset Password'}
          </button>
        </form>
      )}
    </AuthCard>
  );
}
