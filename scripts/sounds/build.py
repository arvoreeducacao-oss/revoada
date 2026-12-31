import hashlib
import itertools
import os
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote

import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
SAMPLE_RATE = 44100
LIBRARY = "https://raw.githubusercontent.com/sgossner/VCSL/7f9e4b50cf48d03092cbcb8091c77bc67cd81409/"
KALIMBA_FOLDER = "Idiophones/Plucked Idiophones/Kalimba, Kenya/"
KALIMBA = {
    "Mbira6_Normal_MainSpirit_A4_k1_vl3_rr2.wav": "640928dd87d9daef984fdd69ece3f5fe2dca10ec",
    "Mbira6_Normal_MainSpirit_B2_k8_vl3_rr2.wav": "2faf2d70de7bdd960af6d0fedc625df9684f8a38",
    "Mbira6_Normal_MainSpirit_B3_k12_vl3_rr2.wav": "8367490064d6b1959e14b021687ed6be005441c5",
    "Mbira6_Normal_MainSpirit_B3_k3_vl3_rr2.wav": "7a0763fc7415233947d71e1d75e36d370306fb63",
    "Mbira6_Normal_MainSpirit_B4_k15_vl3_rr2.wav": "2572a0c10a6bf57812bdb3dbdd934ac51265be6f",
    "Mbira6_Normal_MainSpirit_C#3_k7_vl3_rr2.wav": "d73617e0712c14bcd3e307b5c7031d56271478f7",
    "Mbira6_Normal_MainSpirit_C#4_k2_vl3_rr2.wav": "6ac4f7d017305fab7fea0533dd36dbafe69fb44b",
    "Mbira6_Normal_MainSpirit_D#3_k6_vl3_rr2.wav": "1eb51b1c74a059ee06bbdfefa12104b2ca340114",
    "Mbira6_Normal_MainSpirit_D#3_k9_vl3_rr2.wav": "32760dffed22be77581f06c1cc59659ee3d86004",
    "Mbira6_Normal_MainSpirit_D#4_k13_vl3_rr2.wav": "f355c45d9f9ac6f1b03ff2957b440646422e944b",
    "Mbira6_Normal_MainSpirit_F#3_k10_vl3_rr2.wav": "fe028b23548028949c8b4aeae82dd7e413cf5cbc",
    "Mbira6_Normal_MainSpirit_F#3_k5_vl3_rr2.wav": "110d815d38bed26e90ef0b38c8bb9d96405cf80d",
    "Mbira6_Normal_MainSpirit_F#4_k14_vl3_rr2.wav": "29c460e3a0249dce32b0620ecafcc797bfa5e36a",
    "Mbira6_Normal_MainSpirit_G#3_k11_vl3_rr2.wav": "266f8a6b0b8a807b453c82ee721ec030297fea4c",
    "Mbira6_Normal_MainSpirit_G#3_k4_vl3_rr2.wav": "a17af43ffd96bf37ca7a57563b733c808136083c",
}
PITCH = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
FREQUENCY = {"B3": 246.9, "D4": 293.7, "E4": 329.6, "G4": 392, "A4": 440, "B4": 493.9, "D5": 587.3, "E5": 659.3, "G5": 784, "A5": 880}
SEMITONE = {"G4": 67, "A4": 69, "B4": 71, "D5": 74, "E5": 76, "G5": 79, "A5": 81}
MELODIES = 24
FIRST_MELODIES = [
    (("D5", "E5", "G5"), (0, 0.12, 0.21)),
    (("G4", "B4", "E5"), (0, 0.1, 0.2)),
    (("D5", "D5", "A5"), (0, 0.09, 0.22)),
    (("B4", "A4", "E5"), (0, 0.08, 0.2)),
    (("E5", "B4", "G5"), (0, 0.1, 0.19)),
    (("A4", "D5", "E5"), (0, 0.13, 0.22)),
]
RHYTHMS = [(0, 0.12, 0.21), (0, 0.09, 0.22), (0, 0.1, 0.19)]
RING = 0.5


def git_blob(data):
    return hashlib.sha1(b"blob %d\0" % len(data) + data).hexdigest()


def fetch(cache, name, expected):
    target = cache / name
    if target.exists() and git_blob(target.read_bytes()) == expected:
        return target
    data = subprocess.run(["curl", "-sSfL", "--retry", "3", LIBRARY + quote(KALIMBA_FOLDER + name)], capture_output=True, check=True).stdout
    if git_blob(data) != expected:
        raise SystemExit(f"{name}: the download is not the recording this recipe expects")
    target.write_bytes(data)
    return target


def load(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(SAMPLE_RATE), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64)


def from_onset(x):
    envelope = np.sqrt(np.convolve(x**2, np.ones(64) / 64, "same"))
    return x[max(0, np.argmax(envelope > envelope.max() * 0.03) - 40):]


def named_pitch(name):
    note, octave = re.search(r"_([A-G]#?)(\d)[_.]", name).groups()
    return 440 * 2 ** ((PITCH.index(note) + 12 * (int(octave) + 2) - 69) / 12)


def measured_pitch(x, near):
    start = int(0.04 * SAMPLE_RATE)
    piece = x[start:start + 32768]
    piece = np.pad(piece, (0, 32768 - len(piece))) * np.hanning(32768)
    spectrum = np.abs(np.fft.rfft(piece, 131072))
    f = np.fft.rfftfreq(131072, 1 / SAMPLE_RATE)
    spectrum[np.abs(np.log2(np.maximum(f, 1) / near)) > 0.09] = 0
    return f[np.argmax(spectrum)]


def purity(pitch, x):
    piece = x[int(0.03 * SAMPLE_RATE):int(0.3 * SAMPLE_RATE)]
    power = np.abs(np.fft.rfft(piece * np.hanning(len(piece)), 65536)) ** 2
    f = np.fft.rfftfreq(65536, 1 / SAMPLE_RATE)
    level = lambda start, end: np.sqrt((x[int(start * SAMPLE_RATE):int(end * SAMPLE_RATE)] ** 2).mean())
    clean = power[np.abs(f / pitch - 1) < 0.03].sum() / power[(f > pitch * 0.8) & (f < 5000)].sum()
    return clean * min(1, level(0.05, 0.12) / level(0.005, 0.05))


def read_key(path):
    x = from_onset(load(path))[:int(2.5 * SAMPLE_RATE)]
    x /= np.abs(x).max()
    pitch = measured_pitch(x, named_pitch(path.name))
    return (pitch, x, purity(pitch, x)) if pitch < 740 or 800 < pitch < 900 else None


def resample(x, ratio):
    return np.interp(np.arange(0, len(x) - 1, ratio), np.arange(len(x)), x)


def tone(x, top=4200, low=90):
    f = np.fft.rfftfreq(len(x), 1 / SAMPLE_RATE)
    return np.fft.irfft(np.fft.rfft(x) / (1 + (f / top) ** 4) ** 0.5 / (1 + (low / np.maximum(f, 1)) ** 6) ** 0.5, len(x))


def mix(*events):
    out = np.zeros(max(int(at * SAMPLE_RATE) + len(x) for at, x in events))
    for at, x in events:
        start = int(at * SAMPLE_RATE)
        out[start:start + len(x)] += x
    return out


def loudness(x):
    window = int(0.05 * SAMPLE_RATE)
    return 20 * np.log10(np.sqrt(np.convolve(x**2, np.ones(window) / window, "same")).max())


def room_echo():
    t = np.arange(int(0.5 * SAMPLE_RATE)) / SAMPLE_RATE
    echo = np.random.default_rng(7).normal(size=len(t)) * np.exp(-t / 0.09) * (t > 0.008)
    f = np.fft.rfftfreq(len(echo), 1 / SAMPLE_RATE)
    echo = np.fft.irfft(np.fft.rfft(echo) / (1 + (f / 2600) ** 2) / (1 + (180 / np.maximum(f, 1)) ** 4), len(echo))
    return echo / np.sqrt((echo**2).sum())


ECHO = room_echo()


def in_a_room(x, wet):
    n = len(x) + len(ECHO)
    size = 1 << int(np.ceil(np.log2(n)))
    out = np.zeros(n)
    out[:len(x)] = x
    return out + wet * np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(ECHO, size), size)[:n]


def finish(x, level, top=4200, wet=0.16):
    x = tone(in_a_room(x, wet), top)
    envelope = np.sqrt(np.convolve(x**2, np.ones(441) / 441, "same"))
    x = x[:np.where(envelope > envelope.max() * 0.006)[0][-1]]
    tail = min(len(x), int(0.06 * SAMPLE_RATE))
    x[-tail:] *= np.linspace(1, 0, tail) ** 2
    x[:30] *= np.linspace(0, 1, 30)
    x = x * 10 ** ((level - loudness(x)) / 20)
    peak = np.abs(x).max()
    return x * (0.89 / peak) if peak > 0.89 else x


class Band:
    def __init__(self, keys, hive):
        self.keys = keys
        self.hive = hive
        spectrum = np.abs(np.fft.rfft(hive * np.hanning(len(hive)), 1 << 18))
        f = np.fft.rfftfreq(1 << 18, 1 / SAMPLE_RATE)
        spectrum[(f < 150) | (f > 400)] = 0
        self.hive_pitch = f[np.argmax(spectrum)]

    def note(self, name, velocity=1, ring=RING, attack=0.004, glide=None):
        frequency = FREQUENCY[name]
        near = [key for key in self.keys if 0.5 < frequency / key[0] < 2.1]
        pitch, x, _ = min(near, key=lambda key: abs(np.log2(frequency / key[0])) * 12 * 0.3 - key[2] * 6)
        ratio = frequency / pitch
        x = tone(tone(x, 3800, pitch * 0.8), 3800, pitch * 0.8)
        if glide:
            steps = int(1.2 * SAMPLE_RATE)
            bend = np.clip(np.arange(steps) / SAMPLE_RATE / glide[1], 0, 1)
            x = np.interp(np.cumsum(ratio * (glide[0] + (1 - glide[0]) * bend)), np.arange(len(x)), x, right=0)
        else:
            x = resample(x, ratio)
        t = np.arange(len(x)) / SAMPLE_RATE
        x = x * (np.clip(t / attack, 0, 1) * np.exp(-np.clip(t - ring * 0.25, 0, None) / (ring * 0.38)))
        x = x[:int((ring * 2.2 + 0.1) * SAMPLE_RATE)]
        body = x[int(0.02 * SAMPLE_RATE):int(0.12 * SAMPLE_RATE)]
        return x / np.sqrt((body**2).mean()) * 0.25 * velocity

    def play(self, *events, ring=RING):
        return mix(*[(at, self.note(name, velocity, ring)) for at, name, velocity in events])

    def hum(self, x, seconds=0.9, level=0.22, rising=False):
        hive = np.tile(resample(self.hive, FREQUENCY["D4"] / self.hive_pitch), 4)[:int(seconds * SAMPLE_RATE)]
        hive = tone(hive, 700, 120)
        t = np.linspace(0, 1, len(hive))
        hive = hive * np.sin(np.pi * t ** (1.4 if rising else 0.7)) ** 1.2
        return mix((0, x), (0, hive / np.abs(hive).max() * level * 0.5))


def melody_distance(a, b):
    (notes_a, times_a), (notes_b, times_b) = a, b
    pitch = sum(min(5, abs(SEMITONE[x] - SEMITONE[y])) for x, y in zip(notes_a, notes_b))
    step = lambda notes, i: (SEMITONE[notes[i + 1]] > SEMITONE[notes[i]]) - (SEMITONE[notes[i + 1]] < SEMITONE[notes[i]])
    contour = sum(step(notes_a, i) != step(notes_b, i) for i in (0, 1))
    return pitch + 2 * contour + 20 * abs(times_a[1] / times_a[2] - times_b[1] / times_b[2]) * 0.5


def choose_melodies():
    singable = lambda n: SEMITONE[n[2]] > SEMITONE[n[0]] and max(abs(SEMITONE[n[1]] - SEMITONE[n[0]]), abs(SEMITONE[n[2]] - SEMITONE[n[1]])) <= 10 and len(set(n)) > 1
    pool = [(notes, rhythm) for notes in itertools.product(SEMITONE, repeat=3) for rhythm in RHYTHMS if singable(notes)]
    chosen = list(FIRST_MELODIES)
    while len(chosen) < MELODIES:
        taken = [notes for notes, _ in chosen]
        chosen.append(max((m for m in pool if m[0] not in taken), key=lambda m: (min(melody_distance(m, c) for c in chosen), -abs(SEMITONE[m[0][2]] - 79))))
    return chosen


def melodies(band):
    sounds = {}
    for number, (notes, times) in enumerate(choose_melodies(), 1):
        arriving = [(t, band.note(n, v, RING * (1.25 if i == 2 else 0.7))) for i, (t, n, v) in enumerate(zip(times, notes, (0.62, 0.75, 1)))]
        sounds[f"enter-{number}"] = finish(band.hum(mix(*arriving)), -17)
        backwards = [times[2] - t for t in times][::-1]
        leaving = [(t, band.note(n, v, RING * (1.2 if i == 2 else 0.7))) for i, (t, n, v) in enumerate(zip(backwards, notes[::-1], (0.9, 0.7, 0.6)))]
        sounds[f"leave-{number}"] = finish(mix(*leaving), -20, top=2600)
    return sounds


def notices(band):
    note, hum, r = band.note, band.hum, RING
    ring_twice = [(at + step, note(name, velocity * gain, r * length)) for at, gain in ((0, 0.85), (0.34, 1)) for step, name, velocity, length in ((0, "D5", 0.7, 0.5), (0.09, "G5", 1, 1))]
    return {
        "mentioned": finish(mix((0, note("D5", 0.8, r * 0.55)), (0.11, note("B4", 0.65, r * 0.5)), (0.22, note("G5", 1, r * 1.3))), -14),
        "call": finish(mix(*ring_twice), -12),
        "knock": finish(mix((0, note("G4", 1, 0.1)), (0.14, note("G4", 0.8, 0.1)), (0.28, note("G4", 0.9, 0.18))), -14, top=2600, wet=0.24),
        "admitted": finish(hum(mix(*[(i * 0.06, note(n, 0.6 + 0.13 * i, r * (0.8 + 0.2 * i))) for i, n in enumerate(["G4", "B4", "D5", "G5"])]), 1, 0.25, True), -15),
        "poke": finish(mix((0, note("E4", 0.9, 0.09)), (0.1, note("E4", 0.7, 0.08)), (0.21, note("B4", 1, 0.24, glide=(1.06, 0.12)))), -14, top=2600),
        "hand": finish(mix((0, note("A5", 0.8, r * 1.5, attack=0.008)), (0, note("A4", 0.6, r * 1.5, attack=0.008))), -17),
        "removed": finish(mix((0, note("E4", 0.9, 0.3)), (0.2, note("B3", 0.9, 0.55, glide=(1.12, 0.22)))), -16, top=2600),
    }


def controls(band):
    note, hum, r = band.note, band.hum, RING
    return {
        "mic-on": finish(note("D5", 1, 0.14), -22, wet=0.08),
        "mic-off": finish(note("G4", 1, 0.12), -22, top=2600, wet=0.08),
        "hear-on": finish(mix((0, note("G4", 0.7, 0.2)), (0.1, note("D5", 1, 0.35))), -19),
        "hear-off": finish(mix((0, note("D5", 0.8, 0.18)), (0.1, note("G4", 0.9, 0.35))), -20, top=1300),
        "screen-on": finish(hum(mix((0, note("D4", 0.8, r * 1.2)), (0.09, note("A4", 0.8, r)), (0.18, note("D5", 1, r * 1.3))), 1, 0.22, True), -16),
        "screen-off": finish(mix((0, note("D5", 0.8, r * 0.8)), (0.09, note("A4", 0.8, r * 0.8)), (0.18, note("D4", 1, r * 1.1))), -19, top=2600),
    }


def reminders(band):
    play = lambda *events: band.play(*events, ring=0.9)
    return {
        "water": finish(play((0, "E5", 0.9), (0.16, "B4", 0.7), (0.62, "E5", 0.8), (0.78, "G5", 1)), -17),
        "stretch": finish(band.hum(play((0, "G4", 0.6), (0.2, "B4", 0.7), (0.4, "D5", 0.85), (0.6, "G5", 1)), 1.4, 0.2), -17),
        "gratitude": finish(band.hum(play((0, "G4", 0.7), (0.02, "D5", 0.6), (0.55, "A4", 0.6), (0.57, "E5", 0.8)), 1.6, 0.2), -18),
    }


def save(target, x):
    command = ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SAMPLE_RATE), "-ac", "1", "-i", "-", "-map_metadata", "-1", "-b:a", "96k", str(target)]
    subprocess.run(command, input=x.astype(np.float32).tobytes(), check=True)


def main():
    out = Path(sys.argv[1] if len(sys.argv) > 1 else ROOT / "apps/desktop/src/renderer/public/ui-sounds")
    cache = Path(os.environ.get("SOUND_SAMPLES", HERE / "samples"))
    out.mkdir(parents=True, exist_ok=True)
    cache.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(4) as pool:
        recordings = sorted(pool.map(lambda item: fetch(cache, *item), KALIMBA.items()))
        keys = [key for key in pool.map(read_key, recordings) if key]
        band = Band(keys, load(HERE / "hive.mp3"))
        sounds = melodies(band) | notices(band) | controls(band) | reminders(band)
        list(pool.map(lambda item: save(out / f"{item[0]}.mp3", item[1]), sounds.items()))
    print(f"{len(sounds)} sounds in {out}")


if __name__ == "__main__":
    main()
