"""Verify a real closed -> open -> closed cycle, separately from a viewport-only run."""
import math


def verify_cycle(stage, samples, *, viewport_only=False):
    if len(samples) != 3 or stage not in (1, 25):
        raise ValueError('Expected all three poses for stage 1 or 25')
    base, opened, closed = samples
    bpm = 72 if stage == 1 else 222
    for sample, expected in zip(samples, [0, 180, 0]):
        if not viewport_only:
            angle = sample.get('angle')
            if type(angle) not in (int, float) or not math.isfinite(angle) or abs(angle - expected) > 5:
                raise ValueError(f'Missing measured hinge angle near {expected}')
        if sample['stage'] != stage or sample['bpm'] != bpm:
            raise ValueError('Wrong recording')
        if (not sample['session'] or sample['session'] != base['session'] or sample['loads'] != 1
                or sample['interrupted'] or sample['regressions'] or not sample['lanes']):
            raise ValueError('Restart, audio interruption, lost combo or covered input area')
        if not all(math.isfinite(sample[k]) and sample[k] > 0
                   for k in ['audio', 'elapsed', 'progress', 'score', 'combo', 'w', 'h']):
            raise ValueError('Missing or invalid playback evidence')
    if opened['w'] * opened['h'] < base['w'] * base['h'] * 1.25:
        raise ValueError('Inner display did not expand')
    if any(abs(closed[k] - base[k]) > 8 for k in ['w', 'h']):
        raise ValueError('Outer display was not restored')
    for before, after in zip(samples, samples[1:]):
        if not all(after[k] > before[k] for k in ('elapsed', 'audio', 'progress', 'score', 'combo')):
            raise ValueError('Playback, score or combo stopped')
        drift = (after['audio'] - before['audio']) - (after['elapsed'] - before['elapsed'])
        if abs(drift) > 0.65:
            raise ValueError('Audio clock lost time across the change')
