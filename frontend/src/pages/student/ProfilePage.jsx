import React, { useState, useEffect } from 'react';
import { Link } from 'react-router';
import { User, Mail, Shield, Save, Loader2, AlertCircle, IdCard, GraduationCap, Layers, RotateCw } from 'lucide-react';
import api from '../../services/api';
import { assessmentService } from '../../services/assessmentService';
import RewardsShowcase from '../../components/rewards/RewardsShowcase';
import YourDevices from '../../components/account/YourDevices.jsx';
import { ACCOUNT_CHANGED, useOwnLogin } from '../../hooks/useOwnLogin.js';
import { withToken } from '../../services/session.js';

const ProfilePage = () => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const { own, changed } = useOwnLogin();

  const [profile, setProfile] = useState({
    firstName: '',
    lastName: '',
    email: '',
    usn: '',
    branch: '',
    semester: ''
  });

  useEffect(() => {
    const fetchProfile = async () => {
      try {
        const got = await own((login) => api.get('/students/profile', withToken(login)));
        if (!got) return;
        const data = got.data.data.data;
        // Older accounts may only have the legacy single-name column
        const nameParts = data.name ? data.name.split(' ') : [''];
        setProfile({
          firstName: data.first_name || nameParts[0] || '',
          lastName: data.last_name || nameParts.slice(1).join(' ') || '',
          email: data.email || '',
          usn: data.usn || '',
          branch: data.branch || '',
          semester: data.semester ? String(data.semester) : ''
        });
      } catch (err) {
        setError('Failed to load profile');
      } finally {
        setLoading(false);
      }
    };
    fetchProfile();
  }, [own]);

  // The evaluation is one-time onboarding; Profile is the only place to retake it.
  const [evaluationDone, setEvaluationDone] = useState(false);
  useEffect(() => {
    let alive = true;
    assessmentService.getMastery()
      .then((res) => { if (alive) setEvaluationDone((res.data.tests_completed?.evaluation ?? 0) > 0); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  const handleChange = (e) => setProfile({...profile, [e.target.name]: e.target.value});

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const got = await own((login) => api.put('/students/profile', {
        first_name: profile.firstName.trim(),
        last_name: profile.lastName.trim(),
        email: profile.email
      }, withToken(login)));
      if (got) alert("Profile updated successfully!");
    } catch (err) {
      alert("Failed to update profile: " + (err.response?.data?.message || err.message));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto space-y-8">
        <div className="h-8 w-48 bg-card-bg animate-pulse rounded-lg mb-8" />
        <div className="game-card p-8 space-y-8">
          <div className="flex items-center gap-6 border-b border-card-border pb-8">
            <div className="w-24 h-24 bg-card-border animate-pulse rounded-full" />
            <div className="h-8 w-48 bg-card-border animate-pulse rounded-lg" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {[1,2,3,4,5,6].map(i => <div key={i} className="h-12 bg-card-border animate-pulse rounded-xl" />)}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="game-surface max-w-3xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4">
      <div>
        <h1 className="text-2xl sm:text-3xl font-black text-text-main tracking-tight">My Profile</h1>
        <p className="text-text-muted mt-1">Manage your personal information</p>
      </div>

      <div className="game-card overflow-hidden">
        <div className="game-grad p-5 sm:p-8 flex flex-wrap items-center gap-4 sm:gap-6">
          <div className="w-20 h-20 sm:w-24 sm:h-24 shrink-0 bg-white text-pub-violet rounded-full flex items-center justify-center text-3xl font-black border-b-4 border-black/25">
            {profile.firstName.charAt(0)}{profile.lastName.charAt(0)}
          </div>
          <div className="min-w-0">
            <h2 className="text-2xl font-black text-white">{profile.firstName} {profile.lastName}</h2>
            <span className="text-sm font-semibold text-white flex items-center gap-1.5 mt-1.5">
              <Shield className="w-4 h-4" /> Student Account
            </span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-8 space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="space-y-2">
              <label htmlFor="profile-firstName" className="text-sm font-semibold text-text-main">First Name</label>
              <div className="relative">
                <User className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted" />
                <input 
                  id="profile-firstName" type="text" name="firstName" value={profile.firstName} onChange={handleChange} required
                  className="w-full pl-12 pr-4 py-3 bg-app-bg border border-card-border text-text-main rounded-xl focus:ring-2 focus:ring-sage-accent/50 focus:border-sage-accent outline-none transition-all placeholder:text-text-muted/50 font-medium"
                />
              </div>
            </div>
            
            <div className="space-y-2">
              <label htmlFor="profile-lastName" className="text-sm font-semibold text-text-main">Last Name</label>
              <div className="relative">
                <User className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted" />
                <input 
                  id="profile-lastName" type="text" name="lastName" value={profile.lastName} onChange={handleChange} required
                  className="w-full pl-12 pr-4 py-3 bg-app-bg border border-card-border text-text-main rounded-xl focus:ring-2 focus:ring-sage-accent/50 focus:border-sage-accent outline-none transition-all placeholder:text-text-muted/50 font-medium"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label htmlFor="profile-email" className="text-sm font-semibold text-text-main">Email Address</label>
              <div className="relative">
                <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted" />
                <input 
                  id="profile-email" type="email" name="email" value={profile.email} onChange={handleChange} required
                  className="w-full pl-12 pr-4 py-3 bg-app-bg border border-card-border text-text-main rounded-xl focus:ring-2 focus:ring-sage-accent/50 focus:border-sage-accent outline-none transition-all placeholder:text-text-muted/50 font-medium"
                />
              </div>
            </div>

            {/* Set at signup; read-only here */}
            {[
              { label: 'USN', name: 'usn', icon: IdCard },
              { label: 'Branch', name: 'branch', icon: GraduationCap },
              { label: 'Semester', name: 'semester', icon: Layers },
            ].map(({ label, name, icon: Icon }) => (
              <div key={name} className="space-y-2">
                <label htmlFor={`profile-${name}`} className="text-sm font-semibold text-text-main">{label}</label>
                <div className="relative">
                  <Icon className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted" />
                  <input
                    id={`profile-${name}`} type="text" name={name} value={profile[name] || '—'} readOnly aria-readonly="true"
                    className="w-full pl-12 pr-4 py-3 bg-card-border/30 border border-card-border text-text-muted rounded-xl outline-none cursor-not-allowed font-medium"
                  />
                </div>
              </div>
            ))}
          </div>
          <p className="text-xs text-text-muted -mt-4">USN, branch and semester are set at signup and can't be changed here.</p>

          {changed && <p role="status" className="text-sm text-text-main">{ACCOUNT_CHANGED}</p>}
          <div className="flex justify-end pt-4">
            <button 
              type="submit" disabled={saving || changed}
              className="game-btn disabled:opacity-70"
            >
              {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
              Save Changes
            </button>
          </div>
        </form>
      </div>

      <RewardsShowcase />

      <YourDevices />

      {evaluationDone && (
        <p className="text-sm text-text-muted flex flex-wrap items-center gap-x-2 gap-y-1">
          Want a fresh roadmap?
          <Link to="/assessments/evaluation" className="inline-flex items-center gap-1.5 text-accent-ink hover:underline underline-offset-4">
            <RotateCw className="h-3.5 w-3.5" /> Retake evaluation
          </Link>
        </p>
      )}
    </div>
  );
};

export default ProfilePage;




