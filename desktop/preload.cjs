const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('studyguard', {
  call: (action, payload) => ipcRenderer.invoke('studyguard:command', action, payload),
  subscribe: callback => { const listener = (_event, data) => callback(data); ipcRenderer.on('studyguard:snapshot', listener); return () => ipcRenderer.removeListener('studyguard:snapshot', listener); },
  onOpenSettings: callback => {
    const listener = () => callback();
    ipcRenderer.on('studyguard:open-settings', listener);
    return () => ipcRenderer.removeListener('studyguard:open-settings', listener);
  }
});
