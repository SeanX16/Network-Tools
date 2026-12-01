// v9.0-test.1 QX 手动任务：读取最近一次保存的已验证候选。只提供下载入口，不自动保存相册。
(function () {
  let notes;
  try { notes = JSON.parse($prefs.valueForKey("redBookVideoFeed") || "[]"); } catch (_) { notes = []; }
  const note = Array.isArray(notes) && notes.filter(n => n?.schema === 9 && Array.isArray(n.decision?.verified) && n.decision.verified.length &&
    Number.isFinite(n.decision.at) && Date.now() >= n.decision.at && Date.now() - n.decision.at < 3600000)
    .sort((a, b) => b.decision.at - a.decision.at)[0];
  if (!note) { $notify("小红书保存候选", "没有近期已验证候选", "使用重构版打开帖子并保存一次后，再运行此任务。"); return $done(); }
  const rows = note.decision.verified.filter(c => c?.status === "verified" && c.info &&
    [c.info.width, c.info.height, c.info.size].every(n => Number.isFinite(n) && n > 0) &&
    /^https?:\/\/(?:sns-video-[a-z0-9-]+\.xhscdn\.com|sns-v[0-9]+\.(?:xhscdn|rednotecdn)\.com)\/[A-Za-z0-9_./-]+(?:\?[^#]*)?$/i.test(c.url || ""));
  if (!rows.length) $notify("小红书保存候选", "候选记录不完整", "重新打开帖子并保存一次后，再运行此任务。");
  for (const [i, c] of rows.entries()) {
    const info = c.info;
    $notify(`小红书候选 ${i + 1}/${rows.length}`, `${info.width}×${info.height} ${info.codec} · ${(info.size / 1000000).toFixed(2)} MB`,
      `${c.kind === "source" ? "平台原文件入口" : "播放版本 " + c.label}。点击打开；未自动保存到相册。`, { "open-url": c.url });
  }
  $done();
})();
