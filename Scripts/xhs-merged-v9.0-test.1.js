// 小红书整合版：fmz200 原版功能 + SeanX16 高清保存修复。
// 原版：https://github.com/fmz200/wool_scripts/blob/main/Scripts/xiaohongshu/xiaohongshu.js
// 基线 blob：8b3e6927bc6ad6a8efb52e685284c683e09578d0
// 修复：https://github.com/SeanX16/Network-Tools/blob/main/Scripts/xhs-hd-save.js
// 修复基线 blob：2d264b506e2aa6ef513c976df46ed5bb21e8d8a0
// v9.0-test.1（2026-12-01）：收集候选、验证格式、比较证据；存在取舍时保留备选。

/**
 * @author fmz200
 * @function 小红书去广告、净化、解除下载限制、画质增强等
 * @date 2026-06-05 16:00:00
 */

const $ = new Env('小红书');

function rewriteResponse(inputBody, selectedVideoUrl) {
const url = $request.url;
let rsp_body = inputBody;
if (!rsp_body) {
  return $done({});
}
let obj = JSON.parse(rsp_body);

if (url.includes("/search/banner_list")) {
  obj.data = {};
} 

if (url.includes("/search/hot_list")) {
  // 热搜列表
  obj.data.items = [];
}

if (url.includes("/search/hint")) {
  // 搜索栏填充词
  obj.data.hint_words = [];
}

if (url.includes("/search/trending?")) {
  // 搜索栏
  obj.data.queries = [];
  obj.data.hint_word = {};
}

if (url.includes("/search/notes?")) {
  // 搜索结果
  if (obj.data.items?.length > 0) {
    obj.data.items = obj.data.items.filter((i) => i.model_type === "note");
  }
}

if (url.includes("/system_service/config?")) {
  // 整体配置
  const item = ["app_theme", "loading_img", "splash", "store"];
  if (obj.data) {
    for (let i of item) {
      delete obj.data[i];
    }
  }
}

if (url.includes("/system_service/splash_config")) {
  // 开屏广告
  if (obj?.data?.ads_groups?.length > 0) {
    for (let i of obj.data.ads_groups) {
      i.start_time = 3818332800; // Unix 时间戳 2090-12-31 00:00:00
      i.end_time = 3818419199; // Unix 时间戳 2090-12-31 23:59:59
      if (i?.ads?.length > 0) {
        for (let ii of i.ads) {
          ii.start_time = 3818332800; // Unix 时间戳 2090-12-31 00:00:00
          ii.end_time = 3818419199; // Unix 时间戳 2090-12-31 23:59:59
        }
      }
    }
  }
}

if (url.includes("/note/imagefeed?") || url.includes("/note/feed?")) {
  console.log('打印原body：' + JSON.stringify(obj));
  // 信息流 图片
  if (obj?.data?.length > 0) {
    if (obj.data[0]?.note_list?.length > 0) {
      for (let item of obj.data[0].note_list) {
        if (item?.media_save_config) {
          // 水印开关
          item.media_save_config.disable_save = false;
          item.media_save_config.disable_watermark = true;
          item.media_save_config.disable_weibo_cover = true;
        }
        if (item?.share_info?.function_entries?.length > 0) {
          // 下载限制
          const addItem = {type: "video_download"};
          let func = item.share_info.function_entries[0];
          if (func?.type !== "video_download") {
            // 向数组开头添加对象
            item.share_info.function_entries.unshift(addItem);
          }
        }
        // 新版下载限制
        if (Array.isArray(item.function_switch)) {
          item.function_switch.forEach(item => {
            if (item?.type === 'image_download') {
              item.enable = true;
            }
          });
        }
        // 复制权限
        const options = item.note_text_press_options;
        if (Array.isArray(options)) {
          const hasCopy = options.some(item => item.key === 'copy');
          if (!hasCopy) {
            options.push({
              key: 'copy',
              extra: ''
            });
          }
        }

        // 处理帖子引用的标签
        if (item.hash_tag) {
          item.hash_tag = item.hash_tag.filter(tag => tag.type !== "interact_vote");
        }
        // 逐条笔记、逐张图片处理，避免只增强第一条笔记。
        if (Array.isArray(item.images_list)) {
          item.images_list = imageEnhance(JSON.stringify(item.images_list));
        }
      }

      const images_list = obj.data[0].note_list[0].images_list;
      // 缓存实际返回给 App 的图片信息；实况视频数据仍保留原值。
      $.setdata(JSON.stringify(images_list), "fmz200.xiaohongshu.feed.rsp");
      console.log('已存储无水印信息♻️');
    }
  }
} 

if (url.includes("/note/live_photo/save")) {
  console.log('原body：' + rsp_body);
  const rsp = $.getdata("fmz200.xiaohongshu.feed.rsp");
  console.log("读取缓存key[fmz200.xiaohongshu.feed.rsp]的值：" + rsp);
  // console.log("读取缓存val：" + rsp);
  if (rsp == null || rsp.length === 0) {
    console.log('缓存无内容，返回原body');
    $done({body: rsp_body});
  }
  const cache_body = JSON.parse(rsp);
  let new_data = [];
  for (const images of cache_body) {
    if (images.live_photo_file_id) {
      const item = {
        file_id: images.live_photo_file_id,
        video_id: images.live_photo.media.video_id,
        url: images.live_photo.media.stream.h265[0].master_url
      };
      new_data.push(item);
    }
  }
  if (obj.data.datas) {
    replaceUrlContent(obj.data.datas, new_data);
  } else {
    obj = {"code": 0, "success": true, "msg": "fmz200创建响应体成功", "data": {"datas": new_data}};
  }
  console.log('新body：' + JSON.stringify(obj));
} 

if (url.includes("/note/widgets")) {
  const item = ["cooperate_binds", "generic", "note_next_step", "widget_list"];
  if (obj?.data) {
    for (let i of item) {
      delete obj.data[i];
    }
  }
} 

if (url.includes("/v3/note/videofeed?")) {
  // 信息流 视频
  if (obj?.data?.length > 0) {
    for (let item of obj.data) {
      if (item?.media_save_config) {
        // 水印
        item.media_save_config.disable_save = false;
        item.media_save_config.disable_watermark = true;
        item.media_save_config.disable_weibo_cover = true;
      }
      if (item?.share_info?.function_entries?.length > 0) {
        // 下载限制
        const addItem = {type: "video_download"};
        let func = item.share_info.function_entries[0];
        if (func?.type !== "video_download") {
          // 向数组开头添加对象
          item.share_info.function_entries.unshift(addItem);
        }
      }
    }
  }
}

// 信息流 视频
if (url.includes("/v4/note/videofeed")) {
  let videoData = [];
  if (obj.data?.length > 0) {
    for (let item of obj.data) {
      // 强制开启权限
      if (item?.media_save_config) {
        item.media_save_config.disable_save = false;
        item.media_save_config.disable_watermark = true;
        item.media_save_config.disable_weibo_cover = true;
      }

      // 处理 function_switch (修复按钮置灰)
      if (item?.function_switch?.length > 0) {
        for (let switchItem of item.function_switch) {
          if (switchItem.type === "video_download") {
            switchItem.enable = true;
            if (switchItem.reason) delete switchItem.reason;
          }
        }
      }

      // 添加下载按钮（如果未存在）
      if (item?.share_info?.function_entries?.length > 0) {
        const hasDownload = item.share_info.function_entries.some(entry => entry.type === "video_download");
        if (!hasDownload) {
          console.log(`添加下载按钮: ${item.id}`);
          item.share_info.function_entries.push({type: "video_download"});
        }
      }

      // 播放候选原样返回；保存层只收集身份与候选事实。
      videoData.push(snapshotVideoNote(item));
    }
    // 写入本地持久化缓存
    storeVideoNotes(videoData);
    console.log(`已缓存普通视频 ${videoData.length} 条`);
  }
}

// 视频保存请求
if (url.includes("/v10/note/video/save")) {
  if (selectedVideoUrl && obj.data) obj.data.download_url = selectedVideoUrl;
  // 解除下载限制
  if (obj.data?.disable) {
    delete obj.data.disable;
    delete obj.data.msg;
    obj.data.status = 2;
  }
}

if (url.includes("/user/followings/followfeed")) {
  // 关注页信息流 可能感兴趣的人
  if (obj?.data?.items?.length > 0) {
    // 白名单
    obj.data.items = obj.data.items.filter((i) => i?.recommend_reason === "friend_post");
  }
} 

if (url.includes("/v4/followfeed")) {
  // 关注列表
  if (obj?.data?.items?.length > 0) {
    // recommend_user 可能感兴趣的人
    obj.data.items = obj.data.items.filter((i) => !["recommend_user"].includes(i.recommend_reason));
  }
}  

if (url.includes("/recommend/user/follow_recommend")) {
  // 用户详情页 你可能感兴趣的人
  if (obj?.data?.title === "你可能感兴趣的人" && obj?.data?.rec_users?.length > 0) {
    obj.data = {};
  }
} 

if (url.includes("/v6/homefeed")) {
  if (obj?.data?.length > 0) {
    // 信息流广告
    let newItems = [];
    for (let item of obj.data) {
      if (item?.model_type === "live_v2") {
        // 信息流-直播
      } else if (item?.hasOwnProperty("ads_info")) {
        // 信息流-赞助
      } else if (item?.hasOwnProperty("card_icon")) {
        // 信息流-带货
      } else if (item?.note_attributes?.includes("goods")) {
        // 信息流-商品
      } else {
        if (item?.related_ques) {
          delete item.related_ques;
        }
        newItems.push(item);
      }
    }
    obj.data = newItems;
  }
}

rewritePreloadedImages(obj, url);
rewriteCommentMedia(obj, url);

$done({body: JSON.stringify(obj)});
}

// 预加载先于图文详情进入 APP；同步静态图地址，避免旧预览随后仍被用于保存。
function rewritePreloadedImages(obj, url) {
  if (!/\/api\/sns\/v1\/note\/detailfeed\/preload(?:\?|$)/.test(url)) return;
  const map = obj?.data?.preload_map;
  if (!map || typeof map !== "object" || Array.isArray(map)) return;
  let changed = 0;
  for (const note of Object.values(map)) {
    // 只处理已观察到的图文笔记结构；视频笔记、未知类型和媒体数据原样保留。
    if (!note || note.type !== "normal" || note.model_type !== "note" || !Array.isArray(note.images_list)) continue;
    note.images_list = note.images_list.map(image => {
      if (!image || typeof image !== "object" || Array.isArray(image) || image.live_photo || image.live_photo_file_id ||
          typeof image.fileid !== "string" || !/^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]{16,}$/.test(image.fileid)) return image;
      const previous = JSON.stringify(image);
      const updated = imageEnhance(JSON.stringify([image]))[0];
      if (JSON.stringify(updated) !== previous) changed++;
      return updated;
    });
  }
  console.log(`[小红书原图预加载 v8.3] 已处理 ${changed} 张静态图片`);
}

// 评论保存独立入口：只缓存候选，列表中的播放地址和媒体参数保持原样。
function rewriteCommentMedia(obj, url) {
  const query = key => {
    const match = new RegExp("[?&]" + key + "=([^&]*)").exec(url);
    try { return match ? decodeURIComponent(match[1]) : ""; } catch (_) { return ""; }
  };
  const readCache = key => {
    try {
      const value = JSON.parse($.getdata(key));
      return value && typeof value === "object" && !Array.isArray(value) ? value : null;
    } catch (_) { return null; }
  };
  const validUrl = value => typeof value === "string" && /^https?:\/\/(?:sns-video-[a-z0-9-]+\.xhscdn\.com|sns-v[0-9]+\.(?:xhscdn|rednotecdn)\.com)\//i.test(value);
  const liveKey = "fmz200.xiaohongshu.comments.rsp", videoKey = "fmz200.xiaohongshu.comments.videos.rsp";
  if (/\/api\/sns\/(?:v5\/note\/comment\/list|v3\/note\/comment\/sub_comments)(?:\?|$)/.test(url)) {
    replaceRedIdWithFmz200(obj.data);
    const comments = Array.isArray(obj.data?.comments) ? obj.data.comments : [];
    const noteId = query("note_id") || comments.find(c => c && typeof c.note_id === "string")?.note_id;
    const livePhotos = [], videos = [];
    const collect = (items, target, note, comment) => {
      if (!Array.isArray(items)) return;
      for (const item of items) {
        // 64-bit video_id 只接受无损字符串；不将已失真的 JS number 转回来。
        if (!item || typeof item.video_id !== "string" || !/^\d+$/.test(item.video_id)) continue;
        try {
          const info = typeof item.video_info === "string" ? JSON.parse(item.video_info) : item.video_info;
          const best = selectBestStream(info?.stream?.h265, info?.stream?.h264);
          if (!validUrl(best?.master_url)) continue;
          const entry = { videId: item.video_id, videoUrl: best.master_url };
          if (target === videos) Object.assign(entry, { commentId: comment.id, noteId: note,
            width: best.width, height: best.height, bitrate: best.video_bitrate, hdr: best.hdr_type === 1 });
          target.push(entry);
        } catch (_) { /* 单个候选损坏时跳过，仍返回其余评论。 */ }
      }
    };
    for (const comment of comments) {
      if (!comment || typeof comment !== "object") continue;
      for (const item of [comment, ...(Array.isArray(comment.sub_comments) ? comment.sub_comments : [])]) {
        if (!item || typeof item !== "object") continue;
        fixCommentType(item);
        collect(item.pictures, livePhotos, noteId, item);
        collect(item.videos, videos, noteId, item);
      }
    }
    for (const [key, field, incoming] of [[liveKey, "livePhotos", livePhotos], [videoKey, "videos", videos]]) {
      if (!noteId || !incoming.length) continue;
      const cached = readCache(key);
      const previous = cached?.noteId === noteId && Array.isArray(cached[field]) ? cached[field] : [];
      const merged = new Map();
      for (const item of [...previous, ...incoming]) {
        if (typeof item?.videId === "string" && validUrl(item.videoUrl)) merged.set(item.videId, item);
      }
      $.setdata(JSON.stringify({ noteId, [field]: [...merged.values()] }), key);
      console.log(`[评论实况保存 v8.3] 已缓存 ${incoming.length} 个${field === "livePhotos" ? "实况" : "视频"}候选`);
    }
  }
  if (/\/api\/sns\/v1\/interaction\/comment\/video\/download(?:\?|$)/.test(url)) {
    const video = obj.data?.video, requestedId = query("video_id"), noteId = query("note_id");
    if (!video || typeof video.video_id !== "string" || (requestedId && requestedId !== video.video_id)) return;
    const hits = [];
    for (const [key, field] of [[liveKey, "livePhotos"], [videoKey, "videos"]]) {
      const cache = readCache(key);
      if (!cache || (noteId && cache.noteId !== noteId) || !Array.isArray(cache[field])) continue;
      for (const item of cache[field]) {
        if (item?.videId === video.video_id && validUrl(item.videoUrl)) hits.push(item.videoUrl);
      }
    }
    const urls = [...new Set(hits)];
    if (urls.length === 1) {
      video.video_url = urls[0];
      console.log("[评论实况保存 v8.3] 已替换匹配的评论下载地址");
    } else console.log("[评论实况保存 v8.3] 无唯一匹配候选，保留服务器地址");
  }
}

// 静态图片默认请求平台原尺寸资源，不强制转换格式或设置固定尺寸。
function imageEnhance(jsonStr) {
  if (!jsonStr) return [];

  let images;
  try {
    images = JSON.parse(jsonStr);
  } catch (_) {
    console.log("[小红书原图] 图片数据无法解析");
    return [];
  }
  if (!Array.isArray(images)) return images;

  // 显式设置其他画质值时，继续使用原版 2160 逻辑。
  const quality = $.getdata("fmz200.xiaohongshu.imageQuality") || "original";
  if (quality !== "original") return enhanceImages2160(images);

  let changed = 0;
  const result = images.map(image => {
    // 实况沿用原版画质增强与保存流程，不改它的视频地址。
    if (!image || typeof image !== "object" || Array.isArray(image) ||
        image.live_photo_file_id || image.live_photo) {
      return enhanceImages2160([image])[0];
    }

    // fileid 是资源路径，必须完整保留 notes_pre_post/ 等目录。
    // 不接收 URL、查询参数或路径跳转；无法识别时回退原版处理。
    const fileId = image.fileid;
    if (typeof fileId !== "string" ||
        !/^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]{16,}$/.test(fileId)) {
      return enhanceImages2160([image])[0];
    }

    const originalUrl = "https://sns-img-bd.xhscdn.com/" + fileId;
    image.url = originalUrl;
    image.url_size_large = originalUrl;
    image.original = originalUrl;
    image.need_load_original_image = true;
    if (typeof image.url_8k === "string") image.url_8k = originalUrl;
    if (image.url_multi_level && typeof image.url_multi_level === "object" &&
        !Array.isArray(image.url_multi_level)) {
      for (const key of Object.keys(image.url_multi_level)) {
        if (typeof image.url_multi_level[key] === "string") {
          image.url_multi_level[key] = originalUrl;
        }
      }
    }
    if (image.hd_img && typeof image.hd_img === "object" &&
        typeof image.hd_img.url === "string") {
      image.hd_img.url = originalUrl;
    }
    changed++;
    return image;
  });
  console.log("[小红书原图] 已切换 " + changed + "/" + images.length + " 张静态图片");
  return result;
}

// 保留上游的高像素模式，供显式画质设置、实况和未知图片结构回退使用。
function enhanceImages2160(images) {
  let jsonStr = JSON.stringify(images);
  jsonStr = jsonStr.replace(/imageView2\/2\/w\/\d+\/format/g, "imageView2/2/w/2160/format");
  jsonStr = jsonStr.replace(/imageView2\/2\/h\/\d+\/format/g, "imageView2/2/h/2160/format");
  return JSON.parse(jsonStr);
}

function replaceUrlContent(collectionA, collectionB) {
  console.log('替换无水印的URL');
  // 匹配常见视频格式（扩展名到查询参数之前的部分）
  const videoBaseRegex = /(.*\.(mp4|mov|webm|m3u8|ts|avi|mkv|flv))/i;

  collectionA.forEach(itemA => {
    const itemB = collectionB.find(itemB => itemB.file_id === itemA.file_id);
    if (itemB) {
      console.log(`file_id：${itemA.file_id}匹配到无水印链接`);
      if (itemA.url !== "") {
        const match = itemB.url.match(videoBaseRegex);
        itemA.url = match ? match[1] : itemB.url;
      } else {
        itemA.url = itemB.url;
      }
      itemA.author = "@fmz200"
    }
  });
}

function deduplicateLivePhotos(livePhotos) {
  const seen = new Map();
  livePhotos = livePhotos.filter(item => {
    if (seen.has(item.videId)) {
      return false;
    }
    seen.set(item.videId, true);
    return true;
  });
  return livePhotos;
}

function replaceRedIdWithFmz200(obj) {
  if (Array.isArray(obj)) {
    obj.forEach(item => replaceRedIdWithFmz200(item));
  } else if (typeof obj === 'object' && obj !== null) {
    if ('red_id' in obj) {
      obj.fmz200 = obj.red_id; // 创建新属性fmz200
      delete obj.red_id; // 删除旧属性red_id
    }
    Object.keys(obj).forEach(key => {
      replaceRedIdWithFmz200(obj[key]);
    });
  }
}

/**
 * 从流列表中选择最佳流（优先 H265，降级 H264）
 * @param {Array} h265List - H265 流列表
 * @param {Array} h264List - H264 流列表
 * @returns {Object|null} - 选中的流对象或 null
 */
function selectBestStream(h265List, h264List) {
  // 排序函数：优先分辨率面积，其次平均码率
  const sortStream = (a, b) => {
    const resA = (a.width || 0) * (a.height || 0);
    const resB = (b.width || 0) * (b.height || 0);
    if (resB !== resA) return resB - resA;
    return (b.avg_bitrate || 0) - (a.avg_bitrate || 0);
  };

  const selectFromList = (list) => {
    if (!Array.isArray(list) || list.length === 0) return null;
    const sorted = list.filter(v => !!v.master_url).sort(sortStream);
    return sorted.length > 0 ? sorted[0] : null;
  };

  return selectFromList(h265List) || selectFromList(h264List);
}

/**
 * 修复评论类型（3->2, 1->0）
 * @param {Object} comment - 评论对象
 */
function fixCommentType(comment) {
  if (comment.comment_type === 3) {
    comment.comment_type = 2;
    console.log(`修改评论类型：3->2`);
  }
  if (comment.media_source_type === 1) {
    comment.media_source_type = 0;
    console.log(`修改媒体类型：1->0`);
  }
}

/**
 * 从图片列表中提取live照片
 * @param {Array} pictures - 图片列表
 * @param {Array} livePhotos - live照片数组（会被修改）
 * @param {string} commentId - 评论ID（用于日志）
 * @param {string} prefix - 日志前缀
 */
function extractLivePhotos(pictures, livePhotos, commentId, prefix = "") {
  if (!pictures?.length > 0) return;
  console.log(`${prefix}comment_id: ` + commentId);
  for (const picture of pictures) {
    if (picture.video_id) {
      const picObj = JSON.parse(picture.video_info);
      const bestStream = selectBestStream(picObj.stream?.h265, picObj.stream?.h264);
      if (bestStream?.master_url) {
        console.log(`${prefix}video_id：` + picture.video_id);
        livePhotos.push({
          videId: picture.video_id,
          videoUrl: bestStream.master_url
        });
      }
    }
  }
}

function Env(t, e) { class s { constructor(t) { this.env = t } send(t, e = "GET") { t = "string" == typeof t ? { url: t } : t; let s = this.get; return "POST" === e && (s = this.post), new Promise((e, i) => { s.call(this, t, (t, s, r) => { t ? i(t) : e(s) }) }) } get(t) { return this.send.call(this.env, t) } post(t) { return this.send.call(this.env, t, "POST") } } return new class { constructor(t, e) { this.name = t, this.http = new s(this), this.data = null, this.dataFile = "box.dat", this.logs = [], this.isMute = !1, this.isNeedRewrite = !1, this.logSeparator = "\n", this.encoding = "utf-8", this.startTime = (new Date).getTime(), Object.assign(this, e), this.log("", `\ud83d\udd14${this.name}, \u5f00\u59cb!`) } isNode() { return "undefined" != typeof module && !!module.exports } isQuanX() { return "undefined" != typeof $task } isSurge() { return "undefined" != typeof $httpClient && "undefined" == typeof $loon } isLoon() { return "undefined" != typeof $loon } isShadowrocket() { return "undefined" != typeof $rocket } isStash() { return "undefined" != typeof $environment && $environment["stash-version"] } toObj(t, e = null) { try { return JSON.parse(t) } catch { return e } } toStr(t, e = null) { try { return JSON.stringify(t) } catch { return e } } getjson(t, e) { let s = e; const i = this.getdata(t); if (i) try { s = JSON.parse(this.getdata(t)) } catch { } return s } setjson(t, e) { try { return this.setdata(JSON.stringify(t), e) } catch { return !1 } } getScript(t) { return new Promise(e => { this.get({ url: t }, (t, s, i) => e(i)) }) } runScript(t, e) { return new Promise(s => { let i = this.getdata("@chavy_boxjs_userCfgs.httpapi"); i = i ? i.replace(/\n/g, "").trim() : i; let r = this.getdata("@chavy_boxjs_userCfgs.httpapi_timeout"); r = r ? 1 * r : 20, r = e && e.timeout ? e.timeout : r; const [o, a] = i.split("@"), n = { url: `http://${a}/v1/scripting/evaluate`, body: { script_text: t, mock_type: "cron", timeout: r }, headers: { "X-Key": o, Accept: "*/*" } }; this.post(n, (t, e, i) => s(i)) }).catch(t => this.logErr(t)) } loaddata() { if (!this.isNode()) return {}; { this.fs = this.fs ? this.fs : require("fs"), this.path = this.path ? this.path : require("path"); const t = this.path.resolve(this.dataFile), e = this.path.resolve(process.cwd(), this.dataFile), s = this.fs.existsSync(t), i = !s && this.fs.existsSync(e); if (!s && !i) return {}; { const i = s ? t : e; try { return JSON.parse(this.fs.readFileSync(i)) } catch (t) { return {} } } } } writedata() { if (this.isNode()) { this.fs = this.fs ? this.fs : require("fs"), this.path = this.path ? this.path : require("path"); const t = this.path.resolve(this.dataFile), e = this.path.resolve(process.cwd(), this.dataFile), s = this.fs.existsSync(t), i = !s && this.fs.existsSync(e), r = JSON.stringify(this.data); s ? this.fs.writeFileSync(t, r) : i ? this.fs.writeFileSync(e, r) : this.fs.writeFileSync(t, r) } } lodash_get(t, e, s) { const i = e.replace(/\[(\d+)\]/g, ".$1").split("."); let r = t; for (const t of i) if (r = Object(r)[t], void 0 === r) return s; return r } lodash_set(t, e, s) { return Object(t) !== t ? t : (Array.isArray(e) || (e = e.toString().match(/[^.[\]]+/g) || []), e.slice(0, -1).reduce((t, s, i) => Object(t[s]) === t[s] ? t[s] : t[s] = Math.abs(e[i + 1]) >> 0 == +e[i + 1] ? [] : {}, t)[e[e.length - 1]] = s, t) } getdata(t) { let e = this.getval(t); if (/^@/.test(t)) { const [, s, i] = /^@(.*?)\.(.*?)$/.exec(t), r = s ? this.getval(s) : ""; if (r) try { const t = JSON.parse(r); e = t ? this.lodash_get(t, i, "") : e } catch (t) { e = "" } } return e } setdata(t, e) { let s = !1; if (/^@/.test(e)) { const [, i, r] = /^@(.*?)\.(.*?)$/.exec(e), o = this.getval(i), a = i ? "null" === o ? null : o || "{}" : "{}"; try { const e = JSON.parse(a); this.lodash_set(e, r, t), s = this.setval(JSON.stringify(e), i) } catch (e) { const o = {}; this.lodash_set(o, r, t), s = this.setval(JSON.stringify(o), i) } } else s = this.setval(t, e); return s } getval(t) { return this.isSurge() || this.isLoon() ? $persistentStore.read(t) : this.isQuanX() ? $prefs.valueForKey(t) : this.isNode() ? (this.data = this.loaddata(), this.data[t]) : this.data && this.data[t] || null } setval(t, e) { return this.isSurge() || this.isLoon() ? $persistentStore.write(t, e) : this.isQuanX() ? $prefs.setValueForKey(t, e) : this.isNode() ? (this.data = this.loaddata(), this.data[e] = t, this.writedata(), !0) : this.data && this.data[e] || null } initGotEnv(t) { this.got = this.got ? this.got : require("got"), this.cktough = this.cktough ? this.cktough : require("tough-cookie"), this.ckjar = this.ckjar ? this.ckjar : new this.cktough.CookieJar, t && (t.headers = t.headers ? t.headers : {}, void 0 === t.headers.Cookie && void 0 === t.cookieJar && (t.cookieJar = this.ckjar)) } get(t, e = (() => { })) { if (t.headers && (delete t.headers["Content-Type"], delete t.headers["Content-Length"]), this.isSurge() || this.isLoon()) this.isSurge() && this.isNeedRewrite && (t.headers = t.headers || {}, Object.assign(t.headers, { "X-Surge-Skip-Scripting": !1 })), $httpClient.get(t, (t, s, i) => { !t && s && (s.body = i, s.statusCode = s.status ? s.status : s.statusCode, s.status = s.statusCode), e(t, s, i) }); else if (this.isQuanX()) this.isNeedRewrite && (t.opts = t.opts || {}, Object.assign(t.opts, { hints: !1 })), $task.fetch(t).then(t => { const { statusCode: s, statusCode: i, headers: r, body: o } = t; e(null, { status: s, statusCode: i, headers: r, body: o }, o) }, t => e(t && t.error || "UndefinedError")); else if (this.isNode()) { let s = require("iconv-lite"); this.initGotEnv(t), this.got(t).on("redirect", (t, e) => { try { if (t.headers["set-cookie"]) { const s = t.headers["set-cookie"].map(this.cktough.Cookie.parse).toString(); s && this.ckjar.setCookieSync(s, null), e.cookieJar = this.ckjar } } catch (t) { this.logErr(t) } }).then(t => { const { statusCode: i, statusCode: r, headers: o, rawBody: a } = t, n = s.decode(a, this.encoding); e(null, { status: i, statusCode: r, headers: o, rawBody: a, body: n }, n) }, t => { const { message: i, response: r } = t; e(i, r, r && s.decode(r.rawBody, this.encoding)) }) } } post(t, e = (() => { })) { const s = t.method ? t.method.toLocaleLowerCase() : "post"; if (t.body && t.headers && !t.headers["Content-Type"] && (t.headers["Content-Type"] = "application/x-www-form-urlencoded"), t.headers && delete t.headers["Content-Length"], this.isSurge() || this.isLoon()) this.isSurge() && this.isNeedRewrite && (t.headers = t.headers || {}, Object.assign(t.headers, { "X-Surge-Skip-Scripting": !1 })), $httpClient[s](t, (t, s, i) => { !t && s && (s.body = i, s.statusCode = s.status ? s.status : s.statusCode, s.status = s.statusCode), e(t, s, i) }); else if (this.isQuanX()) t.method = s, this.isNeedRewrite && (t.opts = t.opts || {}, Object.assign(t.opts, { hints: !1 })), $task.fetch(t).then(t => { const { statusCode: s, statusCode: i, headers: r, body: o } = t; e(null, { status: s, statusCode: i, headers: r, body: o }, o) }, t => e(t && t.error || "UndefinedError")); else if (this.isNode()) { let i = require("iconv-lite"); this.initGotEnv(t); const { url: r, ...o } = t; this.got[s](r, o).then(t => { const { statusCode: s, statusCode: r, headers: o, rawBody: a } = t, n = i.decode(a, this.encoding); e(null, { status: s, statusCode: r, headers: o, rawBody: a, body: n }, n) }, t => { const { message: s, response: r } = t; e(s, r, r && i.decode(r.rawBody, this.encoding)) }) } } time(t, e = null) { const s = e ? new Date(e) : new Date; let i = { "M+": s.getMonth() + 1, "d+": s.getDate(), "H+": s.getHours(), "m+": s.getMinutes(), "s+": s.getSeconds(), "q+": Math.floor((s.getMonth() + 3) / 3), S: s.getMilliseconds() }; /(y+)/.test(t) && (t = t.replace(RegExp.$1, (s.getFullYear() + "").substr(4 - RegExp.$1.length))); for (let e in i) new RegExp("(" + e + ")").test(t) && (t = t.replace(RegExp.$1, 1 == RegExp.$1.length ? i[e] : ("00" + i[e]).substr(("" + i[e]).length))); return t } msg(e = t, s = "", i = "", r) { const o = t => { if (!t) return t; if ("string" == typeof t) return this.isLoon() ? t : this.isQuanX() ? { "open-url": t } : this.isSurge() ? { url: t } : void 0; if ("object" == typeof t) { if (this.isLoon()) { let e = t.openUrl || t.url || t["open-url"], s = t.mediaUrl || t["media-url"]; return { openUrl: e, mediaUrl: s } } if (this.isQuanX()) { let e = t["open-url"] || t.url || t.openUrl, s = t["media-url"] || t.mediaUrl, i = t["update-pasteboard"] || t.updatePasteboard; return { "open-url": e, "media-url": s, "update-pasteboard": i } } if (this.isSurge()) { let e = t.url || t.openUrl || t["open-url"]; return { url: e } } } }; if (this.isMute || (this.isSurge() || this.isLoon() ? $notification.post(e, s, i, o(r)) : this.isQuanX() && $notify(e, s, i, o(r))), !this.isMuteLog) { let t = ["", "==============\ud83d\udce3\u7cfb\u7edf\u901a\u77e5\ud83d\udce3=============="]; t.push(e), s && t.push(s), i && t.push(i), console.log(t.join("\n")), this.logs = this.logs.concat(t) } } log(...t) { t.length > 0 && (this.logs = [...this.logs, ...t]), console.log(t.join(this.logSeparator)) } logErr(t, e) { const s = !this.isSurge() && !this.isQuanX() && !this.isLoon(); s ? this.log("", `\u2757\ufe0f${this.name}, \u9519\u8bef!`, t.stack) : this.log("", `\u2757\ufe0f${this.name}, \u9519\u8bef!`, t) } wait(t) { return new Promise(e => setTimeout(e, t)) } done(t = {}) { const e = (new Date).getTime(), s = (e - this.startTime) / 1e3; this.log("", `\ud83d\udd14${this.name}, \u7ed3\u675f! \ud83d\udd5b ${s} \u79d2`), this.log(), this.isSurge() || this.isQuanX() || this.isLoon() ? $done(t) : this.isNode() && process.exit(1) } }(t, e) }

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

// 有界 MP4/MOV 元数据解析；只供保存探测使用，不转换媒体、不更改播放流。
// 未知非关键 box 按声明长度跳过；关键字段始终限制在所属 box 内。
async function probeOriginalMp4(url, fetchRange) {
  let total, requests = 0, received = 0;
  const read = async (start, end) => {
    if (++requests > 8) mp4Fail("probe-request-limit");
    const response = await fetchRange({ url, headers: {
      Range: `bytes=${start}-${end}`, "Accept-Encoding": "identity", "User-Agent": "Mozilla/5.0"
    }});
    const headers = Object.fromEntries(Object.entries(response.headers || {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
    const range = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(headers["content-range"] || "");
    if (response.statusCode !== 206 || !range || !range.slice(1).every(n => Number.isSafeInteger(+n)) ||
        +range[1] !== start || +range[2] > end || +range[2] < start || +range[3] <= +range[2]) mp4Fail("range-response");
    if (total !== undefined && total !== +range[3]) mp4Fail("file-size-changed");
    total = +range[3];
    const bytes = new Uint8Array(response.bodyBytes);
    received += bytes.length;
    if (bytes.length !== +range[2] - start + 1 || bytes.length > 1048576 || received > 1146880) mp4Fail("probe-byte-limit");
    return bytes;
  };
  let window = await read(0, 65535), windowStart = 0, offset = 0;
  for (let count = 0; count < 64 && offset < total; count++) {
    const required = Math.min(16, total - offset);
    if (offset < windowStart || offset + required > windowStart + window.length) {
      window = await read(offset, total - offset <= 1048576 ? total - 1 : offset + 4095);
      windowStart = offset;
    }
    const box = mp4BoxHeader(window, offset - windowStart, total - windowStart, true);
    if (offset === 0 && !["ftyp", "moov", "mdat", "free", "skip", "wide", "uuid"].includes(box.kind)) mp4Fail("container-signature");
    if (box.kind === "moof") mp4Fail("fragmented-mp4");
    if (box.kind === "moov") {
      if (box.size > 1048576) mp4Fail("metadata-size-limit");
      const bytes = box.end <= window.length ? window.slice(box.offset, box.end) : await read(offset, offset + box.size - 1);
      if (bytes.length !== box.size) mp4Fail("truncated-metadata");
      return parseOriginalMoov(bytes, total);
    }
    offset = windowStart + box.end;
  }
  mp4Fail("movie-metadata-not-found");
}

function mp4Fail(code) { throw new Error("mp4:" + code); }
function mp4Need(bytes, at, length, end = bytes.length) {
  if (!Number.isSafeInteger(at) || !Number.isSafeInteger(length) || at < 0 || length < 0 || at + length > end || end > bytes.length) mp4Fail("truncated-field");
}
function mp4U32(bytes, at, end = bytes.length) {
  mp4Need(bytes, at, 4, end);
  return bytes[at] * 16777216 + bytes[at + 1] * 65536 + bytes[at + 2] * 256 + bytes[at + 3];
}
function mp4U16(bytes, at, end = bytes.length) {
  mp4Need(bytes, at, 2, end); return bytes[at] * 256 + bytes[at + 1];
}
function mp4U64(bytes, at, end = bytes.length) {
  const value = mp4U32(bytes, at, end) * 4294967296 + mp4U32(bytes, at + 4, end);
  if (!Number.isSafeInteger(value)) mp4Fail("unsafe-64-bit-value");
  return value;
}
function mp4Text(bytes, at, length, end = bytes.length) {
  mp4Need(bytes, at, length, end);
  return String.fromCharCode(...bytes.slice(at, at + length));
}
function mp4BoxHeader(bytes, at, parentEnd, topLevel = false) {
  // parentEnd 可大于当前网络窗口；这里仅读取头，随后验证逻辑文件边界。
  mp4Need(bytes, at, 8);
  let size = mp4U32(bytes, at), header = 8;
  const kind = mp4Text(bytes, at + 4, 4);
  if (size === 1) { size = mp4U64(bytes, at + 8); header = 16; }
  else if (size === 0) {
    if (!topLevel) mp4Fail("nested-zero-size");
    size = parentEnd - at;
  }
  if (size < header || !Number.isSafeInteger(at + size) || at + size > parentEnd) mp4Fail("box-boundary");
  return { kind, offset: at, start: at + header, end: at + size, size };
}
function mp4Boxes(bytes, start, end, allowVisualPadding = false, topLevel = false) {
  mp4Need(bytes, start, end - start);
  const boxes = [];
  for (let at = start; at < end;) {
    // 部分 QuickTime 视觉样本的末尾有四字节全零填充，仅在此位置接受。
    if (allowVisualPadding && end - at === 4 && mp4U32(bytes, at) === 0) break;
    if (boxes.length >= 4096 || end - at < 8) mp4Fail("box-count-or-header");
    const box = mp4BoxHeader(bytes, at, end, topLevel);
    boxes.push(box); at = box.end;
  }
  return boxes;
}
function mp4One(boxes, kind, required = true) {
  const found = boxes.filter(b => b.kind === kind);
  if (found.length > 1 || (required && found.length !== 1)) mp4Fail("missing-or-duplicate-" + kind);
  return found[0];
}
function mp4Duration(bytes, mdhd) {
  mp4Need(bytes, mdhd.start, 4, mdhd.end);
  const version = bytes[mdhd.start];
  if (version !== 0 && version !== 1) mp4Fail("media-header-version");
  const scaleAt = mdhd.start + (version === 1 ? 20 : 12);
  const scale = mp4U32(bytes, scaleAt, mdhd.end);
  const ticks = version === 1 ? mp4U64(bytes, scaleAt + 4, mdhd.end) : mp4U32(bytes, scaleAt + 4, mdhd.end);
  const duration = ticks / scale * 1000;
  if (!(scale > 0 && duration > 0 && Number.isFinite(duration))) mp4Fail("media-duration");
  return duration;
}
function mp4Transform(bytes, tkhd) {
  mp4Need(bytes, tkhd.start, 4, tkhd.end);
  const version = bytes[tkhd.start];
  if (version !== 0 && version !== 1) mp4Fail("track-header-version");
  const at = tkhd.start + (version === 1 ? 52 : 40);
  const m = Array.from({ length: 9 }, (_, i) => mp4U32(bytes, at + i * 4, tkhd.end) | 0);
  if (m[2] !== 0 || m[5] !== 0 || m[8] !== 1073741824) mp4Fail("video-transform");
  const rotations = [[65536, 0, 0, 65536], [0, 65536, -65536, 0], [-65536, 0, 0, -65536], [0, -65536, 65536, 0]];
  const actual = [m[0], m[1], m[3], m[4]];
  for (const mirrored of [false, true]) {
    const index = rotations.findIndex(r => r.map((v, i) => mirrored && i < 2 ? -v : v).every((v, i) => v === actual[i]));
    if (index >= 0) return { rotation: index * 90, mirrored };
  }
  mp4Fail("video-transform"); // 非单位缩放/剪切尚未实现；不把它称为画质低。
}

function mp4PresentationDuration(bytes, track, movie, mediaDuration) {
  const edts = mp4One(track, "edts", false);
  if (!edts) return { duration: mediaDuration, edited: false };
  const elst = mp4One(mp4Boxes(bytes, edts.start, edts.end), "elst");
  const mvhd = mp4One(movie, "mvhd");
  mp4Need(bytes, mvhd.start, 4, mvhd.end);
  const mv = bytes[mvhd.start]; if (![0, 1].includes(mv)) mp4Fail("movie-header-version");
  const scale = mp4U32(bytes, mvhd.start + (mv === 1 ? 20 : 12), mvhd.end);
  mp4Need(bytes, elst.start, 8, elst.end);
  const version = bytes[elst.start], count = mp4U32(bytes, elst.start + 4);
  if (![0, 1].includes(version) || !count || count > 64 || !scale) mp4Fail("edit-list-structure");
  const stride = version === 1 ? 20 : 12; mp4Need(bytes, elst.start + 8, count * stride, elst.end);
  let ticks = 0;
  for (let i = 0; i < count; i++) {
    const at = elst.start + 8 + i * stride;
    ticks += version === 1 ? mp4U64(bytes, at, elst.end) : mp4U32(bytes, at, elst.end);
    const timeAt = at + (version === 1 ? 8 : 4);
    if (version === 0) {
      if ((mp4U32(bytes, timeAt, elst.end) | 0) < -1) mp4Fail("edit-media-time");
    } else {
      const high = mp4U32(bytes, timeAt, elst.end), low = mp4U32(bytes, timeAt + 4, elst.end);
      if ((high & 0x80000000) && !(high === 0xffffffff && low === 0xffffffff)) mp4Fail("edit-media-time");
      if (!(high & 0x80000000)) mp4U64(bytes, timeAt, elst.end);
    }
    const rateAt = at + (version === 1 ? 16 : 8);
    if (mp4U16(bytes, rateAt, elst.end) !== 1 || mp4U16(bytes, rateAt + 2, elst.end) !== 0) mp4Fail("edit-rate-unsupported");
  }
  if (!Number.isSafeInteger(ticks) || ticks <= 0) mp4Fail("edit-duration");
  return { duration: ticks * 1000 / scale, edited: true };
}

// 仅提取 hvcC 内 SPS 的 VUI 色彩字段；不读取视频载荷、不解码、不猜测 HDR。
// HEVC syntax: SPS -> profile_tier_level/scaling_list_data/st_ref_pic_set -> VUI.
function mp4HevcSpsColor(nal, expectedDepth) {
  if (nal.length < 4 || nal.length > 65535 || nal[0] !== 66 || nal[1] !== 1) mp4Fail("hevc-sps-header");
  const rbsp = [];
  for (let i = 2, zeros = 0; i < nal.length; i++) {
    const value = nal[i];
    if (zeros === 2 && value === 3) {
      if (i + 1 >= nal.length || nal[i + 1] > 3) mp4Fail("hevc-sps-escape");
      zeros = 0; continue;
    }
    if (zeros === 2 && value < 3) mp4Fail("hevc-sps-escape");
    rbsp.push(value); zeros = value === 0 ? zeros + 1 : 0;
  }
  let at = 0;
  const bits = count => {
    if (count < 0 || count > 32 || at + count > rbsp.length * 8) mp4Fail("hevc-sps-truncated");
    let value = 0;
    for (let i = 0; i < count; i++, at++) value = value * 2 + ((rbsp[at >>> 3] >>> (7 - (at & 7))) & 1);
    return value;
  };
  const skip = count => { while (count > 0) { const n = Math.min(count, 32); bits(n); count -= n; } };
  const ue = (maximum = 4294967294) => {
    let zeros = 0;
    while (!bits(1)) if (++zeros > 31) mp4Fail("hevc-sps-golomb");
    const value = 2 ** zeros - 1 + bits(zeros);
    if (value > maximum) mp4Fail("hevc-sps-limit");
    return value;
  };
  const se = () => { const code = ue(65535); return code & 1 ? (code + 1) / 2 : -code / 2; };
  skip(4); // sps_video_parameter_set_id
  const subLayers = bits(3), nesting = bits(1);
  if (subLayers > 6 || (subLayers === 0 && !nesting)) mp4Fail("hevc-sps-layers");
  skip(96); // general profile_tier_level; hvcC profile/depth are checked separately
  const subProfiles = [], subLevels = [];
  for (let i = 0; i < subLayers; i++) { subProfiles.push(bits(1)); subLevels.push(bits(1)); }
  if (subLayers) for (let i = subLayers; i < 8; i++) if (bits(2)) mp4Fail("hevc-sps-reserved");
  for (let i = 0; i < subLayers; i++) { if (subProfiles[i]) skip(88); if (subLevels[i]) skip(8); }
  ue(15); // sps_seq_parameter_set_id
  if (ue(3) !== 1) mp4Fail("hevc-sps-chroma"); // existing 4:2:0 support boundary
  const width = ue(65535), height = ue(65535);
  if (!width || !height) mp4Fail("hevc-sps-dimensions");
  if (bits(1)) {
    const left = ue(width), right = ue(width), top = ue(height), bottom = ue(height);
    if ((left + right) * 2 >= width || (top + bottom) * 2 >= height) mp4Fail("hevc-sps-crop");
  }
  if (ue(8) + 8 !== expectedDepth || ue(8) + 8 !== expectedDepth) mp4Fail("hevc-sps-depth");
  const pocBits = ue(12) + 4;
  const allOrdering = bits(1);
  for (let i = allOrdering ? 0 : subLayers; i <= subLayers; i++) {
    const buffering = ue(15); ue(buffering); ue();
  }
  ue(3); ue(3); ue(3); ue(3); ue(5); ue(5); // coding/transform block sizes and hierarchy depths
  if (bits(1) && bits(1)) { // scaling_list_enabled_flag, sps_scaling_list_data_present_flag
    for (let size = 0; size < 4; size++) {
      for (let matrix = 0; matrix < 6; matrix += size === 3 ? 3 : 1) {
        if (!bits(1)) ue(matrix); // scaling_list_pred_matrix_id_delta
        else {
          if (size > 1) se();
          for (let i = 0, count = Math.min(64, 1 << (4 + 2 * size)); i < count; i++) se();
        }
      }
    }
  }
  skip(2); // amp_enabled_flag, sample_adaptive_offset_enabled_flag
  if (bits(1)) { skip(8); ue(3); ue(3); skip(1); } // pcm_enabled_flag
  const referenceSets = ue(64), deltaCounts = [];
  for (let i = 0; i < referenceSets; i++) {
    let count = 0;
    if (i && bits(1)) { // inter_ref_pic_set_prediction_flag; SPS always references previous set
      skip(1); ue(32767);
      for (let j = 0; j <= deltaCounts[i - 1]; j++) {
        const used = bits(1), useDelta = used || bits(1);
        if (useDelta) count++;
      }
      if (count > 64) mp4Fail("hevc-sps-reference-count");
    } else {
      const negative = ue(64), positive = ue(64);
      count = negative + positive;
      if (count > 64) mp4Fail("hevc-sps-reference-count");
      for (let j = 0; j < count; j++) { ue(32767); skip(1); }
    }
    deltaCounts.push(count);
  }
  if (bits(1)) for (let i = 0, count = ue(32); i < count; i++) skip(pocBits + 1);
  skip(2); // sps_temporal_mvp_enabled_flag, strong_intra_smoothing_enabled_flag
  if (!bits(1)) return null; // vui_parameters_present_flag
  if (bits(1) && bits(8) === 255) skip(32); // aspect_ratio_info_present_flag / Extended_SAR
  if (bits(1)) skip(1); // overscan_info_present_flag
  if (!bits(1)) return null; // video_signal_type_present_flag
  skip(4); // video_format, video_full_range_flag
  if (!bits(1)) return null; // colour_description_present_flag
  return { primaries: bits(8), transfer: bits(8), matrix: bits(8) };
}

function mp4HevcConfigColor(bytes, config, bitDepth) {
  const colors = [];
  let at = config.start + 23, units = 0, spsCount = 0;
  const arrays = bytes[config.start + 22];
  for (let i = 0; i < arrays; i++) {
    mp4Need(bytes, at, 3, config.end);
    const kind = bytes[at] & 63, count = mp4U16(bytes, at + 1, config.end);
    at += 3; units += count;
    if (units > 256) mp4Fail("hevc-config-nal-count");
    for (let j = 0; j < count; j++) {
      const length = mp4U16(bytes, at, config.end); at += 2;
      if (length < 2) mp4Fail("hevc-config-nal-size");
      mp4Need(bytes, at, length, config.end);
      if (kind === 33) {
        if (++spsCount > 16) mp4Fail("hevc-config-sps-count");
        colors.push(mp4HevcSpsColor(bytes.slice(at, at + length), bitDepth));
      }
      at += length;
    }
  }
  if (at !== config.end || !spsCount) mp4Fail("hevc-config-sps-missing-or-trailing");
  // 多个 SPS 必须提供同一色彩描述；不以其中一个替其他未知/冲突 SPS 猜值。
  if (colors.some(c => JSON.stringify(c) !== JSON.stringify(colors[0]))) mp4Fail("conflicting-sps-color");
  return colors[0];
}

function mp4VideoSample(bytes, sample) {
  if (!["hvc1", "avc1"].includes(sample.kind)) mp4Fail("video-sample-type-" + (/^[a-z0-9]{4}$/.test(sample.kind) ? sample.kind : "unknown"));
  mp4Need(bytes, sample.start, 78, sample.end);
  const config = mp4Boxes(bytes, sample.start + 78, sample.end, true);
  if (config.some(b => b.kind === "sinf")) mp4Fail("encrypted-video");
  const colors = config.filter(b => b.kind === "colr").map(b => {
    const type = mp4Text(bytes, b.start, 4, b.end);
    if (["nclc", "nclx"].includes(type)) mp4Need(bytes, b.start, type === "nclx" ? 11 : 10, b.end);
    return ["nclc", "nclx"].includes(type) ? { primaries: mp4U16(bytes, b.start + 4, b.end),
      transfer: mp4U16(bytes, b.start + 6, b.end), matrix: mp4U16(bytes, b.start + 8, b.end) } : null;
  }).filter(Boolean);
  if (colors.some(c => JSON.stringify(c) !== JSON.stringify(colors[0]))) mp4Fail("conflicting-color-metadata");
  let color = colors[0];
  const codec = sample.kind === "hvc1" ? "hevc" : "h264";
  const c = mp4One(config, codec === "hevc" ? "hvcC" : "avcC");
  mp4Need(bytes, c.start, codec === "hevc" ? 23 : 7, c.end);
  if (bytes[c.start] !== 1) mp4Fail("codec-config-version");
  let bitDepth = 8;
  if (codec === "hevc") {
    const profile = bytes[c.start + 1] & 31;
    const luma = 8 + (bytes[c.start + 17] & 7), chroma = 8 + (bytes[c.start + 18] & 7);
    if (![1, 2].includes(profile) || (bytes[c.start + 16] & 3) !== 1 || luma !== chroma ||
        ![8, 10].includes(luma) || (profile === 1 && luma !== 8)) mp4Fail("hevc-profile-or-depth");
    bitDepth = luma;
    // 保留已有 colr 校验路径；缺少可读 colr 时才解析 hvcC 中的 SPS/VUI。
    // 不把 Dolby compatibility_id 当作色彩字段，也不为缺少 VUI 的文件编造值。
    if (!color) color = mp4HevcConfigColor(bytes, c, bitDepth);
  }
  if (codec === "h264" && ![66, 77, 100].includes(bytes[c.start + 1])) mp4Fail("h264-profile");
  let dynamicRange = "SDR-or-unspecified";
  const hdrTransfer = color && [16, 18].includes(color.transfer);
  if (hdrTransfer) {
    if (codec !== "hevc" || bitDepth !== 10 || color.primaries !== 9 || color.matrix !== 9) mp4Fail("hdr-color-or-depth");
    dynamicRange = color.transfer === 16 ? "HDR10-PQ" : "HLG";
  }
  // 静态 HDR 元数据既可能在这些 box 中，也可能在 HEVC SEI 中；均保留原文件。
  for (const [kind, length] of [["mdcv", 24], ["clli", 4], ["amve", 8]]) {
    const item = mp4One(config, kind, false);
    if (item && item.end - item.start !== length) mp4Fail("hdr-metadata-size");
  }
  const dolby = config.filter(b => ["dvcC", "dvvC", "dvwC"].includes(b.kind));
  if (dolby.length) {
    if (dolby.length !== 1 || dolby[0].kind === "dvwC") mp4Fail("dolby-config");
    const d = dolby[0];
    mp4Need(bytes, d.start, 24, d.end);
    const packed = mp4U16(bytes, d.start + 2, d.end);
    const profile = (packed >>> 9) & 127, level = (packed >>> 3) & 63;
    const compatibility = bytes[d.start + 4] >>> 4, compression = (bytes[d.start + 4] >>> 2) & 3;
    // 仅放行单层、带 RPU 的 Profile 8.1/8.4；双层/P5 等保持回退。
    if (bytes[d.start] !== 1 || bytes[d.start + 1] !== 0 || profile !== 8 || level < 1 || level > 13 ||
        (packed & 7) !== 5 || compression !== 0 || ![1, 4].includes(compatibility) ||
        codec !== "hevc" || bitDepth !== 10 || !hdrTransfer ||
        color.transfer !== (compatibility === 1 ? 16 : 18)) mp4Fail("dolby-profile-or-base-layer");
    dynamicRange = compatibility === 1 ? "DolbyVision-8.1" : "DolbyVision-8.4";
  }
  const width = mp4U16(bytes, sample.start + 24, sample.end), height = mp4U16(bytes, sample.start + 26, sample.end);
  if (!width || !height) mp4Fail("video-dimensions");
  return { codec, width, height, bitDepth, dynamicRange };
}
function mp4AudioSample(bytes, sample) {
  if (!["mp4a", ".mp3"].includes(sample.kind)) mp4Fail("audio-sample-type");
  mp4Need(bytes, sample.start, 28, sample.end);
  const version = mp4U16(bytes, sample.start + 8, sample.end);
  let extension = sample.start + 28, channels = mp4U16(bytes, sample.start + 16, sample.end);
  if (version === 1) extension += 16;
  else if (version === 2) {
    mp4Need(bytes, sample.start, 64, sample.end);
    extension = sample.offset + mp4U32(bytes, sample.start + 28, sample.end);
    channels = mp4U32(bytes, sample.start + 40, sample.end);
    if (extension < sample.start + 64) mp4Fail("audio-v2-size");
  } else if (version !== 0) mp4Fail("audio-description-version");
  if (![1, 2].includes(channels)) mp4Fail("audio-channels");
  if (sample.kind === ".mp3") return { codec: "mp3", channels };
  const config = mp4Boxes(bytes, extension, sample.end);
  if (config.some(b => b.kind === "sinf")) mp4Fail("encrypted-audio");
  const descriptors = config.filter(b => b.kind === "esds");
  const wave = mp4One(config, "wave", false);
  if (wave) {
    const nested = mp4Boxes(bytes, wave.start, wave.end);
    if (nested.some(b => ["sinf", "wave"].includes(b.kind))) mp4Fail("audio-wave-structure");
    const format = mp4One(nested, "frma", false);
    if (format && (format.end - format.start !== 4 || mp4Text(bytes, format.start, 4, format.end) !== "mp4a")) mp4Fail("audio-wave-format");
    descriptors.push(...nested.filter(b => b.kind === "esds"));
  }
  const esds = mp4One(descriptors, "esds");
  if (mp4U32(bytes, esds.start, esds.end) !== 0 || !mp4AacDescriptor(bytes, esds.start + 4, esds.end)) mp4Fail("aac-descriptor");
  return { codec: "aac", channels };
}
function parseOriginalMoov(bytes, size) {
  if (bytes.length > 1048576) mp4Fail("metadata-size-limit");
  const roots = mp4Boxes(bytes, 0, bytes.length, false, true), moov = mp4One(roots, "moov");
  if (roots.length !== 1) mp4Fail("movie-metadata-root");
  const children = box => mp4Boxes(bytes, box.start, box.end);
  const movie = children(moov);
  if (movie.some(b => ["mvex", "cmov"].includes(b.kind))) mp4Fail("fragmented-or-compressed-movie");
  const traks = movie.filter(b => b.kind === "trak");
  if (!traks.length || traks.length > 32) mp4Fail("track-count");
  const videos = [], audios = [];
  for (const trak of traks) {
    const track = children(trak), mdia = mp4One(track, "mdia"), media = children(mdia);
    const hdlr = mp4One(media, "hdlr"), handler = mp4Text(bytes, hdlr.start + 8, 4, hdlr.end);
    // 时间码、字幕及元数据轨不参与音视频兼容判断，不要求它们采用 AAC/H.264。
    if (!["vide", "soun"].includes(handler)) continue;
    const duration = mp4Duration(bytes, mp4One(media, "mdhd"));
    const stbl = mp4One(children(mp4One(media, "minf")), "stbl");
    const stsd = mp4One(children(stbl), "stsd");
    if (mp4U32(bytes, stsd.start, stsd.end) !== 0) mp4Fail("sample-description-version");
    const count = mp4U32(bytes, stsd.start + 4, stsd.end);
    const samples = mp4Boxes(bytes, stsd.start + 8, stsd.end);
    if (!count || count > 16 || samples.length !== count) mp4Fail("sample-description-count");
    const descriptions = samples.map(s => handler === "vide" ? mp4VideoSample(bytes, s) : mp4AudioSample(bytes, s));
    if (descriptions.some(d => JSON.stringify(d) !== JSON.stringify(descriptions[0]))) mp4Fail("changing-sample-format");
    if (handler === "vide") {
      const transform = mp4Transform(bytes, mp4One(track, "tkhd")), rotation = transform.rotation;
      const presentation = mp4PresentationDuration(bytes, track, movie, duration);
      const { codec, width, height, bitDepth, dynamicRange } = descriptions[0];
      const statistics = Math.abs(presentation.duration - duration) > 1 ?
        { frameRate: null, videoBitrate: null } : mp4VideoStatistics(bytes, stbl, duration);
      videos.push({ ...statistics, codec, width: rotation % 180 ? height : width, height: rotation % 180 ? width : height, bitDepth, dynamicRange,
        duration: presentation.duration, rotation, mirrored: transform.mirrored, edited: presentation.edited });
    } else audios.push({ ...descriptions[0], duration });
  }
  if (videos.length !== 1 || audios.length > 8) mp4Fail("audio-video-track-count");
  // 无音轨的视频正常；多个 AAC 音轨逐一检查。声音短于画面也不是封装错误。
  return { ...videos[0], duration: Math.round(videos[0].duration), size,
    audioDuration: audios.length ? Math.round(Math.max(...audios.map(a => a.duration))) : 0,
    audioChannels: audios[0]?.channels || 0, audioTracks: audios.length, audioCodecs: [...new Set(audios.map(a => a.codec))] };
}
function mp4AacDescriptor(bytes, start, end) {
  const descriptor = (at, limit) => {
    mp4Need(bytes, at, 2, limit);
    const tag = bytes[at++];
    let size = 0, count = 0, value;
    do {
      mp4Need(bytes, at, 1, limit);
      if (++count > 4) mp4Fail("descriptor-length");
      value = bytes[at++]; size = size * 128 + (value & 127);
    } while (value & 128);
    mp4Need(bytes, at, size, limit);
    return { tag, start: at, end: at + size };
  };
  const es = descriptor(start, end);
  if (es.tag !== 3) return false;
  mp4Need(bytes, es.start, 3, es.end);
  const flags = bytes[es.start + 2];
  let at = es.start + 3;
  if (flags & 128) at += 2;
  if (flags & 64) { mp4Need(bytes, at, 1, es.end); at += 1 + bytes[at]; }
  if (flags & 32) at += 2;
  const decoder = descriptor(at, es.end);
  return decoder.tag === 4 && decoder.start + 13 <= decoder.end &&
    bytes[decoder.start] === 64 && (bytes[decoder.start + 1] >>> 2) === 5;
}

// stsz 描述的实际视频样本字节数，不用整文件大小冒充视频码率。
function mp4VideoStatistics(bytes, stbl, duration) {
  const boxes = mp4Boxes(bytes, stbl.start, stbl.end);
  const stsz = mp4One(boxes, "stsz", false);
  if (!stsz) return { frameRate: null, videoBitrate: null };
  mp4Need(bytes, stsz.start, 12, stsz.end);
  const fixed = mp4U32(bytes, stsz.start + 4), count = mp4U32(bytes, stsz.start + 8);
  let size = fixed * count;
  if (!fixed) {
    mp4Need(bytes, stsz.start + 12, count * 4, stsz.end);
    size = 0;
    for (let i = 0; i < count; i++) size += mp4U32(bytes, stsz.start + 12 + i * 4);
  }
  if (!Number.isSafeInteger(size) || !count || !size) return { frameRate: null, videoBitrate: null };
  return { frameRate: count * 1000 / duration, videoBitrate: size * 8000 / duration };
}

dispatchVideoSave();
