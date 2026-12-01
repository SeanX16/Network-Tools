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

/* @include video-save/candidates.js */
/* @include video-save/selection.js */
/* @include video-save/runtime.js */

/* @include video-save/media.js */

dispatchVideoSave();
