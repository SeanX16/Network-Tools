// 两个构建共用选择器。固定次序，不训练模型、不依据内部版本号，不声称已进行视觉评测。
const VIDEO_SAVE_POLICY = "9.1.0";
const VIDEO_SAVE_MODE = /* @save-mode */ "quality";
function saveCapability(info) {
  const reasons = [];
  if ((info.audioCodecs || []).some(c => c !== "aac")) reasons.push("audio-requires-conversion-or-device-validation");
  return { allowed: reasons.length === 0, reasons };
}
function videoPositive(value) { return Number.isFinite(value) && value > 0 ? value : 0; }
function videoSpecification(info) {
  // 29.97 和 30 等按整数帧率处理，避免微小时间基误差压过文件体积或码率。
  // 高位深和已识别 HDR 优先保留；不同 HDR 制式之间不再打分。
  return [info.width * info.height, Math.round(videoPositive(info.frameRate)),
    videoPositive(info.bitDepth), /^(?:HDR10-PQ|HLG|DolbyVision-8\.[14])$/.test(info.dynamicRange) ? 1 : 0];
}
function compareVideoCandidates(a, b) {
  const specA = videoSpecification(a.info), specB = videoSpecification(b.info);
  for (let i = 0; i < specA.length; i++) if (specA[i] !== specB[i]) return specB[i] - specA[i];
  if (VIDEO_SAVE_MODE === "space") {
    if (a.info.size !== b.info.size) return a.info.size - b.info.size;
  } else {
    // 码率只是简单代理指标；不虚构跨编码的换算系数。缺失码率排在已知正码率之后。
    const bitrate = videoPositive(b.info.videoBitrate) - videoPositive(a.info.videoBitrate);
    if (bitrate) return bitrate;
    if (a.info.size !== b.info.size) return b.info.size - a.info.size;
  }
  // 数值完全相同时用稳定身份作最后排序，不让探测返回顺序影响结果。
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}
function decideVideoCandidates(results) {
  const valid = results.filter(r => r.status === "verified" && r.info &&
    [r.info.width, r.info.height, r.info.size].every(x => Number.isFinite(x) && x > 0));
  const ordered = [...valid].sort(compareVideoCandidates);
  const unresolved = results.some(r => ["unverified", "budget"].includes(r.status));
  return { policy: VIDEO_SAVE_POLICY, mode: VIDEO_SAVE_MODE, primary: ordered[0] || null, alternatives: [],
    verified: valid, results, status: !valid.length ? "no-verified-candidate" : unresolved ? "incomplete" : "selected",
    reason: !valid.length ? "保留服务器下载；没有已验证候选" : VIDEO_SAVE_MODE === "space" ?
      "优先保留视频规格，同规格选较小文件；未进行画面清晰度评测" :
      "优先保留视频规格，同规格选较高视频码率；未进行画面清晰度评测" };
}
function publicVideoResult(result) {
  return { id: result.id, label: result.label, kind: result.kind, status: result.status,
    reason: result.reason || null, info: result.info || null };
}
