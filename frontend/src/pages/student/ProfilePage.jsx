import React, { useState, useEffect } from 'react';
import { User, Mail, Shield, Save, Loader2, AlertCircle } from 'lucide-react';
import api from '../../services/api';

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
      <div className="p-6 max-w-3xl mx-auto space-y-6">
        <div className="h-8 w-48 bg-slate-200 dark:bg-slate-700 animate-pulse rounded mb-8" />
        <div className="bg-white dark:bg-slate- rounded-2xl p-6 shadow-sm border border-slate-100 dark:border-slate-800 space-y-6">
          <div className="flex items-center gap-4">
            <div className="w-20 h-20 bg-slate-200 dark:bg-slate-700 animate-pulse rounded-full" />
            <div className="h-6 w-32 bg-slate-200 dark:bg-slate-700 animate-pulse rounded" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {[1,2,3,4].map(i => <div key={i} className="h-12 bg-slate-200 dark:bg-slate-700 animate-pulse rounded-lg" />)}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-3xl mx-auto space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">My Profile</h1>
        <p className="text-slate-500 dark:text-slate-400 mt-1">Manage your personal information</p>
      </div>

      <div className="bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 rounded-2xl overflow-hidden ">
        <div className="p-6 sm:p-8 flex items-center gap-6 border-b border-slate-100 dark:border-slate-800">
          <div className="w-20 h-20 bg-brand-100 dark:bg-brand-900/30 text-brand-600 rounded-full flex items-center justify-center text-3xl font-bold">
            {profile.firstName.charAt(0)}{profile.lastName.charAt(0)}
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">{profile.firstName} {profile.lastName}</h2>
            <span className="text-sm text-slate-500 flex items-center gap-1 mt-1">
              <Shield className="w-4 h-4" /> Student Account
            </span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 sm:p-8 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700 dark:text-slate-300">First Name</label>
              <div className="relative">
                <User className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                <input 
                  type="text" name="firstName" value={profile.firstName} onChange={handleChange} required
                  className="w-full pl-10 pr-4 py-2.5 data-crystal rounded-lg focus:ring-2 focus:ring-brand-400 outline-none transition-all"
                />
              </div>
            </div>
            
            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700 dark:text-slate-300">Last Name</label>
              <div className="relative">
                <User className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                <input 
                  type="text" name="lastName" value={profile.lastName} onChange={handleChange} required
                  className="w-full pl-10 pr-4 py-2.5 data-crystal rounded-lg focus:ring-2 focus:ring-brand-400 outline-none transition-all"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700 dark:text-slate-300">Email Address</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                <input 
                  type="email" name="email" value={profile.email} onChange={handleChange} required
                  className="w-full pl-10 pr-4 py-2.5 data-crystal rounded-lg focus:ring-2 focus:ring-brand-400 outline-none transition-all"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-700 dark:text-slate-300">Grade / Level</label>
              <input 
                type="text" name="grade" value={profile.grade} onChange={handleChange}
                className="w-full px-4 py-2.5 data-crystal rounded-lg focus:ring-2 focus:ring-brand-400 outline-none transition-all"
              />
            </div>
          </div>

          <div className="flex justify-end pt-4">
            <button 
              type="submit" disabled={saving}
              className="flex items-center gap-2 px-6 py-2.5 data-crystal font-bold rounded-lg hover:-translate-y-1 disabled:opacity-70"
            >
              {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default ProfilePage;




