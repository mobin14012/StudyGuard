const path = require('node:path');
function normalizeWebsite(input) {
  const text = String(input.domain || '').trim();
  if (!text || text.length > 253 || /[\s/@?#]/.test(text)) throw new Error('Enter a hostname without a protocol or path.');
  const url = new URL('https://' + text);
  if (url.port || !url.hostname.includes('.') || url.hostname.endsWith('.')) throw new Error('Enter a valid hostname, such as docs.google.com.');
  const prefix = String(input.path || '').trim();
  if (prefix && (!prefix.startsWith('/') || prefix.includes('?') || prefix.includes('#') || prefix.length > 1024)) throw new Error('Path must start with / and exclude query strings and fragments.');
  return { domain: url.hostname.toLowerCase(), path: prefix, subdomains: !!input.subdomains, enabled: input.enabled !== false };
}
function matchWebsite(raw, rules) {
  try {
    const url = new URL(raw);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
    const hostname = url.hostname.toLowerCase();
    return rules.find(r => r.enabled && (hostname === r.domain || (r.subdomains && hostname.endsWith('.' + r.domain))) && (!r.path || url.pathname === r.path || url.pathname.startsWith(r.path.endsWith('/') ? r.path : r.path + '/'))) || null;
  } catch { return null; }
}
function browserFor(exe) {
  const name = path.win32.basename(exe || '').toLowerCase();
  return name === 'chrome.exe' ? 'chrome' : name === 'msedge.exe' ? 'edge' : null;
}
function evaluate(activity, browsers, apps, websites, settings, now) {
  if (!activity || now - activity.received > 1000) return { allowed: false, reason: 'Activity monitor unavailable' };
  if (activity.locked || activity.suspended) return { allowed: false, reason: activity.locked ? 'Windows locked' : 'Windows sleeping' };
  if (!activity.path) return { allowed: false, reason: 'Foreground application unavailable' };
  if (!settings.passive && activity.idleMs + now - activity.received >= settings.idleSeconds * 1000) return { allowed: false, reason: 'Idle', idle: true };
  const browser = browserFor(activity.path);
  if (browser) {
    if (settings[browser + 'Mode'] === 'all') return { allowed: true, key: 'browser:' + browser, label: browser === 'chrome' ? 'Google Chrome (entire browser)' : 'Microsoft Edge (entire browser)', kind: 'browser' };
    const reports = [...browsers.values()].filter(b => b.browser === browser && b.pid === activity.pid && b.focused && now - b.received < 2000);
    if (reports.length !== 1 || reports[0].incognito) return { allowed: false, reason: 'Browser site unavailable or disconnected' };
    if (reports[0].pdf) {
      let host = '';
      try {
        const url = new URL(reports[0].url);
        if (['http:', 'https:'].includes(url.protocol)) host = url.hostname.toLowerCase();
      } catch {}
      const label = host ? 'PDF · ' + host : browser === 'chrome' ? 'PDF document (Google Chrome)' : 'PDF document (Microsoft Edge)';
      return { allowed: true, key: 'pdf:' + browser + ':' + (host || 'local'), label, kind: 'pdf' };
    }
    const rule = matchWebsite(reports[0].url, websites);
    if (!rule) return { allowed: false, reason: 'Unapproved website' };
    return { allowed: true, key: 'website:' + rule.id, label: rule.domain + rule.path, kind: 'website' };
  }
  const rule = apps.find(r => r.enabled && (r.package ? activity.package === r.package : r.path.toLowerCase() === activity.path.toLowerCase()));
  return rule ? { allowed: true, key: 'app:' + rule.id, label: rule.name, kind: 'app' } : { allowed: false, reason: 'Unapproved application' };
}
module.exports = { normalizeWebsite, matchWebsite, browserFor, evaluate };
