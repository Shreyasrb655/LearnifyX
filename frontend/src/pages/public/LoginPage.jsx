import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Mail, Lock, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { chosenSubject, withSubject } from '../../services/subjectChoice.js';
import { useAuth } from '../../hooks/useAuth';
import { AuthCard } from '../../components/design/AuthCard';
import WakingBanner from '../../components/ui/WakingBanner';

export default function LoginPage() {
  const [formData, setFormData] = useState({ email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();
  const { search } = useLocation();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const user = await login(formData.email, formData.password);
      navigate(user.role === 'ADMIN' ? '/admin/monitor' : withSubject('/dashboard', chosenSubject(search)));
    } catch (err) {
      setError(err.overtaken ? err.message : err.response?.data?.message || (err.response ? 'Failed to sign in. Please try again.' : 'Could not reach the server. Check your connection and try again.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthCard
      title="Sign In"
      subtitle="Welcome back! Please enter your details."
      footerText="New to LearnifyX?"
      footerLinkText="Create an Account"
      footerLinkTo="/register"
    >
      <form onSubmit={handleSubmit} className="space-y-6">
        <WakingBanner />
        {error && (
          <div className="bg-red-500/10 border border-red-500/50 text-red-400 p-3 rounded-xl flex items-start gap-2 text-sm">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <p>{error}</p>
          </div>
        )}

        <div className="space-y-4">
          <div>
            <label htmlFor="login-email" className="block text-sm font-medium text-text-muted mb-1">Email</label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Mail className="h-5 w-5 text-text-muted" />
              </div>
              <input
                id="login-email"
                type="email"
                required
                className="block w-full pl-10 pr-3 py-2.5 border border-card-border rounded-xl bg-app-bg text-text-main placeholder-text-muted/50 focus:outline-none focus:ring-1 focus:ring-sage-accent focus:border-sage-accent"
                placeholder="you@example.com"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              />
            </div>
          </div>

          <div>
            <label htmlFor="login-password" className="block text-sm font-medium text-text-muted mb-1">Password</label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Lock className="h-5 w-5 text-text-muted" />
              </div>
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                required
                className="block w-full pl-10 pr-10 py-2.5 border border-card-border rounded-xl bg-app-bg text-text-main placeholder-text-muted/50 focus:outline-none focus:ring-1 focus:ring-sage-accent focus:border-sage-accent"
                placeholder="••••••••"
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-text-muted hover:text-text-main transition-colors"
                onClick={() => setShowPassword(!showPassword)}
              >
                {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end">
          <div className="text-sm">
            <Link to="/forgot-password" className="tap-link font-medium text-accent-ink hover:underline">
              Forgot your password?
            </Link>
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full flex justify-center py-2.5 px-4 border border-transparent rounded-full shadow-sm text-sm font-semibold text-btn-primary-text bg-btn-primary hover:bg-btn-primary/90 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-sage-accent focus:ring-offset-app-bg disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {loading ? 'Signing in...' : 'Sign In'}
        </button>

      </form>
    </AuthCard>
  );
}





