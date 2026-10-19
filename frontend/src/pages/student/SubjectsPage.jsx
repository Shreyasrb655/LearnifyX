import { useState, useEffect, useRef } from 'react';
import { BookOpen, AlertCircle, RefreshCcw, ChevronDown, Check } from 'lucide-react';
import api from '../../services/api';
import { SubjectCard } from '../../components/design/SubjectCard';

export default function SubjectsPage() {
  const [subjects, setSubjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  
  const [filter, setFilter] = useState('ALL'); // ALL, IN_PROGRESS, COMPLETED, NOT_STARTED
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const loadSubjects = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/subjects');
      setSubjects(res.data.data);
    } catch (err) {
      setError('Failed to load subjects. Please try again later.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSubjects();
  }, []);

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="h-8 w-48 bg-card-bg animate-pulse rounded-lg" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3, 4, 5, 6].map(i => (
            <div key={i} className="h-64 bg-card-bg border border-card-border animate-pulse rounded-3xl" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] text-center">
        <AlertCircle className="h-12 w-12 text-red-500 mb-4" />
        <h2 className="text-xl font-semibold mb-2 text-text-main">Oops! Something went wrong</h2>
        <p className="text-text-muted mb-6">{error}</p>
        <button onClick={loadSubjects} className="flex items-center gap-2 px-4 py-2 bg-sage-accent text-btn-primary-text rounded-full font-medium transition-colors">
          <RefreshCcw className="h-4 w-4" /> Try Again
        </button>
      </div>
    );
  }

  const filteredSubjects = subjects.filter(sub => {
    const progress = sub.progress?.avg_completion || 0;
    if (filter === 'COMPLETED') return progress === 100;
    if (filter === 'IN_PROGRESS') return progress > 0 && progress < 100;
    if (filter === 'NOT_STARTED') return progress === 0;
    return true; // ALL
  });

  const filterOptions = [
    { id: 'ALL', label: 'All Subjects' },
    { id: 'IN_PROGRESS', label: 'In Progress' },
    { id: 'COMPLETED', label: 'Completed' },
    { id: 'NOT_STARTED', label: 'Not Started' }
  ];

  return (
    <div className="max-w-7xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-extrabold text-text-main tracking-tight">My Subjects</h1>
        
        <div className="relative" ref={dropdownRef}>
          <button 
            onClick={() => setDropdownOpen(!dropdownOpen)}
            className="flex items-center gap-2 bg-card-bg border border-card-border hover:border-sage-accent/50 px-4 py-2 rounded-full text-sm font-medium text-text-main transition-colors"
          >
            {filterOptions.find(o => o.id === filter)?.label}
            <ChevronDown className={`h-4 w-4 text-text-muted transition-transform ${dropdownOpen ? 'rotate-180' : ''}`} />
          </button>
          
          {dropdownOpen && (
            <div className="absolute right-0 mt-2 w-48 bg-card-bg border border-card-border rounded-xl shadow-lg overflow-hidden z-10 animate-in fade-in slide-in-from-top-2">
              {filterOptions.map(opt => (
                <button
                  key={opt.id}
                  onClick={() => {
                    setFilter(opt.id);
                    setDropdownOpen(false);
                  }}
                  className="w-full text-left px-4 py-3 text-sm text-text-main hover:bg-app-bg flex items-center justify-between"
                >
                  {opt.label}
                  {filter === opt.id && <Check className="h-4 w-4 text-sage-accent" />}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {filteredSubjects.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredSubjects.map((sub) => (
            <SubjectCard 
              key={sub.id} 
              id={sub.id} 
              name={sub.name} 
              progress={sub.progress?.avg_completion || 0} 
            />
          ))}
        </div>
      ) : (
        <div className="text-center py-16 bg-card-bg border border-card-border rounded-3xl">
          <BookOpen className="h-12 w-12 text-text-muted mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-text-main">No Subjects Found</h3>
          <p className="text-text-muted mt-2">No subjects match this filter.</p>
        </div>
      )}
    </div>
  );
}




