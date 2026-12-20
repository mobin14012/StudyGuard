import { ArrowUpRight, ChartNoAxesColumnIncreasing, CircleCheck, Clock3, FileText, Flame, Globe2, Monitor, Pause, Play, Square, Target, Timer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { clock, dayDate, desktop, duration, sessionState } from './model';
import type { AppRule, Command, Day, Snapshot } from './model';
import { EmptyState, Panel, Status } from './ui';

export function ResourceIcon({ kind }: { kind: string }) {
  const Icon = kind === 'pdf' ? FileText : kind === 'app' ? Monitor : Globe2;
  return <span className={`sg-resource-icon resource-${kind}`}><Icon size={16}/></span>;
}

export function AppIcon({ rule }: { rule: AppRule }) {
  const [icon, setIcon] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    desktop.call<string | null>('appIcon', { id: rule.id, path: rule.path }).then(result => {
      if (current) setIcon(result);
    }).catch(() => {});
    return () => { current = false; };
  }, [rule.id, rule.path]);
  return icon ? <span className="sg-resource-icon"><img src={icon} alt="" width={20} height={20}/></span> : <ResourceIcon kind="app"/>;
}

export function SessionControls({ data, onAction, small = false }: { data: Snapshot; onAction: Command; small?: boolean }) {
  const action = !data.session ? 'start' : data.paused ? 'resume' : 'pause';
  const Icon = action === 'pause' ? Pause : Play;
  const label = action === 'start' ? small ? 'Start' : 'Start study' : action === 'pause' ? 'Pause' : 'Resume';
  return <div className="sg-actions sg-session-controls">
    <button className="sg-button primary-action" disabled={data.state === 'Starting desktop'} onClick={() => onAction(action)}>
      {!small && <Icon size={15}/>} {label}
    </button>
    {data.session !== null && <button className="sg-button quiet" onClick={() => onAction('finish')}>
      {!small && <Square size={13}/>} {small ? 'Finish' : 'Finish session'}
    </button>}
  </div>;
}

function FocusTimer({ data, onAction, openMini }: { data: Snapshot; onAction: Command; openMini: boolean }) {
  const status = sessionState(data);
  return <section className="sg-panel sg-focus-card">
    <div className="sg-focus-head">
      <span className="sg-focus-label"><Timer size={16}/> Focus timer</span>
      <Status label={status.label} tone={status.tone} announce/>
    </div>
    <div className="sg-focus-value" aria-label={`${clock(data.total)}, approved session time`}>{clock(data.total)}</div>
    <p className="sg-focus-context" title={status.description}>{status.description}</p>
    <div className="sg-focus-bottom">
      <SessionControls data={data} onAction={onAction}/>
      {openMini && <button className="sg-button icon-only quiet" aria-label="Show floating timer" title="Show floating timer" onClick={() => onAction('mini')}>
        <ArrowUpRight size={16}/>
      </button>}
    </div>
  </section>;
}

function DailyGoal({ data }: { data: Snapshot }) {
  const goal = data.settings.goalMinutes * 60000;
  const progress = Math.min(100, Math.floor(data.report.today / goal * 100));
  const left = Math.max(0, goal - data.report.today);
  return <Panel title="Daily goal" className="sg-goal" description={`Target · ${duration(goal)}`}>
    <div className="sg-goal-figure">
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle className="sg-goal-track" cx="60" cy="60" r="53"/>
        <circle className="sg-goal-fill" cx="60" cy="60" r="53" pathLength="100" strokeDasharray={`${progress} 100`} opacity={progress ? 1 : 0}/>
      </svg>
      <div><strong>{progress}%</strong><span>{duration(data.report.today)} studied</span></div>
    </div>
    <p className="sg-goal-caption">{left ? <><Target size={14}/>{duration(left)} remaining</> : <><CircleCheck size={14}/>Daily goal met</>}</p>
  </Panel>;
}

export function BarChart({ days, weekday = false, kind = 'duration', goal = 0 }: {
  days: Day[]; weekday?: boolean; kind?: 'duration' | 'goal'; goal?: number;
}) {
  const max = Math.max(0, ...days.map(day => day.ms));
  const step = Math.max(60000, Math.ceil(max / 180000) * 60000);
  const ceiling = kind === 'goal' ? 100 : step * 3;
  if (!days.length) return <EmptyState icon={ChartNoAxesColumnIncreasing} title="No dates to display">Choose a period to see its activity.</EmptyState>;
  return <div className="sg-chart">
    <div className="sg-chart-scale" aria-hidden="true">
      {[1, 2 / 3, 1 / 3, 0].map(fraction => <span key={fraction}>{kind === 'goal' ? `${Math.round(fraction * 100)}%` : duration(Math.round(fraction * ceiling))}</span>)}
    </div>
    <div className="sg-chart-body">
      <div className="sg-chart-grid" aria-hidden="true"><i/><i/><i/><i/></div>
      <div className="sg-chart-columns">
        {days.map(({ day, ms }, index) => {
          const value = kind === 'goal' ? Math.min(100, ms / goal * 100) : ms;
          const label = weekday ? dayDate(day).toLocaleDateString(undefined, { weekday: 'short' }) : dayDate(day).getDate().toString();
          const showLabel = days.length < 10 || index % Math.ceil(days.length / 7) === 0 || index === days.length - 1;
          const tooltip = `${dayDate(day).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}: ${kind === 'goal' ? `${Math.floor(value)}% of goal` : duration(ms)}`;
          return <div className="sg-chart-column" key={day}>
            <div className="sg-chart-point" tabIndex={days.length <= 31 ? 0 : undefined} aria-label={tooltip} title={tooltip}>
              <i style={{ height: `${value / ceiling * 100}%` }}/>
              <span className="sg-chart-tooltip" aria-hidden="true">{tooltip}</span>
            </div>
            <span className="sg-chart-label" aria-hidden="true">{showLabel ? label : ''}</span>
          </div>;
        })}
      </div>
      {!max && <span className="sg-chart-empty">No approved time in this period</span>}
    </div>
  </div>;
}

function RecentActivity({ data }: { data: Snapshot }) {
  const recent = data.report.recent || [];
  return <Panel title="Recent activity" description="Today’s most recently used resources">
    {recent.length ? <ul className="sg-activity">
      {recent.map(resource => {
        const app = resource.kind === 'app' && data.apps.find(rule => `app:${rule.id}` === resource.reference && rule.name === resource.label);
        return <li key={resource.key}>
          {app ? <AppIcon key={app.path} rule={app}/> : <ResourceIcon kind={resource.kind}/>}
          <strong title={resource.label}>{resource.label}</strong>
          <span>{duration(resource.ms)}</span>
          <small>{Math.round(resource.ms / data.report.today * 100)}%</small>
        </li>;
      })}
    </ul> : <EmptyState icon={Clock3} title="Nothing recorded today">Start a session and switch to an approved resource.</EmptyState>}
  </Panel>;
}

export function Overview({ data, onAction, focusOnly, openAnalytics }: {
  data: Snapshot; onAction: Command; focusOnly: boolean; openAnalytics: () => void;
}) {
  const { today, week, streak } = data.report;
  const metrics = [
    { label: 'Today’s study time', value: duration(today), note: 'Approved time', icon: Clock3 },
    { label: 'Current streak', value: `${streak} ${streak === 1 ? 'day' : 'days'}`, note: 'Consecutive study days', icon: Flame },
    { label: 'Last 7 days', value: duration(week), note: 'Across approved resources', icon: ChartNoAxesColumnIncreasing },
  ];
  return <div className="sg-stack">
    <div className="sg-feature-grid">
      <FocusTimer data={data} onAction={onAction} openMini={focusOnly}/>
      <DailyGoal data={data}/>
    </div>
    {focusOnly ? <RecentActivity data={data}/> : <>
      <div className="sg-metrics">
        {metrics.map(({ label, value, note, icon: Icon }) => <section className="sg-panel sg-metric" key={label}>
          <h2><Icon size={16}/>{label}</h2><strong>{value}</strong><p>{note}</p>
        </section>)}
      </div>
      <div className="sg-feature-grid sg-overview-bottom">
        <Panel title="Study rhythm" description="Approved time over the last 7 days"
          action={<button className="sg-button icon-only quiet" aria-label="View analytics" title="View analytics" onClick={openAnalytics}><ArrowUpRight size={16}/></button>}>
          <BarChart days={data.report.daily.slice(-7)} weekday/>
        </Panel>
        <RecentActivity data={data}/>
      </div>
    </>}
  </div>;
}
