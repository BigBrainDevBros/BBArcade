#!/usr/bin/env python3
"""交情那本相册的图：四幅合影的背景、小章、小心 → games/zhapiville/assets/ties.png + ties.json
用法：python3 tools/zv-ties-art/build.py [看样子的文件夹]
   房子、树、喷泉、船都是地图上现成的那几张，合影里的镇子就是走得到的那个镇子；天和水是这里抖出来的。
   人不在图里：两个人现在穿什么，网页当场画上去（ui/ties.js），脚站在 y=63。"""
import os, sys, json, random, math
from PIL import Image
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'zv-story-art'))
from common import *
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'games', 'zhapiville', 'assets'); V = '1'
W, H, GY = 120, 72, 46                     # 照片多大；地从哪一行开始
_c = {}
def fr(at, n):
    if at not in _c: _c[at] = (json.load(open(D + '/%s.json' % at))['frames'], Image.open(D + '/%s.png' % at).convert('RGBA'))
    f, im = _c[at]; f = f[n]; return im.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h']))
def put(p, at, n, x, foot, flip=False, dim=None, k=0.0):
    """x 左边，foot 脚踩在哪一行；dim、k：整个往某个颜色靠一点（远处、夜里）"""
    im = fr(at, n)
    if flip: im = im.transpose(Image.FLIP_LEFT_RIGHT)
    if dim:
        q = im.load(); d = rgb(dim)
        for j in range(im.height):
            for i in range(im.width):
                c = q[i, j]
                if c[3]: q[i, j] = tuple(int(c[t] + (d[t] - c[t]) * k) for t in range(3)) + (c[3],)
    y = int(foot - im.height); t = Image.new('RGBA', p.im.size, (0, 0, 0, 0)); t.paste(im, (int(x), y)); p.im.alpha_composite(t); p.p = p.im.load()
def sky(p, pal, h=GY + 2, k=.9): p.fill(lambda x, y: ramp(pal, y / h, x, y, k), (0, 0, W, h))
def hills(p, y0, amp, wl, ph, c, hi=None):
    for x in range(W):
        t = int(y0 - amp * (math.sin(x / wl + ph) + .45 * math.sin(x / wl * 2.3 + ph * 2)))
        for y in range(t, GY + 2): p.set(x, y, hi if hi and y == t else c)
def cloud(p, x, y, w, c, lo):
    for i, (dx, r) in enumerate([(0, 3), (w * .28, 5), (w * .58, 4), (w * .85, 3)]): p.ell(x + dx, y - r * .5, r + 1.5, r, c)
    p.rect(x - 3, y - 1, w + 4, 2, lo)
def ground(p, pal, seed, speck):
    """草地：远处深一点，近处亮一点，几簇小草"""
    p.fill(lambda x, y: ramp(pal, (y - GY) / (H - GY), x, y, .8), (0, GY, W, H)); r = random.Random(seed)
    for _ in range(26):
        x, y = r.randrange(W), r.randrange(GY + 4, H - 2); p.set(x, y, speck); p.set(x + 1, y - 1, speck); p.set(x + 2, y, speck)
def path(p, pal, a, b, c0, c1):
    for y in range(GY + 1, H):
        k = (y - GY) / (H - GY); l, q = a[0] + (a[1] - a[0]) * k, b[0] + (b[1] - b[0]) * k
        for x in range(int(l), int(q)): p.set(x, y, ramp(pal, k, x, y, .8))
        p.set(l, y, c0); p.set(q, y, c1)

def one():
    """认识：院门口，上午"""
    p = Px(W, H); sky(p, ['#6FC3EC', '#9ADBF2', '#C6EDF3', '#EAF7E8']); cloud(p, 70, 13, 26, '#FFFFFF', '#D8EFF6'); cloud(p, 98, 24, 16, '#FFFFFF', '#D8EFF6')
    hills(p, 38, 4, 15, .8, '#8CCB9C', '#A8DBAC'); hills(p, 44, 2, 9, 2.1, '#64B277', '#7CC487')
    ground(p, ['#7DBB45', '#97CC4B', '#B4D84C'], 3, '#6BA83C')
    put(p, 'props', 'house_a', -7, 53); put(p, 'props', 'tree_oak_a', 91, 54)
    for x in (40, 56, 72): put(p, 'props', 'fence_h', x, 54)
    path(p, ['#D2B27E', '#DCC18E', '#E4CE9F'], (18, 6), (34, 64), '#BE9A66', '#BE9A66')
    put(p, 'props', 'mailbox', 105, 64); put(p, 'props', 'flower_patch_a', 82, 60)
    return p
def two():
    """熟人：河边那张长椅，下午"""
    p = Px(W, H); sky(p, ['#F7B65C', '#FBCB72', '#FDDE93', '#FFF0C0']); p.ell(88, 24, 9, 9, '#FFF9DC'); p.im.alpha_composite(glow(20, '#FFFFFF', 70).im, (68, 4)); p.p = p.im.load()
    hills(p, 34, 4, 17, 2.4, '#D9A25E', '#EDBB73'); hills(p, 38, 2, 8, .3, '#A79A53', '#BDAF62')
    r = random.Random(5)
    p.fill(lambda x, y: ramp(['#F9D88C', '#8CC9B8', '#58AEB4'], (y - 39) / 9, x, y, .9), (0, 39, W, 49))
    for _ in range(26): x, y = r.randrange(W), r.randrange(40, 48); p.rect(x, y, r.randrange(2, 6), 1, '#FFF6D2')
    ground2 = ['#8FAE3E', '#A9C147', '#C4D255']
    p.fill(lambda x, y: ramp(ground2, (y - 48) / (H - 48), x, y, .8), (0, 48, W, H)); p.rect(0, 48, W, 1, '#6E8C35')
    for _ in range(24): x, y = r.randrange(W), r.randrange(52, H - 2); p.set(x, y, '#7F9C39'); p.set(x + 1, y - 1, '#7F9C39'); p.set(x + 2, y, '#7F9C39')
    put(p, 'props', 'tree_gold', -5, 60); put(p, 'props', 'lamp', 104, 60); put(p, 'props', 'reeds', 26, 53); put(p, 'props', 'boat', 71, 48, dim='#FBD68A', k=.18)
    put(p, 'props', 'bench', 48, 59)
    for x, y in ((28, 57), (35, 66), (97, 68), (20, 68)): p.rect(x, y, 2, 1, '#E8893A'); p.set(x + 1, y - 1, '#F5B048')
    return p
def three():
    """朋友：敲过钟的广场，天快黑了，彩旗挂起来"""
    p = Px(W, H); sky(p, ['#4A3F86', '#7A4F97', '#B9628F', '#EE8B72', '#FFC57E'])
    r = random.Random(9)
    for _ in range(12): p.set(r.randrange(W), r.randrange(2, 18), '#FFE9C2')
    hills(p, 41, 3, 13, 1.2, '#6A4377', '#84518A')
    put(p, 'props', 'house_b', -14, 50, dim='#6A3F78', k=.34); put(p, 'props', 'house_d', 86, 50, dim='#6A3F78', k=.34)
    P = ['#A08A9C', '#B9A3A8', '#D2BDB4']
    p.fill(lambda x, y: ramp(P, (y - GY) / (H - GY), x, y, .8), (0, GY + 2, W, H)); p.rect(0, GY + 2, W, 1, '#6F5C78')
    for j, y in enumerate(range(GY + 6, H, 6)):
        p.rect(0, y, W, 1, '#93808F')
        for x in range((j % 2) * 7, W, 14): p.rect(x, y - 5, 1, 5, '#93808F')
    put(p, 'village', 'v_fountain2_f0', 32, 58, dim='#F0A080', k=.08)
    put(p, 'props', 'stall_a', -8, 62); put(p, 'props', 'stall_c', 92, 62)
    # 彩旗：从左边一直挂到右边
    C = ['#E8564A', '#FFD85C', '#5CB85F', '#57A0D3', '#F08BB4']
    for a, b, d in ((-4, 62, 9), (58, 124, 9)):
        for x in range(a, b):
            t = (x - a) / (b - a); y = int(5 + d * 4 * t * (1 - t)); p.set(x, y, '#3A2A48')
            if (x - a) % 8 == 2:
                c = C[((x - a) // 8 + (0 if a < 0 else 2)) % 5]
                for q in range(5): p.rect(x + q // 2, y + 1 + q, 5 - 2 * (q // 2), 1, c if q < 4 else c)
    p.im.alpha_composite(glow(26, '#FFD98A', 60).im, (34, 34)); p.p = p.im.load()
    return p
def four():
    """老友：夜里的码头，船点着灯，天上放烟花"""
    p = Px(W, H); sky(p, ['#10152F', '#161D3F', '#1D2850', '#2C3A70', '#46508E']); r = random.Random(21)
    for _ in range(34): p.set(r.randrange(W), r.randrange(0, 36), r.choice(['#FFFFFF', '#B2C6E6', '#8CA4D0']))
    hills(p, 41, 3, 16, .4, '#1A2350', '#26316A')
    p.fill(lambda x, y: ramp(['#46508E', '#28407A', '#1B2C5C'], (y - 42) / 14, x, y, .9), (0, 42, W, 58))
    for n, x, y in (('v_fw_y_2', 32, 41), ('v_fw_r_2', 74, 34), ('v_fw_b_1', 6, 30)): put(p, 'village', n, x, y)
    for x, c in ((30, '#FFD85C'), (84, '#F58A6E'), (58, '#8FD0F5')):
        for i in range(7): w = r.randrange(2, 9 - i // 2); p.rect(x - w // 2 + r.randrange(-2, 3), 44 + i * 2, w, 1, mix(c, '#28407A', .45 + i * .06))
    put(p, 'village', 'v_boat2_f1', -22, 58, dim='#1D2850', k=.22)
    for x, y in ((3, 48), (13, 49), (24, 49), (35, 48)): g = glow(5, '#FFE08A', 150, 3); t = Image.new('RGBA', p.im.size, (0, 0, 0, 0)); t.paste(g.im, (x - 5 + 1, y - 5)); p.im.alpha_composite(t); p.p = p.im.load()
    # 木码头
    B = ['#8A6248', '#74503C', '#5C3F33']
    p.rect(0, 55, W, H - 55, B[1])
    for y in range(55, H, 5):
        p.rect(0, y, W, 1, '#A97C58' if y == 55 else '#8F674B'); p.rect(0, y + 4, W, 1, '#3E2B2A')
        for x in range((y * 7) % 23, W, 29): p.rect(x, y, 1, 5, '#3E2B2A'); p.set(x + 2, y + 2, B[2]); p.set(x - 2, y + 2, B[2])
    put(p, 'props', 'lamp', 103, 64)
    for q, a in ((18, 90), (30, 46)):
        g = glow(q, '#FFD36A', a, 5); t = Image.new('RGBA', p.im.size, (0, 0, 0, 0)); t.paste(g.im, (109 - q, 34 - q)); p.im.alpha_composite(t); p.p = p.im.load()
    g = glow(34, '#FFD36A', 70, 5, 9); t = Image.new('RGBA', p.im.size, (0, 0, 0, 0)); t.paste(g.im, (32, 56)); p.im.alpha_composite(t); p.p = p.im.load()
    return p
def seal(kind, both=False):
    """一天一枚小章，9×9。底色 = 那天最要紧的一件事；both = 那天两个人都动了手，外圈是金的"""
    pal = {'water': ('#57A0D3', '#BFE6FF'), 'note': ('#E07A6A', '#FFE3D6'), 'sign': ('#5CA860', '#E2F6CF'), 'bell': ('#E9A53A', '#FFF3B8'), 'hello': ('#D9608C', '#FFDCE8')}[kind]
    p = Px(9, 9); p.ell(4.5, 4.5, 4.5, 4.5, '#F5B930' if both else '#5C3A26'); p.ell(4.5, 4.5, 3.6, 3.6, pal[0])
    if both: p.set(2, 1, '#FFF3B8'); p.set(1, 2, '#FFF3B8'); p.set(6, 8, '#A8703F'); p.set(7, 7, '#A8703F')
    A = {'water': ['..#..', '.##..', '.###.', '#####', '.###.'], 'note': ['.....', '#####', '##.##', '#.#.#', '#####'], 'sign': ['....#', '...#.', '.##..', '.#...', '####.'],
         'bell': ['..#..', '.###.', '.###.', '#####', '..#..'], 'hello': ['.#.#.', '#####', '#####', '.###.', '..#..']}[kind]
    for j, r_ in enumerate(A):
        for i, c in enumerate(r_):
            if c == '#': p.set(2 + i, 2 + j, pal[1])
    return p
def hole(k):
    """还没盖的格子；k = 这一格盖上就熟一级：里头是一颗小心"""
    p = Px(9, 9)
    for y in range(9):
        for x in range(9):
            d = math.hypot(x - 4, y - 4)
            if 3.4 < d < 4.6 and (k or (x + y) % 2 == 0): p.set(x, y, '#C9A877' if not k else '#D98A86')
    if k:
        for j, r_ in enumerate(['.#.#.', '#####', '.###.', '..#..']):
            for i, c in enumerate(r_):
                if c == '#': p.set(2 + i, 3 + j, '#EDB6AE')
    return p
def heart(left, right, big=False):
    """两半的心：左半是我，右半是 TA"""
    A = ['.##.##.', '#######', '#######', '#######', '.#####.', '..###..', '...#...'] if not big else ['..###...###..', '.#####.#####.', '#############', '#############', '#############', '#############', '.###########.', '..#########..', '...#######...', '....#####....', '.....###.....', '......#......']
    w = len(A[0]); p = Px(w + 2, len(A) + 2); m = w // 2
    for j, r_ in enumerate(A):
        for i, c in enumerate(r_):
            if c != '#': continue
            on = (left and right) or (left if i < m else right if i > m else False)
            p.set(i + 1, j + 1, ('#F0524A' if j < len(A) * .55 else '#C8363C') if on else '#D9C4A0')
    if left: p.set(2, 2, '#FFC2B4'); p.set(2, 3, '#FFC2B4') if big else None
    if big and left: p.rect(3, 3, 2, 2, '#FFC2B4')
    return p.outline('#5A2A2A' if left or right else '#A98F6C')
def tape():
    p = Px(26, 8)
    for y in range(8):
        for x in range(26):
            if (x in (0, 25)) and y % 2: continue
            p.set(x, y, '#F6D98A' if (x + y) % 6 > 1 else '#FBE7AE', 225)
    return p
def frame():
    """相纸：照片贴在里头，下面留一条写名字盖章的地方"""
    w, h = W + 10, H + 45; p = Px(w, h); p.rect(0, 0, w, h, INK); p.rect(1, 1, w - 2, h - 2, '#FFF8E6'); p.rect(1, h - 3, w - 2, 2, '#E8D3A6'); p.rect(w - 2, 1, 1, h - 2, '#F1E2BF')
    p.rect(4, 4, W + 2, H + 2, '#7E5131'); p.rect(5, 5, W, H, '#C9B48C'); return p
def tower():
    """信箱空位上的小提示：全镇一起修好的钟楼（和 zv-story-art 的 hint 一种笔）"""
    from sketch import Sk
    s = Sk(22, 20, 23); c = '#D8B27C'; L = lambda *p: s.pen(list(p), c, smooth=False, skip=0)
    L((5, 7), (11, 1), (17, 7), (5, 7)); L((7, 8), (7, 18)); L((15, 8), (15, 18)); L((4, 18), (18, 18)); s.pen([(11, 9), (9, 11), (11, 13), (13, 11), (11, 9)], c, skip=0); L((10, 18), (10, 16), (12, 16), (12, 18)); return s
K = ('water', 'note', 'sign', 'bell', 'hello')
if __name__ == '__main__':
    fr_ = [('scene_%d' % (i + 1), f()) for i, f in enumerate((one, two, three, four))]
    fr_ += [('seal_' + k, seal(k)) for k in K] + [('seal2_' + k, seal(k, True)) for k in K] + [('hole', hole(0)), ('hole_up', hole(1))]
    for n, big in (('heart', False), ('love', True)): fr_ += [('%s_%d%d' % (n, l, r), heart(l, r, big)) for l, r in ((0, 0), (1, 0), (0, 1), (1, 1))]
    fr_ += [('tape', tape()), ('frame', frame()), ('hint_tower', tower())]
    im, js = pack([(n, p, {}) for n, p in fr_], 256)
    im.save(D + '/ties.png', optimize=True); json.dump({'image': 'ties.png?' + V, 'size': [im.width, im.height], 'frames': js}, open(D + '/ties.json', 'w'), separators=(',', ':'))
    print('ties', im.size, len(js), os.path.getsize(D + '/ties.png'))
    if len(sys.argv) > 1:
        o = sys.argv[1]; f = dict(fr_); w = Image.new('RGBA', (4 * 134, 124), (214, 190, 150, 255)); gap = (44, 36, 28, 22)
        for i in range(4):
            c = frame(); c.paste(f['scene_%d' % (i + 1)], 5, 5)
            for k, s in ((0, -1), (1, 1)):
                a = fr('chars', 'h%dtn/idle_down_0' % (i + k & 3)); t = Image.new('RGBA', c.im.size, (0, 0, 0, 0)); t.paste(a, (5 + 60 + s * gap[i] // 2 - 12, 5 + 64 - a.height)); c.im.alpha_composite(t)
            c.p = c.im.load(); c.paste(f['love_11' if i > 1 else 'love_10'], 58, 82)
            for q in range(12): c.paste(f[('seal2_' if q % 3 == 1 else 'seal_') + K[q * 3 % 5]] if q < (1, 3, 6, 12)[i] else f['hole_up' if q in (2, 5, 11) else 'hole'], 6 + q * 10, 102)
            c.paste(f['tape'], 52, 0); w.alpha_composite(c.im, (i * 134 + 2, 3))
        w.resize((w.width * 3, w.height * 3), 0).save(o + '/ties.png')
