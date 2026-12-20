const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, dialog, Notification, powerMonitor, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const readline = require('node:readline');
const { spawn, execFileSync, execFile } = require('node:child_process');
const { Store, defaults, localDay } = require('./storage.cjs');
const { Engine } = require('./engine.cjs');
const { evaluate, normalizeWebsite, matchWebsite, browserFor } = require('./rules.cjs');
const { Bridge } = require('./bridge.cjs');
const testing = process.argv.includes('--integration-test');
if (testing) app.setPath('userData', process.env.STUDYGUARD_TEST_DIR || path.join(process.env.TEMP, 'studyguard-desktop-test-' + process.pid));
let win, mini, tray, monitor, bridge, store, engine, settings, rules, activity, tick, checkpoint, publishing, quitting = false, fatal = '', monitorError = '', monitorRestart = null, report, reportDirty = true;
const browsers = new Map(), windows = new Set(), connections = { chrome: false, edge: false };
let ids, native, extensions, lastNotice = 0, notifiedGoal = '';
let reportDay = '';
let trayMenuKey = '';
function notify(title, body) { if (!settings.notifications || testing || Date.now() - lastNotice < 15000) return; lastNotice = Date.now(); if (Notification.isSupported()) new Notification({ title, body }).show(); }
function refresh(block = false) {
  if (!engine) return { approved: false, reason: 'Starting desktop' };
  const now = performance.now();
  const decision = evaluate(activity, browsers, rules.apps, rules.websites, settings, now);
  if (fatal) { decision.allowed = false; decision.reason = fatal; }
  const idle = settings.passive ? Infinity : Math.max(0, settings.idleSeconds * 1000 - (activity?.idleMs || 0) - (now - (activity?.received || now)));
  const previous = engine.state(); engine.update(decision, idle, block);
  if (engine.session && previous !== engine.state() && !decision.allowed && !engine.paused) notify('Study time is waiting', decision.reason);
  return { approved: decision.allowed, reason: decision.allowed ? 'Approved resource active' : decision.reason };
}
function snapshot() {
  const now = performance.now();
  for (const b of ['chrome','edge']) {
    const connected = [...browsers.values()].some(r => r.browser === b && now-r.received < 2500);
    if (connections[b] && !connected && engine.session) notify('Browser disconnected', `${b === 'chrome' ? 'Chrome' : 'Edge'} site-specific tracking is paused.`);
    connections[b] = connected;
  }
  const todayKey = localDay(new Date());
  if (reportDirty || reportDay !== todayKey) { report = store.report(); reportDirty = false; reportDay = todayKey; }
  if (report.today >= settings.goalMinutes * 60000 && notifiedGoal !== todayKey) { notifiedGoal = todayKey; notify('Daily study goal achieved', 'Your approved study time has reached today’s goal.'); }
  return { state: engine.state(), total: engine.total, session: engine.session, paused: engine.paused, reason: fatal || (engine.decision.allowed ? 'Approved resource active' : engine.decision.reason), resource: engine.decision.allowed ? engine.decision.label : '', activity: activity ? { path: activity.path, package: activity.package, pid: activity.pid } : null, monitorConnected: !!activity && now-activity.received<1000, monitorError, recovery: store.recovery, connections, settings, ...rules, report, ids, extensions, dataDirectory: path.dirname(store.file) };
}
function publish() {
  if (!store || !engine) return;
  const data = snapshot();
  for (const window of windows) if (!window.isDestroyed()) window.webContents.send('studyguard:snapshot', data);
  if (tray) updateTray(data);
}
function updateTray(data) {
  const minutes = Math.floor(data.report.today / 60000);
  const stats = minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes} min`;
  const active = !!data.session;
  const key = `${data.state}:${stats}:${active}:${data.paused}`;
  if (key === trayMenuKey) return;
  trayMenuKey = key;
  tray.setToolTip(`StudyGuard · ${data.state} · Today: ${stats}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open StudyGuard', click: open },
    { label: `Today: ${stats} approved`, enabled: false },
    { type: 'separator' },
    { label: 'Start / Resume session', enabled: !active || data.paused, click: () => control('start') },
    { label: 'Pause session', enabled: active && !data.paused, click: () => control('pause') },
    { label: 'Finish session', enabled: active, click: () => control('finish') },
    { type: 'separator' },
    { label: 'Settings', click: openSettings },
    { label: 'Exit', click: () => app.quit() },
  ]));
}
function makeWindow(isMini = false, initialPage = '') {
  const window = new BrowserWindow({ width: isMini ? 220 : 1180, height: isMini ? 108 : 810, minWidth: isMini ? 200 : 840, minHeight: isMini ? 92 : 640, title: isMini ? 'StudyGuard Timer' : 'StudyGuard', backgroundColor: '#0B0F17', autoHideMenuBar: true, alwaysOnTop: isMini, resizable: true, webPreferences: { preload: path.join(__dirname,'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, devTools: !app.isPackaged } });
  windows.add(window);
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.loadFile(path.join(__dirname,'..','dist','index.html'), { hash: isMini ? 'mini' : initialPage });
  window.on('closed', () => { windows.delete(window); if (isMini) mini = null; else win = null; });
  if (!isMini) window.on('close', event => { if (!quitting && settings.tray) { event.preventDefault(); window.hide(); } else if (!quitting) app.quit(); });
  window.webContents.on('did-finish-load', publish); return window;
}
function open() { if (!win) win = makeWindow(); win.show(); win.focus(); }
function openSettings() {
  if (!win) { win = makeWindow(false, 'settings'); return; }
  open();
  win.webContents.send('studyguard:open-settings');
}
function control(action) {
  refresh();
  if (action === 'start') { if (engine.session) engine.resume(); else { engine.start(store.start(Date.now())); reportDirty = true; } notify('Study session started', 'Only approved foreground resources count.'); }
  if (action === 'pause') { engine.pause(); notify('Study session paused', 'Resume when you are ready.'); }
  if (action === 'resume') engine.resume();
  if (action === 'finish') { store.finish(engine.finish(), Date.now()); reportDirty = true; }
  refresh(); store.persist(); publish();
}
function scheduleMonitorRestart() {
  if (quitting || monitorRestart) return;
  monitorRestart = setTimeout(() => { monitorRestart = null; if (!quitting) startupMonitor(); }, 2000);
}
function startupMonitor() {
  if (quitting) return;
  if (monitorRestart) { clearTimeout(monitorRestart); monitorRestart = null; }
  const proc = spawn(native, ['--monitor', String(process.pid)], { windowsHide: true, stdio: ['ignore','pipe','pipe'] });
  monitor = proc;
  const lines = readline.createInterface({ input: proc.stdout });
  lines.on('line', line => {
    if (monitor !== proc) return;
    try {
      const msg = JSON.parse(line);
      if (msg.type !== 'activity') { activity = null; monitorError = msg.error || 'Native monitor error'; refresh(true); return; }
      if (typeof msg.path !== 'string' || typeof msg.idleMs !== 'number') { activity = null; monitorError = 'Native monitor sent an invalid sample'; refresh(true); return; }
      // Lock/suspend events invalidate the uncommitted fragment conservatively.
      refresh(!!msg.locked || !!msg.suspended);
      activity = { ...msg, received: performance.now() };
      monitorError = '';
      refresh();
    } catch(error) { activity = null; monitorError = error.message; refresh(true); }
  });
  proc.stderr.on('data', data => { if (monitor === proc) monitorError = data.toString().slice(0,500); });
  proc.on('error', error => {
    if (monitor !== proc) return;
    activity = null; monitorError = error.message; refresh(true); scheduleMonitorRestart();
  });
  proc.on('exit', () => {
    if (monitor !== proc) return;
    monitor = null; activity = null;
    monitorError ||= 'Monitor stopped. Restarting…';
    refresh(true);
    scheduleMonitorRestart();
  });
}
function approveReport(r) {
  if (!r.focused || r.incognito || !activity || r.pid !== activity.pid || performance.now() - activity.received > 1000) return { approved: false, reason: 'Focus the browser page before approving it.' };
  if (r.pdf) return { approved: true, reason: 'PDF documents count automatically.' };
  try { const url = new URL(r.url); addWebsite({ domain: url.hostname }); return { approved: true, reason: 'Hostname approved.' }; }
  catch(error) { return { approved: false, reason: error.message }; }
}
function addWebsite(payload) {
  const rule = normalizeWebsite(payload);
  if (payload.id) store.run('UPDATE websites SET domain=?,path=?,subdomains=?,enabled=? WHERE id=?', [rule.domain,rule.path,+rule.subdomains,+rule.enabled,payload.id]);
  else store.run('INSERT OR IGNORE INTO websites(domain,path,subdomains,enabled) VALUES(?,?,?,?)',[rule.domain,rule.path,+rule.subdomains,+rule.enabled]);
  rules = store.rules(); store.persist(); refresh(); publish();
}
async function addApp(payload) {
  let exe = payload?.path;
  if (!exe) { const selected = await dialog.showOpenDialog(win, { title: 'Approve an executable', properties:['openFile'], filters:[{name:'Windows applications',extensions:['exe']}] }); if (selected.canceled) return; exe = selected.filePaths[0]; }
  if (typeof exe !== 'string' || !path.win32.isAbsolute(exe) || !exe.toLowerCase().endsWith('.exe') || !fs.existsSync(exe)) throw new Error('Select an existing Windows executable.');
  if (browserFor(exe)) throw new Error('Set browser approval under Browser tracking. Browser executables cannot bypass website rules.');
  let packageName = '', name = path.win32.basename(exe,'.exe');
  if (payload?.pid) {
    const identity = JSON.parse(execFileSync(native,['--identity',String(payload.pid)],{windowsHide:true,encoding:'utf8'}));
    if (identity.path.toLowerCase() !== exe.toLowerCase()) throw new Error('The selected process changed. Refresh the app list.');
    packageName = identity.package || '';
  }
  store.run('INSERT INTO apps(name,path,package,enabled) VALUES(?,?,?,1) ON CONFLICT(path) DO UPDATE SET enabled=1,package=excluded.package',[name,exe,packageName]); rules=store.rules(); store.persist(); refresh(); publish();
}
async function command(action,payload) {
  if (['start','pause','resume','finish'].includes(action)) { control(action); return snapshot(); }
  if (action==='snapshot') return snapshot();
  if (action==='analytics') return store.analytics(payload?.from, payload?.to);
  if (action==='sessionDetails') {
    if (!Number.isSafeInteger(payload?.id) || payload.id < 1) throw new Error('Invalid session.');
    return store.sessionDetails(payload.id);
  }
  if (action==='appIcon') {
    const rule = rules.apps.find(item => item.id === payload?.id && item.path === payload?.path);
    if (!rule) return null;
    try { return (await app.getFileIcon(rule.path, { size: 'small' })).toDataURL(); }
    catch { return null; }
  }
  if (action==='apps') return await new Promise((resolve,reject)=>execFile(native,['--apps'],{windowsHide:true,maxBuffer:4*1024*1024,timeout:20000},(err,stdout)=>{if(err)reject(err);else try{resolve(JSON.parse(stdout).apps);}catch(e){reject(e);}}));
  if (action==='addApp') await addApp(payload);
  else if (action==='website') { refresh(); addWebsite(payload); }
  else if (action==='remove' || action==='toggle') {
    if (!['apps','websites'].includes(payload?.table) || !Number.isInteger(payload.id)) throw new Error('Invalid resource.');
    refresh(); store.run(action==='remove' ? `DELETE FROM ${payload.table} WHERE id=?` : `UPDATE ${payload.table} SET enabled=1-enabled WHERE id=?`,[payload.id]); rules=store.rules(); store.persist(); refresh();
  } else if (action==='settings') {
    const value={...settings,...payload};
    if(!Number.isInteger(value.goalMinutes)||value.goalMinutes<1||value.goalMinutes>1440||!Number.isInteger(value.idleSeconds)||value.idleSeconds<10||value.idleSeconds>7200||!['dark','light','system'].includes(value.theme)||!['sites','all'].includes(value.chromeMode)||!['sites','all'].includes(value.edgeMode)||['passive','tray','startup','notifications'].some(k=>typeof value[k]!=='boolean')) throw new Error('Check settings: goal 1–1440 minutes, idle 10–7200 seconds.');
    refresh(); for(const key of Object.keys(defaults)) store.run('UPDATE settings SET value=? WHERE key=?',[JSON.stringify(value[key]),key]); settings=store.settings(); store.persist();
    if (!testing) app.setLoginItemSettings({openAtLogin:settings.startup,path:app.getPath('exe'),args:['--hidden']}); refresh();
  } else if(action==='browserSetup') {
    const next={chrome:String(payload?.chrome||'').trim(),edge:String(payload?.edge||'').trim()};
    if(Object.values(next).some(id=>!/^[a-p]{32}$/.test(id))) throw new Error('Both extension IDs must contain exactly 32 letters a–p.');
    ids=next; fs.writeFileSync(path.join(path.dirname(store.file),'extension-ids.json'),JSON.stringify(ids));
    if (bridge) { bridge.ids=ids; bridge.register(); for(const s of bridge.sockets)s.destroy(); browsers.clear(); }
  } else if(action==='extensionFolder') {
    if(!['chrome','edge'].includes(payload)) throw new Error('Unknown browser.'); const error=await shell.openPath(path.join(extensions,payload)); if(error)throw new Error(error);
  } else if(action==='mini') { if(mini) {mini.close();mini=null;} else mini=makeWindow(true); }
  else if(action==='dashboard') open();
  else if(action==='export') {
    if(!['csv','json'].includes(payload)) throw new Error('Choose CSV or JSON.');
    const result=await dialog.showSaveDialog(win,{defaultPath:`studyguard-${localDay(new Date())}.${payload}`,filters:[{name:payload.toUpperCase(),extensions:[payload]}]});
    if(!result.canceled){store.persist();const data=store.export();const quote=v=>'"'+String(v).replaceAll('"','""')+'"';
      const out=payload==='json'?JSON.stringify(data,null,2):'session,start_utc,end_utc,duration_ms,kind,resource\r\n'+data.intervals.map(i=>[i.session,new Date(i.start).toISOString(),new Date(i.end).toISOString(),i.ms,i.kind,i.label].map(quote).join(',')).join('\r\n');fs.writeFileSync(result.filePath,out);return {saved:result.filePath};}
  } else if(action==='deleteHistory') {
    const result=await dialog.showMessageBox(win,{type:'warning',buttons:['Cancel','Delete study history'],defaultId:0,cancelId:0,message:'Delete all study sessions and recorded time?',detail:'Your approved resources and settings will be kept. Export a backup first if needed.'});
    if(result.response===1){control('finish');store.run('DELETE FROM intervals');store.run('DELETE FROM sessions');store.persist();engine.total=0;reportDirty=true;}
  } else if(!['addApp','website'].includes(action)) throw new Error('Unknown command.');
  reportDirty=true; publish(); return snapshot();
}
if(!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance',open);
  app.whenReady().then(async()=>{
    native=path.join(app.isPackaged?process.resourcesPath:path.join(__dirname,'..'),'native',...(app.isPackaged?[]:['bin']),'StudyGuardNative.exe');
    extensions=path.join(app.isPackaged?process.resourcesPath:path.join(__dirname,'..'),'extensions');
    const dir=testing?app.getPath('userData'):path.join(process.env.LOCALAPPDATA,'StudyGuard');
    store=await Store.open(dir);settings=store.settings();rules=store.rules();
    const idFile=path.join(dir,'extension-ids.json');ids=JSON.parse(fs.readFileSync(fs.existsSync(idFile)?idFile:path.join(extensions,'ids.json'),'utf8'));
    engine=new Engine({now:()=>performance.now(),wall:()=>Date.now(),saveInterval:i=>{try{store.interval(i);reportDirty=true;}catch(e){fatal='Storage error: '+e.message;throw e;}}});
    if(!testing) bridge=new Bridge({dir,native,ids,reports:browsers,changed:()=>refresh(),approve:approveReport});
    startupMonitor();
    const svg='<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" rx="8" fill="#a6d9df"/><path d="M23 10H12v6h10v7H9" fill="none" stroke="#152332" stroke-width="3"/></svg>';
    // Electron Windows tray uses a bitmap; construct a local RGBA icon directly.
    const bitmap=Buffer.alloc(32*32*4);for(let y=0;y<32;y++)for(let x=0;x<32;x++){const at=(y*32+x)*4;const stroke=(x>=9&&x<=23&&((y>=9&&y<=12)||(y>=15&&y<=18)||(y>=22&&y<=25)))||(x>=8&&x<=11&&y>=10&&y<=17)||(x>=21&&x<=24&&y>=16&&y<=24);bitmap[at]=stroke?21:166;bitmap[at+1]=stroke?35:217;bitmap[at+2]=stroke?50:223;bitmap[at+3]=255;}
    tray=new Tray(nativeImage.createFromBitmap(bitmap,{width:32,height:32}));
    updateTray(snapshot());
    tray.on('double-click',open);
    win=makeWindow();if(process.argv.includes('--hidden'))win.hide();
    ipcMain.handle('studyguard:command',async(event,action,payload)=>{if(![...windows].some(w=>w.webContents===event.sender)||event.senderFrame!==event.sender.mainFrame)throw new Error('Untrusted IPC sender');try{return await command(action,payload);}catch(e){throw new Error(e.message);}});
    tick=setInterval(()=>{try{refresh();}catch(e){fatal='Tracking stopped: '+e.message;engine.update({allowed:false,reason:fatal},0,true);}},100);
    checkpoint=setInterval(()=>{try{store.persist();}catch(e){fatal='Cannot save study time: '+e.message;engine.update({allowed:false,reason:fatal},0,true);}},1000);
    publishing=setInterval(publish,1000);
    powerMonitor.on('lock-screen',()=>{if(activity)activity.locked=true;refresh(true);});powerMonitor.on('suspend',()=>{if(activity)activity.suspended=true;refresh(true);store.persist();});
    powerMonitor.on('resume',()=>{activity=null;refresh(true);});powerMonitor.on('unlock-screen',()=>{activity=null;refresh(true);});
    process.on('uncaughtException',e=>{fatal='Tracking stopped: '+e.message;console.error(e);if(engine)engine.update({allowed:false,reason:fatal},0,true);publish();});
  }).catch(e=>{dialog.showErrorBox('StudyGuard could not start',e.stack||e.message);app.quit();});
}
app.on('window-all-closed',()=>{});
app.on('before-quit',()=>{quitting=true;clearTimeout(monitorRestart);clearInterval(tick);clearInterval(checkpoint);clearInterval(publishing);if(engine&&store)try{store.finish(engine.finish(),Date.now());}catch(e){console.error(e);}bridge?.close();monitor?.kill();monitor=null;tray?.destroy();});
