const assert=require('node:assert/strict');const {run,read,headers}=require('./harness.cjs');
const clone=x=>JSON.parse(JSON.stringify(x));
(async()=>{
 const f=JSON.parse(read('work/six-save-investigation/entry-148.private.json')),e=JSON.parse(read('work/six-save-investigation/entry-157.private.json'));
 const input=JSON.parse(f.response.content.text),played=await run(input,{url:f.request.url});
 const note=JSON.parse(read('work/six-save-investigation/note-157.private.json'));
 const options={state:played.state,headerOnly:true,url:e.request.url,requestHeaders:headers(e.request.headers),responseHeaders:headers(e.response.headers)};
 const change=fn=>{const rows=JSON.parse(played.state.redBookVideoFeed);fn(rows);return{redBookVideoFeed:JSON.stringify(rows)}};
 for(const [name,state]of [['invalid-json',{redBookVideoFeed:'broken'}],['object',{redBookVideoFeed:'{}'}],
  ['expired',change(a=>a.forEach(n=>n.capturedAt-=3600001))],['future',change(a=>a.forEach(n=>n.capturedAt+=3600001))],
  ['old-schema',change(a=>a.forEach(n=>n.schema=8))],['ambiguous',change(a=>{const n=clone(a.find(n=>n.id===note.id));n.id='000000000000000000000001';a.push(n);})]]){
  const out=await run({}, {...options,state});assert.equal(out.calls.length,0,name);assert.equal(JSON.stringify(out.result),'{}',name);
 }
 const same=await run(input,{state:played.state,url:f.request.url});
 assert.equal(JSON.parse(same.state.redBookVideoFeed).find(n=>n.id===note.id).revision,JSON.parse(played.state.redBookVideoFeed).find(n=>n.id===note.id).revision);
 const updated=clone(input),target=updated.data.find(n=>n.id===note.id);
 for(const list of Object.values(target.video_info_v2.media.stream))for(const s of list){s.master_url=s.master_url.replace('.mp4','_new.mp4');s.backup_urls=[];}
 const merged=await run(updated,{state:played.state,url:f.request.url});
 const oldMatch=merged.ctx.matchVideoSave(merged.ctx.directVideoPath(e.request.url),Number(headers(e.response.headers)['content-length']));assert(oldMatch,'same-content re-fetch retains pending old download identity');
 const revoked=clone(input);revoked.data.find(n=>n.id===note.id).video_info_v2.media.video.drm_type=1;
 const rev=await run(revoked,{state:merged.state,url:f.request.url});assert(!JSON.parse(rev.state.redBookVideoFeed).some(n=>n.id===note.id));
 const corrupt=clone(input);corrupt.data.find(n=>n.id===note.id).video_info_v2.media.stream.h265[0].backup_urls=42;
 assert((await run(corrupt,{url:f.request.url})).body);
 console.log('PASS corrupted/expired/legacy/ambiguous caches, stable revision, same-content URL refresh, DRM revocation and malformed backups.');
})().catch(e=>{console.error(e);process.exitCode=1;});
