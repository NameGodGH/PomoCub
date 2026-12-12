# -*- coding: utf-8 -*-
"""Draw NSIS installer brand bitmaps (build/installerSidebar.bmp + installerHeader.bmp).

Usage: python scripts/draw-nsis-art.py
Outputs: build/installerSidebar.bmp (164x314), build/installerHeader.bmp (150x57).
Requires Pillow. Fonts: Microsoft YaHei (msyh/msyhbd).
"""
import os

from PIL import Image, ImageDraw, ImageFont

BRAND = (255, 107, 87)      # #ff6b57 tomato red
BRAND_DARK = (232, 84, 66)
CREAM = (255, 250, 247)
INK = (61, 44, 40)
SUB = (150, 120, 112)
LEAF = (76, 175, 80)

MSYH = "C:/Windows/Fonts/msyh.ttc"
MSYH_B = "C:/Windows/Fonts/msyhbd.ttc"


def tomato(d, cx, cy, r, body=BRAND, leaf=LEAF, shine=True):
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=body)
    lr = max(2, int(r * 0.42))
    d.ellipse([cx - lr, cy - r - lr, cx + lr, cy - r + lr], fill=leaf)
    d.line([cx, cy - r - lr, cx, cy - r - lr * 2], fill=leaf, width=max(2, r // 6))
    if shine:
        sr = max(1, int(r * 0.22))
        sx, sy = cx - int(r * 0.45), cy - int(r * 0.45)
        d.ellipse([sx - sr, sy - sr, sx + sr, sy + sr], fill=(255, 255, 255))


def center_text(d, w, y, text, font, fill):
    tw = d.textlength(text, font=font)
    d.text(((w - tw) / 2, y), text, font=font, fill=fill)


def main():
    out_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "build")
    os.makedirs(out_dir, exist_ok=True)

    # sidebar 164x314 (assisted installer)
    W, H = 164, 314
    img = Image.new("RGB", (W, H), CREAM)
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, W, 150], fill=BRAND)
    tomato(d, W // 2, 78, 40, body=(255, 255, 255))
    tomato(d, W // 2, 78, 33)
    tomato(d, 24, 124, 8, body=(255, 190, 180))
    tomato(d, 140, 120, 6, body=(255, 190, 180))
    tomato(d, 34, 28, 5, body=(255, 190, 180))
    tomato(d, 132, 32, 7, body=(255, 190, 180))
    f_title = ImageFont.truetype(MSYH_B, 30)
    f_sub = ImageFont.truetype(MSYH, 13)
    f_small = ImageFont.truetype(MSYH, 12)
    center_text(d, W, 170, "小熊番茄", f_title, INK)
    center_text(d, W, 210, "为高考生打造的专注番茄钟", f_sub, SUB)
    y = 240
    for c in ["专注计时", "复习计划", "日报周报"]:
        tw = d.textlength(c, font=f_small)
        x = (W - (tw + 30)) / 2
        d.rounded_rectangle([x, y, x + tw + 30, y + 20], radius=10, fill=(255, 233, 228), outline=(255, 197, 188))
        tomato(d, x + 13, y + 11, 5, shine=False)
        d.text((x + 22, y + 3), c, font=f_small, fill=BRAND_DARK)
        y += 26
    img.save(os.path.join(out_dir, "installerSidebar.bmp"))

    # header 150x57 (assisted installer page header)
    W2, H2 = 150, 57
    img2 = Image.new("RGB", (W2, H2), CREAM)
    d2 = ImageDraw.Draw(img2)
    d2.rectangle([0, 0, 46, 57], fill=BRAND)
    tomato(d2, 23, 30, 14, body=(255, 255, 255))
    tomato(d2, 23, 30, 11)
    f_h = ImageFont.truetype(MSYH_B, 20)
    d2.text((56, 17), "小熊番茄", font=f_h, fill=INK)
    img2.save(os.path.join(out_dir, "installerHeader.bmp"))
    print("OK:", out_dir)


if __name__ == "__main__":
    main()
