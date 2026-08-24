import React, { useState } from 'react';
import { Settings, Cpu, Atom, Microchip, Network, Database, ChevronRight } from 'lucide-react';

const mockSubjects = [
  { id: 1, name: 'Mathematics', progress: 45, icon: Settings },
  { id: 2, name: 'Computer Science', progress: 85, icon: Cpu },
  { id: 3, name: 'Physics', progress: 20, icon: Atom },
  { id: 4, name: 'Digital Logic', progress: 10, icon: Microchip },
  { id: 5, name: 'Algorithms', progress: 27, icon: Network },
  { id: 6, name: 'Database Systems', progress: 65, icon: Database },
];

const SubjectsPage = ({ subjects = mockSubjects }) => {
  const [activeSubject, setActiveSubject] = useState(1);

  return (
    <div className="flex h-full w-full bg-transparent text-slate-200">
      {/* Sidebar */}
      <div className="w-64 glass-card p-5 flex flex-col gap-2 shrink-0 h-full overflow-y-auto hidden sm:flex border-r border-slate-700/30 relative z-20">
        <div className="flex items-center gap-3 mb-8 px-2 mt-2">
          <div className="w-10 h-10 btn-gradient rounded-xl flex items-center justify-center font-extrabold text-[#111827] text-lg shadow-[0_0_15px_rgba(221,239,187,0.3)]">L</div>
          <span className="font-extrabold text-white text-xl tracking-tight">LearnifyX</span>
        </div>
        <div className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-3 px-3 mt-4">Menu</div>
        <button className="flex items-center gap-3 px-4 py-3 rounded-xl font-medium text-slate-400 hover:text-white hover:bg-slate-800/50 transition-all w-full text-left">
          Dashboard
        </button>
        <button className="flex items-center gap-3 px-4 py-3 rounded-xl bg-gradient-to-r from-[rgba(221,239,187,0.1)] to-transparent text-[#ddefbb] font-bold border-l-2 border-[#ddefbb] transition-all w-full text-left">
          Subjects
        </button>
        <button className="flex items-center gap-3 px-4 py-3 rounded-xl font-medium text-slate-400 hover:text-white hover:bg-slate-800/50 transition-all w-full text-left">
          Progress Report
        </button>
        <button className="flex items-center gap-3 px-4 py-3 rounded-xl font-medium text-slate-400 hover:text-white hover:bg-slate-800/50 transition-all w-full text-left">
          Profile
        </button>
      </div>

      {/* Main Content */}
      <div className="flex-1 p-8 overflow-y-auto custom-scrollbar relative z-10">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-3xl font-extrabold text-white tracking-tight mb-1">My Subjects</h1>
            <p className="text-slate-400 text-sm font-medium">Continue where you left off</p>
          </div>
          <button className="px-5 py-2.5 glass-card rounded-xl text-sm font-bold hover:bg-slate-800/80 hover:text-white transition-all shadow-sm">
            View All
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-6">
          {subjects.map((subject) => {
            const Icon = subject.icon || Settings;
            const isActive = activeSubject === subject.id;
            return (
              <div 
                key={subject.id} 
                className={`p-6 rounded-2xl transition-all duration-500 relative overflow-hidden group cursor-pointer border ${
                  isActive 
                    ? 'border-[#ddefbb]/40 bg-slate-900/60 shadow-[0_0_30px_rgba(221,239,187,0.05)] transform scale-[1.02]' 
                    : 'border-slate-700/30 glass-card hover:bg-slate-800/40 hover:border-slate-600/50'
                }`}
                onClick={() => setActiveSubject(subject.id)}
              >
                {isActive && (
                  <div className="absolute -top-10 -right-10 w-48 h-48 bg-[#ddefbb] opacity-10 blur-[50px] rounded-full pointer-events-none" />
                )}
                
                <div className="flex justify-between items-start mb-8 relative z-10">
                  <div className={`p-3.5 rounded-xl transition-all ${
                    isActive 
                      ? 'bg-[#ddefbb]/20 text-[#ddefbb] shadow-inner' 
                      : 'bg-[#0f1522] text-slate-400 group-hover:text-slate-200 shadow-inner'
                  }`}>
                    <Icon size={28} strokeWidth={isActive ? 2 : 1.5} />
                  </div>
                  <div className="text-right">
                    <span className={`text-2xl font-extrabold tracking-tight ${isActive ? 'text-white' : 'text-slate-400'}`}>
                      {subject.progress}%
                    </span>
                  </div>
                </div>
                
                <h3 className={`text-xl font-bold mb-6 relative z-10 tracking-tight ${isActive ? 'text-white' : 'text-slate-300'}`}>
                  {subject.name}
                </h3>
                
                <div className="mb-8 relative z-10">
                  <div className="flex justify-between text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">
                    <span>Course Progress</span>
                  </div>
                  <div className="h-2 w-full bg-[#0f1522] rounded-full overflow-hidden shadow-inner">
                    <div 
                      className={`h-full transition-all duration-1000 ease-out ${isActive ? 'btn-gradient' : 'bg-slate-600'}`}
                      style={{ width: `${subject.progress}%` }}
                    />
                  </div>
                </div>

                <button className={`w-full py-3.5 rounded-xl text-sm font-bold transition-all flex items-center justify-center gap-2 relative z-10 ${
                  isActive 
                    ? 'btn-gradient shadow-[0_4px_20px_rgba(221,239,187,0.2)] transform hover:-translate-y-0.5' 
                    : 'bg-[#0f1522] text-slate-400 hover:text-white hover:bg-slate-800'
                }`}>
                  Continue Lesson <ChevronRight size={18} strokeWidth={2.5} />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default SubjectsPage;




