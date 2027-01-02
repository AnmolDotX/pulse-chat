#!/usr/bin/env python3
"""
Synthesizes studio-grade, beat-locked music beds and UI/transition SFX for the
Pulse promotional videos (9:16 Short @ 120 BPM & 16:9 Launch Trailer @ 118 BPM).

Pure Python stdlib (math, struct, wave, random) — zero external dependencies.
Output: 48 kHz 16-bit Stereo WAV files in video/public/audio/.
"""

import math
import os
import random
import struct
import wave

SR = 48000
OUT_DIR = os.path.join(os.path.dirname(__file__), "..", "public", "audio")
os.makedirs(OUT_DIR, exist_ok=True)


def clamp(v: float, lo: float = -1.0, hi: float = 1.0) -> float:
    return lo if v < lo else (hi if v > hi else v)


def soft_clip(x: float) -> float:
    return math.tanh(x * 1.15) * 0.92


def write_wav(filename: str, left: list[float], right: list[float] | None = None):
    if right is None:
        right = left
    n = len(left)
    path = os.path.join(OUT_DIR, filename)
    frames = bytearray(n * 4)
    for i in range(n):
        l = int(clamp(soft_clip(left[i])) * 32767)
        r = int(clamp(soft_clip(right[i])) * 32767)
        struct.pack_into("<hh", frames, i * 4, l, r)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(bytes(frames))
    print(f"  wrote {filename} ({n / SR:.2f}s)")


def make_buf(duration: float) -> tuple[list[float], list[float]]:
    n = int(duration * SR)
    return [0.0] * n, [0.0] * n


def add_mono(L: list[float], R: list[float], start_s: float, samples: list[float], gain: float = 1.0, pan: float = 0.0):
    idx0 = int(start_s * SR)
    gl = gain * math.cos((pan + 1.0) * math.pi * 0.25)
    gr = gain * math.sin((pan + 1.0) * math.pi * 0.25)
    n_buf = len(L)
    for i, s in enumerate(samples):
        idx = idx0 + i
        if 0 <= idx < n_buf:
            L[idx] += s * gl
            R[idx] += s * gr


def synth_kick(dur: float = 0.32, f_start: float = 148.0, f_end: float = 42.0) -> list[float]:
    n = int(dur * SR)
    out = [0.0] * n
    phase = 0.0
    for i in range(n):
        t = i / SR
        freq = f_end + (f_start - f_end) * math.exp(-t * 34.0)
        phase += 2.0 * math.pi * freq / SR
        env = math.exp(-t * 11.5) * (1.0 - math.exp(-t * 450.0))
        click = math.exp(-t * 180.0) * math.sin(2.0 * math.pi * 900.0 * t) * 0.22
        out[i] = (math.sin(phase) * 0.95 + click) * env
    return out


def synth_sub_impact(dur: float = 1.45) -> list[float]:
    n = int(dur * SR)
    out = [0.0] * n
    phase = 0.0
    rng = random.Random(42)
    lp = 0.0
    for i in range(n):
        t = i / SR
        freq = 36.0 + 78.0 * math.exp(-t * 10.0)
        phase += 2.0 * math.pi * freq / SR
        env = math.exp(-t * 2.5) * (1.0 - math.exp(-t * 280.0))
        noise = rng.uniform(-1.0, 1.0)
        lp = lp * 0.85 + noise * 0.15
        burst = lp * math.exp(-t * 18.0) * 0.45
        out[i] = (math.sin(phase) * 0.85 + math.sin(phase * 2.0) * 0.18 + burst) * env
    return out


def synth_hihat(dur: float = 0.065, open_hat: bool = False) -> list[float]:
    n = int(dur * SR)
    out = [0.0] * n
    rng = random.Random(101 if not open_hat else 202)
    prev = 0.0
    prev2 = 0.0
    decay = 14.0 if open_hat else 58.0
    for i in range(n):
        t = i / SR
        w = rng.uniform(-1.0, 1.0)
        # 2-pole simple high-pass for metallic crispness
        hp = w - 1.6 * prev + 0.65 * prev2
        prev2 = prev
        prev = w
        metal = math.sin(2.0 * math.pi * 6400.0 * t) * 0.15 + math.sin(2.0 * math.pi * 9200.0 * t) * 0.1
        env = math.exp(-t * decay) * (1.0 - math.exp(-t * 1200.0))
        out[i] = (hp * 0.35 + metal) * env
    return out


def synth_clap(dur: float = 0.18) -> list[float]:
    n = int(dur * SR)
    out = [0.0] * n
    rng = random.Random(303)
    bp = 0.0
    prev = 0.0
    for i in range(n):
        t = i / SR
        w = rng.uniform(-1.0, 1.0)
        hp = w - 0.85 * prev
        prev = w
        bp = bp * 0.7 + hp * 0.3
        # Triple micro-burst envelope like an 808/909 studio clap
        burst = 0.0
        for d in (0.0, 0.011, 0.022):
            if t >= d:
                burst += math.exp(-(t - d) * 140.0) * 0.65
        tail = math.exp(-max(0.0, t - 0.022) * 22.0) * 0.65 if t >= 0.022 else 0.0
        out[i] = bp * (burst + tail) * 0.75
    return out


def synth_pluck(freq: float, dur: float = 0.28) -> list[float]:
    n = int(dur * SR)
    out = [0.0] * n
    for i in range(n):
        t = i / SR
        env = math.exp(-t * 11.0) * (1.0 - math.exp(-t * 600.0))
        bright = math.exp(-t * 22.0)
        s = (
            math.sin(2.0 * math.pi * freq * t) * 0.65
            + math.sin(2.0 * math.pi * freq * 2.0 * t) * 0.25 * bright
            + math.sin(2.0 * math.pi * freq * 3.0 * t) * 0.12 * bright
        )
        out[i] = s * env
    return out


def synth_bass_note(freq: float, dur: float = 0.45) -> list[float]:
    n = int(dur * SR)
    out = [0.0] * n
    for i in range(n):
        t = i / SR
        attack = 1.0 - math.exp(-t * 140.0)
        release = min(1.0, max(0.0, (dur - t) / 0.04))
        env = attack * release * (0.65 + 0.35 * math.exp(-t * 5.0))
        harm = math.exp(-t * 8.0)
        s = (
            math.sin(2.0 * math.pi * freq * t) * 0.80
            + math.sin(2.0 * math.pi * freq * 2.0 * t) * 0.28 * (0.35 + 0.65 * harm)
            + math.sin(2.0 * math.pi * freq * 3.0 * t) * 0.10 * harm
        )
        out[i] = s * env
    return out


def synth_pad_chord(freqs: list[float], dur: float, attack_s: float = 0.6, release_s: float = 1.2) -> list[float]:
    n = int(dur * SR)
    out = [0.0] * n
    inv_k = 1.0 / max(1, len(freqs))
    for i in range(n):
        t = i / SR
        a = min(1.0, t / max(0.01, attack_s))
        r = min(1.0, max(0.0, (dur - t) / max(0.01, release_s)))
        env = (a * a * (3 - 2 * a)) * (r * r * (3 - 2 * r))
        s = 0.0
        for j, f in enumerate(freqs):
            detune = 1.0 + 0.0028 * (j - 1.5)
            lfo = 1.0 + 0.0012 * math.sin(2.0 * math.pi * 0.45 * t + j)
            s += math.sin(2.0 * math.pi * f * detune * lfo * t) * 0.72
            s += math.sin(2.0 * math.pi * f * 2.0 * detune * t) * 0.16
        out[i] = s * inv_k * env
    return out


def synth_riser(dur: float = 1.8) -> list[float]:
    n = int(dur * SR)
    out = [0.0] * n
    rng = random.Random(77)
    phase = 0.0
    lp = 0.0
    for i in range(n):
        t = i / SR
        u = t / dur
        freq = 120.0 * (4.5 ** u)
        phase += 2.0 * math.pi * freq / SR
        w = rng.uniform(-1.0, 1.0)
        alpha = 0.02 + 0.35 * (u * u)
        lp = lp * (1.0 - alpha) + w * alpha
        env = (u ** 2.2) * (1.0 - math.exp(-(dur - t) * 45.0))
        out[i] = (math.sin(phase) * 0.35 + lp * 0.65) * env
    return out


# ---- Individual SFX files ----

def generate_sfx():
    # 1. Tactile toggle switch click (Airplane Mode ON)
    n = int(0.18 * SR)
    L = [0.0] * n
    for i in range(n):
        t = i / SR
        c1 = math.sin(2.0 * math.pi * 1650.0 * t) * math.exp(-t * 140.0) * 0.65
        c2 = math.sin(2.0 * math.pi * 880.0 * max(0.0, t - 0.025)) * math.exp(-max(0.0, t - 0.025) * 95.0) * (1.0 if t >= 0.025 else 0.0) * 0.5
        L[i] = c1 + c2
    write_wav("sfx-toggle.wav", L)

    # 2. Sub drop impact
    imp = synth_sub_impact(1.3)
    write_wav("sfx-impact.wav", imp)

    # 3. Airy whoosh transition
    dur = 0.42
    n = int(dur * SR)
    L, R = [0.0] * n, [0.0] * n
    rng = random.Random(555)
    lpL, lpR = 0.0, 0.0
    for i in range(n):
        t = i / SR
        u = t / dur
        env = math.sin(math.pi * u) ** 1.7
        a = 0.04 + 0.28 * math.sin(math.pi * u)
        w1 = rng.uniform(-1.0, 1.0)
        w2 = rng.uniform(-1.0, 1.0)
        lpL = lpL * (1.0 - a) + w1 * a
        lpR = lpR * (1.0 - a) + w2 * a
        sweep = math.sin(2.0 * math.pi * (160.0 + 380.0 * u) * t) * 0.12
        L[i] = (lpL * 0.8 + sweep) * env * 0.72
        R[i] = (lpR * 0.8 + sweep) * env * 0.72
    write_wav("sfx-whoosh.wav", L, R)

    # 4. Warm radar sonar ping
    dur = 0.75
    n = int(dur * SR)
    L = [0.0] * n
    for i in range(n):
        t = i / SR
        env = math.exp(-t * 6.5) * (1.0 - math.exp(-t * 320.0))
        L[i] = (
            math.sin(2.0 * math.pi * 740.0 * t) * 0.55
            + math.sin(2.0 * math.pi * 1480.0 * t) * 0.22 * math.exp(-t * 10.0)
            + math.sin(2.0 * math.pi * 370.0 * t) * 0.20
        ) * env
    write_wav("sfx-radar-ping.wav", L)

    # 5. Crisp chat bubble pop
    dur = 0.14
    n = int(dur * SR)
    L = [0.0] * n
    phase = 0.0
    for i in range(n):
        t = i / SR
        freq = 440.0 + 480.0 * (1.0 - math.exp(-t * 55.0))
        phase += 2.0 * math.pi * freq / SR
        env = math.exp(-t * 42.0) * (1.0 - math.exp(-t * 500.0))
        L[i] = math.sin(phase) * env * 0.78
    write_wav("sfx-pop.wav", L)

    # 6. Checksum verified harmonic chime (SHA-256 ✓)
    dur = 0.85
    L, R = make_buf(dur)
    add_mono(L, R, 0.00, synth_pluck(587.33, 0.45), 0.45, -0.25)  # D5
    add_mono(L, R, 0.08, synth_pluck(880.00, 0.55), 0.50, 0.25)   # A5
    add_mono(L, R, 0.16, synth_pluck(1174.66, 0.65), 0.55, 0.0)   # D6
    write_wav("sfx-complete.wav", L, R)


# ---- Music Bed 1: 9:16 Viral Short (20.0s @ 120 BPM) ----

def generate_short_bed():
    dur = 20.0
    beat = 0.5  # 120 BPM -> 0.5s = 30 frames at 60fps
    L, R = make_buf(dur)

    kick = synth_kick(0.32)
    hat_c = synth_hihat(0.055, False)
    hat_o = synth_hihat(0.14, True)
    clap = synth_clap(0.17)
    impact = synth_sub_impact(1.4)

    # 0.0s - 2.5s: Minimal ominous tension + heartbeat + riser into drop at 2.5s
    add_mono(L, R, 0.0, synth_pad_chord([73.42, 146.83, 220.0], 2.7, 0.2, 0.5), 0.22, 0.0)
    add_mono(L, R, 0.0, kick, 0.42, 0.0)
    add_mono(L, R, 1.0, kick, 0.48, 0.0)
    add_mono(L, R, 1.5, kick, 0.42, 0.0)
    add_mono(L, R, 0.85, synth_riser(1.65), 0.48, 0.0)

    # 2.5s: THE DROP!
    add_mono(L, R, 2.5, impact, 0.68, 0.0)

    # 2.5s - 17.5s: Tight 120 BPM modern tech-house / Nothing-style groove (30 beats)
    # Key: D minor / F#m dark minimal -> D2(73.42), Bb1(58.27), C2(65.41), A1(55.0)
    bass_prog = [
        (2.5, 73.42), (3.5, 73.42), (4.0, 87.31), (4.5, 73.42),
        (5.5, 58.27), (6.5, 58.27), (7.0, 65.41), (7.5, 65.41),
        (8.5, 73.42), (9.5, 73.42), (10.0, 87.31), (10.5, 73.42),
        (11.5, 58.27), (12.5, 65.41), (13.0, 73.42), (13.5, 82.41),
        (14.5, 73.42), (15.5, 58.27), (16.5, 65.41),
    ]
    for t_b, f_b in bass_prog:
        add_mono(L, R, t_b, synth_bass_note(f_b, 0.88), 0.42, 0.0)

    # Driving 4-on-the-floor kick + crisp syncopated hats + studio clap
    for b in range(5, 35):  # 2.5s to 17.0s
        t = b * beat
        # Brief dramatic breath right before theme flex at 13.0s (beat 26)
        if b == 25:
            add_mono(L, R, t, clap, 0.45, 0.0)
            continue
        add_mono(L, R, t, kick, 0.62, 0.0)
        if b % 2 == 0:
            add_mono(L, R, t, clap, 0.36, 0.04)
        # Offbeat crisp hats
        add_mono(L, R, t + 0.25, hat_o if b % 4 == 3 else hat_c, 0.24, -0.18 if b % 2 == 0 else 0.18)
        add_mono(L, R, t + 0.125, hat_c, 0.10, 0.12)
        add_mono(L, R, t + 0.375, hat_c, 0.11, -0.12)

    # Subtle hypnotic plucky synth pulse (stereo ping-pong)
    arp_notes = [293.66, 349.23, 440.0, 523.25, 440.0, 349.23, 329.63, 440.0]  # Dm9
    step = 0.25
    t = 2.5
    idx = 0
    while t < 17.25:
        if idx % 2 == 0 or (t >= 6.5 and t < 15.0):
            freq = arp_notes[idx % len(arp_notes)]
            pan = -0.35 if idx % 2 == 0 else 0.35
            gain = 0.15 if t < 15.0 else 0.11
            add_mono(L, R, t, synth_pluck(freq, 0.26), gain, pan)
        t += step
        idx += 1

    # Warm dark pads under the groove
    add_mono(L, R, 2.5, synth_pad_chord([146.83, 220.0, 261.63, 329.63], 4.2, 0.5, 0.9), 0.20, 0.0)
    add_mono(L, R, 6.5, synth_pad_chord([116.54, 174.61, 220.0, 293.66], 4.5, 0.5, 0.9), 0.20, 0.0)
    add_mono(L, R, 11.0, synth_pad_chord([130.81, 196.0, 261.63, 329.63], 4.0, 0.4, 0.8), 0.22, 0.0)

    # 17.5s: Outro logo resolve — clean sub hit + lush shimmering Dm9 chord pad
    add_mono(L, R, 17.5, impact, 0.58, 0.0)
    add_mono(L, R, 17.5, synth_pad_chord([146.83, 220.0, 293.66, 349.23, 440.0], 2.5, 0.15, 1.4), 0.32, 0.0)
    add_mono(L, R, 17.5, synth_pluck(587.33, 0.7), 0.22, -0.2)
    add_mono(L, R, 17.75, synth_pluck(880.0, 0.8), 0.20, 0.2)

    write_wav("pulse-short-bed.wav", L, R)


# ---- Music Bed 2: 16:9 Full Product Launch Trailer (36.0s @ 120 BPM) ----

def generate_trailer_bed():
    dur = 36.0
    beat = 0.5
    L, R = make_buf(dur)

    kick = synth_kick(0.34)
    hat_c = synth_hihat(0.055, False)
    hat_o = synth_hihat(0.15, True)
    clap = synth_clap(0.18)
    impact = synth_sub_impact(1.55)

    # Act 1 (0-5s): Minimalist cinematic pulse + riser into 5.0s Hero Reveal
    add_mono(L, R, 0.0, synth_pad_chord([73.42, 146.83, 220.0], 5.2, 0.6, 0.6), 0.24, 0.0)
    for t_hb in (0.5, 1.5, 2.5, 3.5, 4.0, 4.5):
        add_mono(L, R, t_hb, kick, 0.38, 0.0)
    add_mono(L, R, 3.0, synth_riser(2.0), 0.50, 0.0)

    # 5.0s: Hero Reveal drop
    add_mono(L, R, 5.0, impact, 0.70, 0.0)

    # Act 2-5 (5.0s - 29.0s): Full evolving modern launch film groove
    chords = [
        (5.0, 6.0, [146.83, 220.0, 261.63, 329.63], 73.42),
        (11.0, 7.0, [116.54, 174.61, 220.0, 293.66], 58.27),
        (18.0, 6.0, [130.81, 196.0, 261.63, 329.63], 65.41),
        (24.0, 5.0, [146.83, 220.0, 293.66, 349.23], 73.42),
    ]
    for t0, cdur, cfreqs, bass_f in chords:
        add_mono(L, R, t0, synth_pad_chord(cfreqs, cdur + 0.4, 0.45, 0.9), 0.22, 0.0)
        # Rolling bass on every 2 beats
        tb = t0
        while tb < t0 + cdur - 0.1:
            add_mono(L, R, tb, synth_bass_note(bass_f, 0.92), 0.40, 0.0)
            tb += 1.0

    # Percussion from 5.0s to 28.5s
    for b in range(10, 58):
        t = b * beat
        if b in (21, 35, 47):  # Act transition micro-drops
            add_mono(L, R, t, clap, 0.42, 0.0)
            continue
        add_mono(L, R, t, kick, 0.58, 0.0)
        if b % 2 == 0:
            add_mono(L, R, t, clap, 0.32, 0.05)
        add_mono(L, R, t + 0.25, hat_o if b % 4 == 3 else hat_c, 0.22, -0.2 if b % 2 == 0 else 0.2)
        if b >= 22:
            add_mono(L, R, t + 0.125, hat_c, 0.09, 0.14)
            add_mono(L, R, t + 0.375, hat_c, 0.09, -0.14)

    # Act transitions
    add_mono(L, R, 11.0, impact, 0.52, 0.0)
    add_mono(L, R, 18.0, impact, 0.52, 0.0)
    add_mono(L, R, 24.0, impact, 0.56, 0.0)

    # Plucky arpeggio texture
    arp = [293.66, 349.23, 440.0, 523.25, 587.33, 523.25, 440.0, 349.23]
    t = 5.0
    idx = 0
    while t < 28.75:
        if idx % 2 == 0 or t >= 11.0:
            pan = -0.35 if idx % 2 == 0 else 0.35
            add_mono(L, R, t, synth_pluck(arp[idx % len(arp)], 0.28), 0.13, pan)
        t += 0.25
        idx += 1

    # Act 6 (29.0s - 36.0s): Grand outro resolve
    add_mono(L, R, 29.0, impact, 0.65, 0.0)
    add_mono(L, R, 29.0, synth_pad_chord([73.42, 146.83, 220.0, 293.66, 349.23, 440.0], 7.0, 0.25, 2.8), 0.34, 0.0)
    add_mono(L, R, 29.0, synth_pluck(587.33, 0.9), 0.22, -0.25)
    add_mono(L, R, 29.5, synth_pluck(880.0, 1.0), 0.20, 0.25)
    add_mono(L, R, 30.0, synth_pluck(1174.66, 1.2), 0.18, 0.0)

    write_wav("pulse-trailer-bed.wav", L, R)


if __name__ == "__main__":
    print("Generating Pulse promo audio assets...")
    generate_sfx()
    generate_short_bed()
    generate_trailer_bed()
    print("Done!")
