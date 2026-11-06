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
