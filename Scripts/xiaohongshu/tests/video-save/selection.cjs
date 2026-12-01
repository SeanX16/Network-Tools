const assert=require('node:assert/strict'),vm=require('node:vm');
const {read}=require('./harness.cjs');
const ctx={};vm.createContext(ctx);vm.runInContext(read('src/video-save/selection.js'),ctx);
const candidate=(id,changes={})=>({id,kind:'stream',status:'verified',info:{codec:'hevc',bitDepth:8,dynamicRange:'SDR-or-unspecified',
 width:1920,height:1080,frameRate:30,videoBitrate:4000000,...changes}});
const ids=d=>[d.primary,...d.alternatives].filter(Boolean).map(x=>x.id).sort();
let a=candidate('first'),b=candidate('second',{videoBitrate:6000000});
assert.deepEqual(ids(ctx.decideVideoCandidates([a,b])),['second']);
// 来源标签不保护被同规格更高码率候选支配的版本。
a.kind='source';assert.deepEqual(ids(ctx.decideVideoCandidates([a,b])),['second']);
// 任何分辨率/压缩取舍均保留，不写针对某个尺寸的门槛。
for(const dims of [[640,360],[696,1236],[720,1280],[3840,2160],[7680,4320]]){
 a=candidate('source',{width:dims[0],height:dims[1],videoBitrate:10000000});a.kind='source';
 b=candidate('larger',{width:Math.round(dims[0]*1.5),height:Math.round(dims[1]*1.5),videoBitrate:5000000});
 const d=ctx.decideVideoCandidates([a,b]);assert.equal(d.status,'tradeoff');assert.deepEqual(ids(d),['larger','source']);
}
// 编码、HDR、帧率不同不偷偷换算“等效码率”。
for(const changes of [{codec:'h264'},{dynamicRange:'HLG',bitDepth:10},{frameRate:60}]){
 assert.equal(ctx.decideVideoCandidates([candidate('a'),candidate('b',changes)]).alternatives.length,1);
}
const unsupported={...candidate('ef51',{width:8000,height:8000}),status:'unsupported'};
assert.deepEqual(ids(ctx.decideVideoCandidates([unsupported,candidate('safe')])),['safe']);
assert.equal(ctx.decideVideoCandidates([{...candidate('unknown'),status:'budget'},candidate('safe')]).status,'incomplete');
assert.equal(ctx.saveCapability({audioCodecs:['mp3']}).allowed,false);
assert.equal(ctx.saveCapability({audioCodecs:[]}).allowed,true);
assert.equal(ctx.saveCapability({audioCodecs:['aac']}).allowed,true);
console.log('PASS evidence comparison, source neutrality, resolution tradeoffs, incomparable encodings/HDR/fps, unsupported/budget states.');
