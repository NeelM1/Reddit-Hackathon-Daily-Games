"""Fetch CC0 HDRIs from Poly Haven (tonemapped 8K JPG) into a raw dir, then reproject
two detail-rich perspective views per HDRI into src/client/scenes/NNN.jpg (1200x900).
Usage: python -I tools/fetch_scenes.py <raw_dir> <out_dir> [count]
All Poly Haven assets are CC0. A credits JSON is written next to the scenes."""
import json, os, random, sys, urllib.request
import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
raw, out = sys.argv[1], sys.argv[2]
count = int(sys.argv[3]) if len(sys.argv) > 3 else 36
os.makedirs(raw, exist_ok=True); os.makedirs(out, exist_ok=True)
UA = {'User-Agent': 'scene-fetcher/1.0'}
def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120).read()

assets = json.loads(get('https://api.polyhaven.com/assets?t=hdris'))
def ok(v):
    c = set(v.get('categories', []))
    return ('indoor' in c or 'urban' in c) and not (c & {'studio', 'pure skies', 'skies'})
ids = sorted(k for k, v in assets.items() if ok(v) and 'photostudio' not in k and 'photo_studio' not in k)
random.Random(1224).shuffle(ids)
ids = ids[:count]
W, H, FOV = 1200, 900, np.radians(72)

def view(eq, yaw, pitch):
    eh, ew = eq.shape[:2]
    f = (W / 2) / np.tan(FOV / 2)
    xs, ys = np.meshgrid(np.arange(W) - W / 2 + .5, np.arange(H) - H / 2 + .5)
    d = np.stack([xs, -ys, np.full_like(xs, f)], -1)
    d /= np.linalg.norm(d, axis=-1, keepdims=True)
    cp, sp = np.cos(pitch), np.sin(pitch)
    y2 = d[..., 1] * cp + d[..., 2] * sp; z2 = -d[..., 1] * sp + d[..., 2] * cp
    cy, sy = np.cos(yaw), np.sin(yaw)
    x3 = d[..., 0] * cy + z2 * sy; z3 = -d[..., 0] * sy + z2 * cy
    lon = np.arctan2(x3, z3); lat = np.arcsin(np.clip(y2, -1, 1))
    u = ((lon / (2 * np.pi) + .5) * ew).astype(int) % ew
    v = np.clip(((.5 - lat / np.pi) * eh).astype(int), 0, eh - 1)
    return eq[v, u]

def detail(img):
    g = img.mean(-1)
    return float(np.abs(np.diff(g, axis=0)).mean() + np.abs(np.diff(g, axis=1)).mean())

credits = []
n = len([f for f in os.listdir(out) if f.endswith('.jpg')])
for aid in ids:
    path = os.path.join(raw, aid + '.jpg')
    if not os.path.exists(path):
        try:
            files = json.loads(get(f'https://api.polyhaven.com/files/{aid}'))
            data = get(files['tonemapped']['url'])
            open(path, 'wb').write(data)
        except Exception as e:
            print('skip', aid, e, flush=True); continue
    im = Image.open(path).convert('RGB')
    im = im.resize((4096, 2048), Image.LANCZOS)
    eq = np.asarray(im)
    cands = []
    for k in range(8):
        yaw = k * np.pi / 4
        v = view(eq[::2, ::2], yaw, np.radians(-6))
        cands.append((detail(v), k))
    cands.sort(reverse=True)
    picks = [cands[0][1]]
    for s, k in cands[1:]:
        if min((k - p) % 8 for p in picks) >= 2 and min((p - k) % 8 for p in picks) >= 2:
            picks.append(k); break
    for k in picks:
        img = view(eq, k * np.pi / 4, np.radians(-6))
        n += 1
        name = f'{n:03d}.jpg'
        Image.fromarray(img).save(os.path.join(out, name), quality=80, optimize=True, progressive=True)
        credits.append({'file': name, 'asset': aid, 'title': assets[aid]['name'], 'authors': list(assets[aid].get('authors', {}).keys()), 'license': 'CC0', 'source': f'https://polyhaven.com/a/{aid}'})
    print('done', aid, picks, flush=True)
    json.dump(credits, open(os.path.join(out, 'credits.json'), 'w'), indent=1)
