import React, { useState, useEffect } from 'react';
import { User, Mail, Shield, Save, Loader2, AlertCircle } from 'lucide-react';
import api from '../../services/api';
import RewardsPanel from '../../components/rewards/RewardsPanel';

const ProfilePage = () => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  
  const [profile, setProfile] = useState({
    firstName: '',
    lastName: '',
    email: '',
    grade: ''
  });

  useEffect(() => {
    const fetchProfile = async () => {
      try {
        const res = await api.get('/students/profile');
        const data = res.data.data;
        const nameParts = data.name ? data.name.split(' ') : [''];
        setProfile({
          firstName: nameParts[0] || '',
          lastName: nameParts.slice(1).join(' ') || '',
          email: data.email || '',
          grade: data.education_level || ''
        });
      } catch (err) {
        setError('Failed to load profile');
      } finally {
        setLoading(false);
      }
    };
    fetchProfile();
  }, []);

  const handleChange = (e) => setProfile({...profile, [e.target.name]: e.target.value});

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.put('/students/profile', {
        name: `${profile.firstName} ${profile.lastName}`.trim(),
        email: profile.email,
        education_level: profile.grade
      });
      alert("Profile updated successfully!");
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
        <div className="bg-card-bg rounded-3xl p-8 border border-card-border space-y-8">
          <div className="flex items-center gap-6 border-b border-card-border pb-8">
            <div className="w-24 h-24 bg-card-border animate-pulse rounded-full" />
            <div className="h-8 w-48 bg-card-border animate-pulse rounded-lg" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {[1,2,3,4].map(i => <div key={i} className="h-12 bg-card-border animate-pulse rounded-xl" />)}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4">
      <div>
        <h1 className="text-3xl font-extrabold text-text-main tracking-tight">My Profile</h1>
        <p className="text-text-muted mt-1">Manage your personal information</p>
      </div>

      <div className="bg-card-bg border border-card-border rounded-3xl overflow-hidden shadow-sm">
        <div className="p-8 flex items-center gap-6 border-b border-card-border">
          <div className="w-24 h-24 bg-sage-accent/10 text-sage-accent rounded-full flex items-center justify-center text-3xl font-bold shadow-inner">
            {profile.firstName.charAt(0)}{profile.lastName.charAt(0)}
          </div>
          <div>
            <h2 className="text-2xl font-bold text-text-main">{profile.firstName} {profile.lastName}</h2>
            <span className="text-sm font-medium text-text-muted flex items-center gap-1.5 mt-1.5">
              <Shield className="w-4 h-4" /> Student Account
            </span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-8 space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="space-y-2">
              <label className="text-sm font-semibold text-text-main">First Name</label>
              <div className="relative">
                <User className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted" />
                <input 
                  type="text" name="firstName" value={profile.firstName} onChange={handleChange} required
                  className="w-full pl-12 pr-4 py-3 bg-app-bg border border-card-border text-text-main rounded-xl focus:ring-2 focus:ring-sage-accent/50 focus:border-sage-accent outline-none transition-all placeholder:text-text-muted/50 font-medium"
                />
              </div>
            </div>
            
            <div className="space-y-2">
              <label className="text-sm font-semibold text-text-main">Last Name</label>
              <div className="relative">
                <User className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted" />
                <input 
                  type="text" name="lastName" value={profile.lastName} onChange={handleChange} required
                  className="w-full pl-12 pr-4 py-3 bg-app-bg border border-card-border text-text-main rounded-xl focus:ring-2 focus:ring-sage-accent/50 focus:border-sage-accent outline-none transition-all placeholder:text-text-muted/50 font-medium"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-semibold text-text-main">Email Address</label>
              <div className="relative">
                <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-text-muted" />
                <input 
                  type="email" name="email" value={profile.email} onChange={handleChange} required
                  className="w-full pl-12 pr-4 py-3 bg-app-bg border border-card-border text-text-main rounded-xl focus:ring-2 focus:ring-sage-accent/50 focus:border-sage-accent outline-none transition-all placeholder:text-text-muted/50 font-medium"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-semibold text-text-main">Grade / Level</label>
              <input 
                type="text" name="grade" value={profile.grade} onChange={handleChange}
                className="w-full px-4 py-3 bg-app-bg border border-card-border text-text-main rounded-xl focus:ring-2 focus:ring-sage-accent/50 focus:border-sage-accent outline-none transition-all placeholder:text-text-muted/50 font-medium"
              />
            </div>
          </div>

          <div className="flex justify-end pt-4">
            <button 
              type="submit" disabled={saving}
              className="flex items-center gap-2 px-6 py-3 bg-btn-primary text-btn-primary-text font-bold rounded-full hover:bg-btn-primary/90 disabled:opacity-70 transition-all shadow-sm"
            >
              {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
              Save Changes
            </button>
          </div>
        </form>
      </div>

      <RewardsPanel />
    </div>
  );
};

export default ProfilePage;




