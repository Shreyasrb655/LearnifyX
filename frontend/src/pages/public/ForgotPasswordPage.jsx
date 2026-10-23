import { useState } from 'react';
import { Mail, AlertCircle, CheckCircle2 } from 'lucide-react';
import api from '../../services/api.js';
import { AuthCard } from '../../components/design/AuthCard';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      await api.post('/auth/forgot-password', { email });
      setSent(true);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not send the reset link. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthCard
      title="Forgot Password"
      subtitle="Enter your account email and we'll send you a link to reset your password."
      footerText="Remembered it?"
      footerLinkText="Back to Sign In"
      footerLinkTo="/login"
    >
      {sent ? (
        <div className="bg-sage-accent/10 border border-sage-accent/40 text-text-main p-4 rounded-xl flex items-start gap-3 text-sm">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-sage-accent" />
          <div className="space-y-1">
            <p className="font-medium">Check your email</p>
            <p className="text-text-muted">
              If an account exists for {email}, a password reset link is on its way. The link expires in 30 minutes.
            </p>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-6">
          {error && (
            <div className="bg-red-500/10 border border-red-500/50 text-red-400 p-3 rounded-xl flex items-start gap-2 text-sm">
              <AlertCircle className="h-5 w-5 shrink-0" />
              <p>{error}</p>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-text-muted mb-1">Email</label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Mail className="h-5 w-5 text-text-muted" />
              </div>
              <input
                type="email"
                required
                className="block w-full pl-10 pr-3 py-2.5 border border-card-border rounded-xl bg-app-bg text-text-main placeholder-text-muted/50 focus:outline-none focus:ring-1 focus:ring-sage-accent focus:border-sage-accent"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full flex justify-center py-2.5 px-4 border border-transparent rounded-full shadow-sm text-sm font-semibold text-btn-primary-text bg-btn-primary hover:bg-btn-primary/90 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-sage-accent focus:ring-offset-app-bg disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {loading ? 'Sending...' : 'Send Reset Link'}
          </button>
        </form>
      )}
    </AuthCard>
  );
}
