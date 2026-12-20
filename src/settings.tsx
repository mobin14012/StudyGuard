import { useState } from 'react';
import type { FormEvent } from 'react';
import { Bell, Database, Laptop, LockKeyhole, MonitorCog, Moon, ShieldCheck, Sun, Timer, Trash2 } from 'lucide-react';
import { BrowserTracking } from './resources';
import { ExportButtons } from './sessions';
import { Panel } from './ui';
import type { Command, Settings, Snapshot } from './model';

const sections = [
  ['general', 'General'], ['tracking', 'Tracking'], ['browser', 'Browser Integration'],
  ['notifications', 'Notifications'], ['appearance', 'Appearance'], ['data', 'Data and Export'], ['privacy', 'Privacy'],
] as const;
export type SettingsSection = typeof sections[number][0];

function Preference({ label, description, checked, disabled, onChange }: {
  label: string; description: string; checked: boolean; disabled: boolean; onChange: (checked: boolean) => void;
}) {
  return <label className="sg-preference">
    <span><strong>{label}</strong><small>{description}</small></span>
    <input type="checkbox" role="switch" aria-label={label} checked={checked} disabled={disabled} onChange={event => onChange(event.target.checked)}/>
  </label>;
}

function PrivacyCentre() {
  return <div className="sg-stack">
    <Panel title="Privacy Centre" description="Study data lives on this PC. StudyGuard has no sign-in or cloud sync for core tracking.">
      <div className="sg-definition-grid sg-privacy-grid">
        <div><LockKeyhole size={20}/><h3>Foreground activity only</h3><p>The Windows monitor checks the active process, idle time, and lock or sleep state. It does not collect screenshots, keystrokes, or screen contents.</p></div>
        <div><Database size={20}/><h3>Local records</h3><p>Saved records contain approved resource identities, times, and durations. You can export them or delete study history in Data and Export.</p></div>
      </div>
    </Panel>
    <Panel title="Browser extension permissions" description="Chrome and Edge integration is optional. The extensions talk to the desktop app over a local connection.">
      <dl className="sg-permissions">
        <div><dt>Tabs and focus</dt><dd>Identifies the active browser tab. In specific-websites mode, website checks use hostname and path, without query strings or fragments. Private browsing is excluded from extension tracking.</dd></div>
        <div><dt>Site access and request headers</dt><dd>Reads main-frame Content-Type headers to recognize PDFs. It does not inspect page contents.</dd></div>
        <div><dt>Native messaging, storage, and alarms</dt><dd>Connects to the installed app, keeps extension status and PDF markers, and reconnects when needed.</dd></div>
      </dl>
    </Panel>
  </div>;
}

export function SettingsScreen({ data, onAction, section, onSectionChange }: {
  data: Snapshot; onAction: Command; section: SettingsSection; onSectionChange: (section: SettingsSection) => void;
}) {
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const settings = data.settings;
  const appearance = [
    { value: 'dark', label: 'Dark', icon: Moon },
    { value: 'light', label: 'Light', icon: Sun },
    { value: 'system', label: 'System', icon: Laptop },
  ] as const;

  async function update(values: Partial<Settings>) {
    setPending(true);
    setSaved(false);
    const ok = await onAction('settings', values);
    setSaved(ok);
    setPending(false);
  }

  function saveTracking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void update({ goalMinutes: Number(fields.get('goal')), idleSeconds: Number(fields.get('idle')), passive: fields.has('passive') });
  }

  return <div className="sg-settings">
    <div className="sg-settings-nav" role="group" aria-label="Settings category">
      {sections.map(([value, label]) => <button className="sg-button quiet" key={value} aria-pressed={section === value} onClick={() => { onSectionChange(value); setSaved(false); }}>{label}</button>)}
    </div>
    <div className="sg-stack">
      {section === 'general' && <Panel title="General" description="Choose how StudyGuard behaves on your desktop." action={<MonitorCog size={19}/>}>
        <Preference label="Launch at Windows startup" description="Open StudyGuard in the background when you sign in."
          checked={settings.startup} disabled={pending} onChange={startup => update({ startup })}/>
        <Preference label="Minimize to system tray" description="Closing the main window keeps StudyGuard running."
          checked={settings.tray} disabled={pending} onChange={tray => update({ tray })}/>
      </Panel>}
      {section === 'tracking' && <Panel title="Tracking" description="Set a daily target and control when idle time stops counting." action={<Timer size={19}/>}>
        <form className="sg-stack" key={`${settings.goalMinutes}:${settings.idleSeconds}:${settings.passive}`} onSubmit={saveTracking}>
          <div className="sg-two-grid">
            <label className="sg-field"><span>Daily goal (minutes)</span><input type="number" name="goal" min={1} max={1440} required defaultValue={settings.goalMinutes}/></label>
            <label className="sg-field"><span>Idle timeout (seconds)</span><input type="number" name="idle" min={10} max={7200} required defaultValue={settings.idleSeconds}/></label>
          </div>
          <label className="sg-check"><input type="checkbox" name="passive" defaultChecked={settings.passive}/>Passive study mode</label>
          <p className="sg-note">Passive mode skips the idle cutoff for reading or lectures. Foreground approval still applies.</p>
          <div><button className="sg-button primary-action" disabled={pending}>Save tracking settings</button></div>
        </form>
      </Panel>}
      {section === 'browser' && <BrowserTracking key={`${data.ids.chrome}:${data.ids.edge}`} data={data} onAction={onAction}/>}
      {section === 'notifications' && <Panel title="Notifications" description="Control the desktop alerts StudyGuard can send." action={<Bell size={19}/>}>
        <Preference label="StudyGuard notifications" description="Receive alerts for daily goals, waiting states, and browser disconnections."
          checked={settings.notifications} disabled={pending} onChange={notifications => update({ notifications })}/>
      </Panel>}
      {section === 'appearance' && <Panel title="Appearance" description="Choose a theme or follow your Windows preference.">
        <div className="sg-appearance" role="group" aria-label="Theme">
          {appearance.map(({ value, label, icon: Icon }) => <button
            className={`sg-theme-choice preview-${value}`} key={value} aria-pressed={settings.theme === value}
            disabled={pending} onClick={() => update({ theme: value })}>
            <span className="sg-theme-preview" aria-hidden="true"><i/><b/><i/></span>
            <span><Icon size={16}/>{label}</span>
          </button>)}
        </div>
      </Panel>}
      {section === 'data' && <>
        <Panel title="Data and Export" description="Download a copy of your local study records." action={<Database size={19}/>}>
          <ExportButtons onAction={onAction}/>
          <p className="sg-note">Data folder: <code>{data.dataDirectory || 'Windows local app data'}</code></p>
          {data.recovery && <p className="sg-note" role="status">{data.recovery}</p>}
        </Panel>
        <Panel title="Delete study history" description="Permanently removes sessions and intervals. Approved resources and preferences stay.">
          <button className="sg-button destructive" onClick={() => onAction('deleteHistory')}><Trash2 size={15}/>Delete study history</button>
        </Panel>
      </>}
      {section === 'privacy' && <PrivacyCentre/>}
      {saved && <p className="sg-save-notice" role="status"><ShieldCheck size={15}/>Settings saved</p>}
    </div>
  </div>;
}
