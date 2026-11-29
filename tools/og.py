# -*- coding: utf-8 -*-
"""
글별 공유 이미지(1200×630) 만들기 — 카카오톡·네이버·검색 결과 미리보기에 쓰입니다.
Pillow 와 한글 글꼴(Noto Sans CJK)이 있을 때만 동작하고, 없으면 건너뜁니다(기존 이미지는 그대로 둠).
제목이 바뀐 글만 다시 만듭니다 (tools/.og-cache.json 에 제목 기록).
"""
import json, os
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

W, H = 1200, 630
INK, POINT, GRAY, LINE, PAPER = "#141619", "#e5501c", "#6b7178", "#e3e5e1", "#f6f7f5"
CACHE = Path(__file__).parent / ".og-cache.json"

def _font(weight, size):
    cands = {"bold": ["/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc", "/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc", "/System/Library/Fonts/AppleSDGothicNeo.ttc", "C:/Windows/Fonts/malgunbd.ttf"],
             "regular": ["/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc", "/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc", "/System/Library/Fonts/AppleSDGothicNeo.ttc", "C:/Windows/Fonts/malgun.ttf"]}[weight]
    for p in cands:
        if os.path.exists(p):
            for idx in (1, 0):  # Noto CJK 묶음에서 1번이 한국어(KR)
                try: return ImageFont.truetype(p, size, index=idx)
                except Exception: continue
    raise RuntimeError("한글 글꼴을 찾지 못했습니다")

def _wrap(draw, text, font, max_w, max_lines=3):
    """낱말 단위로 줄을 나누고, 너무 길면 마지막 줄을 줄임표로"""
    words, lines, cur = text.split(" "), [], ""
    for w in words:
        t = (cur + " " + w).strip()
        if draw.textlength(t, font=font) <= max_w: cur = t
        else:
            if cur: lines.append(cur)
            cur = w
    if cur: lines.append(cur)
    if len(lines) > max_lines:
        lines = lines[:max_lines]
        while draw.textlength(lines[-1] + "…", font=font) > max_w and len(lines[-1]) > 1: lines[-1] = lines[-1][:-1]
        lines[-1] += "…"
    return lines

def make(path, title, label):
    img = Image.new("RGB", (W, H), "#ffffff"); d = ImageDraw.Draw(img)
    d.rectangle([0, 0, W, 14], fill=POINT)
    # 브랜드 표시 (왼쪽 위)
    x, y, s = 80, 78, 46
    d.rounded_rectangle([x, y, x + s, y + s], radius=6, outline=INK, width=3)
    c = 13
    d.rectangle([x + 8, y + 8, x + 8 + c, y + 8 + c], fill=INK)
    d.rectangle([x + 25, y + 25, x + 25 + c, y + 25 + c], fill=POINT)
    d.rectangle([x + 25, y + 8, x + 25 + c, y + 8 + c], outline=INK, width=1)
    d.rectangle([x + 8, y + 25, x + 8 + c, y + 25 + c], outline=INK, width=1)
    d.text((x + s + 18, y + 2), "GONG BAEK", font=_font("bold", 30), fill=INK)
    d.text((x + s + 18 + d.textlength("GONG BAEK ", font=_font("bold", 30)) + 6, y + 6), "공백", font=_font("regular", 26), fill=GRAY)
    # 분류, 제목
    d.text((80, 196), label, font=_font("bold", 30), fill=POINT)
    size = 68
    while True:
        f = _font("bold", size); lines = _wrap(d, title, f, W - 160)
        fits = len(lines) <= 3 and all(d.textlength(l, font=f) <= W - 160 for l in lines) and len(lines) * int(size * 1.32) <= 236
        if fits or size <= 44: break
        size -= 4
    ty = 250
    for l in lines:
        d.text((80, ty), l, font=f, fill=INK); ty += int(size * 1.32)
    # 아래 줄
    d.line([80, H - 110, W - 80, H - 110], fill=LINE, width=2)
    d.text((80, H - 86), "상가·건물 공실개발 솔루션 · 주식회사 블랭크", font=_font("regular", 26), fill=GRAY)
    site = "vacancy.co.kr"; fw = d.textlength(site, font=_font("bold", 26))
    d.text((W - 80 - fw, H - 86), site, font=_font("bold", 26), fill=INK)
    img.save(path, "PNG", optimize=True)

def make_all(folder, jobs, version="1"):
    """jobs: [(파일 이름, 제목, 분류)]. 제목·분류(또는 그림 틀 version)가 바뀐 것만 다시 만들고, 만든 개수를 돌려줍니다."""
    folder.mkdir(parents=True, exist_ok=True)
    try: cache = json.loads(CACHE.read_text(encoding="utf-8"))
    except Exception: cache = {}
    n = 0
    for name, title, label in jobs:
        key = title + "|" + label + "|" + version; out = folder / (name + ".png")
        if cache.get(name) == key and out.exists(): continue
        make(out, title, label); cache[name] = key; n += 1
    CACHE.write_text(json.dumps(cache, ensure_ascii=False, indent=1, sort_keys=True), encoding="utf-8")
    return n
