#!/usr/bin/env python3
"""Assemble SolSleuth demo v5 — PLAIN SCREEN RECORDING, ZERO EFFECTS.

User rejected v4.4: drift/zoom/push-in/stagger are NGIDE; the judge
never asked for those effects. v5 rules (binding):
  - NO drift, NO zoom, NO push-in, NO pan, NO stagger, NO fade,
    NO crossfade. Straight cut between segments.
  - Every clip is a RAW span of a take: one FIXED crop window
    1440x720 per segment (uniform scale 0.8889 -> 1280x640), position
    NEVER moves during a segment. In-take scrolling (page scrolled
    during recording) is real motion and is allowed; the crop is fixed.
  - Opening: first frame is already the app (no fade). End card: one
    static solid PIL frame (build_endcard_v5.py), 4 s still.
  - Subtitles: 80 px letterbox strip below 1280x640 footage
    (total 1280x720), font 17, text = subs-v3.srt verbatim.
  - Only allowed motion = real mouse cursor from the take + real page
    changes (click, type, scroll).

S1 CORRECTION (6 Dec 22:33, parent precision correction from the
official judge pages): S1 is NOT a verdict card. S1 v5 = HERO/SEARCH
screen. s1-result-first-v43.mkv (opens on the BONK CAUTION card) is
NOT used. S1 uses the re-recorded hero take s1-hero-v5.mkv (hero
screen, empty search box, cursor parked at (720,425), 22.07 s).
Narration S1 stays the same problem sentences. S2-S6 use the v43
takes as in v4.3.

Segment plan (spans = v4.3 spans, drift/zoom clips replaced by raw
take spans; S4 raw clip shortened 0.40 s to fix v4.3's R7 overlap,
b2 extended +0.40 s to 55.36 to recover it):
  S1 15.93s  s1-hero-v5.mkv       4.05-19.98            win_y=0
  S2 19.33s  s2-search-v43.mkv    3.01-12.95, 12.95-14.19,
                                  14.19-16.76, 17.09-22.67  win_y=0
  S3 39.17s  s3-evidence-v43.mkv  8.70-11.79, 11.79-13.79,
                                  15.79-18.99, 19.00-21.49, 21.49-23.89,
                                  23.89-26.89, 29.59-31.49, 31.49-34.99,
                                  34.99-39.89, 40.49-45.39, 50.56-52.78,
                                  52.58-55.08, 55.08-56.06, 71.90-73.30,
                                  73.30-73.98              win_y=130
  S4 38.52s  s4-abstention-v43.mkv 8.71-10.51, 10.51-14.81,
                                  20.42-27.33, 29.33-40.50, 41.02-55.36
                                                            win_y=81
  S5 17.47s  s5-watchlist-v43.mkv 8.77-22.20, 22.20-26.24  win_y=0
  S6 19.49s  s6-evaluation-v43.mkv 19.41-20.21, 21.57-24.57,
                                  24.57-27.58, 31.19-39.47, 40.03-42.03,
                                  44.25-46.65              win_y=0
Total video 149.91s + end card 4.0s = 153.91s.
Narration starts: 0.5, 15.93, 35.30, 75.07, 112.99, 130.46.
Audio sync assert |narration end - segment video end| < 0.6 (v4.3).

win_y decisions (measured from probe frames, see verify-v5/):
  S1=0   brand bar + "SOLANA MAINNET" pill + hero + empty search + tabs.
         Residual: magnifier-icon top sliver at bottom edge (decorative).
  S2=0   pill visible (take 3.6-9) + full mint visible in the verdict
         header (take 17.7-22.7). "Choose the exact mint" heading is
         fully below the window at t=9 (clean omission, no straddle).
         Residual: magnifier-icon sliver at opening; coverage-notes
         footer below fold at tail (v4.2/v4.3 R3).
  S3=130 footer "Powered by CoinGecko API" fully visible at take
         ~50.5-53.5 (video ~66.7-69.8); ~10 JSON lines visible at the
         raw-response expansion (vs 2 at win_y=0); verdict card fully
         readable during the hold ("?" icon top row 131 >= 130).
         Residual: coverage-notes line 1 straddled to its bottom 3 px
         during the metrics hold (video ~43.6-51.5); JSON body below
         fold after the first ~10 lines.
  S4=81  mint ...12 fully visible (glyphs 82-88) + ABSTAIN card +
         11/12 table rows (through Freeze authority, glyphs 790-800
         fully inside). Residual: Army name bottom ~6 px cut during
         the a-clip (video ~85-92); last 2 table rows (honeypot,
         GeckoTerminal) below fold at b2; "Unknown token" words above
         the window (clean omission, mint visible instead).
  S5=0   "Added locally..." banner fully visible (the S5 proof moment)
         + tabs "Watchlist 1" + Bonk row + "No changes recorded."
         Residual: 3 px sliver of the search-box "Bonk" text at the
         top edge during take ~15-22 (video ~119-126); app footer
         below the take frame (visible instead in S3 + on end card).
  S6=0   "Added locally..." banner + tabs "Watchlist 1" (honesty
         evidence) + heading + note + table (6 rows settled, all 10
         via the take's own scrolls) + closing brand/hero/search.
         Residual: rows pass through the bottom edge mid-glyph during
         the scroll700/scroll0 transits (real scroll motion).

v4.3/v4.4 files are NOT touched. Output:
solsleuth-demo-16x9-v5.mp4 (~154s, 1280x720, 30fps).
DO NOT change README, DO NOT commit/push, DO NOT upload/submit.
"""
import os
import subprocess
import sys

MEDIA = os.path.expanduser("~/workspace/research/longtail/solsleuth-media")
TAKES = os.path.join(MEDIA, "takes-raw-v3")
AUDIO = os.path.join(MEDIA, "audio")
OUT = os.path.join(MEDIA, "solsleuth-demo-16x9-v5.mp4")
SRT = os.path.join(MEDIA, "subs-v3.srt")  # REUSED as-is, never regenerated
ENDCARD = os.path.join(MEDIA, "endcard-v5.mp4")
FFMPEG = "/usr/bin/ffmpeg"
FFPROBE = "/usr/bin/ffprobe"

# (take, start, end, win_y) per segment. All spans are raw take time.
SEGMENTS = {
    "s1": [  # video 15.93s — HERO take, NOT the verdict card
        ("s1-hero-v5.mkv", 4.05, 19.98, 0),
    ],
    "s2": [  # video 19.33s
        ("s2-search-v43.mkv", 3.01, 12.95, 0),
        ("s2-search-v43.mkv", 12.95, 14.19, 0),
        ("s2-search-v43.mkv", 14.19, 16.76, 0),
        ("s2-search-v43.mkv", 17.09, 22.67, 0),
    ],
    "s3": [  # video 39.17s
        ("s3-evidence-v43.mkv", 8.70, 11.79, 130),
        ("s3-evidence-v43.mkv", 11.79, 13.79, 130),
        ("s3-evidence-v43.mkv", 15.79, 18.99, 130),
        ("s3-evidence-v43.mkv", 19.00, 21.49, 130),
        ("s3-evidence-v43.mkv", 21.49, 23.89, 130),
        ("s3-evidence-v43.mkv", 23.89, 26.89, 130),
        ("s3-evidence-v43.mkv", 29.59, 31.49, 130),
        ("s3-evidence-v43.mkv", 31.49, 34.99, 130),
        ("s3-evidence-v43.mkv", 34.99, 39.89, 130),
        ("s3-evidence-v43.mkv", 40.49, 45.39, 130),
        ("s3-evidence-v43.mkv", 50.56, 52.78, 130),
        ("s3-evidence-v43.mkv", 52.58, 55.08, 130),
        ("s3-evidence-v43.mkv", 55.08, 56.06, 130),
        ("s3-evidence-v43.mkv", 71.90, 73.30, 130),
        ("s3-evidence-v43.mkv", 73.30, 73.98, 130),
    ],
    "s4": [  # video 38.52s
        ("s4-abstention-v43.mkv", 8.71, 10.51, 81),
        ("s4-abstention-v43.mkv", 10.51, 14.81, 81),
        ("s4-abstention-v43.mkv", 20.42, 27.33, 81),
        ("s4-abstention-v43.mkv", 29.33, 40.50, 81),
        ("s4-abstention-v43.mkv", 41.02, 55.36, 81),
    ],
    "s5": [  # video 17.47s
        ("s5-watchlist-v43.mkv", 8.77, 22.20, 0),
        ("s5-watchlist-v43.mkv", 22.20, 26.24, 0),
    ],
    "s6": [  # video 19.49s
        ("s6-evaluation-v43.mkv", 19.41, 20.21, 0),
        ("s6-evaluation-v43.mkv", 21.57, 24.57, 0),
        ("s6-evaluation-v43.mkv", 24.57, 27.58, 0),
        ("s6-evaluation-v43.mkv", 31.19, 39.47, 0),
        ("s6-evaluation-v43.mkv", 40.03, 42.03, 0),
        ("s6-evaluation-v43.mkv", 44.25, 46.65, 0),
    ],
}
ORDER = ["s1", "s2", "s3", "s4", "s5", "s6"]

NARR = [
    ("narr-1-problem.mp3", 0.5),
    ("narr-2-search-v2.mp3", 15.93),
    ("narr-3-evidence.mp3", 35.30),
    ("narr-4-abstain.mp3", 75.07),
    ("narr-5-watchlist.mp3", 112.99),
    ("narr-6-evaluation.mp3", 130.46),
]
ENDCARD_DUR = 4.0


def probe_dur(path):
    r = subprocess.run([FFPROBE, "-v", "error", "-show_entries",
                        "format=duration", "-of", "csv=p=0", path],
                       capture_output=True, text=True)
    return float(r.stdout.strip())


def build_endcard():
    if os.path.exists(ENDCARD) and probe_dur(ENDCARD) >= ENDCARD_DUR - 0.05:
        print(f"endcard {ENDCARD} exists ({probe_dur(ENDCARD):.2f}s), reuse")
        return
    subprocess.run([sys.executable, os.path.join(MEDIA,
                                                 "build_endcard_v5.py")],
                   check=True)


def main():
    assert os.path.exists(SRT), f"subtitle file missing: {SRT}"
    assert os.path.exists(os.path.join(TAKES, "s1-hero-v5.mkv")), (
        "missing S1 hero take: s1-hero-v5.mkv")
    for seg in ORDER:
        for take, _, _, _ in SEGMENTS[seg]:
            assert os.path.exists(os.path.join(TAKES, take)), (
                f"missing take: {take}")
    build_endcard()

    v_starts, t = {}, 0.0
    for seg in ORDER:
        v_starts[seg] = t
        tot = sum(e - s for _, s, e, _ in SEGMENTS[seg])
        print(f"video {seg}: {tot:.2f}s (starts {t:.2f})")
        t += tot
    total_video = t
    total = total_video + ENDCARD_DUR
    print(f"total video {total_video:.2f}s + endcard {ENDCARD_DUR}s = "
          f"{total:.2f}s")
    for (mp3, start), seg in zip(NARR, ORDER):
        d = probe_dur(os.path.join(AUDIO, mp3))
        seg_end = v_starts[seg] + sum(e - s for _, s, e, _ in SEGMENTS[seg])
        print(f"audio {seg}: {mp3} {d:.3f}s at {start:.2f} -> ends "
              f"{start + d:.2f} (video seg ends {seg_end:.2f})")
        assert abs((start + d) - seg_end) < 0.6, (
            f"{seg}: narration ends {start + d:.2f} but video ends "
            f"{seg_end:.2f}")

    take_files = ["s1-hero-v5.mkv", "s2-search-v43.mkv",
                  "s3-evidence-v43.mkv", "s4-abstention-v43.mkv",
                  "s5-watchlist-v43.mkv", "s6-evaluation-v43.mkv"]
    cmd = [FFMPEG, "-v", "error", "-y"]
    for tf in take_files:
        cmd += ["-i", os.path.join(TAKES, tf)]
    cmd += ["-i", ENDCARD]
    n_vid = len(take_files) + 1
    for mp3, _ in NARR:
        cmd += ["-i", os.path.join(AUDIO, mp3)]

    fc = []
    vlabels = []
    vi = 0
    for seg in ORDER:
        for (src, s, e, win_y) in SEGMENTS[seg]:
            inp = take_files.index(src)
            # RAW span: fixed 1440x720 crop, uniform scale to 1280x640,
            # 80px black letterbox strip below (subtitles live there).
            base = (f"[{inp}:v]trim=start={s:.2f}:end={e:.2f},"
                    f"setpts=PTS-STARTPTS,fps=30,"
                    f"crop=1440:720:0:{win_y},scale=1280:640,"
                    f"setsar=1,format=yuv420p,"
                    f"pad=1280:720:0:0:black")
            fc.append(f"{base}[v{vi}]")
            vlabels.append(f"[v{vi}]")
            vi += 1
    n_clips = vi
    fc.append(f"[{len(take_files)}:v]setsar=1,setpts=PTS-STARTPTS"
              f"[v{n_clips}]")
    vlabels.append(f"[v{n_clips}]")
    concat_in = "".join(vlabels)
    # NO fades in v5: straight cuts, first frame is already the app.
    fc.append(
        f"{concat_in}concat=n={n_clips + 1}:v=1:a=0,"
        f"subtitles='{SRT}':force_style='Fontsize=17,PrimaryColour=&HFFFFFF,"
        f"OutlineColour=&H000000,BorderStyle=1,Outline=2,Alignment=2,MarginV=6',"
        f"format=yuv420p[outv]"
    )
    alabels = []
    for i, (mp3, start) in enumerate(NARR):
        ms = int(round(start * 1000))
        fc.append(f"[{n_vid + i}:a]adelay={ms}|{ms},aresample=48000[a{i}]")
        alabels.append(f"[a{i}]")
    fc.append(f"{''.join(alabels)}amix=inputs=6:normalize=0,"
              f"loudnorm=I=-16:TP=-1.5:LRA=11,apad,atrim=0:{total:.2f},"
              f"aresample=48000[outa]")
    cmd += ["-filter_complex", ";".join(fc),
            "-map", "[outv]", "-map", "[outa]",
            "-c:v", "libx264", "-preset", "medium", "-crf", "18",
            "-c:a", "aac", "-b:a", "160k",
            "-movflags", "+faststart", OUT]
    print("running ffmpeg assembly ...")
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        print(r.stderr[-4000:])
        sys.exit(1)
    print(f"DONE {OUT}  duration={probe_dur(OUT):.2f}s  "
          f"size={os.path.getsize(OUT)/1e6:.1f} MB")


if __name__ == "__main__":
    main()
