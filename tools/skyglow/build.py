"""Build StarSet's world light-pollution map from NASA's night-lights picture.

Input : NASA Earth Observatory "Earth at Night (Black Marble) 2016" grayscale flat map
        (any size, equirectangular, 90N at the top, 180W at the left). Free, by NASA.
Output: tex/skyglow/sqm.png  — sky brightness for every place, as 8-bit grayscale:
            pixel = round((22.0 - SQM) * 50)   (0 = pristine 22.0 mag/arcsec², 255 = 16.9)
        tex/skyglow/meta.json — size, scale and the calibration numbers.

How it works
 1. Turn the picture back into light: value -> (value/255)^2.2, tiny JPEG noise removed.
 2. Each place's artificial sky glow = light from every lit pixel within 200 km,
    weakened with distance by Walker's law (glow ~ light x distance^-2.5).
    Done with FFT convolution, one latitude band at a time (pixels get narrower towards the poles).
 3. Sky brightness: SQM = 22.0 - 2.5*log10(1 + k*glow). One number, k, is fitted so that
    central Mumbai comes out at SQM 17.6 (Bortle 9); the other check places are printed.

Run:  python tools/skyglow/build.py path/to/BlackMarble_2016_gray.jpg
We do NOT use the Falchi light-pollution atlas (its licence is non-commercial).
"""
import json, math, pathlib, sys
import numpy as np
from PIL import Image
from scipy.signal import fftconvolve

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / 'tex' / 'skyglow'
NATURAL = 22.0          # darkest natural sky, mag/arcsec²
SCALE = 50              # pixel steps per magnitude
RADIUS_KM = 200
TARGET = ('Mumbai', 19.076, 72.878, 17.6)
CHECKS = [('Mumbai', 19.076, 72.878), ('Mira Road', 19.28, 72.87), ('Delhi', 28.614, 77.209),
          ('Pune', 18.52, 73.857), ('Bengaluru', 12.972, 77.594), ('Nashik', 19.997, 73.79),
          ('Wardha (small town)', 20.74, 78.60), ('Hanle, Ladakh', 32.78, 78.96),
          ('London', 51.507, -0.128), ('New York', 40.713, -74.006), ('Atacama (ALMA)', -23.03, -67.75),
          ('Mauna Kea', 19.82, -155.47), ('Sahara (Algeria)', 25.0, 5.0)]


def bortle(sqm):
    for lim, b in ((21.99, 1), (21.89, 2), (21.69, 3), (20.49, 4), (19.50, 5), (18.94, 6), (18.38, 7), (17.80, 8)):
        if sqm >= lim: return b
    return 9


def nelm(sqm):        # naked-eye limiting magnitude from sky brightness
    return 7.93 - 5 * math.log10(10 ** (4.316 - sqm / 5) + 1)


def main(src):
    img = np.asarray(Image.open(src).convert('L')).astype(np.float64)
    H, W = img.shape
    v = np.where(img < 3, 0, img) / 255.0
    light = v ** 2.2
    dlat = 180.0 / H
    dy = dlat * 111.195                                      # km per pixel, north-south
    lats = 90 - (np.arange(H) + 0.5) * dlat
    light *= np.cos(np.radians(lats))[:, None]               # a pixel's ground area shrinks towards the poles
    glow = np.zeros_like(light)
    ry = int(math.ceil(RADIUS_KM / dy))
    band = max(8, H // 60)
    for r0 in range(0, H, band):
        r1 = min(H, r0 + band)
        latc = float(lats[(r0 + r1) // 2])
        dx = max(dy * math.cos(math.radians(latc)), dy * 0.05)
        rx = min(W // 2 - 1, int(math.ceil(RADIUS_KM / dx)))
        yy, xx = np.mgrid[-ry:ry + 1, -rx:rx + 1]
        d = np.hypot(yy * dy, xx * dx)
        d = np.maximum(d, 0.45 * math.sqrt(dx * dy))         # the pixel's own lights: about half a pixel away
        k = np.where(np.hypot(yy * dy, xx * dx) <= RADIUS_KM, d ** -2.5, 0.0)
        a0, a1 = max(0, r0 - ry), min(H, r1 + ry)
        src_band = light[a0:a1]
        src_band = np.concatenate([src_band[:, -rx:], src_band, src_band[:, :rx]], axis=1)   # wrap round the date line
        c = fftconvolve(src_band, k, mode='same')[:, rx:rx + W]
        glow[r0:r1] = c[r0 - a0:r0 - a0 + (r1 - r0)]
    glow = np.maximum(glow, 0)

    def sample(arr, lat, lon):     # bilinear, same as the browser
        y = (90 - lat) / dlat - 0.5; x = (lon + 180) / (360.0 / W) - 0.5
        y0 = int(math.floor(y)); x0 = int(math.floor(x)); fy = y - y0; fx = x - x0
        g = lambda yy, xx: arr[min(max(yy, 0), H - 1), xx % W]
        return (g(y0, x0) * (1 - fx) + g(y0, x0 + 1) * fx) * (1 - fy) + (g(y0 + 1, x0) * (1 - fx) + g(y0 + 1, x0 + 1) * fx) * fy

    name, la, lo, want = TARGET
    gm = sample(glow, la, lo)
    kfit = (10 ** ((NATURAL - want) / 2.5) - 1) / gm
    sqm = NATURAL - 2.5 * np.log10(1 + kfit * glow)
    q = np.clip(np.round((NATURAL - sqm) * SCALE), 0, 255).astype(np.uint8)
    OUT.mkdir(parents=True, exist_ok=True)
    Image.fromarray(q, 'L').save(OUT / 'sqm.png', optimize=True)
    meta = {'width': W, 'height': H, 'natural': NATURAL, 'scale': SCALE, 'k': kfit, 'radius_km': RADIUS_KM,
            'source': 'NASA Earth Observatory, Black Marble 2016 night lights (grayscale)', 'calibrated_to': f'{name} SQM {want}'}
    (OUT / 'meta.json').write_text(json.dumps(meta, indent=1))
    print(f'{W}x{H}  pixel ≈ {dy:.0f} km   k = {kfit:.4g}   sqm.png = {(OUT / "sqm.png").stat().st_size // 1024} KB')
    qf = q.astype(float)
    for n, la, lo in CHECKS:
        s = NATURAL - sample(qf, la, lo) / SCALE
        print(f'  {n:22} SQM {s:5.2f}  Bortle {bortle(s)}  naked-eye limit {nelm(s):.1f}')


if __name__ == '__main__':
    if len(sys.argv) < 2: sys.exit(__doc__)
    main(sys.argv[1])
