import clsx from 'clsx';
import CalendarClock from 'lucide-react/icons/calendar-clock';
import ChartNoAxesColumn from 'lucide-react/icons/chart-no-axes-column';
import Flame from 'lucide-react/icons/flame';
import Moon from 'lucide-react/icons/moon';
import Radar from 'lucide-react/icons/radar';
import Search from 'lucide-react/icons/search';
import Settings from 'lucide-react/icons/settings';
import Sun from 'lucide-react/icons/sun';
import Users from 'lucide-react/icons/users';
import { MotionConfig } from 'motion/react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation, useParams } from 'react-router';
import { Toaster } from 'sonner';
import { CommandMenu } from './features/command/command-menu.tsx';
import { LeadPanel } from './features/leads/lead-panel.tsx';
import { LeadsPage } from './features/leads/leads-page.tsx';
import { useLiveUpdates } from './lib/live.ts';
import { useBatches, useHealth, useOverview } from './lib/queries.ts';
import { setTheme, useTheme } from './lib/theme.ts';
import { Kbd } from './ui/controls.tsx';
import { ErrorBoundary } from './ui/error-boundary.tsx';
import { Skeleton } from './ui/layout.tsx';

const TodayPage = lazy(() => import('./features/today/today-page.tsx'));
const SessionPage = lazy(() => import('./features/session/session-page.tsx'));
const DiscoverPage = lazy(() => import('./features/discover/discover-page.tsx'));
const InsightsPage = lazy(() => import('./features/insights/insights-page.tsx'));
const SettingsPage = lazy(() => import('./features/settings/settings-page.tsx'));

const NAV = [
  { to: '/', label: 'Leads', icon: Users },
  { to: '/today', label: 'Today', icon: CalendarClock },
  { to: '/session', label: 'Session', icon: Flame },
  { to: '/discover', label: 'Discover', icon: Radar },
  { to: '/insights', label: 'Insights', icon: ChartNoAxesColumn },
  { to: '/settings', label: 'Settings', icon: Settings },
];

function NavBadge({ to }: { to: string }) {
  const { data: overview } = useOverview();
  const { data: batches } = useBatches();
  if (to === '/today' && overview?.due) {
    return (
      <span className="num rounded-full bg-ember px-1.5 text-xs font-semibold text-on-ember">
        {overview.due}
      </span>
    );
  }
  if (
    to === '/discover' &&
    batches?.items.some((batch) => ['starting', 'working', 'retrying'].includes(batch.status))
  ) {
    return <span className="glow size-2 rounded-full bg-ember" title="Search running" />;
  }
  return null;
}

function Sidebar({ onSearch }: { onSearch: () => void }) {
  const theme = useTheme();
  const { data: health } = useHealth();
  return (
    <aside className="hidden w-54 shrink-0 flex-col border-r border-line px-3 py-5 lg:flex">
      <div className="mb-6 flex items-center gap-2.5 px-2">
        <img src="/icon.svg" alt="" className="size-7" />
        <span className="font-display text-lg font-bold tracking-tight">LeadForge</span>
      </div>
      <button
        type="button"
        onClick={onSearch}
        className="mb-4 flex h-9 items-center gap-2.5 rounded-md border border-line bg-panel px-2.5 text-ink-2 transition-colors hover:border-line-strong"
      >
        <Search className="size-4" />
        <span className="flex-1 text-left">Search</span>
        <Kbd>Ctrl K</Kbd>
      </button>
      <nav className="flex flex-col gap-0.5">
        {NAV.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              clsx(
                'flex h-9 items-center gap-2.5 rounded-md px-2.5 font-medium transition-colors',
                isActive
                  ? 'bg-raised text-ink [&_svg]:text-ember'
                  : 'text-ink-2 hover:bg-raised hover:text-ink',
              )
            }
          >
            <Icon className="size-4" />
            <span className="flex-1">{label}</span>
            <NavBadge to={to} />
          </NavLink>
        ))}
      </nav>
      <div className="mt-auto flex items-center justify-between px-2 text-sm text-ink-2">
        <span className="flex items-center gap-2">
          <span
            className={clsx('size-2 rounded-full', health?.scraper.online ? 'bg-green' : 'bg-line-strong')}
          />
          {health ? `Scraper ${health.scraper.online ? 'ready' : 'offline'}` : 'Checking scraper'}
        </span>
        <button
          type="button"
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          className="grid size-8 place-items-center rounded-md hover:bg-raised hover:text-ink"
        >
          {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </button>
      </div>
    </aside>
  );
}

const MobileNav = () => (
  <nav className="grid shrink-0 grid-cols-6 border-t border-line bg-panel pb-[env(safe-area-inset-bottom)] lg:hidden">
    {NAV.map(({ to, label, icon: Icon }) => (
      <NavLink
        key={to}
        to={to}
        end={to === '/'}
        className={({ isActive }) =>
          clsx(
            'flex flex-col items-center gap-1 py-2 text-xs',
            isActive ? 'text-ink [&_svg]:text-ember' : 'text-ink-2',
          )
        }
      >
        <Icon className="size-5" />
        {label}
      </NavLink>
    ))}
  </nav>
);

/** Links from 1.x pointed at /lead/:id. */
const LegacyLead = () => <Navigate to={`/?lead=${useParams().id}`} replace />;

export function App() {
  const [commandOpen, setCommandOpen] = useState(false);
  const theme = useTheme();
  const { pathname } = useLocation();
  useLiveUpdates();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex h-full flex-col lg:flex-row">
        <Sidebar onSearch={() => setCommandOpen(true)} />
        <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
          <ErrorBoundary key={pathname}>
            <Suspense
              fallback={
                <div className="p-8">
                  <Skeleton />
                </div>
              }
            >
              <Routes>
                <Route path="/" element={<LeadsPage />} />
                <Route path="/today" element={<TodayPage />} />
                <Route path="/session" element={<SessionPage />} />
                <Route path="/discover" element={<DiscoverPage />} />
                <Route path="/insights" element={<InsightsPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="/lead/:id" element={<LegacyLead />} />
                <Route path="/find" element={<Navigate to="/discover" replace />} />
                <Route path="/history" element={<Navigate to="/discover" replace />} />
                <Route path="/follow-ups" element={<Navigate to="/today" replace />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </ErrorBoundary>
        </main>
        <MobileNav />
      </div>
      <LeadPanel />
      <CommandMenu open={commandOpen} onOpenChange={setCommandOpen} />
      <Toaster
        theme={theme}
        position="bottom-center"
        toastOptions={{
          style: {
            background: 'var(--raised)',
            color: 'var(--ink)',
            border: '1px solid var(--line-strong)',
            fontFamily: 'var(--font-sans)',
          },
          actionButtonStyle: { background: 'var(--ember)', color: 'var(--on-ember)' },
        }}
      />
    </MotionConfig>
  );
}
