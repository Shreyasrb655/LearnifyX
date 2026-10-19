import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router';
import { Mail, Lock, User, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import api from '../../services/api';
import { AuthCard } from '../../components/design/AuthCard';
import { StepIndicator } from '../../components/design/StepIndicator';
import { InterestCheckbox } from '../../components/design/InterestCheckbox';

export default function RegisterPage() {
  const [step, setStep] = useState(1);
  const [formData, setFormData] = useState({ name: '', email: '', password: '', interests: [] });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [availableSubjects, setAvailableSubjects] = useState([]);
  const { register } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    // Fetch real taxonomy dynamically for step 2
    api.get('/auth/subjects')
      .then(res => setAvailableSubjects(res.data.data))
      .catch(err => console.error('Failed to load subjects', err));
  }, []);

  const handleNextStep = (e) => {
    e.preventDefault();
    if (!formData.name || !formData.email || formData.password.length < 6) {
      setError('Please fill in all fields with a valid password (min 6 chars, 1 uppercase, 1 lowercase, 1 number)');
      return;
    }
    setError('');
    setStep(2);
  };

  const toggleInterest = (subjectName) => {
    setFormData(prev => ({
      ...prev,
      interests: prev.interests.includes(subjectName)
        ? prev.interests.filter(i => i !== subjectName)
        : [...prev.interests, subjectName]
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const user = await register({
        name: formData.name,
        email: formData.email,
        password: formData.password,
        interests: formData.interests
      });
      navigate(user.role === 'ADMIN' ? '/admin/dashboard' : '/dashboard');
    } catch (err) {
      setStep(1); // Go back to show error
      setError(err.response?.data?.errors?.[0]?.message || err.response?.data?.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthCard
      title="Create Account"
      subtitle={step === 1 ? "Let's get you set up." : "What do you want to learn?"}
      footerText="Already have an account?"
      footerLinkText="Sign In"
      footerLinkTo="/login"
    >
      <StepIndicator currentStep={step} totalSteps={2} />

      <form onSubmit={step === 1 ? handleNextStep : handleSubmit} className="space-y-6">
        {error && (
          <div className="bg-red-500/10 border border-red-500/50 text-red-400 p-3 rounded-xl flex items-start gap-2 text-sm">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <p>{error}</p>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4 animate-in fade-in slide-in-from-bottom-2">
            <div>
              <label className="block text-sm font-medium text-text-muted mb-1">Full Name</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <User className="h-5 w-5 text-text-muted" />
                </div>
                <input
                  type="text"
                  required
                  className="block w-full pl-10 pr-3 py-2.5 border border-card-border rounded-xl bg-app-bg text-text-main placeholder-text-muted/50 focus:outline-none focus:ring-1 focus:ring-sage-accent focus:border-sage-accent"
                  placeholder="John Doe"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                />
              </div>
            </div>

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
              <p className="mt-1.5 text-xs text-text-muted">Must contain 6+ chars, 1 uppercase, 1 lowercase, 1 number.</p>
            </div>

            <button
              type="submit"
              className="w-full flex justify-center py-2.5 px-4 mt-6 border border-transparent rounded-full shadow-sm text-sm font-semibold text-btn-primary-text bg-btn-primary hover:bg-btn-primary/90 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-sage-accent focus:ring-offset-app-bg transition-colors"
            >
              Next
            </button>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4 animate-in fade-in slide-in-from-right-4">
            <p className="text-sm text-text-muted mb-4">Select the topics you are most interested in learning right now.</p>
            
            <div className="space-y-3 max-h-60 overflow-y-auto pr-2 custom-scrollbar">
              {availableSubjects.map((sub) => (
                <InterestCheckbox
                  key={sub.id}
                  label={sub.name}
                  isSelected={formData.interests.includes(sub.name)}
                  onClick={() => toggleInterest(sub.name)}
                />
              ))}
              {availableSubjects.length === 0 && (
                <div className="text-center py-4 text-text-muted text-sm border border-card-border border-dashed rounded-xl">
                  Loading subjects...
                </div>
              )}
            </div>

            <div className="flex gap-3 pt-4 border-t border-card-border mt-6">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="flex-1 flex justify-center py-2.5 px-4 border border-card-border rounded-full shadow-sm text-sm font-medium text-text-main bg-card-bg hover:bg-card-bg/80 transition-colors"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={loading}
                className="flex-[2] flex justify-center py-2.5 px-4 border border-transparent rounded-full shadow-sm text-sm font-semibold text-btn-primary-text bg-btn-primary hover:bg-btn-primary/90 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-sage-accent focus:ring-offset-app-bg disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {loading ? 'Creating...' : 'Create My Account'}
              </button>
            </div>
          </div>
        )}
      </form>
    </AuthCard>
  );
}





