#!/usr/bin/env python3
"""
Generates an energetic, naturally modulated human-sounding launch voiceover
(en-US-AndrewNeural with per-line pacing + broadcast vocal EQ/compression) and
a sleek 120 BPM modern electronic launch score (matching Pulse's previous
electronic groove, dynamically ducked under the narrator).

Outputs:
  - video/public/audio/story-vo_1.wav .. story-vo_6.wav (mastered vocal lines)
  - video/public/audio/story-ambient-bed.wav (energetic 120 BPM launch score, auto-ducked)
  - video/public/audio/story-timing.json (exact frame timings for 60fps Remotion sync)
"""

import json
import math
import os
import random
import struct
import subprocess
import wave

SR = 48000
ROOT = os.path.join(os.path.dirname(__file__), "..")
AUDIO_DIR = os.path.join(ROOT, "public", "audio")
os.makedirs(AUDIO_DIR, exist_ok=True)

VOICE = "en-US-AndrewNeural"

# Punchy, excited, human-modulated launch script with per-line pacing & natural pauses
STORY_LINES = [
    {
        "id": "vo_1",
        "rate": "+7%",
        "gap_after_s": 0.42,
        "text": "What if you could message anyone, with zero internet?",
    },
    {
        "id": "vo_2",
        "rate": "+11%",
        "gap_after_s": 0.45,
        "text": "Texts, voice notes, photos, and full-quality files — all from one offline app!",
    },
    {
        "id": "vo_3",
        "rate": "+10%",
        "gap_after_s": 0.42,
        "text": "Just open Pulse! Nearby phones show up right around you, over Bluetooth and Wi-Fi.",
    },
    {
        "id": "vo_4",
        "rate": "+11%",
        "gap_after_s": 0.45,
        "text": "No accounts! No servers! You tap Accept, and it transfers right there!",
    },
    {
        "id": "vo_5",
        "rate": "+9%",
        "gap_after_s": 0.42,
        "text": "Zero signal on a flight, a trek, or a concert? You stay connected!",
    },
    {
        "id": "vo_6",
        "rate": "+8%",
        "gap_after_s": 1.40,
        "text": "Only possible on Pulse! Try it now on the Play Store!",
    },
]


def probe_duration(path: str) -> float:
    out = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            path,
        ],
        text=True,
    ).strip()
    return float(out)


def generate_vo_clips() -> tuple[list[dict], float]:
    meta = []
    cursor = 0.25  # Crisp immediate hook start!
    for line in STORY_LINES:
        raw_mp3 = os.path.join(AUDIO_DIR, f"story-{line['id']}-raw.mp3")
        wav_path = os.path.join(AUDIO_DIR, f"story-{line['id']}.wav")

        subprocess.run(
            [
                "uvx",
                "edge-tts",
                "--voice",
                VOICE,
                f"--rate={line['rate']}",
                "--text",
                line["text"],
                "--write-media",
                raw_mp3,
            ],
            check=True,
        )

        # Broadcast vocal polish: trim leading/trailing dead silence, warm EQ, crisp presence, gentle compression
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-loglevel",
                "error",
                "-i",
                raw_mp3,
                "-af",
                "silenceremove=start_periods=1:start_threshold=-45dB:stop_periods=-1:stop_duration=0.12:stop_threshold=-45dB,"
                "highpass=f=85,"
                "equalizer=f=220:t=q:w=1.0:g=1.6,"
                "equalizer=f=3400:t=q:w=1.2:g=2.4,"
                "acompressor=threshold=-16dB:ratio=2.4:attack=8:release=110:makeup=2,"
                "alimiter=limit=0.92",
                "-ar",
                str(SR),
                "-ac",
                "2",
                wav_path,
            ],
            check=True,
        )
        os.remove(raw_mp3)

        dur = probe_duration(wav_path)
        start_s = round(cursor, 3)
        end_s = round(start_s + dur, 3)
        entry = {
            "id": line["id"],
            "file": f"audio/story-{line['id']}.wav",
            "text": line["text"],
            "start_s": start_s,
            "duration_s": round(dur, 3),
            "end_s": end_s,
            "start_frame": round(start_s * 60),
            "end_frame": round(end_s * 60),
        }
        meta.append(entry)
        print(
            f"  [VO] {line['id']}: {start_s:.2f}s -> {end_s:.2f}s "
            f"({dur:.2f}s, frames {entry['start_frame']}..{entry['end_frame']})"
        )
        cursor = end_s + line["gap_after_s"]

    # Snap total duration to clean 0.5s beat boundary (120 BPM)
    total_dur = math.ceil(cursor * 2.0) / 2.0
    return meta, total_dur


# ---- Sleek 120 BPM Electronic Launch Score (matching Pulse's modern groove!) ----

def clamp(v: float, lo: float = -1.0, hi: float = 1.0) -> float:
    return lo if v < lo else (hi if v > hi else v)


def soft_clip(x: float) -> float:
    return math.tanh(x * 1.12) * 0.92


def add_stereo(L: list[float], R: list[float], start_s: float, samples: list[float], gain: float = 1.0, pan: float = 0.0):
    i0 = int(start_s * SR)
    gl = gain * math.cos((pan + 1.0) * math.pi * 0.25)
    gr = gain * math.sin((pan + 1.0) * math.pi * 0.25)
    nb = len(L)
    for i, s in enumerate(samples):
        k = i0 + i
        if 0 <= k < nb:
            L[k] += s * gl
            R[k] += s * gr


def synth_kick(dur: float = 0.30) -> list[float]:
    n = int(dur * SR)
    out = [0.0] * n
    phase = 0.0
    for i in range(n):
        t = i / SR
        freq = 44.0 + 102.0 * math.exp(-t * 34.0)
        phase += 2.0 * math.pi * freq / SR
        env = math.exp(-t * 12.0) * (1.0 - math.exp(-t * 440.0))
        click = math.exp(-t * 180.0) * math.sin(2.0 * math.pi * 920.0 * t) * 0.18
        out[i] = (math.sin(phase) * 0.95 + click) * env
    return out


def synth_sub_impact(dur: float = 1.35) -> list[float]:
    n = int(dur * SR)
    out = [0.0] * n
    phase = 0.0
    rng = random.Random(42)
    lp = 0.0
    for i in range(n):
        t = i / SR
        freq = 38.0 + 74.0 * math.exp(-t * 11.0)
        phase += 2.0 * math.pi * freq / SR
        env = math.exp(-t * 2.7) * (1.0 - math.exp(-t * 260.0))
        noise = rng.uniform(-1.0, 1.0)
        lp = lp * 0.85 + noise * 0.15
        burst = lp * math.exp(-t * 18.0) * 0.38
        out[i] = (math.sin(phase) * 0.85 + math.sin(phase * 2.0) * 0.15 + burst) * env
    return out


def synth_hihat(dur: float = 0.06, open_hat: bool = False) -> list[float]:
    n = int(dur * SR)
    out = [0.0] * n
    rng = random.Random(101 if not open_hat else 202)
    prev = prev2 = 0.0
    decay = 15.0 if open_hat else 60.0
    for i in range(n):
        t = i / SR
        w = rng.uniform(-1.0, 1.0)
        hp = w - 1.6 * prev + 0.65 * prev2
        prev2 = prev
        prev = w
        metal = math.sin(2.0 * math.pi * 6500.0 * t) * 0.14 + math.sin(2.0 * math.pi * 9400.0 * t) * 0.09
        env = math.exp(-t * decay) * (1.0 - math.exp(-t * 1200.0))
        out[i] = (hp * 0.34 + metal) * env
    return out


def synth_clap(dur: float = 0.16) -> list[float]:
    n = int(dur * SR)
    out = [0.0] * n
    rng = random.Random(303)
    bp = prev = 0.0
    for i in range(n):
        t = i / SR
        w = rng.uniform(-1.0, 1.0)
        hp = w - 0.85 * prev
        prev = w
        bp = bp * 0.7 + hp * 0.3
        burst = sum(math.exp(-(t - d) * 145.0) * 0.65 for d in (0.0, 0.011, 0.022) if t >= d)
        tail = math.exp(-max(0.0, t - 0.022) * 24.0) * 0.6 if t >= 0.022 else 0.0
        out[i] = bp * (burst + tail) * 0.72
    return out


def synth_pluck(freq: float, dur: float = 0.28) -> list[float]:
    n = int(dur * SR)
    out = [0.0] * n
    for i in range(n):
        t = i / SR
        env = math.exp(-t * 10.5) * (1.0 - math.exp(-t * 580.0))
        bright = math.exp(-t * 20.0)
        out[i] = (
            math.sin(2.0 * math.pi * freq * t) * 0.66
            + math.sin(2.0 * math.pi * freq * 2.0 * t) * 0.24 * bright
            + math.sin(2.0 * math.pi * freq * 3.0 * t) * 0.10 * bright
        ) * env
    return out


def synth_bass(freq: float, dur: float = 0.85) -> list[float]:
    n = int(dur * SR)
    out = [0.0] * n
    for i in range(n):
        t = i / SR
        atk = 1.0 - math.exp(-t * 130.0)
        rel = min(1.0, max(0.0, (dur - t) / 0.05))
        env = atk * rel * (0.65 + 0.35 * math.exp(-t * 5.0))
        harm = math.exp(-t * 8.0)
        out[i] = (
            math.sin(2.0 * math.pi * freq * t) * 0.80
            + math.sin(2.0 * math.pi * freq * 2.0 * t) * 0.26 * (0.35 + 0.65 * harm)
            + math.sin(2.0 * math.pi * freq * 3.0 * t) * 0.09 * harm
        ) * env
    return out


def synth_pad(freqs: list[float], dur: float, attack: float = 0.5, release: float = 1.1) -> list[float]:
    n = int(dur * SR)
    out = [0.0] * n
    inv = 1.0 / max(1, len(freqs))
    for i in range(n):
        t = i / SR
        a = min(1.0, t / max(0.02, attack))
        r = min(1.0, max(0.0, (dur - t) / max(0.02, release)))
        env = (a * a * (3 - 2 * a)) * (r * r * (3 - 2 * r))
        s = 0.0
        for idx, f in enumerate(freqs):
            det = 1.0 + 0.0025 * (idx - 1.5)
            s += math.sin(2.0 * math.pi * f * det * t) * 0.74
            s += math.sin(2.0 * math.pi * f * 2.0 * det * t) * 0.14
        out[i] = s * inv * env
    return out


def synth_riser(dur: float = 1.4) -> list[float]:
    n = int(dur * SR)
    out = [0.0] * n
    rng = random.Random(77)
    phase = lp = 0.0
    for i in range(n):
        t = i / SR
        u = t / dur
        freq = 140.0 * (4.0 ** u)
        phase += 2.0 * math.pi * freq / SR
        w = rng.uniform(-1.0, 1.0)
        alpha = 0.02 + 0.34 * (u * u)
        lp = lp * (1.0 - alpha) + w * alpha
        env = (u ** 2.1) * (1.0 - math.exp(-(dur - t) * 45.0))
        out[i] = (math.sin(phase) * 0.34 + lp * 0.66) * env
    return out


def generate_energetic_score(total_dur: float, vo_meta: list[dict]):
    n = int(total_dur * SR)
    L, R = [0.0] * n, [0.0] * n

    beat = 0.5  # 120 BPM
    drop_t = max(2.5, round(vo_meta[1]["start_s"] * 2.0) / 2.0 - 0.15)  # Drop lands right as Act 2 opens!
    outro_t = vo_meta[5]["start_s"]

    kick = synth_kick(0.30)
    hat_c = synth_hihat(0.055, False)
    hat_o = synth_hihat(0.14, True)
    clap = synth_clap(0.16)
    impact = synth_sub_impact(1.35)

    # Act 1 Hook tension + sleek heartbeat + riser into Act 2 drop
    add_stereo(L, R, 0.0, synth_pad([73.42, 146.83, 220.0, 293.66], drop_t + 0.4, 0.2, 0.5), 0.22, 0.0)
    t_hb = 0.0
    while t_hb < drop_t - 0.3:
        add_stereo(L, R, t_hb, kick, 0.40, 0.0)
        t_hb += 1.0
    add_stereo(L, R, max(0.0, drop_t - 1.45), synth_riser(1.45), 0.46, 0.0)

    # THE DROP as Act 2 orbital world opens!
    add_stereo(L, R, drop_t, impact, 0.64, 0.0)

    # Driving modern electronic groove from drop_t to outro_t
    # Uplifting, sleek Dm9 -> Bbmaj7 -> C6 -> Am7 progression
    prog = [
        (73.42, [146.83, 220.0, 261.63, 329.63]),
        (58.27, [116.54, 174.61, 220.0, 293.66]),
        (65.41, [130.81, 196.0, 261.63, 329.63]),
        (55.00, [110.0, 164.81, 220.0, 293.66]),
    ]
    bar_idx = 0
    t_bar = drop_t
    while t_bar < outro_t - 0.2:
        bass_f, pad_freqs = prog[bar_idx % len(prog)]
        bar_len = min(4.0, outro_t - t_bar + 0.4)
        add_stereo(L, R, t_bar, synth_pad(pad_freqs, bar_len, 0.35, 0.8), 0.20, 0.0)
        for off in (0.0, 1.0, 2.0, 3.0):
            if t_bar + off < outro_t - 0.1:
                add_stereo(L, R, t_bar + off, synth_bass(bass_f, 0.88), 0.38, 0.0)
        t_bar += 4.0
        bar_idx += 1

    # Crisp 120 BPM drums (kick, studio clap on 2 & 4, syncopated stereo hats)
    b = 0
    t = drop_t
    while t < outro_t - 0.15:
        add_stereo(L, R, t, kick, 0.58, 0.0)
        if b % 2 == 1:
            add_stereo(L, R, t, clap, 0.32, 0.05)
        add_stereo(L, R, t + 0.25, hat_o if b % 4 == 3 else hat_c, 0.22, -0.18 if b % 2 == 0 else 0.18)
        add_stereo(L, R, t + 0.125, hat_c, 0.09, 0.12)
        add_stereo(L, R, t + 0.375, hat_c, 0.09, -0.12)
        t += beat
        b += 1

    # Sparkling stereo plucky synth arpeggio (keeps it lively & modern!)
    arp = [293.66, 349.23, 440.0, 523.25, 587.33, 523.25, 440.0, 349.23]
    t = drop_t
    idx = 0
    while t < outro_t - 0.1:
        pan = -0.35 if idx % 2 == 0 else 0.35
        add_stereo(L, R, t, synth_pluck(arp[idx % len(arp)], 0.26), 0.14, pan)
        t += 0.25
        idx += 1

    # Act 6 Grand Play Store Finale resolve (clean impact + euphoric bright chord + sparkle arpeggio!)
    add_stereo(L, R, outro_t, impact, 0.60, 0.0)
    add_stereo(
        L,
        R,
        outro_t,
        synth_pad([73.42, 146.83, 220.0, 293.66, 349.23, 440.0], max(1.5, total_dur - outro_t), 0.15, 1.4),
        0.30,
        0.0,
    )
    add_stereo(L, R, outro_t, synth_pluck(587.33, 0.7), 0.20, -0.25)
    add_stereo(L, R, outro_t + 0.22, synth_pluck(880.0, 0.8), 0.20, 0.25)
    add_stereo(L, R, outro_t + 0.44, synth_pluck(1174.66, 1.0), 0.18, 0.0)

    # Smart sidechain-style ducking whenever the narrator speaks so voiceover pops cleanly!
    for i in range(n):
        ts = i / SR
        duck = 1.0
        for v in vo_meta:
            s0 = v["start_s"] - 0.08
            s1 = v["end_s"] + 0.14
            if s0 <= ts <= s1:
                if ts < v["start_s"]:
                    u = (ts - s0) / 0.08
                    duck = min(duck, 1.0 - 0.44 * u)
                elif ts > v["end_s"]:
                    u = (s1 - ts) / 0.14
                    duck = min(duck, 1.0 - 0.44 * u)
                else:
                    duck = min(duck, 0.56)
        tail = 1.0 if ts < total_dur - 1.2 else max(0.0, (total_dur - ts) / 1.2)
        L[i] *= duck * tail
        R[i] *= duck * tail

    out_path = os.path.join(AUDIO_DIR, "story-ambient-bed.wav")
    frames = bytearray(n * 4)
    for i in range(n):
        l_i = int(clamp(soft_clip(L[i])) * 32767)
        r_i = int(clamp(soft_clip(R[i])) * 32767)
        struct.pack_into("<hh", frames, i * 4, l_i, r_i)
    with wave.open(out_path, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(bytes(frames))
    print(f"  [BED] wrote energetic story-ambient-bed.wav ({total_dur:.2f}s, drop@{drop_t:.2f}s)")


if __name__ == "__main__":
    print("Generating energetic PulseStory launch voiceover + 120 BPM groove score...")
    vo_meta, total_dur = generate_vo_clips()
    generate_energetic_score(total_dur, vo_meta)

    timing_path = os.path.join(AUDIO_DIR, "story-timing.json")
    with open(timing_path, "w") as f:
        json.dump(
            {
                "voice": VOICE,
                "total_duration_s": total_dur,
                "total_frames_60fps": round(total_dur * 60),
                "lines": vo_meta,
            },
            f,
            indent=2,
        )
    print(f"  [META] wrote story-timing.json (total {total_dur:.2f}s = {round(total_dur * 60)} frames)")
