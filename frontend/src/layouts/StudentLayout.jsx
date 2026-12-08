import { useState } from 'react';
import { Outlet } from 'react-router';
import { Menu, Bell } from 'lucide-react';
import { StudentSidebar } from '../components/StudentSidebar';
import SteveProvider from '../components/steve/SteveProvider';
import SteveCompanion from '../components/steve/SteveCompanion';
import SteveRevealModal from '../components/steve/SteveRevealModal';

export default function StudentLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <SteveProvider>
      <div className="min-h-screen flex bg-app-bg text-text-main">
        <StudentSidebar isOpen={sidebarOpen} setIsOpen={setSidebarOpen} />

        <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <header data-steve-avoid data-steve-edge="top" className="h-16 bg-app-bg border-b border-card-border flex items-center justify-between px-4 lg:px-8 z-10">
            <div className="flex items-center gap-4 lg:hidden">
              <button 
                onClick={() => setSidebarOpen(true)}
                className="p-2 -ml-2 rounded-lg text-text-muted hover:bg-card-bg hover:text-text-main transition-colors"
              >
                <Menu className="h-6 w-6" />
              </button>
            </div>
          
            <div className="flex-1" />
          
            <div className="flex items-center gap-4">
              <button className="p-2 rounded-full text-text-muted hover:bg-card-bg hover:text-text-main transition-colors relative">
                <Bell className="h-5 w-5" />
                <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-sage-accent rounded-full border-2 border-app-bg"></span>
              </button>
            </div>
          </header>

          {/* Extra bottom padding so content can scroll clear of Steve: the slim bar on phones and
              small tablets (< 768 px, see SteveCompanion), the wandering companion above that. */}
          <div data-steve-page className="flex-1 min-w-0 overflow-y-auto px-4 pt-5 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:px-6 md:pb-32 lg:p-8 lg:pb-32 custom-scrollbar">
            <Outlet />
          </div>
        </main>

        <SteveCompanion />
        <SteveRevealModal />
      </div>
    </SteveProvider>
  );
}

