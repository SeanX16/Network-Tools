# 小红书整合脚本源码

当前版本 v9.1.0，提供省空间和画质优先两个独立重写订阅。[安装、切换与回退](../Xiaohongshu-Merged.md)。

在此目录执行（Python 3.10+、现代 Node.js）：

```sh
python tools/build.py
node tests/video-save/run.cjs --unit
```

构建会生成两个版本脚本、`Xiaohongshu-Quality.conf`、`Xiaohongshu-Space.conf` 和画质版的旧入口别名 `Xiaohongshu-Merged.conf`，均位于 `outputs`。版本由 `src/video-save/selection.js` 的策略版本定义；两个脚本只在内置模式常量上不同，其余实现共用。配置模板在 `src/quantumult-x.conf`，不在发布时临时叠加规则。

`src/xhs-base.js` 保留整合入口与原作者信息，`src/video-save` 分离候选收集、格式解析、固定排序与交付。旧候选手动任务仅为历史兼容保留，两份订阅都不会调用它或自动发送候选通知。

所有测试代码进入 Git。公开检出可运行三个单元测试套件；完整测试 `node tests/video-save/run.cjs` 还需要未公开的 `work` 抓包与媒体样本，会对两个模式分别回归，并检查真实候选的跨模式连续切换。无私人样本时不能宣称完整测试通过。

发布使用版本文件名，后续更新不要覆盖旧版本脚本。固定 v8.3 回退配置保留；需要恢复入口时通过新提交恢复，不删除版本历史。
