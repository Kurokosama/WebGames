#!/usr/bin/env python3
"""Contact-sheet builder for QA rounds: tile page screenshots into labeled 4x4 grids.

Usage: python3 scripts/make_sheets.py --round 3 --in /tmp/qa-r3-clean --shots /tmp/qa-r3 --out .dsh/qa/r3clean/sheets

Reads <in>/results.jsonl (qa-harness records), tiles <shots>/<slug>.png into sheets of
16 (4 cols x 4 rows, 320x225 tiles with a slug label bar), writes <out>/sheet-<k>.png
plus <out>/sheet-map.json ({sheet, tiles:[slugs]}).
"""
import argparse
import json
import os
import sys

from PIL import Image, ImageDraw, ImageFont

TILE_W, TILE_H = 320, 225
LABEL_H = 18
COLS, ROWS = 4, 4
PER = COLS * ROWS


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--round', default='1')
    ap.add_argument('--in', dest='indir', required=True)
    ap.add_argument('--shots', required=True)
    ap.add_argument('--out', required=True)
    a = ap.parse_args()

    with open(os.path.join(a.indir, 'results.jsonl'), encoding='utf-8') as f:
        slugs = [json.loads(l)['slug'] for l in f if l.strip()]

    try:
        font = ImageFont.load_default(size=13)
    except TypeError:
        font = ImageFont.load_default()

    os.makedirs(a.out, exist_ok=True)
    sheet_w = COLS * TILE_W
    sheet_h = ROWS * (TILE_H + LABEL_H)
    mapping = []
    k = 0
    for i in range(0, len(slugs), PER):
        k += 1
        chunk = slugs[i:i + PER]
        sheet = Image.new('RGB', (sheet_w, sheet_h), (24, 24, 27))
        draw = ImageDraw.Draw(sheet)
        tiles = []
        for idx, slug in enumerate(chunk):
            col, row = idx % COLS, idx // COLS
            x0, y0 = col * TILE_W, row * (TILE_H + LABEL_H)
            draw.rectangle([x0, y0, x0 + TILE_W, y0 + LABEL_H], fill=(39, 39, 42))
            draw.text((x0 + 4, y0 + 2), slug, fill=(250, 250, 250), font=font)
            src = os.path.join(a.shots, slug + '.png')
            if os.path.exists(src):
                im = Image.open(src).convert('RGB').resize((TILE_W, TILE_H))
                sheet.paste(im, (x0, y0 + LABEL_H))
            else:
                draw.rectangle([x0, y0 + LABEL_H, x0 + TILE_W, y0 + LABEL_H + TILE_H], fill=(60, 20, 20))
                draw.text((x0 + 8, y0 + LABEL_H + 8), 'MISSING SHOT', fill=(255, 120, 120), font=font)
            tiles.append(slug)
        path = os.path.join(a.out, f'sheet-{k}.png')
        sheet.save(path)
        mapping.append({'sheet': k, 'tiles': tiles})

    with open(os.path.join(a.out, 'sheet-map.json'), 'w', encoding='utf-8') as f:
        json.dump(mapping, f, indent=1)
    print(f'round {a.round}: {len(slugs)} pages -> {k} sheets of up to {PER}')


if __name__ == '__main__':
    main()