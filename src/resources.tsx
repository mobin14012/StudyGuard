import { useState } from 'react';
import type { FormEvent } from 'react';
import { AppWindow, ChevronDown, ExternalLink, Globe2, Pencil, Plus, Trash2 } from 'lucide-react';
import type { Browser, Command, Snapshot, WebsiteRule } from './model';
import { AppIcon } from './focus';
import { EmptyState, Modal, Panel, Status } from './ui';

export function BrowserTracking({ data, onAction }: { data: Snapshot; onAction: Command }) {
  const [pending, setPending] = useState(false);
  const [ids, setIds] = useState(data.ids);

  async function update(action: string, value: unknown) {
    setPending(true);
    await onAction(action, value);
    setPending(false);
  }

  return <div className="sg-stack">
    <div className="sg-two-grid">
      {(['chrome', 'edge'] as const).map((browser: Browser) => {
        const isChrome = browser === 'chrome';
        const label = isChrome ? 'Google Chrome' : 'Microsoft Edge';
        const address = isChrome ? 'chrome://extensions' : 'edge://extensions';
        return <Panel title={label} key={browser} action={<Status label={data.connections[browser] ? 'Connected' : 'Disconnected'} tone={data.connections[browser] ? 'success' : 'neutral'}/>}>
          <label className="sg-field">
            <span>{label} tracking policy</span>
            <select value={data.settings[`${browser}Mode`]} disabled={pending} onChange={event => update('settings', { [`${browser}Mode`]: event.target.value })}>
              <option value="sites">Specific websites only</option>
              <option value="all">Entire browser approved</option>
            </select>
          </label>
          <p className="sg-note">Load the unpacked folder in <code>{address}</code> with Developer mode enabled.</p>
          <button className="sg-button" aria-label={`Open ${label} extension folder`} onClick={() => onAction('extensionFolder', browser)}><ExternalLink size={15}/>Open extension folder</button>
        </Panel>;
      })}
    </div>
    <Panel title="What counts in your browser">
      <div className="sg-definition-grid">
        <div><h3>Specific websites only</h3><p>Requires a connected extension and a matching approval. Recognized PDFs count automatically, including local PDFs. Private tabs aren’t tracked in this mode.</p></div>
        <div><h3>Entire browser approved</h3><p>An explicit choice to count the foreground browser application without checking individual websites or tabs.</p></div>
      </div>
      <details className="sg-disclosure">
        <summary>Connect a locally installed extension <ChevronDown size={16}/></summary>
        <p className="sg-note">Compare the extension popup’s ID with the matching browser field. Save any changes and reload the extension while StudyGuard is running.</p>
        <form className="sg-stack" onSubmit={event => { event.preventDefault(); void update('browserSetup', ids); }}>
          <div className="sg-two-grid">
            {(['chrome', 'edge'] as const).map(browser => <label className="sg-field" key={browser}>
              <span>{browser === 'chrome' ? 'Chrome' : 'Edge'} extension ID</span>
              <input value={ids[browser]} required pattern="[a-p]{32}" title="32 lowercase letters from a to p" spellCheck={false}
                onChange={event => setIds(previous => ({ ...previous, [browser]: event.target.value.trim() }))}/>
            </label>)}
          </div>
          <div><button className="sg-button primary-action" disabled={pending}>Save IDs</button></div>
        </form>
      </details>
    </Panel>
  </div>;
}

type ResourceEdit = { kind: 'edit'; rule?: WebsiteRule } | { kind: 'remove'; table: 'apps' | 'websites'; id: number; label: string };

function WebsiteEditor({ rule, onAction, onClose, error }: {
  rule?: WebsiteRule; onAction: Command; onClose: () => void; error: string;
}) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    const ok = await onAction('website', {
      id: rule?.id, domain: form.get('domain'), path: form.get('path'),
      subdomains: form.has('subdomains'), enabled: rule ? !!rule.enabled : true,
    });
    if (ok) onClose();
    else { setFailed(true); setPending(false); }
  }
  return <Modal title={rule ? 'Edit website rule' : 'Add website'} onClose={onClose}>
    <form className="sg-stack" onSubmit={save}>
      <label className="sg-field"><span>Hostname</span><input required name="domain" placeholder="docs.example.org" defaultValue={rule?.domain} spellCheck={false}/></label>
      <label className="sg-field"><span>Path (optional)</span><input name="path" placeholder="/course" defaultValue={rule?.path} spellCheck={false}/></label>
      <label className="sg-check"><input type="checkbox" name="subdomains" defaultChecked={!!rule?.subdomains}/>Include subdomains</label>
      <p className="sg-note">Use a hostname without a protocol. An optional path matches that path and its subpaths.</p>
      {failed && error && <p className="sg-form-error" role="alert">{error}</p>}
      <div className="sg-dialog-actions">
        <button className="sg-button quiet" type="button" onClick={onClose}>Cancel</button>
        <button className="sg-button primary-action" disabled={pending}>Save website</button>
      </div>
    </form>
  </Modal>;
}

export function Resources({ data, onAction, error }: { data: Snapshot; onAction: Command; error: string }) {
  const [tab, setTab] = useState<'apps' | 'websites' | 'browsers'>('apps');
  const [dialog, setDialog] = useState<ResourceEdit | null>(null);
  const [removing, setRemoving] = useState(false);
  const [removeFailed, setRemoveFailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const showingApps = tab === 'apps';
  const list = showingApps ? data.apps : data.websites;
  const closeDialog = () => { setDialog(null); setRemoveFailed(false); };

  async function remove() {
    if (dialog?.kind !== 'remove') return;
    setRemoving(true);
    const ok = await onAction('remove', { table: dialog.table, id: dialog.id });
    setRemoving(false);
    if (ok) closeDialog(); else setRemoveFailed(true);
  }

  return <div className="sg-stack">
    <div className="sg-segment" role="group" aria-label="Resource type">
      <button aria-pressed={tab === 'apps'} onClick={() => setTab('apps')}>Applications <span>{data.apps.length}</span></button>
      <button aria-pressed={tab === 'websites'} onClick={() => setTab('websites')}>Websites <span>{data.websites.length}</span></button>
      <button aria-pressed={tab === 'browsers'} onClick={() => setTab('browsers')}>Browser tracking</button>
    </div>
    {tab === 'browsers' ? <BrowserTracking key={`${data.ids.chrome}:${data.ids.edge}`} data={data} onAction={onAction}/> : <Panel
      title={showingApps ? 'Approved applications' : 'Approved websites'}
      description={showingApps ? 'Approval matches the executable identity. Chrome and Edge have separate browser policies.' : 'A visit never creates a rule. Approve a hostname here or from the connected extension.'}
      action={<button className="sg-button primary-action" disabled={adding} onClick={async () => {
        if (!showingApps) { setDialog({ kind: 'edit' }); return; }
        setAdding(true);
        await onAction('addApp');
        setAdding(false);
      }}><Plus size={16}/>{showingApps ? 'Add application' : 'Add website'}</button>}>
      {!list.length ? <EmptyState icon={showingApps ? AppWindow : Globe2} title={showingApps ? 'No applications approved' : 'No websites approved'}>
        {showingApps ? 'Choose an application executable to count it during a study session.' : 'Add a hostname or approve it from the browser extension.'}
      </EmptyState> : <ul className="sg-resource-list">
        {list.map(rule => {
          const label = 'name' in rule ? rule.name : rule.domain;
          const detail = 'name' in rule ? rule.package || rule.path
            : `${rule.subdomains ? 'Includes subdomains' : 'Exact hostname'} · ${rule.path || 'All paths'}`;
          return <li key={rule.id}>
            {'name' in rule ? <AppIcon key={rule.path} rule={rule}/> : <span className="sg-resource-icon resource-website" aria-hidden="true">{rule.domain[0].toUpperCase()}</span>}
            <div className="sg-resource-detail"><strong title={label}>{label}</strong><small title={detail}>{detail}</small></div>
            <div className="sg-actions sg-resource-actions">
              <button className="sg-button quiet" aria-pressed={!!rule.enabled} aria-label={`Approval for ${label}`}
                onClick={() => onAction('toggle', { table: tab, id: rule.id })}>
                <span className={rule.enabled ? 'sg-enabled' : 'sg-disabled'}/>{rule.enabled ? 'Enabled' : 'Disabled'}
              </button>
              {'domain' in rule && <button className="sg-button icon-only quiet" aria-label={`Edit ${label}`} title="Edit website rule"
                onClick={() => setDialog({ kind: 'edit', rule })}><Pencil size={15}/></button>}
              <button className="sg-button quiet destructive" aria-label={`Remove ${label}`}
                onClick={() => setDialog({ kind: 'remove', table: showingApps ? 'apps' : 'websites', id: rule.id, label })}><Trash2 size={14}/>Remove</button>
            </div>
          </li>;
        })}
      </ul>}
      {!showingApps && <p className="sg-note">Hostname rules match exactly by default. Add a path to limit where it counts, or choose <strong>Include subdomains</strong> to match hosts below it.</p>}
    </Panel>}
    {dialog?.kind === 'edit' && <WebsiteEditor rule={dialog.rule} onAction={onAction} onClose={closeDialog} error={error}/>}
    {dialog?.kind === 'remove' && <Modal title="Remove approval?" onClose={closeDialog}>
      <p><strong>{dialog.label}</strong> will be removed from your approvals. Previously recorded study time stays in your history.</p>
      {removeFailed && error && <p className="sg-form-error" role="alert">{error}</p>}
      <div className="sg-dialog-actions">
        <button className="sg-button quiet" onClick={closeDialog}>Cancel</button>
        <button className="sg-button destructive" disabled={removing} onClick={remove}>Yes, remove</button>
      </div>
    </Modal>}
  </div>;
}
