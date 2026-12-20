import { ArrowUpRight } from 'lucide-react';
import { SessionControls } from './focus';
import { clock, sessionState } from './model';
import type { Command, Snapshot } from './model';
import { Status } from './ui';

export function Mini({ data, onAction, error }: { data: Snapshot; onAction: Command; error: string }) {
  const state = sessionState(data);
  const description = error || state.description;
  const concise = error ? 'Open StudyGuard for details'
    : state.label === 'Paused' ? 'Time is saved'
    : state.label === 'Finished' ? 'Session saved'
    : state.label === 'Ready' ? 'Approved activity only'
    : description;
  return <div className="sg-mini">
    <div className="sg-mini-head">
      <Status label={error ? 'Action failed' : state.label} tone={error ? 'error' : state.tone} announce/>
      <button title="Open StudyGuard dashboard" aria-label="Open StudyGuard dashboard" className="sg-button icon-only quiet" onClick={() => onAction('dashboard')}>
        <ArrowUpRight size={13}/>
      </button>
    </div>
    <div className="sg-mini-main">
      <strong aria-label={`${clock(data.total)}, approved session time`}>{clock(data.total)}</strong>
      <SessionControls data={data} onAction={onAction} small/>
    </div>
    <p title={description}>{concise}</p>
  </div>;
}
