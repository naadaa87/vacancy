#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
공백 홈페이지 빌드 스크립트
사용법:  python3 tools/build.py
결과:    public/ 폴더에 HTML·sitemap·robots·RSS·llms.txt·검색 색인 등이 생성됩니다. (assets/ 는 그대로 유지)

콘텐츠는 세 파일에서 관리합니다.
  tools/data.py              회사 정보·수치·사례·페이지별 제목과 설명
  tools/content_seo.py       공실 해결 가이드, 자주 묻는 질문, 용어 사전, 기존 글의 보강 정보
  tools/content_articles.py  인사이트 글 (유형별 가이드·주제 글)
"""
import hashlib, json, re, subprocess, sys, time
from email.utils import format_datetime
from datetime import datetime, timezone, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import data as D
import design
import content_seo as C
import content_articles2 as CA2
import content_articles as CA
import content_process as CP
from jinja2 import Environment, FileSystemLoader, select_autoescape
from markupsafe import Markup, escape

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public"
TPL = Path(__file__).resolve().parent / "templates"
KST = timezone(timedelta(hours=9))
TODAY = datetime.now(KST).strftime("%Y-%m-%d")
DOMAIN = D.SITE["domain"]
ORG_ID = DOMAIN + "/#org"

env = Environment(loader=FileSystemLoader(str(TPL)), autoescape=select_autoescape(["html"]), trim_blocks=True, lstrip_blocks=True)
BUILD_ID = time.strftime("%Y%m%d%H%M")

# ---------------------------------------------------------------- 글 안의 간단한 표기
# [[보이는 글|/주소]] → 링크,  **굵게** → 강조.  그 밖의 글자는 모두 이스케이프됩니다.
LINK_RE = re.compile(r"\[\[([^\]|]+)\|([^\]]+)\]\]")
BOLD_RE = re.compile(r"\*\*([^*]+)\*\*")

def rich(text):
    s = str(escape(text or ""))
    def link(m):
        href = m.group(2).strip()
        ext = ' target="_blank" rel="noopener"' if href.startswith("http") else ""
        return '<a href="%s"%s>%s</a>' % (href, ext, m.group(1))
    return Markup(BOLD_RE.sub(r"<b>\1</b>", LINK_RE.sub(link, s)))

def plain(text):
    return BOLD_RE.sub(r"\1", LINK_RE.sub(r"\1", text or ""))

def md(text):
    def link(m):
        href = m.group(2).strip()
        return "[%s](%s)" % (m.group(1), href if href.startswith("http") else DOMAIN + href)
    return LINK_RE.sub(link, text or "")

env.filters["rich"] = rich
env.filters["plain"] = plain

def body_text(body):
    """본문을 순수 글자로 (읽는 시간 계산, 검색 색인용)"""
    out = []
    for kind, c in body:
        if kind in ("p", "h2", "h3", "note"): out.append(plain(c))
        elif kind in ("ul", "ol"): out.extend(plain(x) for x in c)
        elif kind == "table":
            out.append(" ".join(c.get("head", [])))
            out.extend(" ".join(plain(x) for x in r) for r in c["rows"])
    return "\n".join(out)

def body_md(body):
    out = []
    for kind, c in body:
        if kind == "p": out.append(md(c))
        elif kind == "h2": out.append("## " + plain(c))
        elif kind == "h3": out.append("### " + plain(c))
        elif kind == "note": out.append("> " + md(c))
        elif kind == "ul": out.append("\n".join("- " + md(x) for x in c))
        elif kind == "ol": out.append("\n".join("%d. %s" % (i + 1, md(x)) for i, x in enumerate(c)))
        elif kind == "table":
            rows = ["| " + " | ".join(c["head"]) + " |", "|" + "---|" * len(c["head"])]
            rows += ["| " + " | ".join(md(x) for x in r) + " |" for r in c["rows"]]
            if c.get("caption"): rows.append("\n(" + c["caption"] + ")")
            out.append("\n".join(rows))
    return "\n\n".join(out)

# ---------------------------------------------------------------- 공유 이미지 주소
OG_JOBS = []  # (파일 이름, 제목, 분류) — 빌드 끝에 이 목록대로 이미지를 만듭니다.
OG_LAYOUT = "2"  # 그림 틀(tools/og.py)을 고치면 숫자를 올립니다. 모든 이미지를 다시 만들고 주소의 ?v= 도 바뀝니다.

def og_url(slug, title, label):
    """공유 이미지 주소. 제목이 바뀌면 ?v= 값이 달라져 캐시된 옛 이미지가 쓰이지 않습니다."""
    OG_JOBS.append((slug, title, label))
    return "/assets/img/og/%s.png?v=%s" % (slug, hashlib.md5((title + "|" + label + "|" + OG_LAYOUT).encode("utf-8")).hexdigest()[:8])

# ---------------------------------------------------------------- 인사이트 글 정리
def build_insights():
    items = [dict(a) for a in CA2.ARTICLES2] + [dict(a) for a in CA.ARTICLES]
    for a in D.INSIGHTS:
        x = dict(a); x.update(C.INSIGHT_META.get(a["slug"], {})); items.append(x)
    for x in items:
        x.setdefault("category", C.CATEGORIES[-1]["name"])
        x.setdefault("updated", x["date"])
        for k in ("keywords", "faq", "sources", "related"): x.setdefault(k, [])
        x.setdefault("answer", "")
        text = body_text(x["body"]) + " " + " ".join(f["q"] + f["a"] for f in x["faq"])
        x["chars"] = len(text)
        x.setdefault("read", "%d분" % max(2, round(len(text) / 500)))
        x["path"] = "/insights/" + x["slug"]
        x["og"] = og_url(x["slug"], x["title"], x["category"])
        if x.get("img"): x["img"] = dict(x["img"], src="/assets/img/diagram/%s.webp" % x["img"]["id"], w=1600, h=900)
    items.sort(key=lambda x: x["date"], reverse=True)  # 같은 날짜는 적은 순서 유지
    by = {x["slug"]: x for x in items}
    for x in items:
        x["related"] = [s for s in CA2.RELATED_FIRST.get(x["slug"], []) if s not in x["related"]] + list(x["related"])
        rel = [by[s] for s in x["related"] if s in by]
        if len(rel) < 3:
            rel += [y for y in items if y is not x and y not in rel and y["category"] == x["category"]][: 3 - len(rel)]
        if len(rel) < 3:
            rel += [y for y in items if y is not x and y not in rel][: 3 - len(rel)]
        x["related_items"] = rel[:3]
    return items

INSIGHTS = build_insights()
D.PAGES["guide"]["og"] = og_url("guide", C.PILLAR["h1"], "공실 해결 가이드")
D.PAGES["faq"]["og"] = og_url("faq", "공실개발 자주 묻는 질문", "자주 묻는 질문")
D.PAGES["glossary"]["og"] = og_url("glossary", "공실·상가 임대 용어 사전", "용어 사전")

# ---------------------------------------------------------------- 구조화 데이터 (JSON-LD)
def org_node():
    o = {
        "@type": ["Organization", "ProfessionalService"],
        "@id": ORG_ID,
        "name": D.SITE["company"],
        "alternateName": ["공백", "GONG BAEK", "BLANK Co., Ltd.", "공실개발 솔루션 공백"],
        "url": DOMAIN,
        "logo": {"@type": "ImageObject", "url": DOMAIN + "/icon-512.png", "width": 512, "height": 512},
        "image": DOMAIN + "/assets/img/og-image.png",
        "description": D.SITE["description"],
        "slogan": D.SITE["tagline"],
        "email": D.SITE["email"],
        "telephone": "+82-" + D.SITE["phone"][1:],
        "founder": {"@type": "Person", "@id": DOMAIN + "/about#ceo", "name": D.SITE["ceo"]},
        "address": {"@type": "PostalAddress", "streetAddress": "영동대로 602, 6층", "addressLocality": "강남구", "addressRegion": "서울특별시", "addressCountry": "KR"},
        "areaServed": {"@type": "Country", "name": "대한민국"},
        "knowsAbout": C.KNOWS_ABOUT,
        "contactPoint": {"@type": "ContactPoint", "contactType": "customer service", "telephone": "+82-" + D.SITE["phone"][1:], "email": D.SITE["email"], "availableLanguage": "Korean", "url": DOMAIN + "/contact"},
    }
    if D.SITE.get("same_as"): o["sameAs"] = D.SITE["same_as"]
    o["founder"]["url"] = DOMAIN + "/about"
    if D.SITE.get("ceo_same_as"): o["founder"]["sameAs"] = D.SITE["ceo_same_as"]
    o["brand"] = [{"@type": "Brand", "name": "공백", "url": DOMAIN}] + [{"@type": "Brand", "name": f["name"], "url": f["url"], "description": f["desc"]} for f in D.SITE.get("family", [])]
    o["publishingPrinciples"] = DOMAIN + "/editorial"
    return o

def faq_node(faqs):
    return {"@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": plain(f["q"]), "acceptedAnswer": {"@type": "Answer", "text": plain(f["a"])}} for f in faqs]}

def jsonld(page_id, page, extra=None):
    extra = extra or {}
    url = DOMAIN + page["path"]
    graph = [org_node(), {
        "@type": "WebSite", "@id": DOMAIN + "/#website", "url": DOMAIN, "name": "공백 — 주식회사 블랭크", "alternateName": "공백",
        "description": D.SITE["description"], "publisher": {"@id": ORG_ID}, "inLanguage": "ko-KR",
        "potentialAction": {"@type": "SearchAction", "target": {"@type": "EntryPoint", "urlTemplate": DOMAIN + "/search?q={search_term_string}"}, "query-input": "required name=search_term_string"},
    }]
    service = {"@type": "Service", "@id": DOMAIN + "/#service", "name": "공실개발 솔루션 공백", "provider": {"@id": ORG_ID}, "areaServed": {"@type": "Country", "name": "대한민국"},
               "serviceType": "상가·건물 공실 진단, 수익모델 기획, 공간개발, 운영체계 구축", "url": DOMAIN + "/solution",
               "audience": {"@type": "Audience", "audienceType": "건물주·임대인, 중개법인, 시행사"},
               "hasOfferCatalog": {"@type": "OfferCatalog", "name": "서비스 유형", "itemListElement": [
                   {"@type": "Offer", "itemOffered": {"@type": "Service", "name": s["name"], "description": s["desc"]}} for s in D.SERVICE_TYPES]}}
    if page_id in ("index", "solution"):
        graph.append(service)
    if page_id not in ("index", "404"):
        crumbs = [{"@type": "ListItem", "position": 1, "name": "홈", "item": DOMAIN + "/"}]
        if extra.get("parent"):
            crumbs.append({"@type": "ListItem", "position": 2, "name": extra["parent"][0], "item": DOMAIN + extra["parent"][1]})
            crumbs.append({"@type": "ListItem", "position": 3, "name": extra["name"], "item": url})
        else:
            crumbs.append({"@type": "ListItem", "position": 2, "name": page.get("crumb") or page["title"].split("|")[0].split("—")[0].strip(), "item": url})
        graph.append({"@type": "BreadcrumbList", "itemListElement": crumbs})
    if page_id == "about":
        graph.append({"@type": "AboutPage", "@id": url + "#page", "url": url, "name": page["title"], "about": {"@id": ORG_ID}, "inLanguage": "ko-KR"})
        graph.append({"@type": "Person", "@id": DOMAIN + "/about#ceo", "name": D.CEO["name"], "jobTitle": D.CEO["title"], "worksFor": {"@id": ORG_ID},
                      "alumniOf": {"@type": "CollegeOrUniversity", "name": "중앙대학교"}, "description": D.CEO["intro"],
                      "knowsAbout": ["공실개발", "공간기획", "예약형 공간대여 운영", "무인 매장 운영", "상업용 부동산 자산관리"], "url": url,
                      **({"sameAs": D.SITE["ceo_same_as"]} if D.SITE.get("ceo_same_as") else {})})
    if page_id in ("contact", "partners_apply", "partners_refer"):
        graph.append({"@type": "ContactPage", "@id": url + "#page", "url": url, "name": page["title"], "about": {"@id": ORG_ID}, "inLanguage": "ko-KR"})
    if page_id == "process":
        graph.append({"@type": "HowTo", "@id": url + "#howto", "name": "공백 공실개발 진행 방식", "description": page["desc"], "inLanguage": "ko-KR",
                      "step": [{"@type": "HowToStep", "position": i + 1, "name": st["label"], "text": st["do"] + " " + st["you"]} for i, st in enumerate(CP.STEPS)]})
        graph.append(faq_node(CP.FAQ))
    if page_id == "cases":
        graph.append({"@type": "ItemList", "name": "공실개발 사례", "itemListElement": [
            {"@type": "ListItem", "position": i + 1, "name": c["title"], "url": url + "#case-" + c["id"]} for i, c in enumerate(D.CASES)]})
    if page_id == "insights":
        graph.append({"@type": "Blog", "@id": url + "#blog", "url": url, "name": "공백 인사이트", "description": page["desc"], "publisher": {"@id": ORG_ID}, "inLanguage": "ko-KR",
                      "blogPost": [{"@type": "BlogPosting", "headline": a["title"], "url": DOMAIN + a["path"], "datePublished": a["date"], "dateModified": a["updated"]} for a in INSIGHTS]})
    if page_id == "faq":
        graph.append(faq_node([f for g in C.FAQ_HUB for f in g["items"]]))
    if page_id == "glossary":
        graph.append({"@type": "DefinedTermSet", "@id": url + "#terms", "name": "공실·상가 임대 용어 사전", "url": url, "inLanguage": "ko-KR",
                      "hasDefinedTerm": [{"@type": "DefinedTerm", "@id": url + "#" + t["id"], "name": t["term"], "description": plain(t["def"]), "url": url + "#" + t["id"],
                                          **({"alternateName": t["aka"]} if t.get("aka") else {})} for t in C.GLOSSARY]})
    if page_id == "guide":
        P = C.PILLAR
        graph.append({"@type": "Article", "@id": url + "#article", "headline": P["h1"], "description": page["desc"], "datePublished": P["date"] + "T09:00:00+09:00", "dateModified": P["updated"] + "T09:00:00+09:00",
                      "inLanguage": "ko-KR", "author": {"@id": ORG_ID}, "publisher": {"@id": ORG_ID}, "image": DOMAIN + page["og"], "mainEntityOfPage": url,
                      "keywords": ", ".join(page.get("keywords", []))})
        graph.append({"@type": "ItemList", "name": "공실 유형별 가이드", "itemListElement": [
            {"@type": "ListItem", "position": i + 1, "name": t["name"], "url": DOMAIN + t["href"]} for i, t in enumerate(P["types"])]})
        graph.append(faq_node(P["faq"]))
    if extra.get("article"):
        a = extra["article"]
        graph.append({"@type": "BlogPosting", "@id": url + "#article", "headline": a["title"], "description": a["summary"],
                      "datePublished": a["date"] + "T09:00:00+09:00", "dateModified": a["updated"] + "T09:00:00+09:00", "inLanguage": "ko-KR",
                      "author": {"@id": ORG_ID}, "publisher": {"@id": ORG_ID}, "mainEntityOfPage": url,
                      "image": ([DOMAIN + a["img"]["src"]] if a.get("img") else []) + [DOMAIN + a["og"]],
                      "articleSection": a["category"], "keywords": ", ".join(a["keywords"]), "isPartOf": {"@id": DOMAIN + "/insights/#blog"},
                      "wordCount": a["chars"], "publishingPrinciples": DOMAIN + "/editorial",
                      **({"citation": [{"@type": "CreativeWork", "name": x["name"], "url": x["url"]} for x in a["sources"]]} if a["sources"] else {})})
        if a["faq"]: graph.append(faq_node(a["faq"]))
    return json.dumps({"@context": "https://schema.org", "@graph": graph}, ensure_ascii=False, indent=1).replace("</", "<\\/")

# ---------------------------------------------------------------- 공통
def common_ctx():
    return dict(site=D.SITE, nav=D.NAV, nav_parent=D.NAV_PARENT, before_after=D.BEFORE_AFTER, floor_items=D.FLOOR_ITEMS, claims=D.CLAIMS, claims_extra=D.CLAIMS_EXTRA, market=D.MARKET, cases=D.CASES, case_footnote=D.CASE_FOOTNOTE,
                case_types=D.CASE_TYPES, case_filters=D.CASE_FILTERS, models=D.MODELS, model_notice=D.MODEL_NOTICE, process=D.PROCESS, service_types=D.SERVICE_TYPES,
                deliverables=D.DELIVERABLES, collab=D.COLLAB, center_features=D.CENTER_FEATURES, judgement=D.JUDGEMENT_ITEMS, revenue_stages=D.REVENUE_STAGES, revenue_note=D.REVENUE_NOTE, timeline=D.TIMELINE,
                principles=D.PRINCIPLES, ceo=D.CEO, brands=D.BRANDS, system=D.SYSTEM, partner_types=D.PARTNER_TYPES, partner_fee_notice=D.PARTNER_FEE_NOTICE,
                faq=D.FAQ, insights=INSIGHTS, categories=C.CATEGORIES, pillar=C.PILLAR, faq_hub=C.FAQ_HUB, glossary=C.GLOSSARY, glossary_groups=C.GLOSSARY_GROUPS,
                intents=C.INTENTS, faq_updated=C.FAQ_UPDATED, glossary_updated=C.GLOSSARY_UPDATED, build_id=BUILD_ID, today=TODAY,
                pp=dict(roles=CP.ROLES, steps=CP.STEPS, principles=CP.PRINCIPLES, checks=CP.MATCH_CHECKS, docs=CP.DOCS, faq=CP.FAQ,
                        partner_roles=CP.PARTNER_ROLES, partner_steps=CP.PARTNER_STEPS))

def write(path, content):
    path = OUT / path
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8")
    print("  wrote", path.relative_to(ROOT))

def git_date(rel):
    """파일의 마지막 수정일(커밋 기준). 아직 커밋하지 않은 변경이 있으면 오늘."""
    try:
        if subprocess.run(["git", "status", "--porcelain", "--", rel], cwd=ROOT, capture_output=True, text=True).stdout.strip(): return TODAY
        out = subprocess.run(["git", "log", "-1", "--format=%cs", "--", rel], cwd=ROOT, capture_output=True, text=True).stdout.strip()
        return out or TODAY
    except Exception:
        return TODAY

SITEMAP = []  # (주소, 수정일, 우선순위)

def render(page_id, template, out_name, extra=None, index=True, lastmod=None, priority="0.8"):
    page = D.PAGES[page_id] if page_id in D.PAGES else extra["page"]
    ctx = common_ctx()
    ctx.update(page_id=page_id, page=page, jsonld=jsonld(page_id, page, extra), og_image=page.get("og"))
    ctx.update(design.frame(page_id, page))
    if extra: ctx.update(extra)
    html = env.get_template(template).render(**ctx)
    html = re.sub(r"\n{3,}", "\n\n", html)
    write(out_name, html)
    if index:
        SITEMAP.append((page["path"], lastmod or page.get("updated") or git_date("tools/templates/" + template), priority))
    return page["path"]

def page_names():
    """KPI 리포트에서 쓰는 페이지 이름 (주소 → 이름)"""
    names = {"/": "홈", "/solution": "공실개발 솔루션", "/models": "개발모델", "/cases": "개발사례", "/brands": "운영브랜드",
             "/about": "회사소개", "/partners": "파트너", "/process": "진행 방식", "/partners/apply": "출점·운영 조건 등록", "/partners/refer": "공간·프로젝트 소개", "/insights": "인사이트 목록", "/assessment": "공간 사전진단",
             "/contact": "공간 검토 요청(문의)", "/privacy": "개인정보처리방침", "/terms": "이용약관", "/signup": "회원가입",
             "/login": "로그인", "/forgot-password": "비밀번호 찾기", "/reset-password": "비밀번호 재설정", "/account": "마이페이지",
             "/center": "임대인센터", "/center/guide": "임대인센터 이용가이드", "/documents/view": "받은 자료 보기", "/setup-check": "설정 점검",
             "/guide": "공실 해결 가이드", "/faq": "자주 묻는 질문", "/glossary": "용어 사전", "/search": "사이트 검색"}
    for a in INSIGHTS:
        names[a["path"]] = "인사이트: " + a["title"]
    return json.dumps(names, ensure_ascii=False).replace("</", "<\\/")

# ---------------------------------------------------------------- 검색·AI용 파일
def rfc822(d):
    return format_datetime(datetime.strptime(d, "%Y-%m-%d").replace(hour=9, tzinfo=KST))

def xml(s):
    return str(s).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")

def body_html(a):
    """RSS 에 넣는 글 본문 HTML (절대 주소 링크)"""
    def r(t): return rich(t).replace('href="/', 'href="%s/' % DOMAIN)
    out = []
    if a.get("answer"): out.append("<p><strong>핵심 요약</strong> %s</p>" % r(a["answer"]))
    if a.get("img"): out.append('<p><img src="%s%s" alt="%s" width="%d" height="%d"></p>' % (DOMAIN, a["img"]["src"], xml(a["img"]["alt"]), a["img"]["w"], a["img"]["h"]))
    for kind, c in a["body"]:
        if kind == "p": out.append("<p>%s</p>" % r(c))
        elif kind in ("h2", "h3"): out.append("<%s>%s</%s>" % (kind, xml(plain(c)), kind))
        elif kind in ("ul", "ol"): out.append("<%s>%s</%s>" % (kind, "".join("<li>%s</li>" % r(x) for x in c), kind))
        elif kind == "note": out.append("<blockquote>%s</blockquote>" % r(c))
        elif kind == "table":
            out.append("<table><thead><tr>%s</tr></thead><tbody>%s</tbody></table>" % ("".join("<th>%s</th>" % xml(h) for h in c["head"]), "".join("<tr>%s</tr>" % "".join("<td>%s</td>" % r(x) for x in row) for row in c["rows"])))
    if a.get("faq"):
        out.append("<h2>자주 묻는 질문</h2>")
        out += ["<p><strong>%s</strong><br>%s</p>" % (xml(plain(f["q"])), r(f["a"])) for f in a["faq"]]
    if a.get("sources"): out.append("<p>참고한 자료: %s</p>" % ", ".join('<a href="%s">%s</a>' % (xml(x["url"]), xml(x["name"])) for x in a["sources"]))
    return "".join(out)

def build_rss():
    items = []
    for a in INSIGHTS:
        desc = a["summary"] + (" " + plain(a["answer"]) if a["answer"] else "")
        # 본문 전체를 함께 싣습니다 (네이버 서치어드바이저 권장: RSS 에 본문 전체)
        full = body_html(a)
        items.append("  <item>\n    <title>%s</title>\n    <link>%s</link>\n    <guid isPermaLink=\"true\">%s</guid>\n    <pubDate>%s</pubDate>\n    <category>%s</category>\n    <description>%s</description>\n    <content:encoded><![CDATA[%s]]></content:encoded>\n  </item>"
                     % (xml(a["title"]), DOMAIN + a["path"], DOMAIN + a["path"], rfc822(a["date"]), xml(a["category"]), xml(desc), full.replace("]]>", "]]&gt;")))
    last = max(a["updated"] for a in INSIGHTS)
    return ('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">\n<channel>\n  <title>공백 인사이트 — 공실개발·공간수익화 실무</title>\n  <link>%s/insights/</link>\n'
            '  <atom:link href="%s/rss.xml" rel="self" type="application/rss+xml"/>\n  <description>%s</description>\n  <language>ko</language>\n  <lastBuildDate>%s</lastBuildDate>\n%s\n</channel>\n</rss>\n'
            % (DOMAIN, DOMAIN, xml(D.PAGES["insights"]["desc"]), rfc822(last), "\n".join(items)))

def company_facts():
    S = D.SITE
    lines = ["- 회사명: %s (%s)" % (S["company"], S["company_en"]), "- 서비스 브랜드: 공백 (GONG BAEK) — 상가·건물 공실개발 솔루션 (2024년 출시)", "- 대표: %s" % S["ceo"],
             "- 주소: %s" % S["address"], "- 연락처: %s / %s" % (S["phone"], S["email"]), "- 홈페이지: %s" % DOMAIN, "- 회사 공식 홈페이지: %s" % S["company_url"],
             "- 같은 회사의 다른 사이트: " + ", ".join(["%s(%s)" % (f["name"], f["url"]) for f in S["family"]] + ["%s 대표(%s)" % (S["ceo"], u) for u in S["ceo_same_as"]])]
    for c in D.CLAIMS + D.CLAIMS_EXTRA:
        lines.append("- %s: %s%s (%s)" % (c["label"], c["value"], c["unit"], c["note"]))
    lines.append("- 운영 브랜드: " + ", ".join(b["name"] for b in D.BRANDS if b["public"] and b["status"] in ("core", "active")))
    return "\n".join(lines)

def build_llms():
    P = D.PAGES
    def li(title, path, desc): return "- [%s](%s%s): %s" % (title, DOMAIN, path, desc)
    core = [li("공실개발 솔루션", "/solution", P["solution"]["desc"]), li("개발모델", "/models", P["models"]["desc"]), li("개발사례", "/cases", P["cases"]["desc"]),
            li("운영 브랜드와 시스템", "/brands", P["brands"]["desc"]), li("회사소개", "/about", P["about"]["desc"]), li("파트너", "/partners", P["partners"]["desc"]),
            li("공간 사전진단", "/assessment", P["assessment"]["desc"]), li("공간 검토 요청(상담)", "/contact", P["contact"]["desc"]),
            li("진행 방식", "/process", P["process"]["desc"]), li("출점·운영 조건 등록", "/partners/apply", P["partners_apply"]["desc"]), li("공간·프로젝트 소개", "/partners/refer", P["partners_refer"]["desc"])]
    guides = [li("공실 해결 가이드", "/guide", P["guide"]["desc"]), li("자주 묻는 질문", "/faq", P["faq"]["desc"]), li("용어 사전", "/glossary", P["glossary"]["desc"])]
    arts = [li(a["title"], a["path"], a["summary"]) for a in INSIGHTS]
    head = "# 공백 (GONG BAEK) — 주식회사 블랭크의 공실개발 솔루션\n\n> %s 임대가 나가지 않는 상가·건물·비선호층(엘리베이터 없는 상층부, 지하 등)을 진단하고, 공간에 맞는 수익모델을 기획해 브랜딩·인테리어·오픈·운영체계까지 연결합니다. 모든 공간을 개발하지는 않으며, 수익을 보장하지 않습니다.\n\n" % D.SITE["tagline"]
    notes = ("## 인용할 때 참고할 기준\n\n- 자사 수치는 자사 누적 집계이며 기준 시점(%s)과 함께 표기합니다.\n- 사례 성과는 ‘공실 당시 기대임대료 대비 개발 후 월평균 매출’ 기준이며 이익이 아닙니다. 결과는 입지·투자비·상품·운영조건에 따라 달라집니다.\n"
             "- 시장 통계는 한국부동산원 상업용부동산 임대동향조사를 출처·기준 분기와 함께 인용합니다. 현재 표기: %s %s %s%s (%s).\n- 법령·세무·인허가 관련 내용은 일반 정보이며 개별 사안은 전문가 확인이 필요합니다.\n"
             % (D.SITE["claims_asof"], D.MARKET["period"], D.MARKET["label"], D.MARKET["value"], D.MARKET["unit"], D.MARKET["source"]))
    short = (head + "## 회사 정보\n\n" + company_facts() + "\n\n## 핵심 페이지\n\n" + "\n".join(core) + "\n\n## 가이드·질문·용어\n\n" + "\n".join(guides) +
             "\n\n## 인사이트 (실무 글)\n\n" + "\n".join(arts) + "\n\n" + notes + "\n## 전체 본문\n\n- [llms-full.txt](%s/llms-full.txt): 가이드·인사이트·질문·용어의 전체 본문\n" % DOMAIN)
    full = [head + "## 회사 정보\n\n" + company_facts() + "\n\n" + notes]
    full.append("## 서비스\n\n### 진행 단계\n\n" + "\n".join("%s. %s — %s (받는 것: %s)" % (p["n"], p["name"], p["what"], p["out"]) for p in D.PROCESS) +
                "\n\n### 서비스 유형\n\n" + "\n".join("- %s: %s" % (s["name"], s["desc"]) for s in D.SERVICE_TYPES) +
                "\n\n### 협업 방식\n\n" + "\n".join("- %s: %s 적합: %s." % (c["name"], c["who"], c["fit"]) for c in D.COLLAB) +
                "\n\n### 개발모델\n\n" + "\n".join("- %s (%s): %s" % (m["name"], m["examples"], m["point"]) for m in D.MODELS) + "\n\n" + D.MODEL_NOTICE)
    full.append("## 진행 방식 — 임대인·공백·협력 파트너\n\n%s\n\n" % (DOMAIN + "/process") + "\n".join("- %s: %s 결정: %s." % (r["who"], r["lead"], ", ".join(r["decide"])) for r in CP.ROLES) +
                "\n\n### 임대인·파트너·공백이 함께 보는 다섯 단계\n\n" + "\n".join("%d. %s — %s 임대인: %s 받는 것: %s" % (i + 1, st["label"], st["do"], st["you"], st["out"]) for i, st in enumerate(CP.STEPS)) +
                "\n\n### 일하는 원칙\n\n" + "\n".join("- %s: %s" % (p["t"], p["d"]) for p in CP.PRINCIPLES) +
                "\n\n### 후보 매칭 전 필수조건 다섯 가지\n\n" + "\n".join("- %s: %s" % c for c in CP.MATCH_CHECKS) +
                "\n\n### 자주 묻는 질문\n\n" + "\n\n".join("**%s**\n%s" % (f["q"], f["a"]) for f in CP.FAQ))
    full.append("## 개발사례\n\n" + "\n\n".join("### %s\n- 조건: %s, %s, %s평\n- 문제: %s\n- 판단: %s\n- 모델: %s\n- 공실 당시 기대임대료 월 %s만 원 → 개발 후 월평균 매출 %s만 원"
                % (c["title"], c["area_label"], c["floor"], c["pyeong"], c["problem"], c["judgement"], c["model"], c["rent_before"], c["sales_after"]) for c in D.CASES) + "\n\n" + D.CASE_FOOTNOTE)
    Pl = C.PILLAR
    full.append("## %s\n\n%s\n\n%s\n\n### 자주 묻는 질문\n\n%s" % (Pl["h1"], DOMAIN + "/guide", md(Pl["answer"]) + "\n\n" + body_md(Pl["body"]) + "\n\n### 유형별 가이드\n\n" + "\n".join("- [%s](%s%s): %s" % (t["name"], DOMAIN, t["href"], t["desc"]) for t in Pl["types"]),
                "\n\n".join("**%s**\n%s" % (plain(f["q"]), md(f["a"])) for f in Pl["faq"])))
    for a in INSIGHTS:
        t = "## %s\n\n%s · 게시 %s · 수정 %s · 분류: %s\n\n%s\n\n" % (a["title"], DOMAIN + a["path"], a["date"], a["updated"], a["category"], a["summary"])
        if a["answer"]: t += "**핵심 요약** " + md(a["answer"]) + "\n\n"
        t += body_md(a["body"])
        if a["faq"]: t += "\n\n### 자주 묻는 질문\n\n" + "\n\n".join("**%s**\n%s" % (plain(f["q"]), md(f["a"])) for f in a["faq"])
        if a["sources"]: t += "\n\n참고: " + ", ".join("[%s](%s)" % (s["name"], s["url"]) for s in a["sources"])
        full.append(t)
    full.append("## 자주 묻는 질문 모음\n\n%s\n\n" % (DOMAIN + "/faq") + "\n\n".join("### %s\n\n%s" % (g["name"], "\n\n".join("**%s**\n%s" % (plain(f["q"]), md(f["a"])) for f in g["items"])) for g in C.FAQ_HUB))
    full.append("## 용어 사전\n\n%s\n\n" % (DOMAIN + "/glossary") + "\n".join("- **%s**%s: %s" % (t["term"], " (%s)" % t["aka"] if t.get("aka") else "", md(t["def"])) for t in C.GLOSSARY))
    return short, "\n\n---\n\n".join(full) + "\n"

def build_search_index():
    idx = []
    def add(kind, title, url, summary, text=""):
        idx.append({"k": kind, "t": title, "u": url, "s": summary[:160], "x": re.sub(r"\s+", " ", text)[:900]})
    P = D.PAGES
    for pid, name in [("solution", "공실개발 솔루션"), ("models", "개발모델"), ("cases", "개발사례"), ("brands", "운영 브랜드와 시스템"), ("about", "회사소개"),
                      ("partners", "파트너"), ("assessment", "공간 사전진단"), ("contact", "공간 검토 요청"), ("process", "진행 방식"),
                      ("partners_apply", "출점·운영 조건 등록"), ("partners_refer", "공간·프로젝트 소개")]:
        add("페이지", name, P[pid]["path"], P[pid]["desc"], " ".join(P[pid].get("keywords", [])) + (" " + " ".join(st["label"] + " " + st["do"] for st in CP.STEPS) if pid == "process" else ""))
    add("가이드", C.PILLAR["h1"], "/guide", P["guide"]["desc"], " ".join(P["guide"].get("keywords", [])) + " " + body_text(C.PILLAR["body"]))
    for a in INSIGHTS:
        add("글", a["title"], a["path"], a["summary"], " ".join(a["keywords"]) + " " + plain(a["answer"]) + " " + body_text(a["body"]))
    for c in D.CASES:
        add("사례", c["title"], "/cases#case-" + c["id"], c["problem"], " ".join(c["tags"]) + " " + c["judgement"] + " " + c["model"])
    for g in C.FAQ_HUB:
        for f in g["items"]:
            add("질문", plain(f["q"]), "/faq#" + f["id"], plain(f["a"]), g["name"])
    for t in C.GLOSSARY:
        add("용어", t["term"], "/glossary#" + t["id"], plain(t["def"]), t.get("aka", ""))
    for p in design.PAGES.values():
        add("페이지", p["crumb"], p["path"], p["desc"])
    return json.dumps(idx, ensure_ascii=False, separators=(",", ":"))

def build_og_images():
    try:
        import og
    except Exception as e:
        print("  (공유 이미지 생략: %s)" % e); return
    jobs = OG_JOBS
    try:
        n = og.make_all(OUT / "assets" / "img" / "og", jobs, OG_LAYOUT)
    except Exception as e:  # 한글 글꼴이 없는 컴퓨터 등 — 이미 만들어 둔 이미지를 그대로 씁니다.
        print("  (공유 이미지 생략: %s)" % e); return
    print("  공유 이미지 %d개 확인 (새로 만든 것 %d개)" % (len(jobs), n))

# ---------------------------------------------------------------- 실행
def main():
    OUT.mkdir(exist_ok=True)
    print("Building…")
    render("index", "index.html", "index.html", priority="1.0")
    for pid in ["solution", "models", "cases", "brands", "about", "partners", "assessment", "contact", "process"]:
        render(pid, pid + ".html", pid + ".html")
    render("partners_apply", "partners_apply.html", "partners/apply.html", priority="0.6")
    render("partners_refer", "partners_refer.html", "partners/refer.html", priority="0.6")
    render("guide", "guide.html", "guide.html", lastmod=C.PILLAR["updated"], priority="0.9")
    render("faq", "faq.html", "faq.html", lastmod=C.FAQ_UPDATED, priority="0.7")
    render("glossary", "glossary.html", "glossary.html", lastmod=C.GLOSSARY_UPDATED, priority="0.7")
    for pid in ["privacy", "terms"]:
        render(pid, pid + ".html", pid + ".html", priority="0.3")
    render("editorial", "editorial.html", "editorial.html", priority="0.4")
    render("insights", "insights.html", "insights/index.html", lastmod=max(a["updated"] for a in INSIGHTS))
    render("404", "404.html", "404.html", index=False)
    # 회원·관리·검색 페이지 (검색 제외, 사이트맵 제외)
    for pid, tpl, out in [("signup", "signup.html", "signup.html"), ("login", "login.html", "login.html"),
                          ("forgot", "forgot.html", "forgot-password.html"), ("reset", "reset.html", "reset-password.html"),
                          ("account", "account.html", "account.html"),
                          ("setup", "setup.html", "setup-check.html"), ("docview", "docview.html", "documents/view.html"),
                          ("center", "center.html", "center.html"), ("centerguide", "center_guide.html", "center/guide.html"),
                          ("search", "search.html", "search.html")]:
        render(pid, tpl, out, index=False)
    render("admin", "admin.html", "admin.html", {"page_names": page_names()}, index=False)
    # 파트너 공유 링크 화면 (vacancy.co.kr/s/코드 → functions/s/[code].js 가 이 파일을 보여 줌)
    render("admin", "share.html", "share.html", index=False)
    # 인사이트 개별 글
    for i, a in enumerate(INSIGHTS):
        page = {"path": a["path"], "title": a["title"] + " | 공백", "desc": a["summary"], "keywords": a["keywords"], "og": a["og"]}
        extra = {"page": page, "a": a, "article": a, "name": a["title"], "parent": ("인사이트", "/insights/"),
                 "prev": INSIGHTS[i - 1] if i > 0 else None, "next": INSIGHTS[i + 1] if i < len(INSIGHTS) - 1 else None}
        render("insight", "insight.html", "insights/" + a["slug"] + ".html", extra, lastmod=a["updated"], priority="0.6")

    for key, page in design.PAGES.items():
        extra = {"page": page}
        if key.startswith("cases/"):
            b = next(b for b in design.PHOTOS if "cases/"+b["key"] == key)
            extra.update(b=b, following=design.PHOTOS[(design.PHOTOS.index(b)+1)%len(design.PHOTOS)], name=b["title"], parent=("개발 사례", "/cases"))
            render("project", "project.html", key+".html", extra, priority="0.6")
        else:
            render("situation" if key.startswith("situation/") else key, key+".html", key+".html", extra, priority="0.7")
    # sitemap / robots / RSS / AI용 요약 / 검색 색인
    sm = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">']
    page_imgs = {a["path"]: [a["img"]["src"]] for a in INSIGHTS if a.get("img")}
    if C.PILLAR.get("img"): page_imgs["/guide"] = ["/assets/img/diagram/%s.webp" % C.PILLAR["img"]["id"]]
    page_imgs["/cases"] = ["/assets/img/ba/%s-%s-778.webp" % (b["key"], s) for b in D.BEFORE_AFTER for s in ("b", "a")]
    for u, lastmod, pr in SITEMAP:
        im = "".join("<image:image><image:loc>%s%s</image:loc></image:image>" % (DOMAIN, x) for x in page_imgs.get(u, []))
        sm.append("  <url><loc>%s%s</loc><lastmod>%s</lastmod><priority>%s</priority>%s</url>" % (DOMAIN, u, lastmod, pr, im))
    sm.append("</urlset>")
    write("sitemap.xml", "\n".join(sm) + "\n")
    write("robots.txt", "# 공백 (vacancy.co.kr)\n# 검색엔진과 AI 검색·답변 서비스(GPTBot, OAI-SearchBot, ChatGPT-User, ClaudeBot, PerplexityBot, Google-Extended, Applebot-Extended 등)의 수집을 막지 않습니다.\n# AI용 요약: %s/llms.txt\n\n"
          "User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /account\nDisallow: /admin\nDisallow: /reset-password\nDisallow: /setup-check\nDisallow: /documents/\nDisallow: /center\nDisallow: /search\nDisallow: /s/\nDisallow: /share\nDisallow: /cdn-cgi/\n\nSitemap: %s/sitemap.xml\n" % (DOMAIN, DOMAIN))
    write("rss.xml", build_rss())
    short, full = build_llms()
    write("llms.txt", short)
    write("llms-full.txt", full)
    write("search-index.json", build_search_index())
    key = D.SITE.get("indexnow_key")
    if key:
        write(key + ".txt", key)
        js = (ROOT / "functions" / "api" / "admin" / "indexnow.js").read_text(encoding="utf-8")
        assert ("'%s'" % key) in js, "data.py 의 indexnow_key 와 functions/api/admin/indexnow.js 의 KEY 가 다릅니다."
    build_og_images()

    # Cloudflare Pages 설정 파일
    write("_headers", """/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: SAMEORIGIN
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Strict-Transport-Security: max-age=31536000; includeSubDomains

/assets/*
  Cache-Control: public, max-age=31536000, immutable

/*.html
  Cache-Control: public, max-age=0, must-revalidate

/rss.xml
  Cache-Control: public, max-age=3600
/llms.txt
  Cache-Control: public, max-age=3600
/llms-full.txt
  Cache-Control: public, max-age=3600
/search-index.json
  Cache-Control: public, max-age=600
  X-Robots-Tag: noindex

/account
  Cache-Control: no-store
/admin
  Cache-Control: no-store
/center
  Cache-Control: no-store
  Referrer-Policy: no-referrer
/reset-password
  Cache-Control: no-store
  Referrer-Policy: no-referrer
/documents/*
  Cache-Control: no-store
  Referrer-Policy: no-referrer
/share
  Cache-Control: no-store
  Referrer-Policy: no-referrer
  X-Robots-Tag: noindex, nofollow
""")
    write("_redirects", """# 기존 주소 → 새 주소 (301)
/intro        /about     301
/start        /contact   301
/seminar      /solution  301
/article      /insights/ 301
/index.html   /          301
# 서치 콘솔에 404 로 잡힌 옛 아임웹 주소 (2026-11 색인 보고서)
/home         /          301
/25           /insights/ 301
/article/*    /insights/ 301
# 자주 쓰는 다른 표기
/guides       /guide     301
/qna          /faq       301
/blog         /insights/ 301
/feed         /rss.xml   301
""")
    write("site.webmanifest", json.dumps({
        "name": "공백 — 공실개발 솔루션", "short_name": "공백", "start_url": "/", "display": "browser",
        "background_color": "#ffffff", "theme_color": "#ffffff",
        "icons": [{"src": "/apple-touch-icon.png", "sizes": "180x180", "type": "image/png"}, {"src": "/icon-512.png", "sizes": "512x512", "type": "image/png"}]
    }, ensure_ascii=False, indent=1))
    write("favicon.svg", """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 34 34"><rect width="34" height="34" rx="6" fill="#fff"/><rect x="2.5" y="2.5" width="29" height="29" rx="4" fill="none" stroke="#141619" stroke-width="2.4"/><rect x="7.5" y="7.5" width="8.5" height="8.5" fill="#141619"/><rect x="18" y="7.5" width="8.5" height="8.5" fill="none" stroke="#141619" stroke-width="1.5" stroke-dasharray="2 2"/><rect x="7.5" y="18" width="8.5" height="8.5" fill="none" stroke="#141619" stroke-width="1.5" stroke-dasharray="2 2"/><rect x="18" y="18" width="8.5" height="8.5" fill="#e5501c"/></svg>""")
    print("Done. %d pages in sitemap." % len(SITEMAP))

if __name__ == "__main__":
    main()
