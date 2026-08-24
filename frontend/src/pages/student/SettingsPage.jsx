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
      document.documentElement.classList.remove('dark');
      setIsDark(false);
    } else {
      document.documentElement.classList.add('dark');
      setIsDark(true);
    }
  };

  const handleToggle = (key) => {
    setNotifications(prev => ({...prev, [key]: !prev[key]}));
  };

  return (
    <div className="p-6 max-w-3xl mx-auto space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Settings</h1>
        <p className="text-gray-500 dark:text-gray-400 mt-1">Manage your app preferences and notifications</p>
      </div>

      <div className="space-y-6">
        {/* Appearance */}
        <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-sm p-6">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2 mb-4">
            <Smartphone className="w-5 h-5 text-brand-500" /> Appearance
          </h2>
          <div className="flex items-center justify-between py-3 border-t border-gray-100 dark:border-gray-800">
            <div>
              <p className="font-medium text-gray-900 dark:text-white">Dark Mode</p>
              <p className="text-sm text-gray-500">Toggle dark theme for the application</p>
            </div>
            <button 
              onClick={toggleTheme}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${isDark ? 'bg-brand-600' : 'bg-gray-200 dark:bg-gray-700'}`}
            >
              <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${isDark ? 'translate-x-6' : 'translate-x-1'}`} />
            </button>
          </div>
        </div>

        {/* Notifications */}
        <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-sm p-6">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2 mb-4">
            <Bell className="w-5 h-5 text-brand-500" /> Notifications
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
        <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-sm p-6">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2 mb-4">
            <Shield className="w-5 h-5 text-brand-500" /> Security
          </h2>
          <div className="py-3 border-t border-gray-100 dark:border-gray-800">
            <button className="px-4 py-2 border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 font-medium transition-colors">
              Change Password
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const ToggleItem = ({ title, description, checked, onChange }) => (
  <div className="flex items-center justify-between py-3 border-t border-gray-100 dark:border-gray-800 first:border-0 first:pt-0">
    <div>
      <p className="font-medium text-gray-900 dark:text-white">{title}</p>
      <p className="text-sm text-gray-500">{description}</p>
    </div>
    <button 
      onClick={onChange}
      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${checked ? 'bg-brand-600' : 'bg-gray-200 dark:bg-gray-700'}`}
    >
      <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${checked ? 'translate-x-6' : 'translate-x-1'}`} />
    </button>
  </div>
);

export default SettingsPage;
