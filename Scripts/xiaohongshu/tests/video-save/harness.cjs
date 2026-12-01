const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const root = require('node:path').resolve(__dirname, '../..');
const read = name => fs.readFileSync(require('node:path').join(root, name), 'utf8');
const mode = process.env.XHS_SAVE_MODE || 'quality';
const source = read(mode === 'space' ? 'outputs/xhs-space-preview.js' : 'outputs/xhs-quality-preview.js');
async function run(input, options = {}) {
  const state = {...options.state}, calls = [], logs = [], notifications = [], doneCalls = [];
  let finish; const done = new Promise(resolve => { finish = resolve; });
  const ctx = { $request: { url: options.url || 'https://rec.xiaohongshu.com/api/sns/v4/note/videofeed?',
    headers: options.requestHeaders || {}, method: options.method || 'GET' },
    $response: { body: options.headerOnly ? undefined : JSON.stringify(input), headers: options.responseHeaders || {}, statusCode: options.responseStatus ?? 200 },
    $prefs: { valueForKey: k => state[k] ?? null, setValueForKey: (v,k) => {state[k]=v;return true;} },
    $task: { fetch: async req => { calls.push(req); assert.equal(req.opts?.['auto-cookie'],false); assert.equal(req.opts?.redirection,false);
      assert(!Object.keys(req.headers||{}).some(k=>/cookie|authorization/i.test(k)));
      return options.fetch ? options.fetch(req,calls.length) : {statusCode:404,body:''}; } },
    $notify: (...args) => notifications.push(args),
    console: { log: (...args) => logs.push(args.join(' ')) },
    setTimeout: (fn,ms) => setTimeout(fn,options.fastTimeout ? 15 : ms), clearTimeout,
    $done: result => {doneCalls.push(result);finish(result);} };
  vm.createContext(ctx); vm.runInContext(options.source || source,ctx,{timeout:1500});
  const result = await done;
  return {result,body:result?.body===undefined?undefined:JSON.parse(result.body),state,calls,logs,notifications,doneCalls,ctx};
}
module.exports = {run,read,source,root,mode,headers: hs=>Object.fromEntries(hs.map(h=>[h.name.toLowerCase(),h.value]))};
