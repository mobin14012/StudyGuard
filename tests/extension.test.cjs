const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

for (const browser of ['chrome', 'edge']) {
  test(`${browser} worker starts without external scripts and sends private-safe foreground reports`, async () => {
    const folder = path.join(__dirname, '..', 'extensions', browser);
    const source = fs.readFileSync(path.join(folder, 'worker.js'), 'utf8');
    assert.doesNotMatch(source, /\bimportScripts\s*\(/);
    const manifest = JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8'));
    assert.equal(manifest.background.service_worker, 'worker.js');
    assert.equal(manifest.background.type, undefined);
    const event = () => ({ addListener() {} });
    let connectListener = null;
    let win = { id: 1, focused: true, incognito: false };
    let tab = { id: 2, windowId: 1, active: true, incognito: false, url: 'https://docs.google.com/course?private=secret#fragment' };
    const messages = [];
    const chrome = {
      runtime: { connectNative: () => ({ onMessage: event(), onDisconnect: event(), postMessage: m => messages.push(m) }), onStartup: event(), onInstalled: event(), onMessage: event(), onConnect: { addListener(fn) { connectListener = fn; } } },
      windows: { getLastFocused: async () => win, onFocusChanged: event(), onRemoved: event() },
      tabs: { query: async () => [tab], onActivated: event(), onUpdated: event(), onRemoved: event() },
      alarms: { create() {}, onAlarm: event() },
      storage: { local: { set: async () => {} } },
      action: { setBadgeText() {}, setBadgeBackgroundColor() {}, setTitle() {} }
    };
    const context = vm.createContext({ chrome, URL, console, setInterval: () => 1, clearInterval() {}, setTimeout: () => 1 });
    vm.runInContext(source, context);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(messages[0].url, 'https://docs.google.com/course');
    assert.equal(messages[0].focused, true);
    win = { ...win, focused: false };
    await vm.runInContext('sendActivity()', context);
    assert.equal(messages.at(-1).url, '');
    assert.equal(messages.at(-1).focused, false);
    win = { ...win, focused: true, incognito: true };
    await vm.runInContext('sendActivity()', context);
    assert.equal(messages.at(-1).url, '');
    assert.equal(messages.at(-1).focused, false);
    win = { ...win, incognito: false };
    tab = { ...tab, url: 'chrome://settings/' };
    await vm.runInContext('sendActivity()', context);
    assert.equal(messages.at(-1).url, '');

    // Chrome reports its own extension popup as an unfocused window. While the
    // popup is open, the worker must keep the browser focused and report the
    // popup's exact tab so approval and counting do not drop out.
    assert.equal(typeof connectListener, 'function');
    let popupMessage = null;
    let popupDisconnected = null;
    connectListener({
      name: 'studyguard-popup',
      onMessage: { addListener(fn) { popupMessage = fn; } },
      onDisconnect: { addListener(fn) { popupDisconnected = fn; } }
    });
    win = { id: 1, focused: false, incognito: false };
    tab = { id: 2, windowId: 1, active: true, incognito: false, url: 'https://example.com/lesson?private=1#fragment' };
    popupMessage({ type: 'popup-tab', tab: { id: 2, windowId: 1, url: tab.url, incognito: false } });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(messages.at(-1).focused, true);
    assert.equal(messages.at(-1).url, 'https://example.com/lesson');
    popupDisconnected();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(messages.at(-1).focused, false);
    assert.equal(messages.at(-1).url, '');
  });
}
