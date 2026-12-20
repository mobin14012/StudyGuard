import { useEffect, useState } from 'react';
import { ChevronRight, Download, History } from 'lucide-react';
import { ResourceIcon } from './focus';
import { desktop, duration } from './model';
import type { Command, Interval, Session, Snapshot } from './model';
import { EmptyState, Modal, Panel, Status } from './ui';

const time = (value: number) => new Date(value).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const dateTime = (value: number) => new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function state(session: Session) {
  if (session.ended === null) return { label: 'In progress', tone: 'info' };
  return session.interrupted ? { label: 'Recovered', tone: 'warning' } : { label: 'Finished', tone: 'success' };
}

export function ExportButtons({ onAction }: { onAction: Command }) {
  const [pending, setPending] = useState(false);
  return <div className="sg-actions">
    {(['csv', 'json'] as const).map(format => <button className="sg-button quiet" key={format} disabled={pending} onClick={async () => {
      setPending(true);
      await onAction('export', format);
      setPending(false);
    }}><Download size={15}/>Export {format.toUpperCase()}</button>)}
  </div>;
}

function SessionDetail({ session, onClose }: { session: Session; onClose: () => void }) {
  const [intervals, setIntervals] = useState<Interval[]>();
  const [error, setError] = useState('');
  const { id, ms } = session;
  useEffect(() => {
    let current = true;
    desktop.call<Interval[]>('sessionDetails', { id }).then(list => { if (current) setIntervals(list); })
      .catch(error => { if (current) setError(error.message); });
    return () => { current = false; };
  }, [id, ms, session.ended]);
  return <Modal title="Session details" onClose={onClose}>
    <div className="sg-session-summary">
      <div><small>Started</small><strong>{dateTime(session.started)}</strong></div>
      <div><small>Finished</small><strong>{session.ended === null ? '—' : dateTime(session.ended)}</strong></div>
      <div><small>Approved time</small><strong>{duration(ms)}</strong></div>
    </div>
    <h3>Recorded intervals</h3>
    {error ? <p role="alert" className="sg-form-error">{error}</p> : !intervals ? <p role="status">Loading intervals…</p> : intervals.length ?
      <ul className="sg-activity sg-interval-list">
        {intervals.map(interval => <li key={interval.id}>
          <ResourceIcon kind={interval.kind}/><div><strong>{interval.label}</strong><small>{dateTime(interval.start)} – {time(interval.end)}</small></div>
          <span>{duration(interval.ms)}</span>
        </li>)}
      </ul> : <p>No approved time was recorded in this session.</p>}
    {intervals?.length === 100 && <p className="sg-note">Showing up to the 100 most recent intervals. Export for the full record.</p>}
    <div className="sg-dialog-actions"><button className="sg-button" onClick={onClose}>Close details</button></div>
  </Modal>;
}

export function Sessions({ data, onAction }: { data: Snapshot; onAction: Command }) {
  const [period, setPeriod] = useState('all');
  const [status, setStatus] = useState('all');
  const [selected, setSelected] = useState<number>();
  const today = new Date();
  const cutoff = period === 'all' ? 0 : +new Date(today.getFullYear(), today.getMonth(), today.getDate() - (period === 'week' ? 6 : 0));
  const sessions = data.report.sessions.filter(session => (session.ended ?? Date.now()) >= cutoff
    && (status === 'all' || state(session).label === status));
  const detail = data.report.sessions.find(session => session.id === selected);
  return <Panel title="Session history" description="Up to 200 recent sessions · approved time only" action={<ExportButtons onAction={onAction}/>}>
    <div className="sg-actions sg-date-filter">
      <label className="sg-field"><span>Date range</span><select value={period} onChange={event => setPeriod(event.target.value)}>
        <option value="all">All recent sessions</option><option value="today">Today</option><option value="week">Last 7 days</option>
      </select></label>
      <label className="sg-field"><span>Session status</span><select value={status} onChange={event => setStatus(event.target.value)}>
        <option value="all">All statuses</option><option>In progress</option><option>Finished</option><option>Recovered</option>
      </select></label>
    </div>
    {sessions.length ? <ul className="sg-session-list">
      {sessions.map(session => <li key={session.id}>
        <button className="sg-session-row" onClick={() => setSelected(session.id)} aria-label={`View session started ${dateTime(session.started)}`}>
          <span className="sg-resource-icon"><History size={16}/></span>
          <span className="sg-session-times"><strong>{new Date(session.started).toLocaleDateString(undefined, { dateStyle: 'medium' })}</strong>
            <small>Start {time(session.started)} · {session.ended === null ? 'No finish yet' : `End ${dateTime(session.ended)}`}</small></span>
          <strong>{duration(session.ms)}</strong><Status {...state(session)}/><ChevronRight size={16} className="sg-session-arrow"/>
        </button>
      </li>)}
    </ul> : <EmptyState icon={History} title="No matching sessions">Start a study session or change the filters.</EmptyState>}
    {detail && <SessionDetail key={detail.id} session={detail} onClose={() => setSelected(undefined)}/>}
  </Panel>;
}
