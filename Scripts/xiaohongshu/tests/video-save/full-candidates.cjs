// 已取得的真实候选元数据全部离线回放；不访问平台，不上传抓包。
const assert=require('node:assert/strict'),fs=require('node:fs');
const {run,read,headers}=require('./harness.cjs');
const records=JSON.parse(read('work/quality-validation/network.private.json'));
const response=q=>{
 const key=q.url+'|'+(q.headers.Range||'')+'|'+(q.headers['User-Agent']||'');
 const hit=records.find(r=>r.key===key&&[200,206,301,302,307,308].includes(r.response.statusCode));
 assert(hit,'all replay requests must have recorded evidence');
 const r={...hit.response};if(r.base64){const b=Buffer.from(r.base64,'base64');r.bodyBytes=b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);}return r;
};
(async()=>{
 const sources={quality:read('outputs/xhs-quality-preview.js'),space:read('outputs/xhs-space-preview.js')};
 const proof=[];let different=0;
 for(const [feed,save]of [[148,157],[164,172],[178,186],[192,201],[207,218],[225,235]]){
  const f=JSON.parse(read(`work/six-save-investigation/entry-${feed}.private.json`));
  const e=JSON.parse(read(`work/six-save-investigation/entry-${save}.private.json`));
  const id=JSON.parse(read(`work/six-save-investigation/note-${save}.private.json`)).id;
  const played=await run(JSON.parse(f.response.content.text),{source:sources.quality,url:f.request.url});
  assert.equal(played.notifications.length,0);assert.equal(played.calls.length,0);
  let state=played.state;const choices={};
  for(const mode of ['quality','space','quality']){
   const options={state,source:sources[mode],url:e.request.url,headerOnly:true,requestHeaders:headers(e.request.headers),responseHeaders:headers(e.response.headers),fetch:response};
   const out=await run({},options);state=out.state;
   const decision=JSON.parse(state.redBookVideoFeed).find(n=>n.id===id).decision;
   assert.equal(decision.mode,mode);assert.equal(decision.policy,'9.1.0');assert.equal(decision.status,'selected');
   assert(out.calls.length>0,'switching mode recomputes selection');assert.equal(out.notifications.length,0);assert.equal(out.doneCalls.length,1);
   assert(decision.results.every(r=>['verified','unsupported'].includes(r.status)));
   const p=decision.primary;assert(p);
   if(out.ctx.directVideoPath(p.url)!==out.ctx.directVideoPath(e.request.url)) assert.equal(out.result.headers.Location,p.url);
   const again=await run({}, {...options,state});assert.equal(again.calls.length,0);assert.equal(again.notifications.length,0);
   if(choices[mode])assert.equal(p.id,choices[mode].id);
   choices[mode]=p;
  }
  const spec=i=>[i.width*i.height,Math.round(i.frameRate||0),i.bitDepth,/^(?:HDR10-PQ|HLG|DolbyVision-8\.[14])$/.test(i.dynamicRange)];
  assert.deepEqual(spec(choices.quality.info),spec(choices.space.info));
  assert(choices.space.info.size<=choices.quality.info.size);
  if(choices.space.id!==choices.quality.id)different++;
  proof.push({save,quality:{label:choices.quality.label,info:choices.quality.info},space:{label:choices.space.label,info:choices.space.info},modeSwitchVerified:true,notifications:0});
 }
 assert(different>0,'two subscriptions must change actual selected resources, not just labels');
 fs.writeFileSync('work/quality-validation/dual-policy-v9.1.0.json',JSON.stringify(proof,null,2));
 console.log(`PASS all candidates for six real saves: ${different} different choices, equal leading specs, smaller/equal space files, quality→space→quality switches and no notifications.`);
})().catch(e=>{console.error(e);process.exitCode=1;});
