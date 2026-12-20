const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const os=require('node:os');const path=require('node:path');

test('saved intervals never overlap and checkpoints only move forward',async()=>{
  const initSqlJs=require('sql.js');
  const {Store}=require('../desktop/storage.cjs');
  const SQL=await initSqlJs({locateFile:f=>require.resolve('sql.js/dist/'+f)});
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'studyguard-storage-'));
  try {
    const store=new Store(new SQL.Database(),path.join(dir,'studyguard.sqlite'));
    store.migrate();
    const id=store.start(1000);
    store.interval({session:id,start:1000,end:2000,ms:1000,key:'app:1',label:'A',kind:'app'});
    // A backwards wall-clock correction arrives behind the saved endpoint.
    store.interval({session:id,start:1500,end:2500,ms:1000,key:'app:2',label:'B',kind:'app'});
    const rows=store.rows('SELECT start,end,ms FROM intervals ORDER BY id');
    assert.deepEqual(rows.map(r=>[r.start,r.end,r.ms]),[[1000,2000,1000],[2000,3000,1000]]);
    assert.equal(store.rows('SELECT checkpoint FROM sessions WHERE id=?',[id])[0].checkpoint,3000);
    // Coalescing still applies to truly adjacent segments of the same resource.
    store.interval({session:id,start:3000,end:3600,ms:600,key:'app:2',label:'B',kind:'app'});
    const merged=store.rows('SELECT start,end,ms FROM intervals WHERE resource=? ORDER BY id',['app:2']);
    assert.deepEqual(merged.map(r=>[r.start,r.end,r.ms]),[[2000,3600,1600]]);
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});

test('analytics and recent activity split saved intervals at local midnight', async () => {
  const { Store } = require('../desktop/storage.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studyguard-report-'));
  try {
    const store = await Store.open(dir);
    const midnight = +new Date(2025, 2, 9);
    const id = store.start(midnight - 30000);
    store.interval({ session: id, start: midnight - 30000, end: midnight + 60000, ms: 90000, key: 'website:1', label: 'Example', kind: 'website' });
    store.interval({ session: id, start: midnight + 60000, end: midnight + 120000, ms: 60000, key: 'app:1', label: 'Reader', kind: 'app' });

    const report = store.report(midnight + 120000);
    assert.equal(report.today, 120000);
    assert.equal(report.yesterday, 30000);
    assert.equal(report.streak, 2);
    assert.equal(report.longestStreak, 2);
    assert.deepEqual(report.recent.map(({ label, ms }) => [label, ms]), [['Reader', 60000], ['Example', 60000]]);

    const analytics = store.analytics('2025-03-08', '2025-03-08');
    assert.deepEqual(analytics.days, [{ day: '2025-03-08', ms: 30000 }]);
    assert.deepEqual(analytics.resources.map(({ label, ms }) => [label, ms]), [['Example', 30000]]);
    assert.deepEqual(store.analytics('2025-03-09', '2025-03-10').days.map(({ ms }) => ms), [120000, 0]);
    assert.throws(() => store.analytics('2025-02-30', '2025-03-01'), /valid date/);
    assert.throws(() => store.analytics('2020-01-01', '2025-01-01'), /366 days/);
    assert.deepEqual(store.sessionDetails(id).map(({ ms }) => ms), [60000, 90000]);
    store.finish(id, midnight + 120000);
    const reopened = await Store.open(dir);
    assert.equal(reopened.report(midnight + 120000).sessions[0].ms, 150000);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
