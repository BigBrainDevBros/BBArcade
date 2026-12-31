"""守家门的图集：python3 tools/zv-rush-art/build.py [小样.png] → games/zhapiville/assets/rush.png + rush.json
   世界里的：叹号、火苗围栏、雷、飞刃、雪球、史莱姆弹、掉的心、立王冠的柱子；白的（rush_px/ring/mark/wave/dot/lane/blot）由代码染色。
   界面里的：b_* 三选一的大图标（32×32），skull 进度条上的小史莱姆王。画法和 zv-party-art 一样：左上打光，深色描边。"""
import json, math, os, sys, importlib.util
H = os.path.dirname(os.path.abspath(__file__))
_s = importlib.util.spec_from_file_location('zv_party_common', os.path.join(H, '..', 'zv-party-art', 'common.py')); C = importlib.util.module_from_spec(_s); _s.loader.exec_module(C)
from math import cos, sin, pi, hypot, atan2
Px, art, rgb, mix, pack, sheet, INK, GOLD, WOOD, STONE, BLUE, RED, GREEN = C.Px, C.art, C.rgb, C.mix, C.pack, C.sheet, C.INK, C.GOLD, C.WOOD, C.STONE, C.BLUE, C.RED, C.GREEN
FIRE = ['#FFF6C0', '#FFE06E', '#FFB13B', '#F27A2E', '#D2432B', '#8E2A2A']
ICE = ['#FFFFFF', '#E2F7FF', '#B4E6FA', '#7CC4E8', '#4C93C6', '#2F6494']
STEEL = ['#FFFFFF', '#E6EDF5', '#BFCBDA', '#8C9AAF', '#5F6C84', '#434C62']
ROSE = ['#FFE3E0', '#FFB0AE', '#F2696F', '#D9434F', '#A72E40', '#74223A']
VIO = ['#F3E4FF', '#D4B2F5', '#A97BDB', '#7C52B4', '#573886']
fr = []
def add(n, p, **m): fr.append((n, p, m))
def mid(n, p): add(n, p, ax=p.w // 2, ay=p.h // 2)

# ---------------------------------------------------------------- 世界里的
add('rush_bang', art(['.#####.', '.#wyr#.', '.#wyr#.', '.#yrr#.', '.#yrr#.', '.#yrR#.', '..#r#..', '..###..', '.#yrR#.', '.#rRR#.', '..###..'], {'#': INK, 'w': '#FFF6D8', 'y': '#FFC24B', 'r': '#F2553F', 'R': '#B8322F'}), ax=3, ay=11)
one = Px(1, 1); one.set(0, 0, '#FFFFFF'); add('rush_px', one, ax=0, ay=0)
def soft(w, h, f):
    p = Px(w, h)
    for y in range(h):
        for x in range(w):
            a = f(x + .5 - w / 2, y + .5 - h / 2)
            if a > 0: p.set(x, y, '#FFFFFF', int(min(255, a)))
    return p
def el(rx, ry, inner, edge, fill): return lambda x, y: (lambda d: edge if inner < d <= 1 else fill if d <= inner else 0)(hypot(x / rx, y / ry))
mid('rush_mark', soft(48, 30, el(23, 14, .88, 255, 70)))
mid('rush_ring', soft(64, 64, el(31, 31, .9, 255, 0)))
def shock(x, y):
    d = hypot(x / 63, y / 63)
    if d > 1 or d < .8: return 0
    return 250 if d > .95 else 170 if d > .9 else 80
w = soft(128, 128, shock)
for y in range(128):
    for x in range(128):
        q = w.p[x, y]
        if q[3]: w.p[x, y] = rgb('#FFF3C4' if q[3] > 200 else '#FFC25A' if q[3] > 100 else '#F2743C', q[3])
mid('rush_wave', w)
mid('rush_dot', soft(9, 6, el(4.5, 3, .6, 200, 255)))
mid('rush_blot', soft(24, 13, lambda x, y: 255 if hypot(x / (10 + 1.6 * sin(atan2(y, x) * 5 + 1)), y / (5.2 + .9 * sin(atan2(y, x) * 5 + 1))) < 1 else 0))
# 一条冲刺的路：里头一排往前指的尖角
ln = Px(110, 30)
for y in range(30):
    for x in range(110):
        e = min(y, 29 - y); k = (x + abs(y - 14.5)) % 22
        ln.set(x, y, '#FFFFFF', 230 if e == 0 else 150 if k > 14 and e > 3 else 60)
mid('rush_lane', ln)
# 火苗围栏：四帧
for i in range(4):
    p = Px(11, 17); s = [0, 1, 0, -1][i]; hi = [13, 15, 14, 12][i]
    def flame(rx, hh, pal, base):
        def f(x, y):
            t = (base - y) / hh
            if t < 0 or t > 1: return None
            c = 5.5 + s * t * t * 2.2 + sin(t * 5 + i * 1.6) * .8 * t; r = rx * (1 - t) ** .75 * (.72 + .5 * min(1, t * 4))
            return pal if abs(x - c) < r else None
        p.fill(f)
    flame(4.4, hi, FIRE[3], 15); flame(3.4, hi - 3, FIRE[2], 15); flame(2.3, hi - 6, FIRE[1], 15); flame(1.2, hi - 9, FIRE[0], 15); p.rect(3, 15, 5, 1, WOOD[3]); p.outline('#8E2A2A'); add('rush_flame_%d' % i, p, ax=5, ay=15)
# 雷：三帧，从天上到脚下
import random
for i in range(3):
    rd = random.Random(7 + i * 5); p = Px(36, 150); x = 18 + rd.uniform(-6, 6); y = 0; pts = [(x, y)]
    while y < 140: y += rd.randint(9, 17); x += rd.uniform(-8, 8) if y < 118 else (18 - x) * .7; x = max(8, min(28, x)); pts.append((x, min(y, 144)))
    pts[-1] = (18, 144)
    for w2, c in ((4, '#F5A623'), (3, '#FFD85C'), (1, '#FFFFFF')):
        for (a, b), (c1, d) in zip(pts, pts[1:]):
            n = int(max(abs(c1 - a), abs(d - b))) * 2 + 1
            for k in range(n + 1): p.rect(round(a + (c1 - a) * k / n) - w2 // 2, round(b + (d - b) * k / n), w2, 1, c)
    for (a, b) in pts[2:-2:2]:
        g = rd.choice((-1, 1))
        for k in range(8): p.rect(round(a + g * k), round(b + k * 1.1), 2 if k < 4 else 1, 1, '#FFD85C')
    p.ell(18, 144, 13, 5, '#FFD85C'); p.ell(18, 144, 9, 3, '#FFFBE0'); add('rush_bolt_%d' % i, p, ax=18, ay=144)
# 转一整圈的刀光
for i in range(4):
    p = Px(72, 72); a0 = -pi * .5 + i * 1.9; ln2 = [3.4, 5.2, 5.6, 3.6][i]
    for y in range(72):
        for x in range(72):
            dx = x + .5 - 36; dy = y + .5 - 36; d = hypot(dx, dy); a = (a0 - atan2(dy, dx)) % (2 * pi)
            if a > ln2: continue
            k = 1 - a / ln2; th = 11 * k ** .7
            if 35 - th < d <= 35: e = (35 - d) / max(th, .1); p.set(x, y, '#FFFFFF' if e < .3 else '#D9F3FF' if e < .6 else '#9AD6F5', 245 if e < .6 else 170)
    mid('rush_spin_%d' % i, p)
# 飞刃
def crescent(w, h, dirx, diry):
    p = Px(w, h)
    def f(x, y):
        X = (x - w / 2); Y = (y - h / 2); u = X * dirx + Y * diry; v = -X * diry + Y * dirx
        o = hypot((u + 4) / 9.5, v / 11.5); n = hypot((u + 9) / 10.5, v / 11.5)
        if o > 1 or n < 1: return None
        return ICE[0] if o > .82 else ICE[2] if o > .62 else ICE[3]
    p.fill(f); return p.outline('#2F6494')
add('rush_blade_h', crescent(20, 26, 1, 0), ax=10, ay=13); add('rush_blade_d', crescent(26, 20, 0, 1), ax=13, ay=10); add('rush_blade_u', crescent(26, 20, 0, -1), ax=13, ay=10)
def ball(n, r, pal, ink, hl=True):
    p = Px(n, n); c = n / 2
    p.ell(c, c, r, r, None, lambda u, v: pal[0] if hypot(u + .38, v + .42) < .3 else pal[1] if hypot(u + .25, v + .3) < .72 else pal[2] if hypot(u + .12, v + .15) < 1 else pal[3])
    return p.outline(ink)
mid('rush_snow', ball(11, 4.5, ['#FFFFFF', '#EEF8FF', '#CBE4F4', '#9CC3DE'], '#4A6B8C')); mid('rush_goo', ball(13, 5.5, [GREEN[0], GREEN[2], GREEN[3], GREEN[4]], '#235236'))
def heart(n, pal=ROSE, ink=INK):
    p = Px(n, n); c = n / 2; k = n / 2 - 1.5
    def f(x, y):
        X = (x - c) / k * 1.12; Y = -(y - c - .06 * n) / k * 1.18
        v = (X * X + Y * Y - 1) ** 3 - X * X * Y ** 3
        if v > 0: return None
        l = hypot(X + .42, Y - .42); return pal[0] if l < .2 else pal[1] if l < .42 else pal[2] if X + -Y * .7 < .28 else pal[3] if X - Y * .7 < .85 else pal[4]
    p.fill(f); return p.outline(ink)
h = heart(13); add('rush_heart', h, ax=6, ay=12)
# 立王冠的柱子：木桩 → 石座 → 金座
def post(k):
    p = Px(20, 26); pal = [None, WOOD, STONE, GOLD][k]; p.p; c = lambda x: pal[0] if x < .16 else pal[1] if x < .5 else pal[2] if x < .82 else pal[3]
    for y in range(8, 21): p_w = 4 if k == 1 else 5; [p.set(10 - p_w + i, y, c(i / (2 * p_w))) for i in range(2 * p_w)]
    for y, w3 in ((5, 7), (6, 7), (7, 6), (21, 6), (22, 7), (23, 7)): [p.set(10 - w3 + i, y, (pal[0] if y == 5 else c(i / (2 * w3)))) for i in range(2 * w3)]
    if k == 1:
        for y in (11, 15, 18): p.rect(8, y, 3, 1, pal[3])
    else:
        p.ell(10, 14, 3, 3, ROSE[3]); p.ell(9.5, 13.5, 1.6, 1.6, ROSE[1])
    p.rect(5, 4, 10, 1, ROSE[2]); p.rect(4, 5, 12, 1, ROSE[3])       # 垫子
    return p.outline(INK)
for i in (1, 2, 3):
    p = post(i); b = p.im.getbbox(); q = Px(b[2] - b[0], b[3] - b[1]); q.im.paste(p.im.crop(b), (0, 0)); q.p = q.im.load(); add('rush_post_%d' % i, q, ax=10 - b[0], ay=q.h - 1)

# ---------------------------------------------------------------- 三选一的大图标 32×32
S = 32
def sword(p, x0, y0, L, pal=STEEL, wd=2.3, grip=GOLD):
    """斜着的剑：剑柄在左下 (x0,y0)，往右上伸 L"""
    q = Px(S, S); d = .7071
    def f(x, y):
        u = (x - x0) * d - (y - y0) * d; v = (x - x0) * d + (y - y0) * d
        if -7 <= u < 0: return (WOOD[2] if v < 0 else WOOD[3]) if abs(v) < 1.4 else (grip[2] if u < -5.4 and abs(v) < 2.2 else None)
        if 0 <= u < 2.6: return (grip[1] if v < -1.5 else grip[2] if v < 2 else grip[4]) if abs(v) < 5.2 else None
        if 2.6 <= u < L:
            w = wd if u < L - 4 else wd * (L - u) / 4
            return (pal[0] if v < -wd * .35 else pal[1] if v < 0 else pal[2] if v < wd * .55 else pal[3]) if abs(v) < w else None
    q.fill(f); q.outline(INK); p.paste(q, 0, 0); return p
def star(p, cx, cy, r, pal=GOLD, ink=INK, n=5, inr=.48):
    q = Px(S, S); pts = [(cx + cos(-pi / 2 + i * pi / n) * (r if i % 2 == 0 else r * inr), cy + sin(-pi / 2 + i * pi / n) * (r if i % 2 == 0 else r * inr)) for i in range(2 * n)]
    q.poly(pts, lambda x, y: pal[0] if hypot(x - cx + r * .25, y - cy + r * .3) < r * .28 else pal[1] if x + y < cx + cy else pal[2] if x + y < cx + cy + r * .7 else pal[3]); q.outline(ink); p.paste(q, 0, 0); return p
def arc(p, cx, cy, r, th, a0, a1, cols, ry=1.0, taper=True, ink=None):
    q = Px(S, S)
    def f(x, y):
        dx = x - cx; dy = (y - cy) / ry; d2 = hypot(dx, dy); a = (atan2(dy, dx) - a0) % (2 * pi); ln3 = (a1 - a0)
        if a > ln3: return None
        w = th * (a / ln3) ** .6 if taper else th
        if not r - w < d2 <= r: return None
        e = (r - d2) / max(w, .1); return cols[0] if e < .35 else cols[1] if e < .7 else cols[2]
    q.fill(f)
    if ink: q.outline(ink)
    p.paste(q, 0, 0); return p
I = {}
p = Px(S, S); arc(p, 16, 16.5, 14.5, 6.5, -pi * .1, pi * 1.62, [ICE[0], ICE[2], ICE[3]], ink=ICE[5]); sword(p, 11, 21, 17); I['whirl'] = p
p = Px(S, S); q = Px(S, S); q.poly([(18, 2), (7, 18), (14, 18), (10, 30), (25, 12.5), (17.5, 12.5), (23, 2)], lambda x, y: GOLD[0] if x + y * .35 < 15.5 else GOLD[1] if x + y * .35 < 19.5 else GOLD[2] if x + y * .35 < 22.5 else GOLD[3]); q.outline(INK, True); p.paste(q, 0, 0)
for a, b in ((4, 8), (27, 22), (5, 25), (28, 7)): p.rect(a, b, 2, 2, GOLD[1])
I['bolt'] = p
def fl(p, cx, by, hh, rx, pals, seed=0.0, ink='#8E2A2A'):
    q = Px(S, S)
    for j, c in enumerate(pals):
        h2 = hh * (1 - j * .23); r2 = rx * (1 - j * .22)
        def f(x, y, h2=h2, r2=r2, c=c):
            t = (by - j * .6 - y) / h2
            if t < 0 or t > 1: return None
            cx2 = cx + sin(t * 4.2 + seed) * 2.2 * t; return c if abs(x - cx2) < r2 * (1 - t) ** .7 * (.7 + .55 * min(1, t * 3.5)) else None
        q.fill(f)
    q.outline(ink); p.paste(q, 0, 0)
p = Px(S, S); fl(p, 18.5, 24, 22, 9, FIRE[4:0:-1], .4); fl(p, 10, 25, 12, 5, FIRE[4:1:-1], 2); sword(p, 9, 23, 22, [FIRE[0], FIRE[0], FIRE[1], FIRE[2]]); I['burn'] = p
p = Px(S, S); arc(p, 16, 16.5, 14, 1.6, -pi * .02, pi * .999, [BLUE[0], BLUE[1], BLUE[2]], .52, False); arc(p, 16, 16.5, 14, 1.6, pi * .999, pi * 1.98, [BLUE[2], BLUE[2], BLUE[3]], .52, False); star(p, 16, 16, 9.5); star(p, 27, 20.5, 4.4); star(p, 5, 12.5, 4.4); I['orbit'] = p
p = Px(S, S)
for k, (ox, oy, sc) in enumerate(((-9, 8, .5), (-3, 3, .74), (4, -3, 1))):
    q = Px(S, S); d = .7071
    def f(x, y):
        X = x - 16 - ox; Y = y - 16 - oy; u = (X * d - Y * d) / sc; v = (X * d + Y * d) / sc; o = hypot((u + 5) / 11, v / 13.5); n = hypot((u + 11.5) / 12.5, v / 13.5)
        if o > 1 or n < 1: return None
        return (ICE[0] if o > .84 else ICE[2] if o > .62 else ICE[3]) if k == 2 else (ICE[1] if o > .8 else ICE[3])
    q.fill(f); q.outline(ICE[5] if k < 2 else INK); p.paste(q, 0, 0)
I['blade'] = p
p = Px(S, S); sword(p, 8, 24, 26, [ICE[0], ICE[1], ICE[2], ICE[3]], 3.4, BLUE)
for cx, cy, r in ((9, 9, 6), (25, 24, 5)):
    q = Px(S, S)
    for i in range(6):
        a = i * pi / 3 + .52; q.line(cx, cy, cx + cos(a) * r, cy + sin(a) * r, ICE[0])
        for g in (-.5, .5): q.line(cx + cos(a) * r * .55, cy + sin(a) * r * .55, cx + cos(a) * r * .55 + cos(a + g * 2) * 2, cy + sin(a) * r * .55 + sin(a + g * 2) * 2, ICE[2])
    q.outline(ICE[5]); p.paste(q, 0, 0)
I['frost'] = p
p = Px(S, S); q = Px(S, S)
for i in range(10):
    a = i * pi / 5 + .15; q.poly([(16 + cos(a) * 15, 16 + sin(a) * 15), (16 + cos(a + .3) * 8, 16 + sin(a + .3) * 8), (16 + cos(a - .3) * 8, 16 + sin(a - .3) * 8)], STEEL[1] if a < 1.2 or a > 3.6 else STEEL[3])
q.outline(INK); p.paste(q, 0, 0); q = ball(22, 9, [VIO[0], VIO[1], VIO[2], VIO[3]], INK); p.paste(q, 5, 5); p.rect(11, 14, 3, 3, INK); p.rect(18, 14, 3, 3, INK); p.rect(11, 14, 1, 1, '#FFFFFF'); p.rect(18, 14, 1, 1, '#FFFFFF'); p.line(13, 20, 18, 20, INK); p.line(9, 11, 13, 13, INK); p.line(22, 11, 18, 13, INK); I['spike'] = p
p = Px(S, S); star(p, 16, 16, 15.5, [FIRE[0], FIRE[1], FIRE[2], FIRE[3]], '#8E2A2A', 9, .68); q = Px(S, S)
def shield(x, y):
    X = abs(x - 16); top = 7.5; 
    if y < top or y > 26: return None
    w = 8 if y < 16 else 8 * (1 - ((y - 16) / 10) ** 1.7)
    if X > w: return None
    if X > w - 1.8 or y < top + 1.8: return GOLD[1] if x < 16 else GOLD[3]
    return BLUE[1] if x < 14 else BLUE[2] if x < 18 else BLUE[3]
q.fill(shield); q.outline(INK); p.paste(q, 0, 0); p.rect(15, 12, 2, 8, '#FFFFFF'); p.rect(12, 15, 8, 2, '#FFFFFF'); I['thorn'] = p
p = Px(S, S); q = Px(S, S); d = .7071
def ham(x, y):
    u = (x - 15) * d - (y - 17) * d; v = (x - 15) * d + (y - 17) * d
    if -16 < u < 5 and abs(v) < 1.9: return WOOD[1] if v < -.5 else WOOD[2] if v < .8 else WOOD[3]
    if 4 <= u < 13 and abs(v) < 10.5:
        if abs(v) > 8: return GOLD[1] if v < 0 else GOLD[3]
        return STEEL[1] if u > 10.5 else STEEL[2] if u > 7 else STEEL[3]
q.fill(ham); q.outline(INK); p.paste(q, 0, 0)
for a, b, c, e in ((3, 6, 7, 8), (8, 2, 10, 6), (26, 26, 29, 29), (24, 29, 25, 31)): p.line(a, b, c, e, GOLD[1])
I['heavy'] = p
p = Px(S, S)
def ghost(x0, y0, L, c, ink):
    q = Px(S, S); sword(q, x0, y0, L); o = Px(S, S)
    for y in range(S):
        for x in range(S):
            if q.on(x, y): o.set(x, y, ink if q.get(x, y)[:3] == rgb(INK)[:3] else c)
    p.paste(o, 0, 0)
ghost(5, 18, 17, ICE[1], ICE[2]); ghost(8.5, 21, 18, ICE[2], ICE[3]); sword(p, 12.5, 24.5, 20); I['haste'] = p
p = Px(S, S); sword(p, 6.5, 26, 32, STEEL, 2.7)
q = Px(S, S)
for (a, b, sx, sy) in ((27, 13, 1, -1), (17, 28, -1, 1)):
    pass
q.line(15, 29, 29, 15, GOLD[2]); q.line(16, 29, 29, 16, GOLD[3]); q.rect(25, 14, 5, 2, GOLD[1]); q.rect(28, 14, 2, 5, GOLD[1]); q.rect(14, 25, 2, 5, GOLD[1]); q.rect(14, 28, 5, 2, GOLD[2]); q.outline(INK); p.paste(q, 0, 0); I['reach'] = p
p = Px(S, S); q = Px(S, S); q.fill(lambda x, y: (ROSE[2] if x + y < 32 else ROSE[3]) if 10.3 < hypot(x - 16, y - 16) < 13.2 or (hypot(x - 16, y - 16) < 15.8 and hypot(x - 16, y - 16) > 8 and (abs(x - 16) < 1.5 or abs(y - 16) < 1.5)) else None); q.outline(INK); p.paste(q, 0, 0); star(p, 16, 16, 8.2, n=4, inr=.36); I['crit'] = p
p = Px(S, S); q = Px(S, S)
for i in range(4): q.poly([(13, 17 - i), (2 + i * 1.6, 5 + i * 4.2), (5 + i * 1.8, 11 + i * 3.4), (14, 20)], [ICE[0], ICE[1], ICE[2], ICE[3]][i])
q.outline(INK); p.paste(q, 0, 0); q = Px(S, S)
q.poly([(12, 7), (21, 7), (21, 18), (29, 22), (30, 27), (12, 27)], lambda x, y: GREEN[2] if x < 15 else GREEN[3] if x < 19 or y > 21 and x < 24 else GREEN[4]); q.rect(11, 6, 11, 4, GOLD[1]); q.rect(18, 6, 4, 4, GOLD[3]); q.rect(12, 25, 19, 3, WOOD[3]); q.outline(INK); p.paste(q, 0, 0); I['nimble'] = p
p = Px(S, S); p.paste(heart(30), 1, 1); p.rect(20, 18, 4, 12, INK); p.rect(16, 22, 12, 4, INK); q = Px(S, S); q.rect(21, 18, 3, 11, '#FFFFFF'); q.rect(17, 22, 11, 3, '#FFFFFF'); q.outline(INK); p.paste(q, 0, 0); I['heart'] = p
p = Px(S, S); q = Px(S, S)
q.fill(lambda x, y: ((ROSE[2] if x < 16 else BLUE[2]) if y > 6 else STEEL[1]) if (hypot(x - 16, y - 13) > 5.6 and hypot(x - 16, y - 13) < 12 and y >= 13) or (y < 13 and y > 2 and 5.6 < abs(x - 16) < 12) else None); q.outline(INK)
r = Px(S, S); r.im = q.im.transpose(1); r.p = r.im.load(); p.paste(r, 0, 0); p.paste(heart(15), 8, 17); I['leech'] = p
for n, p in I.items(): add('b_' + n, p, ax=16, ay=16)
# 进度条上的小王：绿脸戴皇冠
add('rush_king', art(['..#..#..#..', '.#y##y##y#.', '.#yy#y#yy#.', '.#yyyyyyO#.', '.##########', '#gGGGGGGgd#', '#G#GGG#Ggd#', '#G#GGG#ggd#', '#GGG##GGgd#', '#dGGGGGgdd#', '.#########.'], {'#': INK, 'y': GOLD[1], 'O': GOLD[3], 'g': GREEN[4], 'G': GREEN[3], 'd': GREEN[5]}), ax=5, ay=5)
im, js = pack(fr, 512)
A = os.path.join(H, '../../games/zhapiville/assets'); im.save(A + '/rush.png', optimize=True)
json.dump({'image': 'rush.png?v=ru1', 'size': [im.width, im.height], 'frames': js, 'anims': {}}, open(A + '/rush.json', 'w'), separators=(',', ':'))
print(im.size, len(js), os.path.getsize(A + '/rush.png'))
if len(sys.argv) > 1:
    d = os.path.splitext(sys.argv[1])[0]; g = lambda *k: [p for n, p, _ in fr if n.startswith(k)]
    sheet(g('b_'), d + '-b.png', 5, 5, (232, 218, 190, 255)); sheet([p for n, p, _ in fr if not n.startswith('b_') and p.w < 80 and p.h < 80], d + '-w.png', 4, 8, (150, 150, 130, 255))
