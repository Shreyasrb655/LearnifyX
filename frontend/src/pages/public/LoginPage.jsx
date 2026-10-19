import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Mail, Lock, AlertCircle, Eye, EyeOff, Globe, Command } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { AuthCard } from '../../components/design/AuthCard';
import { SocialAuthButton } from '../../components/design/SocialAuthButton';

export default function LoginPage() {
  const [formData, setFormData] = useState({ email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const user = await login(formData.email, formData.password);
      navigate(user.role === 'ADMIN' ? '/admin/dashboard' : '/dashboard');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to sign in. Please try again.');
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
      <form onSubmit={handleSubmit} className="space-y-6 mt-8">
        {error && (
          <div className="bg-red-500/10 border border-red-500/50 text-red-400 p-3 rounded-xl flex items-start gap-2 text-sm">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <p>{error}</p>
          </div>
        )}

        <div className="space-y-4">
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
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-text-muted mb-1">Password</label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Lock className="h-5 w-5 text-text-muted" />
              </div>
              <input
                type={showPassword ? "text" : "password"}
                required
                className="block w-full pl-10 pr-10 py-2.5 border border-card-border rounded-xl bg-app-bg text-text-main placeholder-text-muted/50 focus:outline-none focus:ring-1 focus:ring-sage-accent focus:border-sage-accent"
                placeholder="••••••••"
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
              />
              <button
                type="button"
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
            <span className="font-medium text-sage-accent/50 cursor-not-allowed">
              Forgot your password?
            </span>
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full flex justify-center py-2.5 px-4 border border-transparent rounded-full shadow-sm text-sm font-semibold text-btn-primary-text bg-btn-primary hover:bg-btn-primary/90 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-sage-accent focus:ring-offset-app-bg disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {loading ? 'Signing in...' : 'Sign In'}
        </button>
        
        <div className="relative my-6">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-card-border"></div>
          </div>
          <div className="relative flex justify-center text-sm">
            <span className="px-2 bg-card-bg text-text-muted">Or sign in with</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <SocialAuthButton provider="Google" icon={Globe} />
          <SocialAuthButton provider="GitHub" icon={Command} />
        </div>
      </form>
    </AuthCard>
  );
}





