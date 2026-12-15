"""Bake overlapping joint motion and planted feet into the authored GLBs.

python tools/refine-cast.py draft-directory final-directory [--cuda]
The authoring pass is tools/animate-cast.cjs. NumPy for local checks, PyTorch
on the Seoul worker for batched trajectory solves. No runtime dependencies.
"""
import argparse
import json
import struct
from pathlib import Path

import numpy as np


def smooth(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def unit(q):
    return q / np.linalg.norm(q, axis=-1, keepdims=True)


def product(q, r):
    v, w, b, c = q[..., :3], q[..., 3:], r[..., :3], r[..., 3:]
    return np.concatenate((w * b + v * c + np.cross(v, b), w*c - (v*b).sum(-1, keepdims=True)), -1)


def turn(q, v):
    return v + 2 * np.cross(q[..., :3], np.cross(q[..., :3], v) + q[..., 3:] * v)


def solve(tracks, resistance, cuda):
    # Minimise trajectory error + angular acceleration. The second difference
    # wraps across the seam. Never use one-sided padding on a repeating motion.
    n = tracks.shape[1]
    eye = np.eye(n)
    d = np.roll(eye, 1, 0) - 2*eye + np.roll(eye, -1, 0)
    system = eye + np.asarray(resistance)[:, None, None] * (d.T @ d)
    if cuda:
        import torch
        a, b = (torch.as_tensor(x, device="cuda", dtype=torch.float64) for x in (system, tracks))
        return torch.linalg.solve(a, b).cpu().numpy()
    return np.linalg.solve(system, tracks)


def follow(data, delay, recoil):
    # A fractional delay and a short, damped follow-through. Keep the same
    # length and tempo as the source clip, including when the song speeds up.
    whole = int(np.floor(delay))
    r = delay - whole
    a = np.roll(data, whole, 0)
    delayed = (1-r)*a + r*np.roll(a, 1, 0)
    return delayed + recoil * (delayed - np.roll(delayed, 3, 0))


class Model:
    def __init__(self, path):
        raw = path.read_bytes()
        magic, version, n, size, tag = struct.unpack_from('<4sIII4s', raw)
        assert magic == b'glTF' and version == 2 and n == len(raw) and tag == b'JSON'
        self.doc = json.loads(raw[20:20+size])
        self.bin = bytearray(raw[28+size:])
        self.extra = []
        self.length = len(self.bin)

    def array(self, index):
        a = self.doc['accessors'][index]
        v = self.doc['bufferViews'][a['bufferView']]
        assert not v.get('byteStride') and not a.get('sparse')
        dim = {'VEC4': 4, 'VEC3': 3, 'SCALAR': 1, 'MAT4': 16}[a['type']]
        dtype = {5126: '<f4', 5121: 'u1'}[a['componentType']]
        return np.frombuffer(self.bin, dtype, a['count']*dim,
                             v.get('byteOffset', 0)+a.get('byteOffset', 0)).reshape(-1, dim)

    def append(self, data, kind):
        assert np.isfinite(data).all()
        buf = np.ascontiguousarray(data, dtype='<f4').tobytes()
        view = len(self.doc['bufferViews'])
        self.doc['bufferViews'].append(dict(buffer=0, byteOffset=self.length, byteLength=len(buf)))
        self.length += len(buf)
        self.extra.append(buf)
        self.doc['accessors'].append(dict(bufferView=view, count=len(data), type=kind, componentType=5126))
        return len(self.doc['accessors'])-1

    def save(self, path):
        self.doc['buffers'][0]['byteLength'] = self.length
        text = json.dumps(self.doc, separators=(',', ':'), allow_nan=False).encode()
        text += b' '*(-len(text) % 4)
        header = struct.pack('<4sIII4s', b'glTF', 2, 28+len(text)+self.length, len(text), b'JSON')
        path.write_bytes(b''.join([header, text, struct.pack('<I4s', self.length, b'BIN\0'), self.bin, *self.extra]))


def soles(model, actor):
    d = model.doc
    skin = d['skins'][0]
    attrs = d['meshes'][0]['primitives'][0]['attributes']
    pts = model.array(attrs['POSITION']).astype(np.float64)
    indices, weights = model.array(attrs['JOINTS_0']), model.array(attrs['WEIGHTS_0'])
    # Aligned rigs share a yaw-only front transform and an identity armature.
    mesh, = [i for i, n in enumerate(d['nodes']) if 'mesh' in n]
    arm, = [n for n in d['nodes'] if mesh in n.get('children', [])]
    assert not {'matrix', 'rotation', 'translation', 'scale'}.intersection(arm)
    assert skin['joints'][0] in arm['children'] and 'skeleton' not in skin
    centres, bones, inv = [], [], [model.array(skin['inverseBindMatrices'])]
    offset = {1: -.006, 3: .043, 6: .049, 10: -.064, 13: .073}.get(actor, 0.)
    x, y = -pts[:, 0]-offset, pts[:, 1]
    # Preserve the middle of the knee and the hips. Short legs need a much
    # shorter blend zone. Weight by distance to the floor, not bone count.
    blend_top = [.222,.346,.215,.276,.325,.365,.246,.217,.345,.221,.199,.275,.267,.324,.257,.356][actor-1]
    lock = 1 - smooth((y-.057)/(blend_top-.057))
    # A narrow division in the air gap between feet widens towards the hips.
    # The rabbit's paws share a continuous seated base, so never split them.
    gap = {1: .023, 6: .012, 10: .068}.get(actor, .046)
    side = smooth(.5 + x/(gap+.128*smooth((y-.056)/.107)))
    original = len(skin['joints'])
    for k, label in enumerate(('Right', 'Left')):
        contact = pts[(y < .055) & ((x > 0) == k)]
        assert len(contact) > 10
        centre = np.median(contact, axis=0)
        centre[1] = .055
        centres.append(centre)
        bone = len(d['nodes'])
        d['nodes'].append(dict(name='FootSupport_'+label, translation=centre.tolist()))
        arm['children'].append(bone)
        bones.append(bone)
        skin['joints'].append(bone)
        inverse = np.eye(4)
        inverse[3, :3] = -centre
        inv.append(inverse.reshape(1, 16))
    skin['inverseBindMatrices'] = model.append(np.concatenate(inv), 'MAT4')
    influence = np.column_stack((weights*(1-lock[:, None]), lock*(1-side), lock*side))
    choices = np.column_stack((indices, np.full(len(x), original), np.full(len(x), original+1)))
    best = np.argsort(-influence, axis=1, kind='stable')[:, :4]
    w = np.take_along_axis(influence, best, axis=1)
    weights[:] = w / w.sum(1, keepdims=True)
    indices[:] = np.take_along_axis(choices, best, axis=1)
    return list(zip(bones, centres))


def channel(model, clip, node, attr, array):
    closed = np.concatenate((array, array[:1]))
    output = model.append(closed, 'VEC4' if attr == 'rotation' else 'VEC3')
    clip['channels'].append(dict(sampler=len(clip['samplers']), target=dict(node=node, path=attr)))
    clip['samplers'].append(dict(input=clip['samplers'][0]['input'], output=output, interpolation='LINEAR'))


def anchors(model, clip, actor, feet, front, translation, flight):
    n = len(front)
    phase = np.arange(n)/n
    inverse = front * [-1, -1, -1, 1]
    rest = np.array([0., 1., 0., 0.])
    clearance = np.maximum(flight, 0)
    seated = actor in (3, 7, 11, 12, 14)
    for k, (bone, centre) in enumerate(feet):
        # Foot travel is specified in stage space. Transform it back through
        # the moving pelvis so planted soles stay still under twists and bows.
        sign = 1 if k else -1
        swing = np.zeros(n)
        if not seated and clip['name'] in ('step', 'combo'):
            u = (phase + .5*(1-k) - .035) % 1
            swing = np.sin(np.pi * np.clip(u/.421, 0, 1)) ** 2
        height = .076 if clip['name'] == 'combo' else .049
        # Seated characters jump as one unit. A tail or haunch may itself
        # be part of the contact patch and cannot split into separate feet.
        air = np.zeros(n) if seated else smooth(clearance/.092)
        pitch = .5*(.178*swing + (.145+.051*sign)*air)
        angle = np.column_stack((np.sin(pitch), np.zeros((n, 2)), np.cos(pitch)))
        spin = product(inverse, product(angle, rest))
        dest = np.tile(turn(rest, centre), (n, 1))
        dest[:, 0] += sign*(.014*swing + .01*air)
        dest[:, 1] += clearance + height*swing
        dest[:, 2] += (.069 if clip['name'] == 'combo' else .042)*swing + .03*sign*air
        channel(model, clip, bone, 'rotation', unit(spin))
        channel(model, clip, bone, 'translation', turn(inverse, dest-translation))

def bake(path, output, cuda):
    actor = int(path.name[:2])
    if actor > 16:
        # Stage lights and speaker cabinets have no feet or soft tissue.
        output.write_bytes(path.read_bytes())
        return
    model = Model(path)
    d = model.doc
    front = d['scenes'][0]['nodes'][0]
    assert d['nodes'][front]['rotation'] == [0, 1, 0, 0]
    feet = soles(model, actor)
    roles = d['extras'].pop('motion')
    if not d['extras']:
        del d['extras']
    # (lag in 30 Hz samples, follow-through amount, acceleration penalty).
    # Lead intentional looks. Let ears, wing tips and the tail settle last.
    recipe = {front: (0., 0., .87), roles['spine']: (.25, .032, 1.2), roles['neck']: (.56, .065, 1.6)}
    for group, lag, response, damp in (('arms', .7, .055, 1.35), ('elbows', 1.66, .13, 1.6),
                                       ('ears', 2.2, .21, 1.65), ('tail', 2.6, .23, 1.98)):
        for k, bone in enumerate(roles[group]):
            recipe[bone] = (lag + k*.37, response, damp)
    tracks, resistance, views, roots = [], [], [], {}
    for clip in d['animations']:
        for ch in clip['channels']:
            node, attr = ch['target']['node'], ch['target']['path']
            if attr == 'weights':
                continue
            buf = model.array(clip['samplers'][ch['sampler']]['output'])
            assert len(buf) == 61 and np.array_equal(buf[0], buf[-1])
            lag, response, penalty = recipe.get(node, (.18, .015, .92))
            if node == roles['neck'] and clip['name'] in ('hello','plead','heart','flick'):
                lag = -.9
            if node == front:
                roots[clip['name'], attr] = buf
            a = follow(buf[:-1].astype(np.float64), lag, response)
            tracks.append(np.pad(a, ((0, 0), (0, 4-a.shape[1]))))
            resistance.append(penalty)
            views.append(buf)
    motion = solve(np.stack(tracks), resistance, cuda)
    for buf, data in zip(views, motion):
        buf[:-1] = unit(data) if buf.shape[1] == 4 else data[:, :3]
        buf[-1] = buf[0]
    jumps = np.stack([clip.pop('extras')['flight'][:-1] for clip in d['animations']])
    jumps = solve(jumps[..., None], [.58]*len(jumps), cuda)[..., 0]
    for clip, flight in zip(d['animations'], jumps):
        transform = [roots[clip['name'], attr][:-1].astype(np.float64) for attr in ('rotation','translation')]
        anchors(model, clip, actor, feet, *transform, flight)
    model.save(output)
    print(path.name, len(views), 'smoothed tracks across', len(d['animations']), 'motions', flush=True)


if __name__ == '__main__':
    cli = argparse.ArgumentParser()
    cli.add_argument('drafts', type=Path)
    cli.add_argument('out', type=Path)
    cli.add_argument('--cuda', action='store_true')
    args = cli.parse_args()
    files = sorted(args.drafts.glob('*.glb'))
    assert len(files) == 19 and args.drafts.resolve() != args.out.resolve()
    if args.cuda:
        import torch
        print('Solver', torch.cuda.get_device_name(), torch.__version__, flush=True)
    args.out.mkdir(exist_ok=True, parents=True)
    for source in files:
        bake(source, args.out/source.name, args.cuda)
