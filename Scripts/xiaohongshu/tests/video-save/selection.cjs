const assert=require('node:assert/strict'),vm=require('node:vm');
const {read}=require('./harness.cjs');
function policy(mode){const ctx={};vm.createContext(ctx);vm.runInContext(read('src/video-save/selection.js').replace('/* @save-mode */ "quality"',`/* @save-mode */ "${mode}"`),ctx);return ctx;}
const candidate=(id,changes={})=>({id,kind:'stream',status:'verified',info:{codec:'hevc',bitDepth:8,dynamicRange:'SDR-or-unspecified',width:1920,height:1080,frameRate:30,videoBitrate:4000000,size:8000000,...changes}});
const quality=policy('quality'),space=policy('space');
const small=candidate('small',{size:4000000,videoBitrate:2000000}),large=candidate('large',{size:12000000,videoBitrate:6000000});
assert.equal(quality.decideVideoCandidates([small,large]).primary.id,'large');
assert.equal(space.decideVideoCandidates([large,small]).primary.id,'small');
// 来源不覆盖排序；两个模式都选择最高可用分辨率，不写尺寸特例。
for(const ctx of [quality,space]){
 for(const [w,h] of [[640,360],[696,1236],[720,1280],[3840,2160],[7680,4320]]){
  const original={...candidate('original',{width:w,height:h,size:20000000,videoBitrate:10000000}),kind:'source'};
  const bigger=candidate('bigger',{width:w*2,height:h*2,size:24000000,videoBitrate:3000000});
  assert.equal(ctx.decideVideoCandidates([original,bigger]).primary.id,'bigger');
 }
 for(const changes of [{frameRate:60},{bitDepth:10},{dynamicRange:'HLG'}]){
  const higher=candidate('higher',{...changes,size:18000000,videoBitrate:3000000});
  assert.equal(ctx.decideVideoCandidates([small,higher]).primary.id,'higher');
 }
 const unsupported={...candidate('bad',{width:8000,height:8000}),status:'unsupported'};
 assert.equal(ctx.decideVideoCandidates([unsupported,small]).primary.id,'small');
 assert.equal(ctx.decideVideoCandidates([{...large,status:'budget'},small]).status,'incomplete');
 assert.equal(ctx.decideVideoCandidates([]).primary,null);
 assert.equal(ctx.decideVideoCandidates([small]).alternatives.length,0);
 assert.equal(ctx.saveCapability({audioCodecs:['mp3']}).allowed,false);
 assert.equal(ctx.saveCapability({audioCodecs:[]}).allowed,true);
 assert.equal(ctx.saveCapability({audioCodecs:['aac']}).allowed,true);
 // 输入顺序及 codec 名称不改变固定选择，不使用 HEVC 换算系数。
 const candidates=[small,large,candidate('mid',{size:6000000,videoBitrate:3000000,codec:'h264'})];
 for(const rows of [candidates,[...candidates].reverse(),[candidates[1],candidates[2],candidates[0]]])
  assert.equal(ctx.decideVideoCandidates(rows).primary.id,ctx===quality?'large':'small');
 const a=candidate('a'),z=candidate('z');assert.equal(ctx.decideVideoCandidates([z,a]).primary.id,'a');
 const badInfo=candidate('broken',{width:NaN,size:0});assert.equal(ctx.decideVideoCandidates([badInfo,small]).primary.id,'small');
}
assert.equal(space.decideVideoCandidates([candidate('tiny',{frameRate:29.97,size:3000000}),small]).primary.id,'tiny');
assert.equal(quality.decideVideoCandidates([candidate('unknown',{videoBitrate:null,size:20000000}),small]).primary.id,'small');
assert.equal(space.decideVideoCandidates([candidate('unknown',{videoBitrate:null,size:2000000}),small]).primary.id,'unknown');
console.log('PASS dual fixed policies: specification preservation, bitrate vs size, deterministic ordering and incomplete states.');
