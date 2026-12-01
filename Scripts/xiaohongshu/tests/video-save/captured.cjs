const assert=require('node:assert/strict'),fs=require('node:fs');
const {run,read,source,headers,mode}=require('./harness.cjs');
const base='work/six-save-investigation/';
const entry=i=>JSON.parse(read(base+`entry-${i}.private.json`));
const network=JSON.parse(read('work/save-pipeline-lab/origin-network-mobile.private.json'));
function response(record){const r={...record.response};if(r.base64){const b=Buffer.from(r.base64,'base64');r.bodyBytes=b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);}return r;}
const capturedFetch=async req=>{
 const rec=network.find(r=>r.key===req.url+'|'+(req.headers.Range||''));if(rec)return response(rec);
 // 只回放捕获的六个实际下载体；尚未获取的其他候选明确标记未验证。
 for(const i of [157,172,186,201,218,235]){
  const e=entry(i);if(e.request.url.split('?')[0]!==req.url.split('?')[0])continue;
  const b=fs.readFileSync(base+`entry-${i}.bin`),m=/bytes=(\d+)-(\d+)/.exec(req.headers.Range);
  const start=+m[1],end=Math.min(+m[2],b.length-1),part=b.subarray(start,end+1);
  return{statusCode:206,headers:{'Content-Range':`bytes ${start}-${end}/${b.length}`},bodyBytes:part.buffer.slice(part.byteOffset,part.byteOffset+part.byteLength)};
 }
 return{statusCode:404,body:''};
};
(async()=>{
 let state={};const proofs=[];
 for(const [feed,save]of [[148,157],[164,172],[178,186],[192,201],[207,218],[225,235]]){
  const f=entry(feed),e=entry(save),input=JSON.parse(f.response.content.text);
  const played=await run(input,{state,url:f.request.url});state=played.state;
  const before=await run(input,{source:read('work/xhs-merged-v8.3-before-refactor.js'),url:f.request.url});
  assert.deepEqual(played.body,before.body,'all playback/ad/download-button response behavior preserved');
  assert.equal(played.calls.length,0);
  const opts={state,headerOnly:true,url:e.request.url,requestHeaders:headers(e.request.headers),responseHeaders:headers(e.response.headers),fetch:capturedFetch};
  const saved=await run({},opts);assert.equal(saved.doneCalls.length,1);
  assert.equal(played.notifications.length,0);assert.equal(saved.notifications.length,0);
  const notes=JSON.parse(saved.state.redBookVideoFeed),id=JSON.parse(read(base+`note-${save}.private.json`)).id;
  const decision=notes.find(n=>n.id===id).decision;assert(decision);
  assert.equal(decision.mode,mode);assert.equal(decision.policy,'9.1.0');
  if(save===186)assert(decision.results.some(r=>r.label==='337'&&r.status==='unsupported'));
  if(save===201)assert(decision.results.some(r=>r.kind==='source'&&r.reason==='audio-requires-conversion-or-device-validation'));
  if(save!==201)assert(decision.results.some(r=>r.kind==='source'&&r.status==='verified'));
  const second=await run({}, {...opts,state:saved.state});assert.equal(second.calls.length,0,'cached decision avoids repeated probes');
  const saveApi='https://edith.xiaohongshu.com/api/sns/v10/note/video/save';
  const apiBody={code:0,success:true,data:{note_id:id,download_url:'https://example.com/server.mp4',disable:true,msg:'disabled'}};
  const api=await run(apiBody,{state:saved.state,url:saveApi,fetch:capturedFetch});
  assert.equal(api.body.data.download_url,decision.primary?.url||apiBody.data.download_url);
  assert.equal(api.body.data.disable,undefined);assert.equal(api.calls.length,0);assert.equal(api.doneCalls.length,1);
  for(const error of [{...apiBody,code:-1},{...apiBody,success:false}]){
   const out=await run(error,{state:saved.state,url:saveApi,fetch:capturedFetch});
   assert.equal(out.body.data.download_url,apiBody.data.download_url);assert.equal(out.calls.length,0);
  }
  if(save===157){
   const freshApi=await run(apiBody,{state:played.state,url:saveApi,fetch:capturedFetch});
   assert.equal(freshApi.body.data.download_url,decision.primary.url);assert(freshApi.calls.length>0);assert.equal(freshApi.doneCalls.length,1);
  }
  if(decision.primary&&/^\/stream\//.test(decision.primary.id)){
   const followed=await run({}, {...opts,state:saved.state,url:decision.primary.url,responseHeaders:{...opts.responseHeaders,'content-length':String(decision.primary.size)}});
   assert.equal(followed.result.status,undefined);assert.equal(followed.calls.length,0);
  }
  for(const [name,extra]of [['player',{requestHeaders:{...opts.requestHeaders,'user-agent':'IOS-RedDownload-player-0'}}],
   ['preload',{requestHeaders:{...opts.requestHeaders,'user-agent':'IOS-RedDownload-preload-0'}}],['range',{requestHeaders:{...opts.requestHeaders,range:'bytes=0-100'}}],
   ['size',{responseHeaders:{...opts.responseHeaders,'content-length':'1'}}],['empty',{state:{}}],['partial',{responseStatus:206}]]){
   const out=await run({}, {...opts,...extra});assert.equal(JSON.stringify(out.result),'{}',name);assert.equal(out.calls.length,0,name);
  }
  proofs.push({save,status:decision.status,primary:decision.primary?.label,alternatives:decision.alternatives.map(x=>x.label),results:decision.results.map(x=>({label:x.label,status:x.status,reason:x.reason}))});
 }
 fs.mkdirSync('work/quality-validation',{recursive:true});fs.writeFileSync(`work/quality-validation/captured-${mode}-v9.1.0.json`,JSON.stringify(proofs,null,2));
 console.log(`PASS ${mode}: six captured feeds/downloads, no notifications, native media unchanged, v10 API, errors, guards and redirect termination.`);
})().catch(e=>{console.error(e);process.exitCode=1;});
