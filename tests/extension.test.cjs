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
    assert.ok(manifest.permissions.includes('webRequest'));
    const event = () => ({ addListener() {} });
    let connectListener = null;
    let headersListener = null;
    let win = { id: 1, focused: true, incognito: false };
    let tab = { id: 2, windowId: 1, active: true, incognito: false, url: 'https://docs.google.com/course?private=secret#fragment' };
    const messages = [];
    const chrome = {
      runtime: { connectNative: () => ({ onMessage: event(), onDisconnect: event(), postMessage: m => messages.push(m) }), onStartup: event(), onInstalled: event(), onMessage: event(), onConnect: { addListener(fn) { connectListener = fn; } } },
      windows: { getLastFocused: async () => win, onFocusChanged: event(), onRemoved: event() },
      tabs: { query: async () => [tab], onActivated: event(), onUpdated: event(), onRemoved: event() },
      alarms: { create() {}, onAlarm: event() },
      storage: { local: { set: async () => {} }, session: { get: async () => ({}), set: async () => {} } },
      webRequest: { onHeadersReceived: { addListener(fn) { headersListener = fn; } } },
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

    // PDFs need no hostname approval. The main-frame Content-Type is the
    // authority for HTTP(S) PDFs, so a page merely named ".pdf" cannot pass.
    assert.equal(typeof headersListener, 'function');
    win = { id: 1, focused: true, incognito: false };
    tab = { id: 2, windowId: 1, active: true, incognito: false, url: 'https://files.example.com/course/document' };
    headersListener({ tabId: 2, type: 'main_frame', url: tab.url, responseHeaders: [{ name: 'Content-Type', value: 'application/pdf; charset=binary' }] });
    await vm.runInContext('sendActivity()', context);
    assert.equal(messages.at(-1).pdf, true);
    assert.equal(messages.at(-1).url, 'https://files.example.com/course/document');

    tab = { ...tab, url: 'https://files.example.com/fake.pdf' };
    headersListener({ tabId: 2, type: 'main_frame', url: tab.url, responseHeaders: [{ name: 'content-type', value: 'text/html' }] });
    await vm.runInContext('sendActivity()', context);
    assert.equal(messages.at(-1).pdf, false);

    // Local files and the built-in Chromium PDF viewer do not emit headers.
    tab = { ...tab, url: 'file:///C:/Users/Student/notes.pdf' };
    await vm.runInContext('sendActivity()', context);
    assert.equal(messages.at(-1).pdf, true);
    assert.equal(messages.at(-1).url, '');

    tab = { ...tab, url: 'chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/index.html?file=notes.pdf' };
    await vm.runInContext('sendActivity()', context);
    assert.equal(messages.at(-1).pdf, true);

    // Navigating away must not reuse the old PDF marker.
    tab = { ...tab, url: 'https://files.example.com/after-reading' };
    await vm.runInContext('sendActivity()', context);
    assert.equal(messages.at(-1).pdf, false);

    tab = { ...tab, url: 'file:///C:/Users/Student/notes.pdf' };
    win = { ...win, incognito: true };
    await vm.runInContext('sendActivity()', context);
    assert.equal(messages.at(-1).pdf, false);
    assert.equal(messages.at(-1).url, '');
  });
}
