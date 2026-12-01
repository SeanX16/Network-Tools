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
