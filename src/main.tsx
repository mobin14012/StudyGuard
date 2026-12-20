import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Bell, ChartNoAxesCombined, ChevronRight, History, LayoutDashboard, PanelLeftClose, PanelLeftOpen, Settings2, ShieldCheck, Timer, X } from 'lucide-react';
import '@fontsource-variable/inter';
import './foundation.css';
import { desktop, empty, sessionState } from './model';
import { Status } from './ui';
import { Overview } from './focus';
import { Resources } from './resources';
import { Analytics } from './analytics';
import { Sessions } from './sessions';
import { SettingsScreen } from './settings';
import type { SettingsSection } from './settings';
import type { Snapshot } from './model';
import { Mini } from './mini';

const navigation = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, description: 'A clear view of your time and progress.' },
  { id: 'focus', label: 'Focus Session', icon: Timer, description: 'Stay with the task in front of you.' },
  { id: 'analytics', label: 'Analytics', icon: ChartNoAxesCombined, description: 'Understand when and where you study.' },
  { id: 'resources', label: 'Approved Resources', icon: ShieldCheck, description: 'Decide which foreground apps and websites count.' },
  { id: 'sessions', label: 'Sessions', icon: History, description: 'Review the time you’ve recorded.' },
  { id: 'settings', label: 'Settings', icon: Settings2, description: 'Make StudyGuard work the way you study.' },
] as const;

type Page = typeof navigation[number]['id'];
const mini = location.hash === '#mini';

function App() {
  const [data, setData] = useState(empty);
  const [page, setPage] = useState<Page>(location.hash === '#settings' ? 'settings' : 'overview');
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('general');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [compact, setCompact] = useState(() => localStorage.getItem('studyguard.compact') === 'true');
  const heading = useRef<HTMLHeadingElement>(null);
  const moveFocus = useRef(false);

  useEffect(() => {
    let alive = true;
    const unsubscribe = desktop.subscribe(snapshot => { if (alive) setData(snapshot); });
    desktop.call('snapshot').then(snapshot => { if (alive) setData(snapshot); }).catch(error => {
      if (alive) setError(error.message);
    });
    return () => { alive = false; unsubscribe(); };
  }, []);

  useEffect(() => {
    const systemTheme = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      document.documentElement.dataset.theme = mini || data.settings.theme === 'dark'
        || (data.settings.theme === 'system' && systemTheme.matches) ? 'dark' : 'light';
    };
    apply();
    systemTheme.addEventListener('change', apply);
    return () => systemTheme.removeEventListener('change', apply);
  }, [data.settings.theme]);

  useEffect(() => { document.body.classList.toggle('mini-mode', mini); }, []);
  useEffect(() => desktop.onOpenSettings(() => {
    setSettingsSection('general');
    moveFocus.current = true;
    setPage('settings');
  }), []);
  useEffect(() => {
    if (moveFocus.current) heading.current?.focus();
    moveFocus.current = false;
    window.scrollTo(0, 0);
  }, [page]);

  async function call(action: string, payload?: unknown) {
    setError('');
    setNotice('');
    try {
      const result = await desktop.call<Snapshot | { saved: string }>(action, payload);
      if ('saved' in result) setNotice(`Export saved to ${result.saved}`);
      else setData(result);
      return true;
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error));
      return false;
    }
  }

  function navigate(next: Page) {
    if (next === page) return;
    moveFocus.current = true;
    setPage(next);
  }

  if (mini) return <Mini data={data} onAction={call} error={error}/>;
  const current = navigation.find(item => item.id === page)!;
  const date = new Date();
  const hour = date.getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const state = sessionState(data);
  return <div className={`sg-shell ${compact ? 'compact' : ''}`}>
    <div className="sg-sidebar">
      <div className="sg-brand">
        <span className="sg-logo" aria-hidden="true"><ShieldCheck size={22}/></span>
        <div className="sg-brand-text"><strong>StudyGuard</strong><small>Focus, on your terms</small></div>
      </div>
      <nav className="sg-nav" aria-label="Main navigation">
        <div className="sg-nav-label" aria-hidden="true">Workspace</div>
        {navigation.map(({ id, label, icon: Icon }) => <button key={id} aria-label={label}
          aria-current={page === id ? 'page' : undefined} title={label} onClick={() => navigate(id)}>
          <Icon size={17}/><span>{label}</span>
        </button>)}
      </nav>
      <div className="sg-sidebar-bottom">
        <button className="sg-sidebar-action" aria-label="Open mini timer" title="Open mini timer" onClick={() => call('mini')}>
          <Timer size={17}/><span>Open mini timer</span>
        </button>
        <button className="sg-sidebar-action sg-collapse" aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!compact} title={compact ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => {
            localStorage.setItem('studyguard.compact', String(!compact));
            setCompact(!compact);
          }}>
          {compact ? <PanelLeftOpen size={17}/> : <PanelLeftClose size={17}/>}<span>Collapse sidebar</span>
        </button>
        <div className="sg-sidebar-foot" title={`Tracking: ${state.label}`}>
          <Status label={state.label} tone={state.tone}/>
          <small>Local tracking · No account</small>
        </div>
      </div>
    </div>
    <main className="sg-main">
      <div className="sg-topbar">
        <div className="sg-breadcrumb"><span>Workspace</span><ChevronRight size={13}/><strong>{current.label}</strong></div>
        <div className="sg-actions">
          <Status label={data.monitorConnected ? 'Monitor online' : 'Monitor offline'} tone={data.monitorConnected ? 'success' : 'warning'}/>
          <button className="sg-button icon-only quiet" aria-label="Notification preferences" title="Notification preferences" onClick={() => {
            setSettingsSection('notifications');
            navigate('settings');
          }}><Bell size={16}/></button>
          <button className="sg-button icon-only quiet" aria-label="Open settings" title="Open settings" onClick={() => {
            setSettingsSection('general');
            navigate('settings');
          }}>
            <Settings2 size={16}/>
          </button>
        </div>
      </div>
      <div className="sg-page-header">
        <h1 tabIndex={-1} ref={heading}>{page === 'overview' ? greeting : current.label}</h1>
        <p>{page === 'overview' ? date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }) : current.description}</p>
      </div>
      {error && <div className="sg-error" role="alert">{error}<button className="sg-button icon-only quiet" aria-label="Dismiss error" onClick={() => setError('')}><X size={16}/></button></div>}
      {notice && <div className="sg-error sg-notice" role="status">{notice}<button className="sg-button icon-only quiet" aria-label="Dismiss message" onClick={() => setNotice('')}><X size={16}/></button></div>}
      <div className="sg-page" key={page}>
        {(page === 'overview' || page === 'focus') && <Overview data={data} onAction={call} focusOnly={page === 'focus'} openAnalytics={() => navigate('analytics')}/>}
        {page === 'resources' && <Resources data={data} onAction={call} error={error}/>}
        {page === 'analytics' && <Analytics data={data}/>}
        {page === 'sessions' && <Sessions data={data} onAction={call}/>}
        {page === 'settings' && <SettingsScreen section={settingsSection} onSectionChange={setSettingsSection} data={data} onAction={call}/>}
      </div>
    </main>
  </div>;
}

createRoot(document.getElementById('root')!).render(<App/>);
