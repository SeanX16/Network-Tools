// 请求编排：有限网络预算、同笔记取源、实际文件探测和一次交付。
function videoSession() {
  const session = { active: true, requests: 0, bytes: 0, until: Date.now() + VIDEO_SAVE.deadline };
  session.fetch = async request => {
    if (!session.active || Date.now() >= session.until) throw Error("save:deadline");
    if (session.requests >= VIDEO_SAVE.maxRequests) throw Error("save:request-budget");
    if (session.bytes >= VIDEO_SAVE.maxBytes) throw Error("save:byte-budget");
    session.requests++;
    const response = await $task.fetch({ ...request, opts: { redirection: false, "auto-cookie": false } });
    if (!session.active || Date.now() >= session.until) throw Error("save:deadline");
    session.bytes += response.bodyBytes?.byteLength || (typeof response.body === "string" ? response.body.length : 0);
    if (session.bytes > VIDEO_SAVE.maxBytes) throw Error("save:byte-budget");
    return response;
  };
  return session;
}
async function discoverVideoSource(note, session) {
  let key = note.source.key;
  if (!key) {
    let url = note.source.page, response;
    if (!videoPage(url, note.id)) throw Error("source:no-page");
    for (let hop = 0; hop <= 2; hop++) {
      response = await session.fetch({ url, headers: {
        "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
      } });
      if (![301, 302, 303, 307, 308].includes(response.statusCode)) break;
      url = videoHeaders(response.headers).location;
      if (!videoPage(url, note.id)) throw Error("source:non-note-redirect");
    }
    if (response.statusCode !== 200 || typeof response.body !== "string" || response.body.length > 2000000) throw Error("source:page-response");
    const match = response.body.match(/window\.__INITIAL_STATE__\s*=\s*([\s\S]*?)<\/script>/);
    if (!match) throw Error("source:no-state");
    const state = videoJson(match[1].trim().replace(/;$/, "").replace(/([:,])undefined(?=[,}\]])/g, "$1null"), null);
    const detail = state?.noteData?.data?.noteData || state?.note?.noteDetailMap?.[note.id]?.note;
    if ((detail?.noteId || detail?.id) !== note.id) throw Error("source:identity");
    key = detail.video?.consumer?.originVideoKey;
  }
  if (!videoKey(key)) throw Error("source:no-key");
  return { id: "source:" + key, kind: "source", label: "平台原文件入口", urls: ["https://sns-video-bd.xhscdn.com/" + key] };
}
function videoFailure(error) {
  const code = /^(?:mp4|save|source):[a-z0-9-]+$/.test(error?.message || "") ? error.message : "network-or-page";
  const format = /mp4:(video-sample-type|audio-sample-type|hevc-profile-or-depth|h264-profile|dolby-|hdr-|audio-channels|video-transform|fragmented|encrypted)/.test(code);
  return { status: code.startsWith("save:") || /limit/.test(code) ? "budget" : format ? "unsupported" : "unverified", reason: code };
}
async function inspectVideoCandidate(candidate, note, session) {
  if (candidate.kind === "stream" && !candidate.urls.some(u => /\.mp4(?:\?|$)/i.test(u))) {
    return { ...candidate, status: "unsupported", reason: "requires-demux-or-assembly" };
  }
  let failure;
  for (const url of candidate.urls) {
    try {
      const info = await probeOriginalMp4(url, session.fetch);
      if (candidate.size && candidate.size !== info.size) throw Error("source:size-changed");
      const duration = Number.isFinite(candidate.declared?.duration) ? candidate.declared.duration : note.duration;
      if (Number.isFinite(duration) && duration > 0 && Math.abs(info.duration - duration) > 1500) throw Error("source:duration-mismatch");
      const capability = saveCapability(info);
      return { ...candidate, url, info, status: capability.allowed ? "verified" : "unsupported", reason: capability.reasons.join(",") || null };
    } catch (error) {
      failure = videoFailure(error);
      if (failure.status !== "unverified") break;
    }
  }
  return { ...candidate, ...(failure || { status: "unverified", reason: "no-url" }) };
}
function cachedVideoDecision(note) {
  const d = note.decision;
  return d?.schema === 9 && d.revision === note.revision && Number.isFinite(d.at) &&
    Date.now() >= d.at && Date.now() - d.at < VIDEO_SAVE.decisionTtl &&
    d.primary?.status === "verified" && videoUrl(d.primary.url) ? d : null;
}
function persistVideoDecision(note, decision) {
  const notes = readVideoNotes(), current = notes.find(n => n.id === note.id && n.revision === note.revision);
  if (!current) return;
  const delivery = c => c ? { ...publicVideoResult(c), url: c.url, size: c.info?.size } : null;
  current.decision = { ...decision, primary: delivery(decision.primary), alternatives: decision.alternatives.map(delivery),
    verified: decision.verified.map(delivery), results: decision.results.map(publicVideoResult) };
  $.setdata(JSON.stringify(notes), VIDEO_SAVE.cacheKey);
}
function notifyVideoAlternatives(decision) {
  if (typeof $notify !== "function" || !decision.alternatives.length) return;
  const alternative = decision.alternatives[0];
  $notify("小红书：另有可保存候选", `${decision.alternatives.length} 份备选，未自动写入相册`,
    "当前候选互有优劣。点击打开一份备选，其他已验证版本可用候选查看任务读取。", { "open-url": alternative.url });
}
async function resolveVideoDecision(note) {
  const cached = cachedVideoDecision(note);
  if (cached) return cached;
  const session = videoSession(), results = [], started = Date.now(); let timer;
  const work = async () => {
    const source = discoverVideoSource(note, session).then(c => inspectVideoCandidate(c, note, session), e => ({ id: "source", kind: "source", label: "平台原文件入口", ...videoFailure(e) }));
    // 预估尺寸/码率只用于有限预算内的探测顺序，不用于排除或最终质量结论。
    const queue = [...note.candidates].sort((a, b) =>
      (b.declared.width * b.declared.height || 0) - (a.declared.width * a.declared.height || 0) ||
      (b.declared.bitrate || 0) - (a.declared.bitrate || 0));
    const worker = async () => {
      while (queue.length && session.active) {
        const result = await inspectVideoCandidate(queue.shift(), note, session);
        if (session.active) results.push(result);
      }
    };
    // 两个并发链路：一条取源，一条逐个检查播放候选，避免并行耗尽请求预算。
    await Promise.all([source.then(r => { if (session.active) results.push(r); }), worker()]);
  };
  await Promise.race([work(), new Promise(resolve => { timer = setTimeout(resolve, VIDEO_SAVE.deadline); })]);
  session.active = false; if (typeof clearTimeout === "function") clearTimeout(timer);
  const seen = new Set(results.map(r => r.id));
  for (const c of note.candidates) if (!seen.has(c.id)) results.push({ ...c, status: "budget", reason: "not-probed-before-deadline" });
  if (!results.some(r => r.kind === "source")) results.push({ id: "source", kind: "source", status: "budget", reason: "not-probed-before-deadline" });
  const decision = { ...decideVideoCandidates(results), schema: 9, at: Date.now(), revision: note.revision,
    elapsed: Date.now() - started, requests: session.requests, bytes: session.bytes };
  if (note.truncated) decision.status = "incomplete";
  // 日志不包含 URL、token 或请求头。完整候选仅存在本机 QX 缓存。
  console.log("[视频保存 v9] " + JSON.stringify({ status: decision.status, reason: decision.reason,
    primary: decision.primary ? publicVideoResult(decision.primary) : null,
    candidates: results.map(publicVideoResult) }));
  persistVideoDecision(note, decision); notifyVideoAlternatives(decision);
  return decision;
}
function isVideoSaveRequest() {
  const req = videoHeaders($request.headers), res = videoHeaders($response.headers);
  return $request.method === "GET" && $response.statusCode === 200 &&
    /^discover\/[0-9]{1,3}(?:\.[0-9]{1,3}){1,2} \(iPhone; iOS [0-9]+(?:\.[0-9]+){0,2}; Scale\/[0-9]+(?:\.[0-9]+)?\)$/.test(req["user-agent"] || "") &&
    !("range" in req) && !("if-range" in req) && req.referer === "https://app.xhs.cn/" &&
    /^(?:video\/mp4|application\/octet-stream)(?:;|$)/i.test(res["content-type"] || "");
}
async function deliverVideoSave() {
  if (!isVideoSaveRequest()) return {};
  const hit = matchVideoSave(directVideoPath($request.url), Number(videoHeaders($response.headers)["content-length"]));
  if (!hit) return {};
  const decision = await resolveVideoDecision(hit.note), target = decision.primary?.url;
  if (!target || directVideoPath(target) === directVideoPath($request.url)) return {};
  const headers = {}, drop = new Set(["location", "cache-control", "pragma", "expires", "etag", "last-modified"]);
  for (const [k, v] of Object.entries($response.headers || {})) if (!drop.has(k.toLowerCase())) headers[k] = v;
  return { status: "HTTP/1.1 307 Temporary Redirect", headers: { ...headers, Location: target,
    "Cache-Control": "no-store, private, max-age=0", Pragma: "no-cache" } };
}
function dispatchVideoSave() {
  if (directVideoPath($request.url)) {
    deliverVideoSave().then(result => $done(result), () => $done({}));
  } else if ($response.body && /\/v10\/note\/video\/save(?:\?|$)/.test($request.url) && typeof $task !== "undefined") {
    const obj = videoJson($response.body, null);
    const notes = readVideoNotes().filter(n => n.id === obj?.data?.note_id);
    if (!obj?.data || notes.length !== 1 || (obj.success === false) || (obj.code !== undefined && obj.code !== 0)) return rewriteResponse($response.body);
    resolveVideoDecision(notes[0]).then(d => rewriteResponse($response.body, d.primary?.url), () => rewriteResponse($response.body));
  } else rewriteResponse($response.body);
}
