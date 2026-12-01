"""从独立源模块构建 QX 单文件及候选查看任务；只写本地预览，不发布。"""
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
    output.write_text(source, encoding="utf8", newline="\n")
    task = output.with_name("xhs-quality-candidates.js")
    task.write_text((ROOT / "src/video-save/candidate-task.js").read_text(encoding="utf8"), encoding="utf8", newline="\n")
    print(f"Built {output.name} ({len(source.encode('utf8'))} bytes), {task.name}; no remote writes.")


if __name__ == "__main__":
    main()
