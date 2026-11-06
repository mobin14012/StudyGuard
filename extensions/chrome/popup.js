let popupPort = null;
try { popupPort = chrome.runtime.connect({ name: 'studyguard-popup' }); } catch {}

async function activeTab() {
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    return Array.isArray(tabs) ? tabs.find(tab => tab && Number.isInteger(tab.windowId)) || null : null;
  } catch { return null; }
}

function sendPopupTab(tab) {
  if (!popupPort || !tab || !Number.isInteger(tab.id) || !Number.isInteger(tab.windowId)) return;
  try {
    popupPort.postMessage({
      type: 'popup-tab',
      tab: { id: tab.id, windowId: tab.windowId, url: String(tab.url || ''), incognito: !!tab.incognito }
    });
  } catch {}
}

async function refresh() {
  let status = {};
  try {
    const stored = await chrome.storage.local.get('status');
    status = stored?.status || {};
  } catch {
    status = { connected: false, reason: 'Reload this extension, then start StudyGuard.' };
  }

  const tab = await activeTab();
  // Chrome reports the extension popup as a separate focus owner. Tell the
  // worker which tab the popup belongs to so counting continues while it is open.
  sendPopupTab(tab);

  const connection = document.querySelector('#connection');
  connection.textContent = status.connected ? '● Desktop connected' : '○ Desktop disconnected';
  connection.title = status.reason || '';
  document.querySelector('#state').textContent = status.reason || (status.approved ? 'This website is approved.' : 'This website is not approved.');
  document.querySelector('#id').value = chrome.runtime.id;

  let domain = '';
  try { const url = new URL(tab?.url || ''); if (['http:', 'https:'].includes(url.protocol)) domain = url.hostname; } catch {}
  document.querySelector('#site').textContent = domain || 'Unsupported page';
  document.querySelector('#approve').disabled = !popupPort || !status.connected || !domain || !!tab?.incognito;
}

document.querySelector('#approve').addEventListener('click', async () => {
  const state = document.querySelector('#state');
  if (!popupPort) { state.textContent = 'Reload this extension, then try again.'; return; }
  document.querySelector('#approve').disabled = true;
  state.textContent = 'Approval requested…';
  sendPopupTab(await activeTab());
  try { popupPort.postMessage({ type: 'approve' }); }
  catch { state.textContent = 'Reload this extension, then try again.'; return; }
  setTimeout(refresh, 600);
});

chrome.storage.onChanged.addListener(refresh);
refresh();
