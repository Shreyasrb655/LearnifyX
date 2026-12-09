import React, { createContext, useContext, useState, useCallback } from 'react';
import { X, CheckCircle, AlertTriangle, Info, AlertCircle } from 'lucide-react';

const ToastContext = createContext(null);

export const ToastProvider = ({ children }) => {
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback((toast) => {
    const id = Math.random().toString(36).substr(2, 9);
    setToasts((prev) => [...prev, { id, ...toast }]);
    
    if (toast.duration !== 0) {
      setTimeout(() => {
        removeToast(id);
      }, toast.duration || 3000);
    }
    return id;
  }, []);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return (
    <ToastContext.Provider value={{ addToast, removeToast }}>
      {children}
      {/* Top-right, so toasts never sit on the Steve companion in the bottom-right corner */}
      <div className="fixed top-20 right-4 z-50 flex flex-col gap-2">
        {toasts.map((toast) => (
          <ToastItem key={toast.id} toast={toast} onRemove={() => removeToast(toast.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  );
};

const ToastItem = ({ toast, onRemove }) => {
  const icons = {
    success: <CheckCircle className="w-5 h-5 text-positive" />,
    error: <AlertCircle className="w-5 h-5 text-red-500" />,
    warning: <AlertTriangle className="w-5 h-5 text-yellow-500" />,
    info: <Info className="w-5 h-5 text-blue-500" />
  };

  const bgs = {
    success: 'bg-cyan-50 dark:bg-positive/15 border-cyan-200 dark:border-positive/40',
    error: 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-900/30',
    warning: 'bg-yellow-50 dark:bg-yellow-900/20 border-yellow-200 dark:border-yellow-900/30',
    info: 'bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-900/30'
  };

  return (
    <div className={`flex items-start gap-3 p-4 rounded-lg border shadow-lg ${bgs[toast.type || 'info']} min-w-[300px] max-w-md animate-in slide-in-from-right-full`}>
      {icons[toast.type || 'info']}
      <div className="flex-1">
        {toast.title && <h4 className="text-sm font-semibold text-gray-900 dark:text-white">{toast.title}</h4>}
        <p className="text-sm text-gray-700 dark:text-gray-300">{toast.message}</p>
      </div>
      <button onClick={onRemove} className="text-gray-400 hover:text-gray-900 dark:hover:text-white">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used within ToastProvider');
  return context;
};
