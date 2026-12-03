#!/usr/bin/env python3
"""品牌图标优化：把官方标准色 PNG 套件压到 web 可用体积。

背景
----
官方 SVG（校徽-标准绿.svg）是 3.3MB 的「PNG 转 base64 塞进 SVG 壳」——
`path` 元素为 0，实质仍是位图，不能当矢量图标用。因此改从 512 RGB** 的
PNG 源压出各尺寸图标。

体积瓶颈与解法
--------------
校徽只有「绿 + 白 + 透明」，但源图带抗锯齿渐变（2.3 万色）且 alpha 是
8 位通道：
  · 直接量化后 `convert("RGBA")` → alpha 展开成 8 位 → PNG 反而 52KB
  · 保存为 **P 模式（调色板）** → 调色板同时承载 RGB 与透明度索引 → 14.6KB

实测（512 源 → 256px/64 色）：708KB 全套降到 92KB（-87%）。

用法
----
  python3 -I scripts/optimize-brand-icons.py
  python3 -I scripts/optimize-brand-icons.py --src-dir /path/to/套件

前置：Pillow（本仓 devDependencies 之外的运行时依赖，按需 pip install pillow）
"""
import argparse
import os
import sys

from PIL import Image

DEFAULT_SRC = "/Users/simon/Desktop/web-logo/01-校徽印章"
OUT_DIR = os.path.join(os.path.dirname(__file__), "..", "public", "brand", "tgc")

# (目标尺寸, 调色板色数, 输出文件名)
#   logo        最大显示 48px（header size-10=40px、admin size-8=32px），
#               256px 即 5.3x 超采样，放大场景也不糊
#   favicon-512 PWA/桌面图标
PLAN = [
    (256, 64, "logo.png"),
    (512, 256, "favicon-512.png"),
    (180, 64, "favicon-180.png"),
    (64, 64, "favicon-64.png"),
    (32, 32, "favicon-32.png"),
]


def optimize(src: Image.Image, size: int, colors: int) -> Image.Image:
    """缩放到 size 后量化到 colors 色，返回 P 模式图像（保留透明）。"""
    img = src if src.size == (size, size) else src.resize((size, size), Image.LANCZOS)
    # 关键：dither=NONE 避免噪点（校徽是纯色块，抖动只会增加体积与杂质）
    return img.quantize(
        colors=colors,
        method=Image.Quantize.FASTOCTREE,
        dither=Image.Dither.NONE,
    )


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--src-dir", default=DEFAULT_SRC, help="标准色 PNG 套件目录")
    ap.add_argument("--src-name", default="校徽-标准绿-512.png", help="源文件名")
    a = ap.parse_args()

    src_path = os.path.join(a.src_dir, a.src_name)
    if not os.path.exists(src_path):
        print(f"[error] 源文件不存在：{src_path}", file=sys.stderr)
        return 2

    out_dir = os.path.abspath(OUT_DIR)
    os.makedirs(out_dir, exist_ok=True)

    src = Image.open(src_path).convert("RGBA")
    print(f"源：{src_path}  {src.size[0]}×{src.size[1]}")

    print(f"输出目录：{out_dir}")
    total = 0
    for size, colors, name in PLAN:
        img = optimize(src, size, colors)
        path = os.path.join(out_dir, name)
        img.save(path, optimize=True)
        b = os.path.getsize(path)
        total += b
        print(f"  {name:<20} {size:>3}px × {colors:>3}色  mode={img.mode}  {b/1024:6.1f} KB")
    print(f"  {'合计':<20}                        {total/1024:6.1f} KB")

    # 源套件里若还有其它尺寸的同名 favicon，提示用 512 源派生即可
    print("\n注：logo.svg 为手工维护的矢量兜底（几何近似，不含环绕文字），本脚本不覆盖它。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
