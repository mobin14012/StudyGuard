import { useEffect, useState } from 'react';
import { CalendarDays, ChartNoAxesCombined, Clock3, Flame, PieChart, Target, Trophy } from 'lucide-react';
import { BarChart, ResourceIcon } from './focus';
import { dateKey, dayDate, desktop, duration } from './model';
import type { AnalyticsReport, Day, Snapshot } from './model';
import { EmptyState, Panel } from './ui';

const periods = [
  ['today', 'Today'], ['week', 'This week'], ['month', 'This month'], ['custom', 'Custom period'],
] as const;
type Period = typeof periods[number][0];

function Trend({ days }: { days: Day[] }) {
  const max = Math.max(...days.map(day => day.ms), 0);
  if (!max) return <EmptyState icon={ChartNoAxesCombined} title="No trend yet">Approved time will appear here when you study.</EmptyState>;
  const points = days.map(({ ms }, index) => ({
    x: days.length === 1 ? 300 : 12 + index / (days.length - 1) * 576,
    y: 110 - ms / max * 98,
  }));
  return <>
    <div className="sg-trend">
      <svg viewBox="0 0 600 120" preserveAspectRatio="none" role="img" aria-label={`Daily study trend with a peak of ${duration(max)}`}>
        {[12, 45, 77, 110].map(y => <line key={y} x1="0" y1={y} x2="600" y2={y} className="sg-trend-grid"/>)}
        <polyline points={points.map(({ x, y }) => `${x},${y}`).join(' ')} className="sg-trend-line"/>
        {points.length <= 31 && points.map(({ x, y }, index) => <circle cx={x} cy={y} r="4" key={days[index].day}>
          <title>{days[index].day}: {duration(days[index].ms)}</title>
        </circle>)}
      </svg>
    </div>
    <div className="sg-chart-range"><span>{days[0].day}</span><span>{days.at(-1)?.day}</span></div>
  </>;
}

function Heatmap({ days, today, goal }: { days: Day[]; today: Date; goal: number }) {
  const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const first = new Date(today.getFullYear(), today.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7;
  const last = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  return <>
    <div className="sg-heatmap">
      {labels.map(label => <span key={label} className="sg-heatmap-label">{label}</span>)}
      {Array.from({ length: offset }, (_, index) => <span key={`blank-${index}`} aria-hidden="true"/>)}
      {Array.from({ length: last }, (_, index) => {
        const day = days[index];
        const level = day?.ms ? Math.min(4, Math.ceil(day.ms / goal * 4)) : 0;
        const label = day ? `${dayDate(day.day).toLocaleDateString()}: ${duration(day.ms)}` : `${index + 1}: Future date`;
        return <span key={index} className={`sg-heat-cell level-${level} ${day ? '' : 'future'}`} tabIndex={day ? 0 : undefined}
          aria-label={label} title={label}>{index + 1}</span>;
      })}
    </div>
    <p className="sg-note">Stronger violet marks progress toward the daily goal. Dashed cells are upcoming dates.</p>
  </>;
}

export function Analytics({ data }: { data: Snapshot }) {
  const [period, setPeriod] = useState<Period>('week');
  const today = new Date();
  const todayKey = dateKey(today);
  const [custom, setCustom] = useState({ from: todayKey, to: todayKey });
  const [result, setResult] = useState<{ key: string; report?: AnalyticsReport; error?: string }>();
  const weekStart = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (today.getDay() + 6) % 7);
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const from = period === 'today' ? todayKey : period === 'week' ? dateKey(weekStart) : period === 'month' ? dateKey(monthStart) : custom.from;
  const to = period === 'custom' ? custom.to : todayKey;
  const requestKey = `${from}:${to}`;
  const refreshKey = `${data.report.today}:${data.report.sessions.length}`;

  useEffect(() => {
    if (!from || !to || from > to) return;
    let current = true;
    desktop.call<AnalyticsReport>('analytics', { from, to }).then(report => {
      if (current) setResult({ key: `${from}:${to}`, report });
    }).catch(error => { if (current) setResult({ key: `${from}:${to}`, error: error.message }); });
    return () => { current = false; };
  }, [from, to, refreshKey]);

  const active = result?.key === requestKey ? result : undefined;
  const range = active?.report;
  const goal = data.settings.goalMinutes * 60000;
  const total = range?.days.reduce((sum, day) => sum + day.ms, 0) || 0;
  const daysMet = range?.days.filter(day => day.ms >= goal).length || 0;
  const metrics = [
    { title: 'Study time', value: duration(total), icon: Clock3 },
    { title: 'Daily average', value: range ? duration(total / range.days.length) : '—', icon: ChartNoAxesCombined },
    { title: 'Days at goal', value: `${daysMet} / ${range?.days.length}`, icon: Target },
    { title: 'Current streak', value: `${data.report.streak} days`, icon: Flame },
    { title: 'Longest streak', value: `${data.report.longestStreak ?? 0} days`, icon: Trophy },
  ];
  return <div className="sg-stack">
    <div className="sg-segment" role="group" aria-label="Analytics period">
      {periods.map(([value, label]) => <button aria-pressed={period === value} key={value} onClick={() => setPeriod(value)}>{label}</button>)}
    </div>
    {period === 'custom' && <div className="sg-actions sg-date-filter">
      <label className="sg-field"><span>From</span><input type="date" max={custom.to || todayKey} value={custom.from} onChange={event => setCustom({ ...custom, from: event.target.value })}/></label>
      <label className="sg-field"><span>To</span><input type="date" min={custom.from} max={todayKey} value={custom.to} onChange={event => setCustom({ ...custom, to: event.target.value })}/></label>
    </div>}
    {!range ? <div className="sg-panel" role="status">{!from || !to || from > to ? 'Choose a valid start and end date.' : active?.error || 'Loading approved activity…'}</div> : <>
      <div className="sg-metrics sg-analytics-metrics">
        {metrics.map(({ title, value, icon: Icon }) => <section className="sg-panel sg-metric" key={title}>
          <h2><Icon size={15}/>{title}</h2><strong>{value}</strong>
        </section>)}
      </div>
      <div className="sg-two-grid">
        <Panel title="Weekly study time" description="Last 7 days · approved time">
          <BarChart days={data.report.daily.slice(-7)} weekday/>
        </Panel>
        <Panel title="Activity calendar" description={today.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}>
          <Heatmap today={today} days={data.report.calendar || []} goal={goal}/>
        </Panel>
        <Panel title="Daily goal completion" description={`Selected period · compared with your current ${duration(goal)} goal`}>
          <BarChart days={range.days} kind="goal" goal={goal}/>
        </Panel>
        <Panel title="Study-time trend" description="Selected period · approved time by day">
          <Trend days={range.days}/>
        </Panel>
      </div>
      <Panel title="Approved resources" description="Share of recorded time in the selected period">
        {range.resources.length ? <ul className="sg-activity sg-distribution">
          {range.resources.map(resource => {
            const percent = Math.round(resource.ms / total * 100);
            return <li key={resource.key}>
              <ResourceIcon kind={resource.kind}/>
              <div className="sg-distribution-name"><strong title={resource.label}>{resource.label}</strong><span className="sg-meter" aria-hidden="true"><i style={{ width: `${resource.ms / total * 100}%` }}/></span></div>
              <span>{duration(resource.ms)}</span><small>{percent}%</small>
            </li>;
          })}
        </ul> : <EmptyState icon={PieChart} title="No recorded resources">There is no approved activity in the selected period.</EmptyState>}
      </Panel>
      <details className="sg-disclosure sg-panel sg-daily-data">
        <summary><CalendarDays size={16}/> View daily chart data</summary>
        <ul className="sg-daily-list">
          {range.days.map(day => <li key={day.day}><time dateTime={day.day}>{dayDate(day.day).toLocaleDateString()}</time><strong>{duration(day.ms)}</strong></li>)}
        </ul>
      </details>
    </>}
  </div>;
}
