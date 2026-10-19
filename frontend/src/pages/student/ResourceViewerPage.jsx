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
      <div className="fixed inset-0 z-50 bg-app-bg flex flex-col">
        <div className="h-16 border-b border-card-border bg-card-bg flex items-center px-6">
          <div className="h-6 w-48 bg-card-border animate-pulse rounded" />
        </div>
        <div className="flex-grow flex items-center justify-center bg-app-bg">
          <Loader2 className="w-10 h-10 text-sage-accent animate-spin" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="fixed inset-0 z-50 bg-app-bg flex items-center justify-center">
        <div className="text-center p-8">
          <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-4" />
          <h2 className="text-xl font-bold text-text-main mb-2">Error</h2>
          <p className="text-text-muted mb-6">{error}</p>
          <div className="flex gap-4 justify-center">
            <button onClick={() => navigate(-1)} className="px-4 py-2 border border-card-border text-text-main rounded-lg hover:bg-card-bg transition-colors">Go Back</button>
            <button onClick={loadData} className="px-4 py-2 bg-sage-accent text-btn-primary-text rounded-lg flex items-center gap-2 hover:bg-sage-accent/90 transition-colors">
              <RefreshCcw className="w-4 h-4" /> Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-app-bg flex flex-col">
      {/* Top Bar */}
      <div className="h-16 border-b border-card-border bg-card-bg flex items-center justify-between px-6 shrink-0">
        <h1 className="font-semibold text-text-main truncate max-w-lg">{resource.title}</h1>
        
        <div className="flex items-center gap-4">
          {!resource.completed ? (
            <button 
              onClick={handleMarkCompleted}
              disabled={submitting}
              className="px-4 py-2 bg-sage-accent text-btn-primary-text text-sm font-medium rounded-full hover:bg-sage-accent/90 transition-colors flex items-center gap-2 disabled:opacity-70"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
              Mark as Completed
            </button>
          ) : (
            <span className="flex items-center gap-2 text-sage-accent font-medium text-sm px-4 py-2 bg-sage-accent/10 rounded-full border border-sage-accent/20">
              <CheckCircle className="w-4 h-4" /> Completed
            </span>
          )}
          
          <button 
            onClick={() => navigate(-1)}
            className="p-2 hover:bg-card-bg rounded-full transition-colors text-text-muted hover:text-text-main"
          >
            <X className="w-6 h-6" />
          </button>
        </div>
      </div>

      {/* Viewer Content */}
      <div className="flex-grow bg-app-bg p-4 md:p-8 overflow-y-auto flex justify-center">
        <div className="w-full max-w-5xl bg-card-bg shadow-xl rounded-3xl overflow-hidden border border-card-border flex flex-col">
          {resource.resource_type === 'VIDEO' ? (
            <div className="aspect-video w-full bg-black">
              <iframe
                src={resource.resource_url}
                title={resource.title}
                className="w-full h-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          ) : resource.resource_url ? (
            <div className="p-8 prose prose-invert max-w-none flex-grow flex flex-col">
              <h2 className="mb-4 text-text-main">{resource.title}</h2>
              <div className="bg-app-bg p-6 rounded-2xl border border-card-border flex flex-col items-center justify-center min-h-[300px]">
                <p className="text-lg text-text-main mb-6 text-center font-medium">
                  This resource is an external link or document.
                </p>
                <a 
                  href={resource.resource_url} 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="px-6 py-3 bg-btn-primary text-btn-primary-text rounded-full hover:bg-btn-primary/90 transition-colors font-bold flex items-center gap-2"
                >
                  Open Resource Link
                </a>
              </div>
            </div>
          ) : (
            <div className="p-8 prose prose-invert max-w-none flex-grow">
              <h2 className="text-text-main">{resource.title}</h2>
              <p className="text-text-muted">{resource.description || 'No content provided for this resource.'}</p>
            </div>
          )}
          
          <div className="p-8 border-t border-card-border bg-app-bg/50">
            <h3 className="font-semibold text-text-main mb-2">Resource Description</h3>
            <p className="text-text-muted text-sm leading-relaxed">{resource.description || 'No description available.'}</p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ResourceViewerPage;
