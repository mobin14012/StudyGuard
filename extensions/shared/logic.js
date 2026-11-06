(function(root) {
  function report(win, tab, pdf = false) {
    const focused = !!win?.focused && !win.incognito && !!tab?.active && !tab.incognito && tab.windowId === win.id;
    const active = focused && !tab?.incognito;
    let url = '';
    try { const parsed = new URL(tab?.url || ''); if (['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password) url = parsed.origin + parsed.pathname; } catch {}
    return { type: 'activity', focused, incognito: !!(win?.incognito || tab?.incognito), windowId: win?.id ?? -1, tabId: tab?.id ?? -1, url: active ? url : '', pdf: active && !!pdf };
  }
  root.StudyGuardLogic = { report };
  if (typeof module !== 'undefined') module.exports = { report };
})(globalThis);
