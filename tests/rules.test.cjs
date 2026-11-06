const test = require('node:test'); const assert = require('node:assert/strict'); const { normalizeWebsite, matchWebsite, evaluate } = require('../desktop/rules.cjs');
test('website matching is hostname-safe and path-aware',()=>{
 const rule=normalizeWebsite({domain:'docs.google.com',path:'/course',subdomains:false});
 assert.equal(matchWebsite('https://docs.google.com/course/one', [rule]),rule); assert.equal(matchWebsite('https://evil-docs.google.com/course',[rule]),null); assert.equal(matchWebsite('https://docs.google.com.evil.test/course',[rule]),null); assert.equal(matchWebsite('https://docs.google.com/other',[rule]),null);
});
test('browser site mode fails closed and full mode is explicit',()=>{
 const base={path:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',pid:7,received:1000,idleMs:0}; const browsers=new Map([['a',{browser:'chrome',pid:7,focused:true,incognito:false,url:'https://docs.google.com/course',received:1000}]]); const settings={passive:false,idleSeconds:180,chromeMode:'sites',edgeMode:'sites'};
 assert.equal(evaluate(base,browsers,[],[{id:1,domain:'docs.google.com',path:'/course',subdomains:false,enabled:true}],settings,1100).allowed,true);
 browsers.clear(); assert.equal(evaluate(base,browsers,[],[],settings,1100).allowed,false); settings.chromeMode='all'; assert.equal(evaluate(base,browsers,[],[],settings,1100).allowed,true);
});
test('idle and stale monitor intervals do not count',()=>{ const a={path:'C:\\study.exe',pid:2,received:1000,idleMs:180001}; assert.equal(evaluate(a,new Map([{x:1}]),[{id:4,path:a.path,enabled:true,name:'Study'}],[],{passive:false,idleSeconds:180},1100).allowed,false); a.received=0; assert.equal(evaluate(a,new Map(),[{id:4,path:a.path,enabled:true,name:'Study'}],[],{passive:true,idleSeconds:180},3000).allowed,false); });
