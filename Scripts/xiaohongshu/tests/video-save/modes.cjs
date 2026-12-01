const assert=require('node:assert/strict');
const {run,read}=require('./harness.cjs');
(async()=>{
 for(const mode of ['quality','space']){
  const source=read(`outputs/xhs-${mode}-preview.js`);
  const result=await run({}, {source,url:'https://example.com/unrelated'});
  const cached={schema:9,policy:'9.1.0',mode,revision:'same',at:Date.now(),primary:{status:'verified',url:'https://sns-video-bd.xhscdn.com/test.mp4'}};
  const check=d=>result.ctx.cachedVideoDecision({revision:'same',decision:d});
  assert(check(cached));
  assert.equal(check({...cached,mode:mode==='quality'?'space':'quality'}),null);
  assert.equal(check({...cached,policy:undefined}),null);
  assert.equal(check({...cached,policy:'9.0-test.1'}),null);
  assert.equal(check({...cached,revision:'changed'}),null);
  assert.equal(check({...cached,at:Date.now()-300001}),null);
  assert.equal(result.notifications.length,0);assert(!source.includes('notifyVideoAlternatives'));
 }
 const names=['Quality','Space'],scriptModes=['quality','space'];
 for(let i=0;i<names.length;i++){
  const config=read(`outputs/Xiaohongshu-${names[i]}.conf`);
  const urls=config.split(/\r?\n/).filter(l=>l.startsWith('^')&&l.includes(' url script-')).map(l=>l.split(' ').at(-1));
  assert(urls.length>0);assert(urls.every(u=>u.endsWith(`/xhs-save-${scriptModes[i]}-v9.1.0.js`)));
  assert(config.includes(`main/Scripts/Xiaohongshu-${names[i]}.conf`));assert(!config.includes('@SCRIPT_FILE@'));
  for(const line of config.split(/\r?\n/).filter(l=>l.startsWith('^'))) new RegExp(line.split(' url ')[0]);
 }
 const rules=s=>s.split(/\r?\n/).filter(l=>l&&!l.startsWith('#')).map(l=>l.replace(/xhs-save-(?:quality|space)-v9\.1\.0\.js/g,'SCRIPT'));
 assert.deepEqual(rules(read('outputs/Xiaohongshu-Quality.conf')),rules(read('outputs/Xiaohongshu-Space.conf')));
 console.log('PASS separate subscriptions, same match scopes, mode/version cache isolation and notification removal.');
})().catch(e=>{console.error(e);process.exitCode=1;});
