"""Draws the Marvel heroes as pixel-art films and writes hooks/heroes.ts: PNG frames plus braille frames."""
import base64
import json
import struct
import sys
import zlib
from pathlib import Path

W, H, SCALE = 32, 24, 12
CELLS_X, CELLS_Y = 8, 2

RED, GOLD, CYAN, WHITE = (200, 30, 40), (230, 180, 40), (90, 230, 255), (255, 255, 255)
BLUE, SKIN, NAVY = (40, 80, 200), (240, 190, 150), (20, 40, 120)
GREY, DARK, SILVER, YELLOW = (120, 120, 130), (60, 60, 70), (190, 190, 200), (255, 240, 80)
GREEN, DGREEN, PURPLE, BLACK = (70, 170, 60), (30, 90, 30), (120, 50, 160), (20, 20, 20)
BRICK, MORTAR = (170, 80, 50), (110, 100, 90)


class Canvas:
    def __init__(self):
        self.px = [[None] * W for _ in range(H)]

    def dot(self, x, y, c):
        if 0 <= x < W and 0 <= y < H:
            self.px[y][x] = c

    def rect(self, x0, y0, x1, y1, c):
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                self.dot(x, y, c)

    def disc(self, cx, cy, r, c):
        for y in range(cy - r, cy + r + 1):
            for x in range(cx - r, cx + r + 1):
                if (x - cx) ** 2 + (y - cy) ** 2 <= r * r + r:
                    self.dot(x, y, c)

    def path(self, points, c):
        for (x0, y0), (x1, y1) in zip(points, points[1:]):
            steps = max(abs(x1 - x0), abs(y1 - y0), 1)
            for i in range(steps + 1):
                self.dot(round(x0 + (x1 - x0) * i / steps), round(y0 + (y1 - y0) * i / steps), c)


def ironman(f):
    c = Canvas()
    c.rect(5, 3, 9, 7, RED)
    c.rect(6, 4, 9, 7, GOLD)
    c.rect(7, 5, 9, 5, WHITE)
    c.rect(5, 8, 9, 15, RED)
    c.dot(7, 10, CYAN)
    c.rect(6, 13, 8, 14, GOLD)
    c.rect(5, 16, 6, 21, RED)
    c.rect(8, 16, 9, 21, RED)
    c.rect(5, 19, 6, 19, GOLD)
    c.rect(8, 19, 9, 19, GOLD)
    c.rect(10, 9, 13, 10, RED)
    c.rect(14, 9, 14, 10, GOLD)
    reach = [0, 3, 8, 17, 17, 17, 0][f]
    if f == 0:
        c.dot(15, 9, CYAN)
    if reach:
        c.rect(15, 8, 14 + reach, 11, CYAN)
        c.rect(15, 9, 14 + reach, 10, WHITE)
    if f in (3, 4, 5):
        c.disc(15, 9, 2, WHITE)
        spark = [(29, 6), (31, 8), (30, 13), (28, 12), (31, 10)]
        for i, (x, y) in enumerate(spark):
            if (i + f) % 2:
                c.dot(x, y, YELLOW)
    return c


def shield(c, cx, cy, spin):
    c.disc(cx, cy, 4, RED)
    c.disc(cx, cy, 3, WHITE)
    c.disc(cx, cy, 2, RED)
    c.disc(cx, cy, 1, BLUE)
    c.dot(cx, cy, WHITE)
    if spin:
        c.dot(cx - 1, cy - 1, WHITE)
        c.dot(cx + 1, cy + 1, WHITE)


def cap(f):
    c = Canvas()
    c.rect(5, 3, 9, 7, BLUE)
    c.rect(6, 6, 9, 7, SKIN)
    c.dot(7, 4, WHITE)
    c.rect(5, 8, 9, 15, BLUE)
    c.dot(7, 10, WHITE)
    for y in (13, 15):
        c.rect(5, y, 9, y, RED)
    c.rect(5, 14, 9, 14, WHITE)
    c.rect(5, 16, 6, 21, NAVY)
    c.rect(8, 16, 9, 21, NAVY)
    c.rect(5, 20, 6, 21, RED)
    c.rect(8, 20, 9, 21, RED)
    xs = [12, 16, 21, 26, 21, 16]
    arm = 3 if f in (1, 2, 3, 4) else 2
    c.rect(10, 10, 9 + arm, 11, BLUE)
    shield(c, xs[f], 11, f % 2)
    return c


def thor(f):
    c = Canvas()
    dark = f in (0, 4)
    cloud = DARK if dark else GREY
    for cx in (18, 23, 28):
        c.disc(cx, 1, 3, cloud)
    c.rect(3, 9, 4, 20, RED)
    c.rect(5, 6, 9, 10, SKIN)
    c.rect(5, 5, 9, 6, YELLOW)
    c.rect(5, 7, 5, 10, YELLOW)
    c.rect(6, 4, 8, 4, SILVER)
    c.rect(5, 11, 9, 17, DARK)
    c.dot(6, 12, SILVER)
    c.dot(8, 12, SILVER)
    c.rect(5, 18, 6, 23, DARK)
    c.rect(8, 18, 9, 23, DARK)
    c.rect(10, 7, 11, 11, SKIN)
    c.rect(11, 3, 11, 6, DARK)
    c.rect(9, 0, 13, 2, SILVER)
    if f in (1, 2, 3):
        c.path([(16, 3), (15, 2), (14, 1)], YELLOW)
        bolt = [(22, 4), (19, 9), (23, 12), (20, 17), (24, 23)]
        c.path(bolt, YELLOW if f != 2 else WHITE)
        if f == 2:
            c.path([(23, 12), (28, 15), (27, 20)], YELLOW)
            c.disc(11, 1, 2, WHITE)
    return c


def hulk(f):
    c = Canvas()
    dx = [0, 2, 4, 4, 4, 4, 0][f]
    punch = f in (3, 4, 5)
    c.rect(6 + dx, 2, 11 + dx, 7, GREEN)
    c.rect(6 + dx, 2, 11 + dx, 3, BLACK)
    c.dot(10 + dx, 5, WHITE)
    c.rect(8 + dx, 7, 11 + dx, 7, DGREEN)
    c.rect(3 + dx, 8, 13 + dx, 14, GREEN)
    c.rect(6 + dx, 10, 10 + dx, 10, DGREEN)
    c.rect(4 + dx, 15, 12 + dx, 17, PURPLE)
    c.rect(4 + dx, 18, 7 + dx, 23, GREEN)
    c.rect(9 + dx, 18, 12 + dx, 23, GREEN)
    if punch:
        c.rect(14 + dx, 9, 17 + dx, 11, GREEN)
        c.rect(18 + dx, 8, 20 + dx, 12, DGREEN)
    else:
        c.rect(14 + dx, 9, 15 + dx, 15, GREEN)
        c.rect(14 + dx, 16, 16 + dx, 18, DGREEN)
    if f < 4 or f == 6:
        for y in range(2, 24):
            for x in range(25, 31):
                mortar = y % 3 == 0 or (x + (y // 3) * 3) % 6 == 0
                c.dot(x, y, MORTAR if mortar else BRICK)
        if f == 3:
            c.path([(25, 6), (27, 9), (26, 12), (28, 15)], BLACK)
    else:
        bits = [(26, 4), (29, 7), (31, 3), (27, 12), (30, 14), (28, 18), (31, 21), (26, 21), (29, 10)]
        drift = 0 if f == 4 else 2
        for i, (x, y) in enumerate(bits):
            c.rect(x + drift, y - drift + i % 2, x + drift + 1, y - drift + i % 2, BRICK)
        c.rect(25, 22, 31, 23, MORTAR)
    return c


FILMS = {
    'ironman': (ironman, [200, 120, 100, 160, 160, 160, 220]),
    'cap': (cap, [240, 110, 110, 160, 110, 110]),
    'thor': (thor, [360, 90, 120, 90, 300]),
    'hulk': (hulk, [180, 180, 150, 180, 150, 220, 300]),
}


def png(canvas):
    rows = b''
    for y in range(H * SCALE):
        line = canvas.px[y // SCALE]
        rows += b'\0' + b''.join(
            struct.pack('4B', *(line[x // SCALE] + (255,))) if line[x // SCALE] else b'\0\0\0\0'
            for x in range(W * SCALE)
        )

    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data) & 0xFFFFFFFF)

    head = struct.pack('>IIBBBBB', W * SCALE, H * SCALE, 8, 6, 0, 0, 0)
    raw = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', head) + chunk(b'IDAT', zlib.compress(rows, 9)) + chunk(b'IEND', b'')
    return base64.b64encode(raw).decode()


BITS = [(0, 0, 0x01), (0, 1, 0x02), (0, 2, 0x04), (1, 0, 0x08), (1, 1, 0x10), (1, 2, 0x20), (0, 3, 0x40), (1, 3, 0x80)]


def braille(canvas):
    """Squeezes the sprite to 16 x 8 dots, one color per cell: the cell's most common one."""
    sx, sy = W // (CELLS_X * 2), H // (CELLS_Y * 4)
    rows = []
    for cy in range(CELLS_Y):
        runs = []
        for cx in range(CELLS_X):
            code, colors = 0, {}
            for dx, dy, bit in BITS:
                block = [canvas.px[(cy * 4 + dy) * sy + j][(cx * 2 + dx) * sx + i] for j in range(sy) for i in range(sx)]
                seen = [p for p in block if p]
                if len(seen) * 3 >= len(block):
                    code |= bit
                    for p in seen:
                        colors[p] = colors.get(p, 0) + 1
            color = '#%02x%02x%02x' % max(colors, key=colors.get) if colors else None
            char = chr(0x2800 + code) if code else ' '
            if runs and runs[-1][1] == color:
                runs[-1][0] += char
            else:
                runs.append([char, color, None])
        rows.append(runs)
    return rows


def main(out):
    heroes = {}
    for name, (draw, times) in FILMS.items():
        frames = [draw(f) for f in range(len(times))]
        heroes[name] = {
            'png': [{'png': png(c), 'ms': ms} for c, ms in zip(frames, times)],
            'dots': [{'rows': braille(c), 'ms': ms} for c, ms in zip(frames, times)],
        }
    Path(out).write_text(
        '// Marvel heroes as pixel-art films, PNG and braille. Written by tools/heroes_gen.py.\n'
        "import type { BrailleFrame } from './braille'\n"
        "import type { ClawdFrame } from './frames'\n"
        "import type { Hero } from '../types'\n\n"
        'export const HEROES: Record<Hero, { png: ClawdFrame[], dots: BrailleFrame[] }> = '
        + json.dumps(heroes, ensure_ascii=False)
        + '\n'
    )


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else str(Path(__file__).parent.parent / 'hooks' / 'heroes.ts'))
