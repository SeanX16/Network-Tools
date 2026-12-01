"""构建省空间与画质优先两份 QX 脚本和订阅；只写本地文件，不发布。"""
from pathlib import Path
import argparse
import re

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", default="outputs/xhs-quality-preview.js")
    args = parser.parse_args()
    output = ROOT / args.output
    if output.resolve() == (ROOT / "outputs/xhs-merged.js").resolve():
        parser.error("正式版不是预览输出；发布需单独处理。")
    base = (ROOT / "src/xhs-base.js").read_text(encoding="utf8")
    source = re.sub(
        r"/\* @include ([a-z0-9/.-]+) \*/",
        lambda match: (ROOT / "src" / match[1]).read_text(encoding="utf8").rstrip(),
        base,
    )
    if "@include" in source:
        raise ValueError("Unresolved source include")
    output.parent.mkdir(parents=True, exist_ok=True)
    version = re.search(r'const VIDEO_SAVE_POLICY = "([0-9.]+)";', source)[1]
    marker = '/* @save-mode */ "quality"'
    if source.count(marker) != 1:
        raise ValueError("Expected one save mode marker")
    config = (ROOT / "src/quantumult-x.conf").read_text(encoding="utf8")
    for mode, label, description in (
        ("quality", "画质优先版", "优先较高视频规格，同规格选较高视频码率"),
        ("space", "省空间版", "优先较高视频规格，同规格选较小文件"),
    ):
        built = source.replace(marker, f'/* @save-mode */ "{mode}"')
        script_file = f"xhs-save-{mode}-v{version}.js"
        subscription = f"Xiaohongshu-{'Quality' if mode == 'quality' else 'Space'}.conf"
        for target in [output if mode == "quality" else output.with_name("xhs-space-preview.js"), output.with_name(script_file)]:
            target.write_text(built, encoding="utf8", newline="\n")
        rendered = config.replace("@VERSION@", version).replace("@LABEL@", label).replace("@DESCRIPTION@", description)
        rendered = rendered.replace("@SCRIPT_FILE@", script_file).replace("@SUBSCRIPTION@", subscription)
        output.with_name(subscription).write_text(rendered, encoding="utf8", newline="\n")
        if mode == "quality":
            output.with_name("Xiaohongshu-Merged.conf").write_text(rendered.replace(subscription, "Xiaohongshu-Merged.conf"), encoding="utf8", newline="\n")
    # 兼容旧手动任务的本地测试；两份新订阅均不调用、不自动通知此任务。
    task = output.with_name("xhs-quality-candidates.js")
    task.write_text((ROOT / "src/video-save/candidate-task.js").read_text(encoding="utf8"), encoding="utf8", newline="\n")
    print(f"Built v{version} quality/space scripts and subscriptions; no remote writes.")


if __name__ == "__main__":
    main()
