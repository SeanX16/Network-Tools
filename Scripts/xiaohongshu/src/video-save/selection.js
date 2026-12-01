// 比较层不接触 HTTP、缓存和 App 当前选择；没有“原文件至少比 App 大”的条件。
// 元数据只能支持有限比较。存在分辨率/压缩/帧率取舍时保留多个候选，不宣称视觉胜负。
function saveCapability(info) {
  const reasons = [];
  if ((info.audioCodecs || []).some(c => c !== "aac")) reasons.push("audio-requires-conversion-or-device-validation");
  return { allowed: reasons.length === 0, reasons };
}
function qualityComparable(a, b) {
  return a.codec === b.codec && a.bitDepth === b.bitDepth && a.dynamicRange === b.dynamicRange &&
    [a.videoBitrate, b.videoBitrate, a.frameRate, b.frameRate].every(x => Number.isFinite(x) && x > 0) &&
    Math.abs(a.width / a.height - b.width / b.height) < 0.01;
}
function metadataDominates(a, b) {
  if (!qualityComparable(a, b)) return false;
  // 不换算 H.264/HEVC 的码率，不把 HDR 当作 SDR 的优先级，也不跨不同帧率比较。
  if (Math.abs(a.frameRate - b.frameRate) > 0.01) return false;
  const areaA = a.width * a.height, areaB = b.width * b.height;
  return areaA >= areaB && a.videoBitrate >= b.videoBitrate &&
    (areaA > areaB || a.videoBitrate > b.videoBitrate);
}
function decideVideoCandidates(results) {
  const valid = results.filter(r => r.status === "verified");
  const frontier = valid.filter(b => !valid.some(a => a !== b && metadataDominates(a.info, b.info)));
  // 这里只决定一次 HTTP 响应先交付哪份，不把顺序当作“已经证明最清晰”。
  // 原文件也可能被其他候选支配；只有仍处于互有优劣集合中才采用保真来源作默认交付。
  const ordered = [...frontier].sort((a, b) => (b.kind === "source") - (a.kind === "source") ||
    b.info.width * b.info.height - a.info.width * a.info.height || a.id.localeCompare(b.id));
  const unresolved = results.some(r => ["unverified", "budget"].includes(r.status));
  return { primary: ordered[0] || null, alternatives: ordered.slice(1),
    verified: valid, results,
    status: !valid.length ? "no-verified-candidate" : unresolved ? "incomplete" : frontier.length > 1 ? "tradeoff" : "metadata-leading",
    reason: !valid.length ? "保留服务器下载；没有已验证候选" : frontier.length > 1 ?
      "候选互有优劣，先交付一份并保留其他版本；未判定视觉胜负" :
      "按已验证元数据优先交付；不等于完成画面清晰度评测" };
}
function publicVideoResult(result) {
  return { id: result.id, label: result.label, kind: result.kind, status: result.status,
    reason: result.reason || null, info: result.info || null };
}
