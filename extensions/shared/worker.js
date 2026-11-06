// Keep the service worker self-contained: loading it must not depend on a
// second script being present in a copied or upgraded extension directory.
const StudyGuardLogic = {
  report(win, tab) {
    const focused = !!win?.focused && !win.incognito && !!tab?.active && !tab.incognito && tab.windowId === win.id;
    let url = '';
    try {
      const parsed = new URL(tab?.url || '');
      if (['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password) url = parsed.origin + parsed.pathname;
    } catch {}
    return { type: 'activity', focused, incognito: !!(win?.incognito || tab?.incognito), windowId: win?.id ?? -1, tabId: tab?.id ?? -1, url: focused ? url : '' };
  }
};
let port = null, heartbeat = null, connecting = false, retry = null, backoff = 2000, request = 0;
let popupPorts = 0, popupWindow = null;
const MAX_BACKOFF = 30000;
const disconnected = 'StudyGuard desktop is not running. Start StudyGuard, then reload this extension.';
let status = { connected: false, approved: false, reason: disconnected };
function publish(next) {
  status = { ...next };
  try { chrome.storage.local.set({ status }); } catch {}
  try {
    chrome.action.setBadgeText({ text: status.connected && status.approved ? 'ON' : '' });
    chrome.action.setBadgeBackgroundColor({ color: '#368577' });
    chrome.action.setTitle({ title: status.connected ? 'StudyGuard · Desktop connected' : 'StudyGuard · Desktop disconnected' });
  } catch {}
}
function scheduleConnect(delay) {
  if (retry) return;
  retry = setTimeout(() => { retry = null; connect(); }, delay);
}
function stopHeartbeat() { if (heartbeat) clearInterval(heartbeat); heartbeat = null; }
function popupReport() {
  if (!popupWindow) return null;
  return StudyGuardLogic.report(
    { id: popupWindow.windowId, focused: true, incognito: false },
    { id: popupWindow.tabId, windowId: popupWindow.windowId, active: true, incognito: popupWindow.incognito, url: popupWindow.url }
  );
}
async function connect() {
  if (port || connecting) return;
  connecting = true;
  try {
    const p = chrome.runtime.connectNative('com.studyguard.bridge');
    port = p;
    p.onMessage.addListener(async msg => {
      if (port !== p) return;
      backoff = 2000;
      publish({ ...msg, connected: true });
    });
    p.onDisconnect.addListener(() => {
      const error = chrome.runtime.lastError?.message;
      if (port === p) port = null;
      stopHeartbeat();
      if (port === null) {
        publish({ connected: false, approved: false, reason: disconnected + (error ? ` (${error})` : '') });
        scheduleConnect(backoff);
        backoff = Math.min(MAX_BACKOFF, Math.round(backoff * 1.5));
      }
    });
    // connectNative keeps the MV3 worker alive while connected. Reconnect also
    // runs from lifecycle events and a one-minute alarm if the worker was stopped.
    await sendActivity();
    if (port === p && !heartbeat) heartbeat = setInterval(sendActivity, 250);
  } catch (error) {
    console.error('StudyGuard native connection failed:', error);
    if (port) port = null;
    stopHeartbeat();
    publish({ connected: false, approved: false, reason: disconnected });
    scheduleConnect(backoff);
    backoff = Math.min(MAX_BACKOFF, Math.round(backoff * 1.5));
  } finally { connecting = false; }
}
async function sendActivity() {
  if (!port) { connect(); return; }
  const seq = ++request, active = port;
  try {
    let report = popupPorts > 0 ? popupReport() : null;
    if (!report) {
      const win = await chrome.windows.getLastFocused();
      const tabs = await chrome.tabs.query({ active: true, windowId: win.id });
      if (seq !== request || port !== active) return;
      // The extension popup is part of the browser. Chrome reports the popup
      // as a separate focus owner, so treat the browser as focused while it is
      // open. The popup supplies its exact tab URL to keep this unambiguous.
      report = StudyGuardLogic.report(popupPorts > 0 ? { ...win, focused: true } : win, tabs[0]);
    }
    if (seq !== request || port !== active) return;
    active.postMessage(report);
  } catch {
    // A truthful empty report is safer than leaving an old approved page alive
    // in the desktop bridge when Chrome cannot answer the tab query.
    try { if (port === active) active.postMessage({ type: 'activity', focused: false, incognito: false, url: '', windowId: -1, tabId: -1 }); } catch {}
  }
}
function requestApproval() {
  sendActivity();
  // Send the activity update first so the desktop bridge can attach the approval
  // to the popup's actual tab rather than the report from before it opened.
  setTimeout(() => { if (port) { try { port.postMessage({ type: 'approve' }); } catch {} } }, 120);
}
chrome.tabs.onActivated.addListener(sendActivity);
chrome.tabs.onUpdated.addListener((_id, change) => { if (change.url || change.status) sendActivity(); });
chrome.tabs.onRemoved.addListener(sendActivity);
chrome.windows.onFocusChanged.addListener(sendActivity);
chrome.windows.onRemoved.addListener(sendActivity);
chrome.runtime.onConnect.addListener(p => {
  if (p.name !== 'studyguard-popup') return;
  popupPorts++;
  p.onMessage.addListener(msg => {
    if (msg?.type === 'popup-tab' && Number.isInteger(msg.tab?.windowId) && Number.isInteger(msg.tab?.id)) {
      popupWindow = { windowId: msg.tab.windowId, tabId: msg.tab.id, url: String(msg.tab.url || ''), incognito: !!msg.tab.incognito };
      sendActivity();
    } else if (msg?.type === 'approve') {
      requestApproval();
    }
  });
  p.onDisconnect.addListener(() => {
    popupPorts = Math.max(0, popupPorts - 1);
    if (popupPorts === 0) popupWindow = null;
    sendActivity();
  });
  sendActivity();
});
chrome.runtime.onStartup.addListener(connect);
chrome.runtime.onInstalled.addListener(() => { chrome.alarms.create('reconnect', { periodInMinutes: 1 }); connect(); });
chrome.alarms.onAlarm.addListener(() => { connect(); sendActivity(); });
chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg.type === 'status') { connect(); sendActivity(); reply({ ...status, extensionId: chrome.runtime.id }); }
  if (msg.type === 'approve') { requestApproval(); reply({ sent: !!port }); }
});
chrome.alarms.create('reconnect', { periodInMinutes: 1 });
connect();
