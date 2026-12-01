// 候选和缓存只描述资源，不在这里判断画质或挑编码编号。
const VIDEO_SAVE = { schema: 9, cacheKey: "redBookVideoFeed", ttl: 3600000,
  decisionTtl: 300000, maxNotes: 20, maxStreams: 64, maxUrls: 8,
  deadline: 6500, maxRequests: 24, maxBytes: 3145728 };

function videoJson(text, fallback) { try { return JSON.parse(text); } catch (_) { return fallback; } }
function videoHeaders(headers) {
  return Object.fromEntries(Object.entries(headers || {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
}
function videoUrl(value) {
  return typeof value === "string" && /^https?:\/\/(?:sns-video-[a-z0-9-]+\.xhscdn\.com|sns-v[0-9]+\.(?:xhscdn|rednotecdn)\.com)\/[A-Za-z0-9_./-]+(?:\?[^#]*)?$/i.test(value);
}
function videoPath(url) { return videoUrl(url) ? url.replace(/^https?:\/\/[^/]+/i, "").split("?")[0] : null; }
function directVideoPath(url) {
  const path = videoPath(url);
  return path && /^\/stream\/\d+\/\d+\/\d+\/[A-Za-z0-9_-]+\.mp4$/.test(path) ? path : null;
}
function videoKey(key) { return typeof key === "string" && /^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]{16,}$/.test(key); }
function videoPage(url, id) {
  const m = typeof url === "string" && url.match(/^https:\/\/www\.(?:xiaohongshu|rednote)\.com\/(?:discovery\/item|explore)\/([a-f0-9]{24})(?:\?[^#]*)?$/i);
  return !!m && m[1] === id;
}
function snapshotVideoNote(note) {
  if (!/^[a-f0-9]{24}$/i.test(note?.id || "")) return null;
  const media = note.video_info_v2?.media;
  if (media?.video?.drm_type !== 0) return { id: note.id, revoked: true };
  const byPath = new Map(); let count = 0, truncated = false;
  for (const streams of Object.values(media.stream || {})) {
    if (!Array.isArray(streams)) continue;
    for (const stream of streams) {
      if (++count > VIDEO_SAVE.maxStreams) { truncated = true; break; }
      if (!stream || !Number.isSafeInteger(stream.size) || stream.size <= 0) continue;
      const urls = [...new Set([stream.master_url, ...(Array.isArray(stream.backup_urls) ? stream.backup_urls : [])].filter(videoUrl))].slice(0, VIDEO_SAVE.maxUrls);
      if (!urls.length) continue;
      const candidate = { id: videoPath(urls[0]), kind: "stream", urls, size: stream.size,
        declared: { width: stream.width, height: stream.height, duration: stream.duration,
          codec: stream.video_codec, bitrate: stream.video_bitrate, fps: stream.fps },
        // 编号只作为日志标签；没有编号白名单。
        label: String(stream.stream_type ?? "unknown") };
      for (const url of urls) {
        const path = videoPath(url), old = byPath.get(path);
        if (!byPath.has(path)) byPath.set(path, candidate);
        else if (!old || old.size !== candidate.size || JSON.stringify(old.declared) !== JSON.stringify(candidate.declared)) byPath.set(path, null);
      }
    }
  }
  const unique = [...new Set([...byPath.values()].filter(Boolean))];
  for (const c of unique) {
    c.urls = c.urls.filter(u => byPath.get(videoPath(u)) === c);
    if (c.urls.length) c.id = videoPath(c.urls[0]);
  }
  const consumer = note.video_info_v2?.consumer || {};
  const key = consumer.origin_video_key || consumer.originVideoKey;
  const candidates = unique.filter(c => c.urls.length);
  const revision = JSON.stringify([media.video.md5 || null, Number(media.video.duration) * 1000,
    candidates.map(c => [c.id, c.size, c.declared]).sort((a, b) => a[0].localeCompare(b[0]))]);
  return { schema: VIDEO_SAVE.schema, id: note.id, contentIdentity: media.video.md5 || null, capturedAt: Date.now(), revision, candidates, truncated,
    source: { key: videoKey(key) ? key : null, page: videoPage(note.share_info?.link, note.id) ? note.share_info.link : null },
    duration: Number(media.video.duration) * 1000 };
}
function videoNoteFresh(note) {
  return note?.schema === VIDEO_SAVE.schema && /^[a-f0-9]{24}$/i.test(note.id || "") &&
    Number.isFinite(note.capturedAt) && Date.now() >= note.capturedAt && Date.now() - note.capturedAt <= VIDEO_SAVE.ttl &&
    Array.isArray(note.candidates) && note.candidates.length <= VIDEO_SAVE.maxStreams;
}
function readVideoNotes() {
  const notes = videoJson($.getdata(VIDEO_SAVE.cacheKey), []);
  return Array.isArray(notes) ? notes.slice(0, 100).filter(videoNoteFresh) : [];
}
function storeVideoNotes(incoming) {
  const notes = new Map(readVideoNotes().map(n => [n.id, n]));
  for (const note of incoming.filter(Boolean)) {
    const previous = notes.get(note.id); notes.delete(note.id);
    if (note.revoked || !videoNoteFresh(note)) continue;
    // 同一内容的重新预取可能换一组 CDN 流，旧下载仍在进行；保留其身份，避免把它误当未知请求。
    if (previous?.contentIdentity && previous.contentIdentity === note.contentIdentity) {
      const merged = new Map(note.candidates.map(c => [c.id, c]));
      for (const c of previous.candidates) if (!merged.has(c.id)) merged.set(c.id, c);
      if (merged.size > VIDEO_SAVE.maxStreams) note.truncated = true;
      note.candidates = [...merged.values()].slice(0, VIDEO_SAVE.maxStreams);
      note.revision = JSON.stringify([note.contentIdentity, note.duration,
        note.candidates.map(c => [c.id, c.size, c.declared]).sort((a, b) => a[0].localeCompare(b[0]))]);
    }
    if (previous?.revision === note.revision && previous.decision) note.decision = previous.decision;
    notes.set(note.id, note);
  }
  $.setdata(JSON.stringify([...notes.values()].sort((a, b) => b.capturedAt - a.capturedAt).slice(0, VIDEO_SAVE.maxNotes)), VIDEO_SAVE.cacheKey);
}
function matchVideoSave(path, size) {
  if (!path) return null;
  const hits = [];
  for (const note of readVideoNotes()) for (const candidate of note.candidates) {
    if (candidate.urls.some(url => directVideoPath(url) === path)) hits.push({ note, candidate });
  }
  if (hits.length !== 1 || (size !== undefined && hits[0].candidate.size !== size)) return null;
  return hits[0];
}
