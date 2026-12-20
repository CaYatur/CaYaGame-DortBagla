"""Dört Bağla görselleri: simge (512), kapak (1200x630), varsayılan profil resmi (256) ve başarım simgeleri (128).
Çalıştırma: python3 tools/make-images.py   (Pillow gerekir). Yazı tipi kullanmaz; her şey şekillerle çizilir."""
import math, os, random
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'game', 'assets')
SS = 3  # süper örnekleme

BG = (10, 13, 20)
PLATE, PLATE2, EDGE, BACK = (24, 35, 59), (15, 23, 42), (43, 58, 92), (7, 10, 18)
RED, RED_HI, RED_LO = (239, 68, 68), (252, 165, 165), (153, 27, 27)
YEL, YEL_HI, YEL_LO = (250, 204, 21), (254, 249, 195), (180, 83, 9)
GOLD, WHITE, ORANGE = (251, 191, 36), (255, 255, 255), (249, 115, 22)


def canvas(w, h, color=(0, 0, 0, 0)):
    return Image.new('RGBA', (w * SS, h * SS), color)


def finish(img, w, h):
    return img.resize((w, h), Image.LANCZOS)


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def glow(img, cx, cy, r, color, alpha):
    layer = Image.new('RGBA', img.size, (0, 0, 0, 0))
    ImageDraw.Draw(layer).ellipse([cx - r, cy - r, cx + r, cy + r], fill=color + (alpha,))
    img.alpha_composite(layer.filter(ImageFilter.GaussianBlur(r * 0.55)))


def vgrad(w, h, top, bottom):
    g = Image.new('RGBA', (w, h))
    d = ImageDraw.Draw(g)
    for y in range(h):
        d.line([(0, y), (w, y)], fill=lerp(top, bottom, y / max(1, h - 1)) + (255,))
    return g


def disc(img, cx, cy, r, base, hi, lo, shadow=True, emblem=None):
    """Işıklı, hacimli taş: kaydırılmış radyal geçiş + alt gölge + üst parlama."""
    size = int(r * 2) + 4
    layer = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    hx, hy = size * 0.36, size * 0.30
    steps = 48
    for i in range(steps, 0, -1):
        t = i / steps
        rr = r * t
        # renk: merkezde açık, kenarda koyu; merkez parlamaya doğru kayar
        c = lerp(hi, base, min(1, (1 - t) * 0 + t * 1.25)) if t < 0.5 else lerp(base, lo, (t - 0.5) * 2)
        ox = (hx - size / 2) * (1 - t)
        oy = (hy - size / 2) * (1 - t)
        cx0, cy0 = size / 2 + ox, size / 2 + oy
        d.ellipse([cx0 - rr, cy0 - rr, cx0 + rr, cy0 + rr], fill=c + (255,))
    # iç halka çizgisi
    d.ellipse([size / 2 - r * 0.72, size / 2 - r * 0.72, size / 2 + r * 0.72, size / 2 + r * 0.72], outline=lo + (90,), width=max(1, int(r * 0.06)))
    if emblem == 'ring':
        d.ellipse([size / 2 - r * 0.32, size / 2 - r * 0.32, size / 2 + r * 0.32, size / 2 + r * 0.32], outline=lo + (150,), width=max(1, int(r * 0.09)))
        d.ellipse([size / 2 - r * 0.09, size / 2 - r * 0.09, size / 2 + r * 0.09, size / 2 + r * 0.09], fill=lo + (150,))
    elif emblem == 'star':
        pts = []
        for k in range(8):
            a = -math.pi / 2 + k * math.pi / 4
            rr = r * (0.36 if k % 2 == 0 else 0.12)
            pts.append((size / 2 + math.cos(a) * rr, size / 2 + math.sin(a) * rr))
        d.polygon(pts, fill=lo + (140,))
    # mask: yuvarlak
    mask = Image.new('L', (size, size), 0)
    ImageDraw.Draw(mask).ellipse([size / 2 - r, size / 2 - r, size / 2 + r, size / 2 + r], fill=255)
    layer.putalpha(Image.composite(layer.getchannel('A'), Image.new('L', (size, size), 0), mask))
    if shadow:
        sh = Image.new('RGBA', img.size, (0, 0, 0, 0))
        ImageDraw.Draw(sh).ellipse([cx - r, cy - r + r * 0.18, cx + r, cy + r + r * 0.18], fill=(0, 0, 0, 120))
        img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(r * 0.18)))
    img.alpha_composite(layer, (int(cx - size / 2), int(cy - size / 2)))
    # üst parlama
    sp = Image.new('RGBA', img.size, (0, 0, 0, 0))
    ImageDraw.Draw(sp).ellipse([cx - r * 0.55, cy - r * 0.72, cx + r * 0.05, cy - r * 0.32], fill=(255, 255, 255, 70))
    img.alpha_composite(sp.filter(ImageFilter.GaussianBlur(r * 0.08)))


def red(img, cx, cy, r, emblem='ring', shadow=True):
    disc(img, cx, cy, r, RED, RED_HI, RED_LO, shadow, emblem)


def yellow(img, cx, cy, r, emblem='star', shadow=True):
    disc(img, cx, cy, r, YEL, YEL_HI, YEL_LO, shadow, emblem)


def panel(img, x, y, w, h, cols, rows, discs, radius=None, hole=0.40):
    """Delikli tahta: arka, taşlar, delikli ön plaka, delik çerçeveleri. discs: {(r, c): 'R'|'Y'}"""
    radius = radius or w * 0.05
    pad = w * 0.045
    cw, ch = (w - pad * 2) / cols, (h - pad * 2) / rows
    # dış gölge
    sh = Image.new('RGBA', img.size, (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle([x, y + h * 0.04, x + w, y + h * 1.03], radius, fill=(0, 0, 0, 150))
    img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(w * 0.03)))
    # arka
    back = Image.new('RGBA', img.size, (0, 0, 0, 0))
    ImageDraw.Draw(back).rounded_rectangle([x + pad * 0.6, y + pad * 0.6, x + w - pad * 0.6, y + h - pad * 0.6], radius * 0.6, fill=BACK + (255,))
    img.alpha_composite(back)
    # taşlar (plakanın arkasında)
    for (r, c), m in discs.items():
        cx = x + pad + cw * (c + 0.5); cy = y + pad + ch * (r + 0.5)
        (red if m == 'R' else yellow)(img, cx, cy, min(cw, ch) * 0.43, shadow=False)
    # plaka: geçişli, deliklerle maskelenmiş
    plate = vgrad(int(w), int(h), lerp(PLATE, WHITE, 0.08), PLATE2)
    mask = Image.new('L', (int(w), int(h)), 0)
    md = ImageDraw.Draw(mask)
    md.rounded_rectangle([0, 0, w - 1, h - 1], radius, fill=255)
    hr = min(cw, ch) * hole
    for r in range(rows):
        for c in range(cols):
            cx = pad + cw * (c + 0.5); cy = pad + ch * (r + 0.5)
            md.ellipse([cx - hr, cy - hr, cx + hr, cy + hr], fill=0)
    plate.putalpha(mask)
    img.alpha_composite(plate, (int(x), int(y)))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([x, y, x + w, y + h], radius, outline=EDGE + (255,), width=max(2, int(w * 0.006)))
    # delik çerçeveleri
    rim = Image.new('RGBA', img.size, (0, 0, 0, 0))
    rd = ImageDraw.Draw(rim)
    for r in range(rows):
        for c in range(cols):
            cx = x + pad + cw * (c + 0.5); cy = y + pad + ch * (r + 0.5)
            rd.arc([cx - hr, cy - hr, cx + hr, cy + hr], 200, 340, fill=(0, 0, 0, 140), width=max(1, int(hr * 0.12)))
            rd.arc([cx - hr, cy - hr, cx + hr, cy + hr], 20, 160, fill=(255, 255, 255, 50), width=max(1, int(hr * 0.1)))
    img.alpha_composite(rim)
    return pad, cw, ch


def win_line(img, x, y, pad, cw, ch, a, b, width):
    (r1, c1), (r2, c2) = a, b
    p1 = (x + pad + cw * (c1 + 0.5), y + pad + ch * (r1 + 0.5))
    p2 = (x + pad + cw * (c2 + 0.5), y + pad + ch * (r2 + 0.5))
    g = Image.new('RGBA', img.size, (0, 0, 0, 0))
    ImageDraw.Draw(g).line([p1, p2], fill=RED + (200,), width=int(width * 3))
    img.alpha_composite(g.filter(ImageFilter.GaussianBlur(width * 1.4)))
    d = ImageDraw.Draw(img)
    d.line([p1, p2], fill=WHITE + (240,), width=int(width))
    for p in (p1, p2):
        d.ellipse([p[0] - width / 2, p[1] - width / 2, p[0] + width / 2, p[1] + width / 2], fill=WHITE + (240,))


def background(w, h, glows=True):
    img = Image.new('RGBA', (w, h), BG + (255,))
    if glows:
        glow(img, w * 0.08, -h * 0.1, w * 0.5, (220, 38, 38), 70)
        glow(img, w * 1.05, h * 0.15, w * 0.45, (234, 179, 8), 40)
    return img


# ------------------------------------------------------------------ simge
def make_icon():
    S = 512 * SS
    img = background(S, S)
    d = ImageDraw.Draw(img)
    pad = S * 0.12
    discs = {(3, 0): 'R', (3, 1): 'Y', (3, 2): 'R', (3, 3): 'Y', (2, 1): 'R', (2, 2): 'Y', (2, 3): 'R', (1, 2): 'R', (1, 3): 'Y', (0, 3): 'R'}
    p, cw, ch = panel(img, pad, pad * 1.25, S - pad * 2, (S - pad * 2) * 0.9, 4, 4, discs, radius=S * 0.07, hole=0.40)
    win_line(img, pad, pad * 1.25, p, cw, ch, (3, 0), (0, 3), S * 0.022)
    # üstte düşmeyi bekleyen sarı taş
    yellow(img, pad + p + cw * 0.5, pad * 0.62, min(cw, ch) * 0.38)
    # köşeler yuvarlak (simge karesi)
    mask = Image.new('L', (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1], S * 0.2, fill=255)
    img.putalpha(mask)
    finish(img, 512, 512).save(os.path.join(OUT, 'icon.png'), optimize=True)


# ------------------------------------------------------------------ kapak
def make_cover():
    W, H = 1200 * SS, 630 * SS
    img = background(W, H)
    rnd = random.Random(7)
    # arkada uçuşan taşlar
    for i in range(16):
        x = rnd.uniform(0, W * 0.48); y = rnd.uniform(H * 0.05, H * 0.95); r = rnd.uniform(H * 0.025, H * 0.06)
        f = red if i % 2 else yellow
        layer = Image.new('RGBA', img.size, (0, 0, 0, 0))
        f(layer, x, y, r, shadow=False)
        layer.putalpha(layer.getchannel('A').point(lambda a: int(a * 0.35)))
        img.alpha_composite(layer.filter(ImageFilter.GaussianBlur(r * 0.08)))
    # büyük tahta, sağda hafif eğik
    cols, rows = 7, 6
    bw = W * 0.46; bh = bw * rows / cols * 1.0
    bx = W * 0.47; by = H * 0.19
    discs = {
        (5, 0): 'Y', (5, 1): 'R', (5, 2): 'R', (5, 3): 'Y', (5, 4): 'Y', (5, 5): 'R', (5, 6): 'Y',
        (4, 1): 'Y', (4, 2): 'Y', (4, 3): 'R', (4, 4): 'Y', (4, 5): 'R',
        (3, 2): 'R', (3, 3): 'Y', (3, 4): 'R', (3, 5): 'Y',
        (2, 3): 'Y', (2, 4): 'Y', (2, 5): 'R',
        (1, 5): 'R',
    }
    board = Image.new('RGBA', img.size, (0, 0, 0, 0))
    p, cw, ch = panel(board, bx, by, bw, bh, cols, rows, discs, radius=bw * 0.045, hole=0.40)
    win_line(board, bx, by, p, cw, ch, (5, 2 + 0), (2, 5), W * 0.006)
    img.alpha_composite(board)
    # düşen kırmızı taş ve hız izi
    fx = bx + p + cw * 6.5; fy = by - H * 0.085
    trail = Image.new('RGBA', img.size, (0, 0, 0, 0))
    td = ImageDraw.Draw(trail)
    for k in range(10):
        td.ellipse([fx - cw * 0.38, fy - H * 0.02 * k - cw * 0.38, fx + cw * 0.38, fy - H * 0.02 * k + cw * 0.38], fill=RED + (int(40 - k * 4),))
    img.alpha_composite(trail.filter(ImageFilter.GaussianBlur(10)))
    red(img, fx, fy, min(cw, ch) * 0.42)
    # solda başlık yerine büyük "4" bağlantı işareti: dört taş ve çizgi
    cx0, cy0 = W * 0.08, H * 0.36
    gap = W * 0.075
    for k in range(4):
        (red if k % 2 == 0 else red)(img, cx0 + gap * k + gap * 0.5, cy0 + gap * 0.2 * k, W * 0.03)
    d = ImageDraw.Draw(img)
    d.line([(cx0 + gap * 0.5, cy0), (cx0 + gap * 3.5, cy0 + gap * 0.6)], fill=WHITE + (230,), width=int(W * 0.006))
    for k in range(3):
        yellow(img, cx0 + gap * k + gap, cy0 + H * 0.22 + gap * 0.15 * k, W * 0.022)
    # alt şerit: kipler (simgeler: bomba, dönen ok, çekme oku, beşli)
    y0 = H * 0.80
    chips = [W * 0.08, W * 0.16, W * 0.24, W * 0.32]
    for i, x in enumerate(chips):
        d.rounded_rectangle([x - W * 0.032, y0 - W * 0.032, x + W * 0.032, y0 + W * 0.032], W * 0.014, fill=(23, 32, 51, 255), outline=(51, 64, 90, 255), width=SS * 2)
        if i == 0:
            disc(img, x, y0 + W * 0.004, W * 0.016, (31, 41, 55), (107, 114, 128), (3, 7, 18), False)
            d.line([(x + W * 0.008, y0 - W * 0.012), (x + W * 0.018, y0 - W * 0.022)], fill=(214, 211, 209, 255), width=SS * 3)
            glow(img, x + W * 0.019, y0 - W * 0.023, W * 0.006, GOLD, 255)
        elif i == 1:
            d.arc([x - W * 0.018, y0 - W * 0.018, x + W * 0.018, y0 + W * 0.018], 200, 470, fill=WHITE + (230,), width=SS * 4)
            d.polygon([(x + W * 0.017, y0 - W * 0.002), (x + W * 0.024, y0 - W * 0.012), (x + W * 0.008, y0 - W * 0.012)], fill=WHITE + (230,))
        elif i == 2:
            d.line([(x, y0 - W * 0.02), (x, y0 + W * 0.016)], fill=WHITE + (230,), width=SS * 4)
            d.polygon([(x - W * 0.01, y0 + W * 0.006), (x + W * 0.01, y0 + W * 0.006), (x, y0 + W * 0.02)], fill=WHITE + (230,))
        else:
            for k in range(5):
                red(img, x - W * 0.02 + k * W * 0.01, y0, W * 0.0055, emblem=None, shadow=False)
    finish(img, 1200, 630).convert('RGB').save(os.path.join(OUT, 'cover.png'), optimize=True)


# ------------------------------------------------------------------ profil resmi
def make_avatar():
    S = 256 * SS
    img = Image.new('RGBA', (S, S), (23, 32, 51, 255))
    glow(img, S * 0.3, S * 0.2, S * 0.5, (220, 38, 38), 60)
    glow(img, S * 0.8, S * 0.9, S * 0.45, (234, 179, 8), 50)
    red(img, S * 0.4, S * 0.46, S * 0.22)
    yellow(img, S * 0.62, S * 0.6, S * 0.18)
    mask = Image.new('L', (S, S), 0)
    ImageDraw.Draw(mask).ellipse([0, 0, S - 1, S - 1], fill=255)
    img.putalpha(mask)
    finish(img, 256, 256).save(os.path.join(OUT, 'avatar.png'), optimize=True)


# ------------------------------------------------------------------ başarımlar
def medal(draw_fn, ring):
    S = 128 * SS
    img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    glow(img, S / 2, S / 2, S * 0.46, ring, 90)
    d = ImageDraw.Draw(img)
    d.ellipse([S * 0.08, S * 0.08, S * 0.92, S * 0.92], fill=(17, 24, 39, 255))
    d.ellipse([S * 0.08, S * 0.08, S * 0.92, S * 0.92], outline=ring + (255,), width=int(S * 0.045))
    d.ellipse([S * 0.15, S * 0.15, S * 0.85, S * 0.85], outline=(255, 255, 255, 25), width=SS * 2)
    draw_fn(img, ImageDraw.Draw(img), S)
    return finish(img, 128, 128)


def star(d, cx, cy, r, color, n=5, inner=0.45):
    pts = []
    for k in range(n * 2):
        a = -math.pi / 2 + k * math.pi / n
        rr = r if k % 2 == 0 else r * inner
        pts.append((cx + math.cos(a) * rr, cy + math.sin(a) * rr))
    d.polygon(pts, fill=color + (255,))


def row(img, S, n, f, y=0.5, r=0.085):
    gap = S * 0.17
    x0 = S / 2 - gap * (n - 1) / 2
    for k in range(n):
        f(img, x0 + gap * k, S * y, S * r, shadow=False)


def make_achievements():
    os.makedirs(os.path.join(OUT, 'ach'), exist_ok=True)
    G = GOLD

    def first(img, d, S):
        red(img, S / 2, S / 2, S * 0.2); star(d, S * 0.68, S * 0.32, S * 0.09, G)

    def online(img, d, S):
        red(img, S * 0.38, S * 0.52, S * 0.14); yellow(img, S * 0.62, S * 0.52, S * 0.14)
        d.arc([S * 0.3, S * 0.18, S * 0.7, S * 0.5], 200, 340, fill=(147, 197, 253, 255), width=SS * 4)
        d.arc([S * 0.38, S * 0.26, S * 0.62, S * 0.46], 200, 340, fill=(147, 197, 253, 255), width=SS * 4)

    def ten(img, d, S):
        for k in range(10):
            a = -math.pi / 2 + k * 2 * math.pi / 10
            (red if k % 2 == 0 else yellow)(img, S / 2 + math.cos(a) * S * 0.24, S / 2 + math.sin(a) * S * 0.24, S * 0.055, emblem=None, shadow=False)
        star(d, S / 2, S / 2, S * 0.1, G)

    def fifty(img, d, S):
        for ring_r, n in ((0.27, 14), (0.17, 9)):
            for k in range(n):
                a = k * 2 * math.pi / n
                yellow(img, S / 2 + math.cos(a) * S * ring_r, S / 2 + math.sin(a) * S * ring_r, S * 0.04, emblem=None, shadow=False)
        star(d, S / 2, S / 2, S * 0.08, G)

    def expert(img, d, S):
        d.polygon([(S * 0.3, S * 0.6), (S * 0.32, S * 0.34), (S * 0.42, S * 0.46), (S * 0.5, S * 0.28), (S * 0.58, S * 0.46), (S * 0.68, S * 0.34), (S * 0.7, S * 0.6)], fill=G + (255,))
        red(img, S / 2, S * 0.68, S * 0.1)

    def five(img, d, S):
        row(img, S, 5, red, y=0.5, r=0.07)
        d.line([(S * 0.16, S * 0.5), (S * 0.84, S * 0.5)], fill=WHITE + (220,), width=SS * 3)

    def bomb(img, d, S):
        disc(img, S * 0.47, S * 0.56, S * 0.2, (31, 41, 55), (107, 114, 128), (3, 7, 18), True)
        d.line([(S * 0.58, S * 0.4), (S * 0.68, S * 0.28)], fill=(214, 211, 209, 255), width=SS * 4)
        glow(img, S * 0.69, S * 0.27, S * 0.06, ORANGE, 255)
        star(ImageDraw.Draw(img), S * 0.69, S * 0.27, S * 0.06, G, n=6, inner=0.4)

    def spin(img, d, S):
        d.arc([S * 0.22, S * 0.22, S * 0.78, S * 0.78], 210, 500, fill=WHITE + (230,), width=SS * 6)
        d.polygon([(S * 0.74, S * 0.46), (S * 0.86, S * 0.34), (S * 0.66, S * 0.32)], fill=WHITE + (230,))
        red(img, S * 0.44, S * 0.56, S * 0.1); yellow(img, S * 0.58, S * 0.44, S * 0.08)

    def pull(img, d, S):
        yellow(img, S / 2, S * 0.32, S * 0.1); red(img, S / 2, S * 0.56, S * 0.1)
        d.line([(S * 0.5, S * 0.68), (S * 0.5, S * 0.84)], fill=WHITE + (230,), width=SS * 5)
        d.polygon([(S * 0.42, S * 0.78), (S * 0.58, S * 0.78), (S * 0.5, S * 0.88)], fill=WHITE + (230,))

    def large(img, d, S):
        for r in range(4):
            for c in range(5):
                cx = S * 0.24 + c * S * 0.13; cy = S * 0.3 + r * S * 0.13
                d.ellipse([cx - S * 0.045, cy - S * 0.045, cx + S * 0.045, cy + S * 0.045], fill=(7, 10, 18, 255), outline=(51, 64, 90, 255), width=SS)
        for k in range(4):
            red(img, S * 0.24 + k * S * 0.13, S * 0.69 - k * S * 0.13, S * 0.045, emblem=None, shadow=False)

    def all_modes(img, d, S):
        cols = [RED, YEL, (96, 165, 250), (52, 211, 153), ORANGE]
        for k, c in enumerate(cols):
            a = -math.pi / 2 + k * 2 * math.pi / 5
            disc(img, S / 2 + math.cos(a) * S * 0.22, S / 2 + math.sin(a) * S * 0.22, S * 0.075, c, lerp(c, WHITE, 0.6), lerp(c, BG, 0.5), False)
        star(d, S / 2, S / 2, S * 0.08, G)

    def streak(img, d, S):
        for k in range(5):
            red(img, S * 0.22 + k * S * 0.14, S * 0.6 - k * S * 0.05, S * 0.06, emblem=None, shadow=False)
        d.polygon([(S * 0.5, S * 0.2), (S * 0.62, S * 0.36), (S * 0.56, S * 0.36), (S * 0.62, S * 0.5), (S * 0.44, S * 0.32), (S * 0.5, S * 0.32)], fill=ORANGE + (255,))

    def flawless(img, d, S):
        row(img, S, 4, red, y=0.52, r=0.07)
        star(d, S * 0.5, S * 0.28, S * 0.08, G); star(d, S * 0.32, S * 0.3, S * 0.05, G); star(d, S * 0.68, S * 0.3, S * 0.05, G)

    def rating(img, d, S):
        d.line([(S * 0.24, S * 0.7), (S * 0.42, S * 0.52), (S * 0.54, S * 0.6), (S * 0.74, S * 0.34)], fill=(52, 211, 153, 255), width=SS * 6, joint='curve')
        d.polygon([(S * 0.78, S * 0.28), (S * 0.66, S * 0.3), (S * 0.76, S * 0.4)], fill=(52, 211, 153, 255))
        star(d, S * 0.32, S * 0.32, S * 0.08, G)

    def hundred(img, d, S):
        for r in range(3):
            for c in range(3):
                (red if (r + c) % 2 == 0 else yellow)(img, S * 0.32 + c * S * 0.18, S * 0.32 + r * S * 0.18, S * 0.07, emblem=None, shadow=False)

    items = {
        'first-win': (first, RED), 'online-win': (online, (96, 165, 250)), 'ten-wins': (ten, G), 'fifty-wins': (fifty, G),
        'expert-win': (expert, G), 'five-win': (five, RED), 'bomb-win': (bomb, ORANGE), 'spin-win': (spin, (167, 139, 250)),
        'pull-win': (pull, YEL), 'large-win': (large, (96, 165, 250)), 'all-modes': (all_modes, (52, 211, 153)),
        'streak-5': (streak, ORANGE), 'flawless': (flawless, G), 'rating-1300': (rating, (52, 211, 153)), 'hundred-games': (hundred, WHITE),
    }
    for name, (fn, ring) in items.items():
        medal(fn, ring).save(os.path.join(OUT, 'ach', name + '.png'), optimize=True)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    make_icon(); make_cover(); make_avatar(); make_achievements()
    print('görseller yazıldı:', OUT)
