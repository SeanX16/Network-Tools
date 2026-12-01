const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const {run,read,headers}=require('./harness.cjs');
const parser={};vm.createContext(parser);vm.runInContext(read('src/video-save/media.js'),parser);
async function inspect(file){const b=fs.readFileSync(file);return parser.probeOriginalMp4('https://sns-video-bd.xhscdn.com/test',async q=>{
 const m=/bytes=(\d+)-(\d+)/.exec(q.headers.Range),start=+m[1],end=Math.min(+m[2],b.length-1),part=b.subarray(start,end+1);
 return{statusCode:206,headers:{'Content-Range':`bytes ${start}-${end}/${b.length}`},bodyBytes:part.buffer.slice(part.byteOffset,part.byteOffset+part.byteLength)};
});}
(async()=>{
 let fixtures=0;
 for(const folder of ['parser-fixtures','hdr-fixtures'])for(const sample of JSON.parse(read(`work/${folder}/validation.json`))){
  const info=await inspect(`work/${folder}/${sample.file}`);assert(info.width>0&&info.height>0);assert(info.audioCodecs.every(c=>c==='aac'));fixtures++;
 }
 for(const name of ['post-183-1080-338.mp4','post-183-1080-339.mp4'])await assert.rejects(inspect('work/save-720-two-posts/comparison/'+name),/video-sample-type-ef51/);
 const mp3=await inspect('work/save-pipeline-lab/fourth-original-hevc-mp3.mp4');assert.equal(mp3.width,696);assert.deepEqual([...mp3.audioCodecs],['mp3']);
 const edited=await inspect('work/save-rejection-audit/edited.mp4');assert.equal(edited.duration,2000);assert.equal(edited.videoBitrate,null);
 const mirrored=await inspect('work/save-rejection-audit/mirrored.mp4');assert.equal(mirrored.mirrored,true);assert.equal(mirrored.width,1080);
 const long=await inspect('work/save-rejection-audit/hour-plus.mp4');assert(long.duration>3600000);
 const c=vm.createContext({});vm.runInContext(read('src/video-save/selection.js'),c);assert.equal(c.saveCapability(mp3).allowed,false);
 const large=await inspect('work/quality-validation/above-4k.mp4');assert.equal(large.width,5120);assert.equal(large.height,2880);assert.equal(c.saveCapability(large).allowed,true);
 const old=read('work/xhs-merged-v8.3-before-refactor.js');
 // 真实评论/实况/预加载响应及图片响应，比较完整输出与对应持久化数据。
 let newState={},oldState={};
 for(const i of [780,788,891]){
  const p=`work/morning-three-paths/entry-${i}.private.json`;
  const e=JSON.parse(read(p)),body=JSON.parse(e.response.content.text);
  const a=await run(body,{state:newState,url:e.request.url}),b=await run(body,{state:oldState,source:old,url:e.request.url});
  assert.deepEqual(a.body,b.body);assert.deepEqual(a.state,b.state);newState=a.state;oldState=b.state;
 }
 for(const i of [858,859]){
  const body=JSON.parse(read(`work/morning-three-paths/preload-${i}.private.json`));
  const opts={url:'https://edith.xiaohongshu.com/api/sns/v1/note/detailfeed/preload',method:'POST'};
  const a=await run(body,{...opts,state:newState}),b=await run(body,{...opts,state:oldState,source:old});
  assert.deepEqual(a.body,b.body);assert.deepEqual(a.state,b.state);
 }
 const e=JSON.parse(read('work/six-save-investigation/entry-157.private.json'));
 const f=JSON.parse(read('work/six-save-investigation/entry-148.private.json'));
 const played=await run(JSON.parse(f.response.content.text),{url:f.request.url});
 const releases=[];const timed=await run({}, {state:played.state,headerOnly:true,url:e.request.url,requestHeaders:headers(e.request.headers),responseHeaders:headers(e.response.headers),fastTimeout:true,fetch:()=>new Promise(resolve=>releases.push(resolve))});
 assert.equal(JSON.stringify(timed.result),'{}');assert.equal(timed.doneCalls.length,1);const stateAfter=JSON.stringify(timed.state),calls=timed.calls.length;
 for(const release of releases)release({statusCode:404,body:''});await new Promise(r=>setTimeout(r,30));
 assert.equal(timed.doneCalls.length,1);assert.equal(timed.calls.length,calls);assert.equal(JSON.stringify(timed.state),stateAfter);assert.equal(timed.notifications.length,0);
 console.log(`PASS ${fixtures} container/HDR fixtures, actual EF51/MP3, above-4K, long/mirrored/edited media, unrelated responses, timeout and late-result containment.`);
})().catch(e=>{console.error(e);process.exitCode=1;});
