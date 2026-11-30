"""Real screenshots for the home page cards (tex/cards/*.jpg).

Opens each page in a fixed state, hides the floating buttons, and saves a 720x360 JPEG.
Run it again whenever one of these pages changes.

Setup (once):   pip install playwright pillow && python -m playwright install chromium
Run (repo root): python tools/shots/cards.py            # all cards
                 python tools/shots/cards.py sky        # just one card

Needs an internet connection (pages load three.js, fonts and Astronomy Engine from CDNs).
Uses your real GPU; on a machine without one, set STARSET_SWIFTSHADER=1.
"""
import asyncio, functools, http.server, io, os, pathlib, sys, threading
from playwright.async_api import async_playwright
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / 'tex' / 'cards'
PORT = 8766
VIEW = (1440, 900)
SIZE = (720, 360)

# Clutter that should never be in a card picture
HIDE = """#astroFab,.astro-fab,#chatFab,.toast,#toast,.ssn-toast,#hint,.hint,#boot{display:none!important}"""

# name, page, wait (ms), JavaScript to run after loading, crop box (x, y, w, h) in the 1440x900 view
SHOTS = [
    ('explore', 'simulation.html#t=2026-03-20,pause', 14000,
     "document.getElementById('tbOverview')?.click()", (220, 180, 1000, 500)),
    ('sky', 'sky.html#at=2026-12-14T16:00:00Z', 12000, "location.hash='#panchang'", (400, 120, 1000, 500)),
    ('learn', 'simulation.html#tour-grand', 16000, '', (220, 330, 1000, 500)),
    ('scale', 'scale.html', 6000, "document.getElementById('mode')?.remove()", (500, 210, 800, 400)),
    ('poster', 'story.html', 8000, '', (400, 200, 1000, 500)),
    ('teach', 'simulation.html#saturn&t=2030-08-02,pause', 15000, '', (240, 200, 920, 460)),
]

SETUP = None          # optional async hook(context) — e.g. to serve CDN files from disk


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


def serve():
    h = functools.partial(Quiet, directory=str(ROOT))
    http.server.ThreadingHTTPServer(('127.0.0.1', PORT), h).serve_forever()


async def main(only):
    threading.Thread(target=serve, daemon=True).start()
    args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] if os.environ.get('STARSET_SWIFTSHADER') else []
    async with async_playwright() as p:
        b = await p.chromium.launch(args=args, executable_path=os.environ.get('STARSET_CHROME') or None)
        for name, page, wait, js, (x, y, w, h) in SHOTS:
            if only and name not in only: continue
            ctx = await b.new_context(viewport={'width': VIEW[0], 'height': VIEW[1]}, device_scale_factor=1)
            if SETUP: await SETUP(ctx)
            await ctx.add_init_script("try{localStorage.setItem('starset.music','off')}catch(e){}")
            pg = await ctx.new_page(); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)[:160]))
            await pg.goto(f'http://127.0.0.1:{PORT}/{page}')
            await pg.wait_for_timeout(wait)
            if js: await pg.evaluate(js); await pg.wait_for_timeout(2500)
            await pg.add_style_tag(content=HIDE); await pg.wait_for_timeout(300)
            if os.environ.get('STARSET_FULL'):      # whole view, to choose a crop box
                await pg.screenshot(path=str(OUT.parent.parent / 'tools' / 'shots' / f'full_{name}.png'))
            png = await pg.screenshot(clip={'x': x, 'y': y, 'width': w, 'height': h})
            im = Image.open(io.BytesIO(png)).convert('RGB').resize(SIZE, Image.LANCZOS)
            im.save(OUT / f'{name}.jpg', quality=80, optimize=True, progressive=True)
            kb = (OUT / f'{name}.jpg').stat().st_size // 1024
            print(f"{name:8} {page:42} {kb} KB  {'; '.join(errs[:2])}")
            await ctx.close()
        await b.close()


if __name__ == '__main__':
    asyncio.run(main(sys.argv[1:]))
