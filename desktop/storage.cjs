const fs = require('node:fs');
const path = require('node:path');
const initSqlJs = require('sql.js');
const defaults = { goalMinutes: 120, idleSeconds: 180, passive: false, chromeMode: 'sites', edgeMode: 'sites', theme: 'dark', tray: true, startup: false, notifications: true };
class Store {
  static async open(dir) {
    const SQL = await initSqlJs({ locateFile: f => require.resolve('sql.js/dist/' + f) });
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'studyguard.sqlite');
    let db, recovery = '';
    if (fs.existsSync(file)) {
      try { db = new SQL.Database(fs.readFileSync(file)); if (db.exec('PRAGMA integrity_check')[0].values[0][0] !== 'ok') throw new Error('integrity'); }
      catch (error) { if (!fs.existsSync(file + '.bak')) throw new Error('Database cannot be opened. Preserve it and restore an exported backup. ' + error.message); db = new SQL.Database(fs.readFileSync(file + '.bak')); recovery = 'Recovered the last-good database backup.'; }
    } else db = new SQL.Database();
    const store = new Store(db, file); store.recovery = recovery; store.migrate();
    store.db.run("UPDATE sessions SET ended=checkpoint, interrupted=1 WHERE ended IS NULL"); store.persist();
    return store;
  }
  constructor(db, file) { this.db = db; this.file = file; this.dirty = true; }
  migrate() {
    const v = this.db.exec('PRAGMA user_version')[0].values[0][0];
    if (v > 1) throw new Error('This database was created by a newer StudyGuard version.');
    this.db.run(`PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS apps(id INTEGER PRIMARY KEY, name TEXT NOT NULL, path TEXT NOT NULL COLLATE NOCASE UNIQUE, package TEXT NOT NULL DEFAULT '', enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN(0,1)));
      CREATE TABLE IF NOT EXISTS websites(id INTEGER PRIMARY KEY, domain TEXT NOT NULL, path TEXT NOT NULL DEFAULT '', subdomains INTEGER NOT NULL DEFAULT 0, enabled INTEGER NOT NULL DEFAULT 1, UNIQUE(domain,path,subdomains));
      CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions(id INTEGER PRIMARY KEY, started INTEGER NOT NULL, ended INTEGER, checkpoint INTEGER NOT NULL, interrupted INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS intervals(id INTEGER PRIMARY KEY, session INTEGER NOT NULL REFERENCES sessions(id), start INTEGER NOT NULL, end INTEGER NOT NULL, ms INTEGER NOT NULL CHECK(ms>0), resource TEXT NOT NULL, label TEXT NOT NULL, kind TEXT NOT NULL, CHECK(end>=start));
      CREATE INDEX IF NOT EXISTS intervals_session ON intervals(session);
      CREATE INDEX IF NOT EXISTS intervals_start ON intervals(start);
      PRAGMA user_version=1;`);
    for (const [key, value] of Object.entries(defaults)) this.db.run('INSERT OR IGNORE INTO settings VALUES(?,?)', [key, JSON.stringify(value)]);
  }
  rows(sql, params = []) { const s = this.db.prepare(sql); try { s.bind(params); const out = []; while (s.step()) out.push(s.getAsObject()); return out; } finally { s.free(); } }
  run(sql, params = []) { this.db.run(sql, params); this.dirty = true; }
  settings() { return Object.fromEntries(this.rows('SELECT * FROM settings').map(r => [r.key, JSON.parse(r.value)])); }
  rules() { return { apps: this.rows('SELECT * FROM apps ORDER BY name'), websites: this.rows('SELECT * FROM websites ORDER BY domain,path') }; }
  start(wall) { this.run('INSERT INTO sessions(started,checkpoint) VALUES(?,?)', [wall, wall]); const id = this.rows('SELECT last_insert_rowid() AS id')[0].id; this.persist(); return id; }
  interval(i) {
    if (!Number.isInteger(i.session) || !Number.isInteger(i.start) || !Number.isInteger(i.end) || i.end <= i.start) throw new Error('Invalid study interval.');
    // A wall-clock correction can move a new segment behind the saved
    // endpoint. Shift the whole segment forward rather than double-counting
    // the overlap; if it has no duration left, save nothing.
    const max = this.rows('SELECT COALESCE(MAX(end),0) AS end FROM intervals WHERE session=?', [i.session])[0].end;
    if (max > i.start) {
      const shift = max - i.start;
      i = { ...i, start: i.start + shift, end: i.end + shift };
    }
    if (i.end <= i.start) {
      this.run('UPDATE sessions SET checkpoint=MAX(checkpoint,?) WHERE id=?', [i.start, i.session]);
      return;
    }
    const previous = this.rows('SELECT * FROM intervals WHERE session=? ORDER BY end DESC,id DESC LIMIT 1', [i.session])[0];
    // Coalesce only adjacent same-resource segments; retain every actual waiting gap.
    if (previous && previous.resource === i.key && previous.end === i.start && i.end - previous.start <= 60000) this.run('UPDATE intervals SET end=?,ms=ms+? WHERE id=?', [i.end, i.end - i.start, previous.id]);
    else this.run('INSERT INTO intervals(session,start,end,ms,resource,label,kind) VALUES(?,?,?,?,?,?,?)', [i.session, i.start, i.end, i.end - i.start, i.key, i.label, i.kind]);
    this.run('UPDATE sessions SET checkpoint=MAX(checkpoint,?) WHERE id=?', [i.end, i.session]);
  }
  finish(id, wall) { if (id) this.run('UPDATE sessions SET ended=?,checkpoint=? WHERE id=?', [wall, wall, id]); this.persist(); }
  persist() {
    if (!this.dirty) return;
    const temp = this.file + '.tmp', bytes = Buffer.from(this.db.export());
    const fd = fs.openSync(temp, 'w'); try { fs.writeFileSync(fd, bytes); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    if (fs.existsSync(this.file)) fs.copyFileSync(this.file, this.file + '.bak');
    fs.renameSync(temp, this.file); this.dirty = false;
  }
  report(now = Date.now()) {
    const intervals = this.rows('SELECT * FROM intervals ORDER BY start');
    const days = {}, resources = {};
    for (const i of intervals) {
      resources[i.resource] ||= { label: i.label, kind: i.kind, ms: 0 }; resources[i.resource].ms += i.ms;
      let at = i.start, remaining = i.ms;
      while (remaining > 0) {
        const date = new Date(at), key = localDay(date), midnight = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
        const ms = Math.min(remaining, Math.max(1, midnight - at)); days[key] = (days[key] || 0) + ms; remaining -= ms; at += ms;
      }
    }
    const daily = []; const today = new Date(now);
    for (let n = 29; n >= 0; n--) { const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - n); daily.push({ day: localDay(d), ms: days[localDay(d)] || 0 }); }
    let streak = 0, d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    if (!(days[localDay(d)] > 0)) d.setDate(d.getDate() - 1);
    while (days[localDay(d)] > 0) { streak++; d.setDate(d.getDate() - 1); }
    return { today: daily[29].ms, yesterday: daily[28].ms, week: daily.slice(-7).reduce((s,d) => s+d.ms,0), month: daily.reduce((s,d)=>s+d.ms,0), average: daily.reduce((s,d)=>s+d.ms,0)/30, streak, daily, resources: Object.values(resources).sort((a,b)=>b.ms-a.ms), sessions: this.rows('SELECT s.*,COALESCE(SUM(i.ms),0) AS ms FROM sessions s LEFT JOIN intervals i ON i.session=s.id GROUP BY s.id ORDER BY started DESC LIMIT 200') };
  }
  export() { return { version: 1, exportedAt: new Date().toISOString(), settings: this.settings(), ...this.rules(), sessions: this.rows('SELECT * FROM sessions'), intervals: this.rows('SELECT * FROM intervals') }; }
}
function localDay(d) { return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
module.exports = { Store, defaults, localDay };
