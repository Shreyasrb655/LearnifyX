import React, { useState } from 'react';
import { Moon, Sun, Bell, Shield, Smartphone } from 'lucide-react';

const SettingsPage = () => {
  // Assume some theme context exists, mocking it here
  const [isDark, setIsDark] = useState(document.documentElement.classList.contains('dark'));
  const [notifications, setNotifications] = useState({
    email: true,
    push: false,
    quizReminders: true
  });

  const toggleTheme = () => {
    if (isDark) {
      document.documentElement.classList.remove('dark', 'student-switch');
      setIsDark(false);
    } else {
      document.documentElement.classList.add('dark', 'student-switch'); // not the teacher's dark mode (index.css)
      setIsDark(true);
    }
  };

  const handleToggle = (key) => {
    setNotifications(prev => ({...prev, [key]: !prev[key]}));
  };

  return (
    <div className="game-surface max-w-3xl mx-auto space-y-8">
      <div>
        <h1 className="text-2xl sm:text-3xl font-black text-text-main tracking-tight">Settings</h1>
        <p className="text-text-muted mt-1">Manage your app preferences and notifications</p>
      </div>

      <div className="space-y-6">
        {/* Appearance */}
        <div className="game-card p-5 sm:p-6">
          <h2 className="text-lg font-extrabold text-text-main flex items-center gap-2 mb-4">
            <Smartphone className="w-5 h-5 text-accent-ink" /> Appearance
          </h2>
          <div className="flex items-center justify-between py-3 border-t border-card-border">
            <div>
              <p className="font-bold text-text-main">Dark Mode</p>
              <p className="text-sm text-text-muted">Toggle dark theme for the application</p>
            </div>
            <button 
              onClick={toggleTheme}
              role="switch" aria-checked={isDark} aria-label="Dark mode"
              className="relative inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center"
      >
        <span aria-hidden="true" className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${isDark ? 'bg-pub-blue' : 'bg-card-border'}`}><span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${isDark ? 'translate-x-6' : 'translate-x-1'}`} /></span>
            </button>
          </div>
        </div>

        {/* Notifications */}
        <div className="game-card p-5 sm:p-6">
          <h2 className="text-lg font-extrabold text-text-main flex items-center gap-2 mb-4">
            <Bell className="w-5 h-5 text-accent-ink" /> Notifications
          </h2>
          <div className="space-y-4">
            <ToggleItem 
              title="Email Notifications" 
              description="Receive weekly progress summaries via email"
              checked={notifications.email}
              onChange={() => handleToggle('email')}
            />
            <ToggleItem 
              title="Push Notifications" 
              description="Get real-time alerts in your browser"
              checked={notifications.push}
              onChange={() => handleToggle('push')}
            />
            <ToggleItem 
              title="Quiz Reminders" 
              description="Reminders for upcoming or unfinished quizzes"
              checked={notifications.quizReminders}
              onChange={() => handleToggle('quizReminders')}
            />
          </div>
        </div>

        {/* Security */}
        <div className="game-card p-5 sm:p-6">
          <h2 className="text-lg font-extrabold text-text-main flex items-center gap-2 mb-4">
            <Shield className="w-5 h-5 text-accent-ink" /> Security
          </h2>
          <div className="py-3 border-t border-card-border">
            <button className="rounded-2xl border-2 border-b-4 border-card-border px-4 py-2 font-bold text-text-main hover:border-pub-blue/60 transition-colors">
              Change Password
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const ToggleItem = ({ title, description, checked, onChange }) => (
  <div className="flex items-center justify-between py-3 border-t border-card-border first:border-0 first:pt-0">
    <div>
      <p className="font-bold text-text-main">{title}</p>
      <p className="text-sm text-text-muted">{description}</p>
    </div>
    <button 
      onClick={onChange}
      role="switch" aria-checked={checked} aria-label={title}
      className="relative inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center"
      >
        <span aria-hidden="true" className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${checked ? 'bg-pub-blue' : 'bg-card-border'}`}><span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${checked ? 'translate-x-6' : 'translate-x-1'}`} /></span>
    </button>
  </div>
);

export default SettingsPage;
