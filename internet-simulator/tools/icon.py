"""Draws the launcher icon and the splash picture: a globe of light lines with one repaired cable."""
import math, os
from PIL import Image, ImageDraw, ImageFilter
R = os.path.join(os.path.dirname(__file__), '..', 'android/app/src/main/res')
S = 1728  # 108 dp at 16x
ACC, INK = (87, 211, 195), (5, 8, 11)
def globe(size, radius, bg):
    im = Image.new('RGBA', (size, size), bg); c = size / 2; g = Image.new('RGBA', (size, size), (0, 0, 0, 0)); d = ImageDraw.Draw(g); w = round(radius * .045)
    ball = Image.new('RGBA', (size, size), (0, 0, 0, 0)); ImageDraw.Draw(ball).ellipse([c - radius, c - radius, c + radius, c + radius], fill=(14, 48, 54, 255)); im.alpha_composite(ball)
    def pt(lat, lon):
        a, o, t = math.radians(lat), math.radians(lon), math.radians(20)
        x, y, z = math.cos(a) * math.sin(o), math.sin(a), math.cos(a) * math.cos(o); return c + radius * x, c - radius * (y * math.cos(t) - z * math.sin(t)), y * math.sin(t) + z * math.cos(t)
    def path(ps, col, wd):
        run = []
        for p in ps + [None]:
            if p and p[2] > 0.1: run.append(p[:2])
            else:
                if len(run) > 1: d.line(run, fill=col, width=wd, joint='curve')
                run = []
    for lat in (-40, 0, 40): path([pt(lat, o) for o in range(-180, 181, 3)], (*ACC, 120), w)
    for lon in range(-180, 180, 45): path([pt(a, lon + 12) for a in range(-90, 91, 3)], (*ACC, 120), w)
    d.ellipse([c - radius, c - radius, c + radius, c + radius], outline=(*ACC, 255), width=round(w * 1.5)); im.alpha_composite(g)
    a, b = pt(-8, -46), pt(34, 40); arc = [(a[0] + (b[0] - a[0]) * k / 40, a[1] + (b[1] - a[1]) * k / 40 - math.sin(math.pi * k / 40) * radius * .42) for k in range(41)]
    l = Image.new('RGBA', (size, size), (0, 0, 0, 0)); e = ImageDraw.Draw(l); e.line(arc, fill=(240, 255, 252, 255), width=round(w * 2.6), joint='curve')
    for x, y in (arc[0], arc[-1]): r = radius * .135; e.ellipse([x - r, y - r, x + r, y + r], fill=(240, 255, 252, 255)); r *= .5; e.ellipse([x - r, y - r, x + r, y + r], fill=(255, 92, 82, 255) if x == arc[0][0] else (*ACC, 255))
    im.alpha_composite(l.filter(ImageFilter.GaussianBlur(radius * .05))); im.alpha_composite(l); return im
fg = globe(S, S * .27, (0, 0, 0, 0)); full = globe(S, S * .37, (*INK, 255))
for name, dp in (('mdpi', 1), ('hdpi', 1.5), ('xhdpi', 2), ('xxhdpi', 3), ('xxxhdpi', 4)):
    p = f'{R}/mipmap-{name}'; os.makedirs(p, exist_ok=True); fg.resize((round(108 * dp),) * 2, Image.LANCZOS).save(f'{p}/ic_launcher_foreground.png'); full.resize((round(48 * dp),) * 2, Image.LANCZOS).save(f'{p}/ic_launcher.png')
os.makedirs(f'{R}/drawable-xxhdpi', exist_ok=True); globe(1152, 330, (0, 0, 0, 0)).resize((864, 864), Image.LANCZOS).save(f'{R}/drawable-xxhdpi/splash_icon.png'); full.resize((512, 512), Image.LANCZOS).save('/tmp/s/icon.png')
