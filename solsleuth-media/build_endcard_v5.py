#!/usr/bin/env python3
"""Static end card for SolSleuth v5 — ONE frame, ZERO motion.

v5 rule: no stagger, no fade, no zoom. All elements are drawn at full
opacity in a single PIL frame and held still for the full 4 s.
Same design/positions as v4.1 (which the user never objected to):
  1280x720, BG (11,15,14), lime rule 200px at y=218-222 x=540,
  "SolSleuth" DejaVuSans-Bold 84 lime at y=240,
  URLs DejaVuSans 30 white at y=370 / y=422,
  "Powered by CoinGecko API" DejaVuSans 24 (199,210,222) at y=500.
Output: endcard-v5.mp4 (1280x720, 30fps, 4.0s, silent).
"""
import os
import subprocess

from PIL import Image, ImageDraw, ImageFont

FFMPEG = "/usr/bin/ffmpeg"
MEDIA = os.path.expanduser("~/workspace/research/longtail/solsleuth-media")
OUT = os.path.join(MEDIA, "endcard-v5.mp4")
PNG = os.path.join(MEDIA, "endcard-v5.png")
W, H = 1280, 720
FPS = 30
DUR = 4.0
LIME = (184, 241, 53)
BG = (11, 15, 14)


def main():
    dej_b = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
    dej = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
    f_title = ImageFont.truetype(dej_b, 84)
    f_url = ImageFont.truetype(dej, 30)
    f_pow = ImageFont.truetype(dej, 24)

    frame = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(frame)
    # lime rule, full width from frame one
    d.rectangle([540, 218, 540 + 200, 222], fill=LIME)
    # title, full opacity
    txt = "SolSleuth"
    tw = d.textlength(txt, font=f_title)
    d.text(((W - tw) / 2, 240), txt, font=f_title, fill=LIME)
    # URLs, full opacity
    for i, line in enumerate(["github.com/Rizbartg13/solsleuth",
                              "solsleuth-xi.vercel.app"]):
        lw = d.textlength(line, font=f_url)
        d.text(((W - lw) / 2, 370 + i * 52), line, font=f_url,
               fill=(255, 255, 255))
    # attribution, full opacity
    p = "Powered by CoinGecko API"
    pw = d.textlength(p, font=f_pow)
    d.text(((W - pw) / 2, 500), p, font=f_pow, fill=(199, 210, 222))
    frame.save(PNG)

    subprocess.run([FFMPEG, "-v", "error", "-y", "-loop", "1", "-i", PNG,
                    "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
                    "-pix_fmt", "yuv420p", "-r", str(FPS), "-t", str(DUR),
                    OUT], check=True)
    print(f"endcard-v5 -> {OUT} (static, {DUR}s)")


if __name__ == "__main__":
    main()
