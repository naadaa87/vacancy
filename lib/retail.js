/**
 * 제휴 파트너 대장 (공간 수익화 리테일·운영 파트너) — 공통 기준
 *
 * 임대인센터의 '파트너'(프로젝트에 참여하는 협력 담당자)와 다릅니다.
 * 이곳은 공실을 채울 수 있는 운영사·브랜드·장비 업체를 후보 단계부터 모아 두고,
 * 제안 → 협의 → 제휴 확정까지 관리하는 공백 내부 대장입니다.
 * 원본 데이터는 공개 저장소에 두지 않고 관리자 화면의 '불러오기'로 D1에 넣습니다.
 * 홈페이지에는 '제휴 확정' + '홈페이지 공개 허용'을 둘 다 켠 곳만 이름이 나갑니다.
 */

// 트랙 두 가지
export const TRACKS = {
  install: { label: '설치·수익배분형', note: '공백은 공간과 최소 정비만 준비하고, 파트너가 장비·상품·콘텐츠를 들여와 운영한 뒤 매출을 나눕니다.' },
  tenant: { label: '입점·운영형', note: '공백이 임대인과 조건을 정리한 공간에 파트너가 임차 또는 수익배분으로 들어와 직접 운영합니다. 임대인·공백·파트너가 수익을 나눕니다.' },
};
// 참여 형태 → 트랙
export const DEALS = {
  equip: ['장비 설치·수익배분', 'install'],
  popup: ['팝업·기간 운영', 'install'],
  program: ['클래스·행사 프로그램', 'install'],
  channel: ['대관·예약 채널', 'install'],
  supply: ['상품 공급·위탁판매', 'install'],
  lease: ['임차 입점', 'tenant'],
  franchise: ['점주·가맹 연결', 'tenant'],
  consign: ['위탁·공동 운영', 'tenant'],
};
export const DEAL_IDS = Object.keys(DEALS);

// 진행 상태 (파이프라인)
export const RP_STATUS = {
  prospect: '후보', contacted: '연락함', talking: '협의 중', confirmed: '제휴 확정',
  hold: '보류', declined: '거절', optout: '연락 거부', excluded: '제외',
};
export const RP_STATUS_IDS = Object.keys(RP_STATUS);
export const RP_OPEN = ['prospect', 'contacted', 'talking', 'confirmed', 'hold'];
// 연락 기록 종류
export const LOG_KINDS = {
  mail: '메일(직접)', call: '통화', form: '문의 폼 접수', dm: 'SNS·DM', meet: '미팅·방문', reply: '회신 받음', note: '메모',
};
// 자동 기록 (수정·삭제 불가)
export const AUTO_KINDS = { sent: '제안 메일 발송', status: '상태 변경', import: '불러오기', link: '연결' };

export const REGIONS = ['수도권', '경상', '충청', '전라', '강원', '제주', '전국', '해외'];
export const FLOORS = ['1층', '지하', '상층', '로비·공용부', '옥상·주차·외부', '건물·다층'];
export const GRADES = { A: '계약 형태 공개', B: '운영·제휴 경로 확인', C: '별도 제안 대상' };

// 홈페이지 공개 화면에서 쓸 분야 표기 (업체가 정한 세부 업종 대신 넓은 분류만 보입니다)
export const PUBLIC_FIELD = deal => (DEALS[deal] ? DEALS[deal][0] : '공간 운영');

/* ---------------- 제안 메일 문안 ---------------- */
export const MAIL_VARS = ['업체명', '담당자', '업종', '제안 공간', '서명'];

export const DEFAULT_SIGNATURE = `최시준 드림
공백 | 주식회사 블랭크
T. 010-2384-9580  E. spaceblank0100@gmail.com
https://vacancy.co.kr

이런 제안을 더 받지 않으시려면 회신으로 알려 주세요. 다시 연락드리지 않겠습니다.`;

export const DEFAULT_TEMPLATES = [
  {
    id: 'install', name: '설치·수익배분형 첫 제안', track: 'install',
    subject: '[공백] {업체명} 설치 제휴 제안드립니다',
    body: `안녕하세요, {업체명} {담당자}.
빈 공간을 기획하고 운영하는 공백(주식회사 블랭크)입니다.

저희는 여러 건물주분들과 함께 1층 점포, 로비, 지하와 상층의 빈 공간을 어떻게 쓸지 정하고 운영까지 맡고 있습니다. {업종} 운영 방식을 보고, 저희가 확보한 공간에 {업체명}의 장비를 두고 매출을 나누는 방식으로 함께할 수 있을지 여쭙고 싶어 연락드렸습니다.

지금 검토 중인 공간
{제안 공간}

생각하고 있는 방식은 이렇습니다.
- 공간과 전기, 기본 동선은 공백과 건물주가 준비합니다.
- 장비 설치와 상품 보충, 정산, A/S는 {업체명}에서 맡아 주시는 구조입니다.
- 처음에는 한 곳에서 30~60일 정도 운영해 보고, 결과를 보고 다른 공간으로 넓혀 가면 좋겠습니다.

괜찮으시다면 설치 기준(면적, 전력, 최소 매출 등)과 수익 배분 조건을 알려 주세요. 조건에 맞는 공간을 골라 사진과 함께 다시 정리해 드리겠습니다.

{서명}`,
  },
  {
    id: 'tenant', name: '입점·운영형 첫 제안', track: 'tenant',
    subject: '[공백] {업체명} 출점 후보 공간 제안드립니다',
    body: `안녕하세요, {업체명} {담당자}.
공실 공간의 기획과 운영을 맡고 있는 공백(주식회사 블랭크)입니다.

저희는 건물주분들의 의뢰를 받아 비어 있는 점포와 층을 어떤 브랜드로 채울지 정하고, 임대 조건까지 함께 조율하고 있습니다. {업체명}의 출점 방식에 맞을 만한 공간이 있어 먼저 연락드렸습니다.

검토 중인 공간
{제안 공간}

조건은 정해진 틀보다 브랜드 쪽 상황에 맞추려고 합니다. 일반 임차도 가능하고, 초기 부담을 줄이고 싶으시면 임대료 일부를 매출과 연동하는 방식도 건물주와 협의할 수 있습니다. 인테리어와 원상복구 범위도 처음부터 함께 정리하겠습니다.

출점을 검토하실 때 보시는 기준(권역, 면적, 층, 필요한 설비)을 알려 주시면 맞는 공간을 추려 자료로 보내 드리겠습니다. 이미 출점을 생각하고 계신 지역이 있다면 그쪽 위주로 찾아보겠습니다.

{서명}`,
  },
  {
    id: 'popup', name: '팝업·로컬 브랜드 제안', track: 'install',
    subject: '[공백] {업체명} 팝업 공간 제안',
    body: `안녕하세요, {업체명} {담당자}.
빈 공간을 브랜드와 연결하는 공백(주식회사 블랭크)입니다.

{업체명}의 활동을 보다가, 저희가 맡고 있는 공간에서 짧게 팝업이나 기간 운영을 해 보시면 좋겠다는 생각이 들어 연락드립니다.

공간
{제안 공간}

공간 사용료는 고정 금액이나 매출 일부 중 편하신 쪽으로 이야기할 수 있습니다. 집기와 상품, 현장 인력은 브랜드에서 준비해 주시고, 공간 정리와 건물주 협의, 기본 홍보는 저희가 맡는 방식을 생각하고 있습니다.

관심 있으시면 원하시는 기간과 규모를 알려 주세요. 일정에 맞춰 현장 사진과 조건을 정리해 보내 드리겠습니다.

{서명}`,
  },
  {
    id: 'follow', name: '후속 연락', track: '',
    subject: '[공백] {업체명} 공간 제휴 제안 관련해 다시 연락드립니다',
    body: `안녕하세요, {업체명} {담당자}.
얼마 전 공간 제휴 제안으로 연락드렸던 공백입니다.

바쁘신 줄 알지만 검토 여부만이라도 알려 주시면 일정을 정리하는 데 큰 도움이 됩니다. 지금은 어렵다면 그렇게만 회신 주셔도 괜찮습니다. 나중에 맞는 공간이 생기면 그때 다시 말씀드리겠습니다.

{서명}`,
  },
];
export const DEFAULT_DAILY_CAP = 60;

// 문안의 {변수}를 업체 정보로 바꿉니다. 모르는 변수는 그대로 둡니다.
export function renderMail(tpl, rp, extra = {}) {
  const vars = {
    '업체명': brandName(rp && rp.name),
    '담당자': rp && rp.contact_name ? `${rp.contact_name}님` : '담당자님',
    '업종': (rp && (rp.service || rp.category)) || '공간 운영',
    '제안 공간': extra.space || '(지역과 층, 면적을 적어 주세요)',
    '서명': extra.signature || DEFAULT_SIGNATURE,
  };
  return String(tpl || '').replace(/\{([^{}\n]{1,12})\}/g, (m, k) => (Object.prototype.hasOwnProperty.call(vars, k.trim()) ? vars[k.trim()] : m));
}
// "운영사 / 브랜드" 꼴이면 브랜드 쪽 이름을 씁니다
export function brandName(name) {
  const n = String(name || '').trim();
  const parts = n.split(' / ').map(s => s.trim()).filter(Boolean);
  return parts.length > 1 ? parts[parts.length - 1] : n;
}

/* ---------------- 목록 칸 ---------------- */
export const csvSplit = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean);
export const csvJoin = arr => [...new Set((Array.isArray(arr) ? arr : csvSplit(arr)).map(x => String(x).trim()).filter(Boolean))].join(',');
