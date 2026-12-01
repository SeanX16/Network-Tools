const vm = require('node:vm'), assert = require('node:assert/strict');
const {read} = require('./harness.cjs');
const source = read('outputs/xhs-quality-candidates.js');
function run(value) {
  const notifications = []; let done = 0;
  vm.runInNewContext(source, {$prefs: {valueForKey: () => value},
    $notify: (...args) => notifications.push(args), $done: () => done++});
  assert.equal(done, 1);
  return notifications;
}
const candidate = label => ({label, status:'verified', kind:'stream',
  url:`https://sns-video-bd.xhscdn.com/stream/1/2/3/test_${label}.mp4`,
  info:{width:1080,height:1920,codec:'hevc',size:123456}});
const notes = verified => JSON.stringify([{schema:9,decision:{at:Date.now(),verified}}]);
for (const value of ['broken','{}','[]','[null]',notes({length:2}),
  JSON.stringify([{schema:9,decision:{at:Date.now()-3600001,verified:[candidate('a')]}}])]) {
  const rows = run(value); assert.equal(rows.length, 1); assert.equal(rows[0][3], undefined);
}
const rows = run(notes([candidate('a'),candidate('b'),null,{status:'verified'},
  {...candidate('evil'),url:'https://example.com/file.mp4'}]));
assert.equal(rows.length,2);
assert.equal(rows[0][3]['open-url'],candidate('a').url);
assert.equal(rows[1][3]['open-url'],candidate('b').url);
assert(rows.every(row=>row[2].includes('未自动保存到相册')));
assert.equal(run(notes([null]))[0][3],undefined);
console.log('PASS candidate task: both verified URLs exposed, malformed/stale records contained, no claim of Photos writes.');
