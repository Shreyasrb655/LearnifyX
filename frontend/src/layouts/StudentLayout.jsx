import WakingBanner from '../components/ui/WakingBanner';
import AccountChangedBar from '../components/ui/AccountChangedBar';
import { useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import { Menu } from 'lucide-react';
import NotificationBell from '../components/notifications/NotificationBell';
import { StudentSidebar } from '../components/StudentSidebar';
import SteveProvider from '../components/steve/SteveProvider';
import SteveCompanion from '../components/steve/SteveCompanion';
import SteveRevealModal from '../components/steve/SteveRevealModal';
import TopNav from '../newdesign/TopNav.jsx';
import { NEW_DESIGN } from '../newdesign/flag.js';
import { useLightLook } from '../newdesign/useLightLook.js';
import { EvaluationGateProvider } from '../components/evaluation/EvaluationGate';
import { useEvaluationGate } from '../components/evaluation/evaluationGateContext';
import { EVALUATION_PATH } from '../components/evaluation/evaluationGatePaths';

/** Steve's corner. Not on the page of the new evaluation test: there he asks the questions himself and gives no help. */
function Companion() {
  const { status } = useEvaluationGate();
  return useLocation().pathname === EVALUATION_PATH && status?.subject_tests ? null : <SteveCompanion />;
}

export default function StudentLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useLightLook();

  if (NEW_DESIGN) return (
    <EvaluationGateProvider>
    <SteveProvider>
      <div className="min-h-screen flex flex-col bg-app-bg text-text-main">
        <WakingBanner />
        <AccountChangedBar />
        <TopNav />
        {/* The same room for Steve as below */}
        <main data-steve-page className="flex-1 min-w-0 px-4 pt-5 pb-[calc(var(--fixed-bottom,5.5rem)+1.5rem)] sm:px-6 lg:p-8 lg:pr-40 lg:pb-[calc(var(--fixed-bottom,0px)+3rem)] lg:has-[[data-testid=scene-lesson]]:pr-8">
          <Outlet />
        </main>
        <Companion />
        <SteveRevealModal />
      </div>
    </SteveProvider>
    </EvaluationGateProvider>
  );

  return (
    <EvaluationGateProvider>
    <SteveProvider>
      <div className="min-h-screen flex bg-app-bg text-text-main">
        <WakingBanner />
        <AccountChangedBar />
        <StudentSidebar isOpen={sidebarOpen} setIsOpen={setSidebarOpen} />

        <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <header data-steve-avoid data-steve-edge="top" className="h-16 bg-app-bg border-b border-card-border flex items-center justify-between px-4 lg:px-8 z-10">
            <div className="flex items-center gap-4 lg:hidden">
              <button type="button" aria-label="Open menu"
                onClick={() => setSidebarOpen(true)}
                className="p-2 -ml-2 rounded-lg text-text-muted hover:bg-card-bg hover:text-text-main transition-colors"
              >
                <Menu className="h-6 w-6" />
              </button>
            </div>
          
            <div className="flex-1" />
          
            <div className="flex items-center gap-4">
              <NotificationBell />
            </div>
          </header>

          {/* Room for Steve. Below 1024 px he is a slim bar along the bottom, so pages pad the bottom by its measured
              height (--fixed-bottom) and nothing fixed ever sits on the end of a page.
              From 1024 px up he walks in a right gutter (lg:pr-40) and never stands on content; a
              scene lesson has its own Steve, so it gets the full width back. */}
          <div data-steve-page className="flex-1 min-w-0 overflow-y-auto px-4 pt-5 pb-[calc(var(--fixed-bottom,5.5rem)+1.5rem)] sm:px-6 lg:p-8 lg:pr-40 lg:pb-[calc(var(--fixed-bottom,0px)+3rem)] lg:has-[[data-testid=scene-lesson]]:pr-8 custom-scrollbar">
            <Outlet />
          </div>
        </main>

        <Companion />
        <SteveRevealModal />
      </div>
    </SteveProvider>
    </EvaluationGateProvider>
  );
}

