import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router';
import { X, CheckCircle, AlertCircle, RefreshCcw, Loader2 } from 'lucide-react';
import { resourceService } from '../../services/resourceService.js';

const ResourceViewerPage = () => {
  const { resourceId } = useParams();
  const navigate = useNavigate();
  
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [resource, setResource] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await resourceService.getById(resourceId);
        setResource(res.data);
      } catch (err) {
        setError('Failed to load resource.');
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, [resourceId]);

  const handleMarkCompleted = async () => {
    setSubmitting(true);
    try {
      await resourceService.markComplete(resourceId);
      setResource(prev => ({ ...prev, completed: true }));
    } catch (err) {
      alert("Failed to mark as completed");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="fixed inset-0 z-50 bg-white dark:bg-gray-900 flex flex-col">
        <div className="h-16 border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 flex items-center px-6">
          <div className="h-6 w-48 bg-gray-200 dark:bg-gray-800 animate-pulse rounded" />
        </div>
        <div className="flex-grow flex items-center justify-center bg-gray-100 dark:bg-gray-800/50">
          <Loader2 className="w-10 h-10 text-brand-500 animate-spin" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="fixed inset-0 z-50 bg-white dark:bg-gray-900 flex items-center justify-center">
        <div className="text-center p-8">
          <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-4" />
          <h2 className="text-xl font-bold dark:text-white mb-2">Error</h2>
          <p className="text-gray-500 mb-6">{error}</p>
          <div className="flex gap-4 justify-center">
            <button onClick={() => navigate(-1)} className="px-4 py-2 border rounded-lg hover:bg-gray-50 dark:text-white">Go Back</button>
            <button onClick={loadData} className="px-4 py-2 bg-brand-600 text-white rounded-lg flex items-center gap-2">
              <RefreshCcw className="w-4 h-4" /> Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-white dark:bg-gray-900 flex flex-col">
      {/* Top Bar */}
      <div className="h-16 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 flex items-center justify-between px-6 shrink-0">
        <h1 className="font-semibold text-gray-900 dark:text-white truncate max-w-lg">{resource.title}</h1>
        
        <div className="flex items-center gap-4">
          {!resource.completed ? (
            <button 
              onClick={handleMarkCompleted}
              disabled={submitting}
              className="px-4 py-2 bg-brand-600 text-white text-sm font-medium rounded-lg hover:bg-brand-700 transition-colors flex items-center gap-2 disabled:opacity-70"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
              Mark as Completed
            </button>
          ) : (
            <span className="flex items-center gap-2 text-green-600 font-medium text-sm px-4 py-2 bg-green-50 dark:bg-green-900/30 rounded-lg">
              <CheckCircle className="w-4 h-4" /> Completed
            </span>
          )}
          
          <button 
            onClick={() => navigate(-1)}
            className="p-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-full transition-colors text-gray-500"
          >
            <X className="w-6 h-6" />
          </button>
        </div>
      </div>

      {/* Viewer Content */}
      <div className="flex-grow bg-gray-100 dark:bg-gray-950 p-4 md:p-8 overflow-y-auto flex justify-center">
        <div className="w-full max-w-5xl bg-white dark:bg-gray-900 shadow-xl rounded-2xl overflow-hidden border border-gray-200 dark:border-gray-800 flex flex-col">
          {resource.type === 'video' ? (
            <div className="aspect-video w-full bg-black">
              <iframe
                src={resource.url}
                title={resource.title}
                className="w-full h-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          ) : (
            <div className="p-8 prose dark:prose-invert max-w-none flex-grow">
              <h2>{resource.title}</h2>
              <p>{resource.content}</p>
              {/* Render PDF or Document here */}
            </div>
          )}
          
          <div className="p-6 border-t border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-900">
            <h3 className="font-medium text-gray-900 dark:text-white mb-2">Resource Description</h3>
            <p className="text-gray-600 dark:text-gray-400 text-sm">{resource.content}</p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ResourceViewerPage;
