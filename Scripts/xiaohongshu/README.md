# 小红书整合脚本源码

当前发布：v9.0-test.1（2026-12-01，手机测试版）。[使用与回退说明](../Xiaohongshu-Merged.md)。

`src/xhs-base.js` 保留整合入口；`src/video-save` 将候选收集、文件解析、质量证据比较、请求交付与候选任务分开维护。原作者信息保留在源码顶部。

## 构建和检查

在本目录执行（Python 3.10+、现代 Node.js）：

```sh
python tools/build.py
node tests/video-save/run.cjs --unit
```

构建得到 `outputs/xhs-quality-preview.js` 和 `outputs/xhs-quality-candidates.js`。前者与本次发布的 `../xhs-merged-v9.0-test.1.js` 内容一致，后者与 `../xhs-quality-candidates-v9.0-test.1.js` 一致。默认构建不会修改线上文件。

所有测试代码均已版本管理。完整测试 `node tests/video-save/run.cjs` 需要未公开的 `work` 抓包和媒体样本；公开检出可独立运行两组单元测试，不能把它们等同于完整回归。

修改源文件后构建和检查，使用新的版本文件名发布，并更新订阅引用。不要直接修改已发布版本文件。回退用固定提交脚本的 v8.3 订阅；正式入口需要恢复时提交一个恢复变更，不改写既有历史。
