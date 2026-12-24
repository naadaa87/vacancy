#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
글에 넣는 설명 그림 만들기 — public/assets/img/diagram/<이름>.webp (1600x900)

사용법:  python3 tools/diagrams.py            (playwright, Pillow 필요)
그림을 고치려면 아래 DIAGRAMS 의 내용을 바꾸고 다시 실행한 뒤 python3 tools/build.py 를 돌립니다.
그림 속 글은 반드시 본문에도 글로 적습니다(검색엔진과 화면 낭독기는 그림 속 글을 읽지 못합니다).
"""
import io
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "public" / "assets" / "img" / "diagram"
W, H = 1600, 900

CSS = """
*{box-sizing:border-box;margin:0;padding:0}
body{width:1600px;height:900px;background:#FAFAF7;font-family:'Noto Sans CJK KR','Noto Sans KR',sans-serif;color:#0B2138;padding:64px 72px 0;position:relative;overflow:hidden}
body:before{content:"";position:absolute;left:0;top:0;bottom:0;width:14px;background:#E5501C}
.k{font-size:24px;font-weight:700;color:#C2410C;letter-spacing:.02em}
h1{font-size:54px;font-weight:900;letter-spacing:-.02em;margin:10px 0 34px;line-height:1.2}
.foot{position:absolute;left:72px;right:72px;bottom:34px;display:flex;justify-content:space-between;font-size:22px;color:#6B7785;border-top:2px solid #DADDD8;padding-top:16px}
.foot b{color:#0B2138;font-weight:700}
.card{background:#fff;border:2px solid #DADDD8;border-radius:14px}
.rows{display:grid;gap:12px}
.row{display:grid;grid-template-columns:230px 1fr 1fr;align-items:center;min-height:106px}
.row>div{padding:0 26px}
.row .f{font-size:32px;font-weight:900;border-right:2px solid #DADDD8;height:100%;display:flex;align-items:center}
.row .a{font-size:27px;font-weight:700}
.row .b{font-size:23px;color:#4A5562;line-height:1.45}
.row.on{border-color:#0B2138}.row.on .f{background:#0B2138;color:#fff;border-radius:11px 0 0 11px;border-right:0}
.grid4{display:grid;grid-template-columns:repeat(4,1fr);gap:16px}
.cell{padding:24px 24px 22px;min-height:270px}
.cell i{font-style:normal;font-size:22px;font-weight:700;color:#C2410C}
.cell b{display:block;font-size:36px;font-weight:900;margin:6px 0 12px}
.cell p{font-size:22px;color:#4A5562;line-height:1.5}
.split{display:grid;grid-template-columns:430px 1fr;gap:34px}
.groups{display:grid;gap:7px}
.g{display:grid;grid-template-columns:54px 1fr;align-items:center;font-size:23px;font-weight:700;padding:0;min-height:56px}
.g span{display:flex;align-items:center;justify-content:center;height:100%;border-right:2px solid #DADDD8;color:#6B7785}
.g em{font-style:normal;padding:0 18px}
.g.on{border-color:#E5501C;background:#FDEEE8}.g.on span{border-color:#E5501C;color:#C2410C}
.ways{display:grid;gap:16px}
.way{display:grid;grid-template-columns:240px 1fr;align-items:center;min-height:190px}
.way .t{font-size:40px;font-weight:900;padding:0 30px;border-right:2px solid #DADDD8;height:100%;display:flex;flex-direction:column;justify-content:center}
.way .t small{font-size:22px;font-weight:700;color:#C2410C;margin-bottom:6px}
.way .d{padding:0 30px;font-size:25px;line-height:1.55;color:#4A5562}.way .d b{color:#0B2138}
.two{display:grid;grid-template-columns:1fr 90px 1fr;gap:0;align-items:stretch}
.col h2{font-size:28px;font-weight:900;margin-bottom:14px}
.col .it{padding:16px 22px;margin-bottom:10px;font-size:25px;font-weight:700;display:flex;justify-content:space-between;gap:14px}
.col .it small{font-size:20px;font-weight:500;color:#6B7785}
.arrow{display:flex;align-items:center;justify-content:center;font-size:54px;color:#E5501C;font-weight:900}
"""

def page(kicker, title, inner, foot="공실개발 솔루션 공백 · vacancy.co.kr"):
    return ("<!doctype html><html lang=ko><meta charset=utf-8><style>%s</style><body><div class=k>%s</div><h1>%s</h1>%s"
            "<div class=foot><b>GONG BAEK 공백</b><span>%s</span></div></body></html>") % (CSS, kicker, title, inner, foot)

def floors():
    rows = [("옥상·외벽", "부가 수입", "옥상 코트, 건물 앞 팝업 부스 · 구조 안전부터 확인", ""),
            ("4층 이상", "예약·계약으로 오는 쓰임", "파티룸·모임공간, 스튜디오, 공유 오피스", ""),
            ("2~3층", "찾아오는 목적형 업종", "관리·뷰티, 교습, 예약제 운동 공간", ""),
            ("1층", "지나가다 들르는 업종", "짧게 머무는 판매·생활 서비스, 팝업스토어", "on"),
            ("지하층", "방음·보관·체험", "연습실·모임 공간, 셀프 스토리지, 대관", "")]
    inner = "<div class=rows>" + "".join('<div class="card row %s"><div class=f>%s</div><div class=a>%s</div><div class=b>%s</div></div>' % (c, f, a, b) for f, a, b, c in rows) + "</div>"
    return page("층별 업종 가이드", "층마다 손님이 오는 방식이 다릅니다", inner)

def eight():
    cells = [("문의는 오는데 계약이 안 될 때", "가격", "주변 같은 층의 실제 계약 임대료와 비교"), ("", "계약", "기간·업종 제한·원상복구에서 막히는지"),
             ("", "설비", "전기 용량, 급배수, 환기, 화장실"), ("", "공간", "면적과 구조가 찾는 업종에 맞는지"),
             ("문의조차 없을 때", "상권", "주변 건물의 같은 층도 비어 있는지"), ("", "노출", "입구·간판·임대 안내·온라인 매물"),
             ("", "법규", "대장의 용도, 위반건축물, 주차"), ("어느 경우든 먼저", "관리", "공용부 조명·청소·적치물 정리")]
    inner = "<div class=grid4>" + "".join('<div class="card cell"><i>%s&nbsp;</i><b>%s</b><p>%s</p></div>' % c for c in cells) + "</div>"
    return page("자가 점검", "상가가 안 나가는 이유 여덟 가지", inner)

def use_change():
    gs = ["자동차 관련", "산업 등", "전기통신", "문화 및 집회", "영업 (판매·운동·숙박)", "교육 및 복지", "근린생활시설", "주거업무 (주택·업무)", "그 밖의 시설"]
    left = "<div class=groups>" + "".join('<div class="card g %s"><span>%d</span><em>%s</em></div>' % ("on" if i == 6 else "", i + 1, g) for i, g in enumerate(gs)) + "</div>"
    ways = [("위쪽 시설군으로", "허가", "<b>근린생활시설 → 숙박·운동·판매시설</b><br>주차·소방·피난 기준을 새 용도에 맞춰야 합니다"),
            ("아래쪽 시설군으로", "신고", "<b>근린생활시설 → 업무시설</b><br>신고 대상이어도 새 용도의 기준은 그대로 적용됩니다"),
            ("같은 시설군 안에서", "대장 변경", "<b>제1종 ↔ 제2종 근린생활시설</b><br>건축물대장 기재내용 변경 신청. 조합에 따라 생략되기도 합니다")]
    right = "<div class=ways>" + "".join('<div class="card way"><div class=t><small>%s</small>%s</div><div class=d>%s</div></div>' % w for w in ways) + "</div>"
    return page("건축법 제19조", "용도변경은 시설군의 방향으로 절차가 정해집니다", "<div class=split>%s%s</div>" % (left, right), "2026년 12월 확인 · 공실개발 솔루션 공백 · vacancy.co.kr")

def guide():
    causes = [("가격", "문의가 임대료에서 끝남"), ("조건", "초기 비용·기간에서 멈춤"), ("공간", "입구·설비·면적이 안 맞음"), ("수요", "문의 자체가 없음")]
    opts = [("임대료 조정", "가격"), ("렌트프리·인테리어 지원", "조건"), ("면적 분할·합치기", "공간"), ("임차 대상 바꾸기", "수요"), ("운영형 개발", "수요"), ("매각", "보유 목적")]
    l = "<div class=col><h2>공실이 길어지는 네 가지 원인</h2>" + "".join('<div class="card it"><span>%s</span><small>%s</small></div>' % c for c in causes) + "</div>"
    r = "<div class=col><h2>여섯 가지 선택지</h2>" + "".join('<div class="card it" style="padding:11px 22px;margin-bottom:8px"><span>%s</span><small>%s</small></div>' % o for o in opts) + "</div>"
    return page("공실 해결 가이드", "원인을 먼저 가르고, 선택지를 고릅니다", "<div class=two>%s<div class=arrow>→</div>%s</div>" % (l, r))

DIAGRAMS = {"floors": floors, "eight-causes": eight, "use-change": use_change, "guide-causes": guide}

def main():
    from playwright.sync_api import sync_playwright
    from PIL import Image
    OUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        br = pw.chromium.launch(); p = br.new_page(viewport={"width": W, "height": H})
        for name, fn in DIAGRAMS.items():
            p.set_content(fn()); p.wait_for_timeout(150)
            im = Image.open(io.BytesIO(p.screenshot(type="png"))).convert("RGB")
            im.save(OUT / (name + ".webp"), "WEBP", quality=88, method=6)
            im.save(OUT / (name + ".png"), "PNG")
            print(name, (OUT / (name + ".webp")).stat().st_size // 1024, "KB")
        br.close()

if __name__ == "__main__":
    main()
