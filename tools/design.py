"""Public routes for the December redesign. The same records drive search and sitemap."""
from data import BEFORE_AFTER
ORDER = ['cafe', 'party-hongdae', 'study', 'salon', 'billiard', 'party-gyeongju', 'dining', 'stay', 'studio']
PHOTOS = sorted(BEFORE_AFTER, key=lambda b: ORDER.index(b["key"]) if b["key"] in ORDER else len(ORDER))
PAGES = {
  "market": {
    "title": "상가 공실률과 시장 리포트 | 공백",
    "path": "/market",
    "desc": "상가 유형과 지역에 따른 공실률, 공실이 골목과 지역 사회에 미치는 영향, 임대인과 시행사가 참고할 보도 및 검토 기준을 정리합니다.",
    "crumb": "상가 공실률과 시장 리포트",
    "group": "market"
  },
  "building": {
    "title": "건대 한아름 건물 복합개발 사례 | 공백",
    "path": "/building",
    "desc": "광진구 화양동 한 건물에서 운영하는 플레이션, 메가스팟, 소셜팩토리. 층별 수요와 실제 운영 방식을 현장 사진으로 살펴봅니다.",
    "crumb": "건대 한아름 건물 복합개발 사례",
    "group": "cases"
  },
  "demand": {
    "title": "업종별 수요 분석 | 공백",
    "path": "/demand",
    "desc": "매장 방문, 시간제 예약, 단체 대관, 월 단위 이용의 수요와 예상 매출을 검토하는 기준입니다.",
    "crumb": "업종별 수요 분석",
    "group": "solution"
  },
  "business": {
    "title": "의뢰 범위와 운영 비용 | 공백",
    "path": "/business",
    "desc": "진단과 기획부터 운영 개선, 공동개발까지. 의뢰 단계별 비용과 운영 책임을 계약 전에 확인합니다.",
    "crumb": "의뢰 범위와 운영 비용",
    "group": "solution"
  },
  "developer": {
    "title": "시행사와 자산관리사를 위한 공실개발 | 공백",
    "path": "/developer",
    "desc": "미분양과 미임대 호실을 구분하고 층별 업종과 입점 순서를 검토합니다. 첫 회의에 필요한 자료와 예시를 확인하세요.",
    "crumb": "시행사와 자산관리사를 위한 공실개발",
    "group": "solution"
  },
  "report": {
    "title": "공간 검토서 예시 | 공백",
    "path": "/report",
    "desc": "4층 32평의 가상 점포를 대상으로 업종 후보, 보류할 조건과 비용, 손익분기점을 살펴보는 예시입니다.",
    "crumb": "공간 검토서 예시",
    "group": "solution"
  },
  "cost": {
    "title": "공실 비용 계산기 | 공백",
    "path": "/cost",
    "desc": "지금 월세를 조정해 임대하는 경우와 희망 월세로 임대하기까지 기다리는 경우의 지출과 수입을 비교합니다.",
    "crumb": "공실 비용 계산기",
    "group": "solution"
  },
  "situation/upper": {
    "title": "상층부 공실 검토 방법 | 공백",
    "path": "/situation/upper",
    "desc": "지나가는 손님에게는 긴 계단이 부담입니다. 미리 시간을 정해 찾아오는 모임이나 촬영이라면 어떨까요? 장비를 들고 몇 번 오르내리는지도 따져봐야 합니다.",
    "crumb": "상층부 공실 검토 방법",
    "group": "solution"
  },
  "situation/new": {
    "title": "신축·분양 상가 검토 방법 | 공백",
    "path": "/situation/new",
    "desc": "준공은 끝났지만 입점이 더딜 때, 각 호실을 따로 보면 놓치는 것이 있습니다. 어떤 점포가 사람을 데려오고 어디까지 함께 바꿀 수 있는지를 층별로 표시합니다.",
    "crumb": "신축·분양 상가 검토 방법",
    "group": "solution"
  },
  "situation/cost": {
    "title": "임대 조건 조정 검토 방법 | 공백",
    "path": "/situation/cost",
    "desc": "매달 30만 원을 낮춰 바로 임대하는 것과 세 달 더 기다리는 것. 비교 기간을 맞추고, 비어 있을 때만 들어가는 비용까지 적어야 두 조건을 비교할 수 있습니다.",
    "crumb": "임대 조건 조정 검토 방법",
    "group": "solution"
  },
  "situation/basement": {
    "title": "지하층 활용 검토 방법 | 공백",
    "path": "/situation/basement",
    "desc": "같은 지하 50평도 기계실과 기둥, 덕트 아래 높이, 지상에서 내려가는 길에 따라 손님이 실제로 쓸 수 있는 면적이 달라집니다.",
    "crumb": "지하층 활용 검토 방법",
    "group": "solution"
  },
  "situation/closed": {
    "title": "폐업·업종 전환 검토 방법 | 공백",
    "path": "/situation/closed",
    "desc": "카페가 나간 자리의 배수와 전력, 주방, 바닥은 다음 업종에 따라 가치가 달라집니다. 계약상 정리할 항목과 실제로 재사용할 항목을 따로 표시합니다.",
    "crumb": "폐업·업종 전환 검토 방법",
    "group": "solution"
  },
  "situation/ground": {
    "title": "1층 장기 공실 검토 방법 | 공백",
    "path": "/situation/ground",
    "desc": "큰길에 접해 있어도 보행자가 지나치는 방향, 신호 대기 위치, 버스 정류장과의 거리에 따라 가게 앞에서 멈추는 사람은 달라집니다.",
    "crumb": "1층 장기 공실 검토 방법",
    "group": "solution"
  },
  "situation/sale": {
    "title": "매각 준비 검토 방법 | 공백",
    "path": "/situation/sale",
    "desc": "매각 일정이 짧다면 큰 공사를 해도 운영 기록을 충분히 쌓기 어려울 수 있습니다. 임대 유지, 한시 운영, 현 상태 매각을 같은 일정 위에서 비교합니다.",
    "crumb": "매각 준비 검토 방법",
    "group": "solution"
  }
}
for photo in PHOTOS:
    slug = "cases/" + photo["key"]
    label = photo["place"] + " " + photo["use"] + " 시공 전후"
    PAGES[slug] = dict(path="/"+slug, title=label+" | 공백", desc=photo["desc"], crumb=label, group="cases")

def frame(pid, page):
    route = page["path"]
    group = page.get("group") or {
        "process":"solution", "models":"solution", "brands":"about", "insight":"insights",
        "faq":"insights", "glossary":"insights", "guide":"insights", "editorial":"insights",
        "partners_apply":"partners", "partners_refer":"partners", "centerguide":"center",
        "assessment":"solution"
    }.get(pid, pid)
    section = "insights" if group=="market" else group
    if pid in ("contact","partners_apply","partners_refer","assessment","center","centerguide"):
        section = ""
    selected = "/insights/" if pid=="insight" else "/cases" if pid=="project" else "/solution" if route.startswith("/situation/") else route
    return dict(active=group, section=section, section_path=selected, case_photos=PHOTOS)
