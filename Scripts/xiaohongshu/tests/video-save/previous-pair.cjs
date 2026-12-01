const assert=require('node:assert/strict'),fs=require('node:fs');
const {run,read,headers}=require('./harness.cjs');
const root='work/save-720-two-posts/',entry=i=>JSON.parse(read(root+`entry-${i}.private.json`));
(async()=>{
 for(const [feed,save,page,full,types]of [[160,180,181,183,[338,339]],[199,261,265,280,[617,618]]]){
  const f=entry(feed),e=entry(save),p=entry(page),origin=entry(full);
  const input=JSON.parse(f.response.content.text),played=await run(input,{url:f.request.url});
  const note=JSON.parse(read(root+`note-${full}.private.json`));
  const files=new Map([[origin.request.url.split('?')[0],fs.readFileSync(root+`entry-${full}.bin`)]]);
  for(const c of note.video_info_v2.media.stream.h265)if(types.includes(c.stream_type))files.set(c.master_url.split('?')[0].replace('http:','https:'),fs.readFileSync(root+`comparison/post-${full}-1080-${c.stream_type}.mp4`));
  const out=await run({}, {state:played.state,headerOnly:true,url:e.request.url,requestHeaders:headers(e.request.headers),responseHeaders:headers(e.response.headers),fetch:async q=>{
   if(q.url===p.request.url)return{statusCode:200,body:p.response.content.text};
   const b=files.get(q.url.split('?')[0].replace('http:','https:'));if(!b)return{statusCode:404,body:''};
   const m=/bytes=(\d+)-(\d+)/.exec(q.headers.Range),start=+m[1],end=Math.min(+m[2],b.length-1),part=b.subarray(start,end+1);
   return{statusCode:206,headers:{'Content-Range':`bytes ${start}-${end}/${b.length}`},bodyBytes:part.buffer.slice(part.byteOffset,part.byteOffset+part.byteLength)};
  }});
  const d=JSON.parse(out.state.redBookVideoFeed).find(n=>n.id===note.id).decision;
  if(full===183){for(const id of ['338','339'])assert(d.results.some(r=>r.label===id&&r.reason==='mp4:video-sample-type-ef51'));assert.equal(d.primary.kind,'source');}
  else{assert.equal(d.primary.kind,'source');assert(d.alternatives.some(c=>c.label==='618'));assert(!d.alternatives.some(c=>c.label==='617'));assert.equal(out.notifications.length,1);assert(out.notifications[0][3]['open-url'].includes('_618.mp4'));}
 }
 console.log('PASS prior real 720/1080 pairs: actual EF51 excluded; standard 1080 HEVC retained beside original without claiming visual winner.');
})().catch(e=>{console.error(e);process.exitCode=1;});
