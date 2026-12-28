"""Work out how a violin-shaped plate vibrates and save the patterns.

Solves for the standing waves of a thin sheet cut to the shape in
src/data/outline.json, edges and f-holes left free to move. It is a simplified
model (a membrane, uniform thickness), so it gives believable figures and not
measurements of a real violin.

    python3 -m venv .venv && .venv/bin/pip install numpy scipy pillow
    .venv/bin/python tools/modes.py

Writes src/data/modes.bin (what the browser reads) and
src/assets/figures/*.png (the still pictures).
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from scipy.sparse import coo_matrix
from scipy.sparse.linalg import eigsh

ROOT = Path(__file__).resolve().parent.parent
SHAPE = json.loads((ROOT / "src/data/outline.json").read_text())
# Twelve patterns, three per string, from simple to intricate.
PICKS = [10, 13, 15, 22, 24, 29, 34, 38, 42, 46, 53, 56]
HALF_W, HALF_H = 0.62, 1.03       # the area the saved grids cover
OUT_W, OUT_H = 80, 132            # size of each saved grid


def bezier(p, n=60):
    t = np.linspace(0, 1, n)[:, None]
    p = np.array(p, float).reshape(4, 2)
    return (1-t)**3*p[0] + 3*(1-t)**2*t*p[1] + 3*(1-t)*t**2*p[2] + t**3*p[3]


def mask_at(res):
    """True where there is plate. `res` is pixels per unit."""
    w, h = round(2*HALF_W*res), round(2*HALF_H*res)
    k = 4
    img = Image.new("L", (w*k, h*k), 0)
    d = ImageDraw.Draw(img)
    to = lambda pts: [((x+HALF_W)*res*k, (HALF_H-y)*res*k) for x, y in pts]
    pts, at = [], SHAPE["start"]
    for seg in SHAPE["half"]:
        pts += list(bezier(at + seg))
        at = seg[4:]
    d.polygon(to(pts + [(-x, y) for x, y in reversed(pts)]), fill=255)
    f = SHAPE["fHole"]
    for s in (1, -1):
        for x, y in bezier(f["curve"], 200):
            r = f["width"]/2
            a, b = to([(s*x-r, y+r), (s*x+r, y-r)])
            d.ellipse([a, b], fill=0)
        for x, y, r in f["eyes"]:
            a, b = to([(s*x-r, y+r), (s*x+r, y-r)])
            d.ellipse([a, b], fill=0)
    return np.asarray(img.resize((w, h), Image.BOX)) > 127


def solve(mask, count):
    idx = -np.ones(mask.shape, int)
    n = mask.sum()
    idx[mask] = np.arange(n)
    rows, cols = [], []
    for a, b in ((idx[:, :-1], idx[:, 1:]), (idx[:-1], idx[1:])):
        ok = (a >= 0) & (b >= 0)
        rows += [a[ok], b[ok]]
        cols += [b[ok], a[ok]]
    r, c = np.concatenate(rows), np.concatenate(cols)
    adj = coo_matrix((np.ones(len(r)), (r, c)), (n, n)).tocsr()
    deg = np.asarray(adj.sum(1)).ravel()
    lap = coo_matrix((deg, (range(n), range(n))), (n, n)).tocsr() - adj
    vals, vecs = eigsh(lap, k=count, sigma=-1e-6, which="LM", v0=np.ones(n))
    return vecs[:, np.argsort(vals)]


def main():
    res = 110
    mask = mask_at(res)
    vecs = solve(mask, max(PICKS) + 1)
    near = ndimage.distance_transform_edt(~mask, return_distances=False, return_indices=True)
    grids, blob = [], []
    for m in PICKS:
        g = np.zeros(mask.shape)
        g[mask] = vecs[:, m]
        g = g[tuple(near)]                         # carry values past the edge
        g = g / np.percentile(np.abs(g[mask]), 98)
        g = np.clip(g, -1, 1)
        grids.append(g)
        small = ndimage.zoom(g, (OUT_H/g.shape[0], OUT_W/g.shape[1]), order=1, grid_mode=True, mode="nearest")
        blob.append(np.round(small*127).astype(np.int8))
    (ROOT / "src/data/modes.bin").write_bytes(np.stack(blob).tobytes())

    figs = ROOT / "src/assets/figures"
    figs.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(13)
    big = 620
    edge = mask_at(big)
    for i, g in enumerate(grids):
        h, w = edge.shape
        f = np.abs(ndimage.zoom(g, (h/g.shape[0], w/g.shape[1]), order=1, grid_mode=True, mode="nearest"))
        p = np.exp(-(f/0.075)**2) * edge
        n = 26000
        at = rng.choice(p.size, n, p=(p/p.sum()).ravel())
        layer = np.zeros(p.shape)
        np.add.at(layer, (at // w, at % w), 1)
        layer = np.clip(ndimage.gaussian_filter(layer, 0.8)*3.2, 0, 1)
        rim = edge & ~ndimage.binary_erosion(edge, iterations=2)
        a = np.maximum(layer, ndimage.gaussian_filter(rim.astype(float), 0.7)*0.5)
        px = np.zeros((h, w, 4), np.uint8)
        px[..., :3] = (228, 244, 239)
        px[..., 3] = np.round(a*255)
        Image.fromarray(px).save(figs / f"{i:02d}.png", optimize=True)


main()
