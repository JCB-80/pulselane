"""Signal helpers for import_music.py. Audio clock positions use the decoded file."""

import numpy as np

RATE = 8000
HOP = 20
FPS = RATE / HOP
FRAME = 256


def attacks(pcm):
    # A positive spectral change captures both low kicks and notes with a quiet bass drum.
    frames = np.lib.stride_tricks.sliding_window_view(pcm, FRAME)[::HOP]
    spectrum = np.abs(np.fft.rfft(frames * np.hanning(FRAME), axis=1))
    change = np.maximum(0, np.diff(np.log1p(2 * spectrum), axis=0))
    full, low = change.sum(axis=1), change[:, :6].sum(axis=1)
    flux = full / (full.mean() + 1e-8) + .72 * low / (low.mean() + 1e-8)
    # Centre the analysis window and account for its leading-edge response.
    flux = np.pad(flux, (7, 0))
    smooth = np.convolve(flux, [1, 2, 3, 2, 1], mode='same')
    return np.minimum(1.5, smooth / max(np.percentile(smooth, 97), 1e-8))


def pulse_positions(flux, period):
    # Fold the complete song onto a fractional beat, avoiding cumulative hop rounding.
    phase = np.arange(len(flux)) % period
    bins = np.rint(phase).astype(int) % round(period)
    power = np.bincount(bins, weights=flux, minlength=round(period))
    peak = sum(np.roll(power, i) for i in range(-3, 4)).argmax()
    if peak > period * .88:
        peak -= period
    return np.arange(peak, len(flux), period)


def pitch(pcm, start):
    # Select the strongest pitched partial just after the transient, in piano range.
    block = pcm[start + 176:start + 1200]
    if len(block) < 512:
        return 0
    harmonics = np.abs(np.fft.rfft(block * np.hanning(len(block)), n=4096))
    band = harmonics[92:407]
    i = int(band.argmax()) + 92
    if harmonics[i] < max(.05, 3.5 * np.median(band)):
        return 0  # Percussive hit: do not invent a pitched note.
    return round(69 + 12 * np.log2(i * RATE / 4096 / 440))
