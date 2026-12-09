/**
 * 공백 공실개발 진행 기준 (G0~G8 건물주 트랙 · K0~K6 파트너 트랙)
 *
 * 프로젝트 화면의 '진행 관리', 관리자 운영 보드, 실무 자료실이 모두 이 기준을 씁니다.
 * - 내부 단계(G)는 관리자·참여자에게, 고객용 상태(cust)는 임대인에게 보입니다.
 * - 체크리스트 항목은 '이 단계 기본 업무 넣기'로 추진사항(project_tasks)에 들어가고, 담당(공백·임대인·파트너)이 처리합니다.
 * - 양식 8종은 프로젝트 문서(project_forms)로 작성·공유·확인 요청합니다.
 * 근거: 공백 운영시스템 기획서(2026-12-06), 공실개발 핸드북·파트너 워크북(2026-12-06), 공실개발 업무 프로세스 v1.0
 */

/* ---------------- 건물주 트랙 G0~G8 ---------------- */
// who: gb(공백) · l(임대인) · p(파트너·전문가) / vis: all(임대인에게도 보임) · team(참여자) · internal(공백 내부)
// kind: task(일반) · doc(자료 요청) · ok(결정·승인) / form: 연결 양식
export const GATES = [
  {
    id: 'G0', name: '접수·배정', stage: 'intake', cust: '문의 접수', sub: '접수 확인',
    aim: '문의를 원장에 올리고 담당 PM과 첫 회신일을 정합니다.',
    record: '공간 위치, 공실 상태, 원하는 결과, 연락 동의, 다음 회신 예정일',
    decide: '접수 담당이 PM을 배정합니다.',
    out: 'R1 접수 확인',
    l_now: '보내주신 내용을 확인하고 담당자를 정하고 있습니다.',
    l_todo: '연락받기 편한 시간이나 방법이 있으면 소통 탭에 남겨 주세요.',
    items: [
      { t: '문의 원장 등록과 중복 접수 확인', who: 'gb', vis: 'internal' },
      { t: '담당 PM 배정과 첫 회신 예정일 안내', who: 'gb', vis: 'all' },
      { t: '접수 확인과 첫 회신', core: 1, who: 'gb', vis: 'all' },
    ],
  },
  {
    id: 'G1', name: '의뢰 확인', stage: 'diagnosis', cust: '자료 확인 중', sub: '기본 자료·권한 확인',
    aim: '의뢰 권한과 기본 자료를 확인하고, 무료로 볼 범위와 다음 단계 비용을 합의합니다.',
    record: '의뢰 권한(소유·위임), 서비스 범위·비용·기한, 현장 출입, 정보 공개 범위',
    decide: '임대인과 공백이 각자 맡을 범위를 승인합니다.',
    out: 'R2 자료 요청',
    l_now: '공간의 기본 자료와 의뢰 권한을 확인하고 있습니다.',
    l_todo: '요청드린 자료를 올려 주세요. 등기·계약 원본은 담당자가 따로 안내하는 방법으로만 받습니다.',
    items: [
      { t: '의뢰 목적 분류와 긴급도 확인', who: 'gb', vis: 'internal' },
      { t: '공간 기본 자료 (주소·대상 층, 면적, 현재 내놓은 조건)', core: 1, who: 'l', kind: 'doc', vis: 'all', d: '보증금·월세·관리비·렌트프리, 공실이 된 시점과 직전 업종을 함께 알려 주세요.' },
      { t: '내부 사진 5장 이상', core: 1, who: 'l', kind: 'doc', vis: 'all', d: '입구, 내부 전경, 천장·바닥, 화장실·설비가 보이게 찍어 주세요.' },
      { t: '소유 또는 위임 확인 자료', who: 'l', kind: 'doc', vis: 'all', d: '소유주가 아니라면 위임 관계를 확인할 수 있는 자료가 필요합니다.' },
      { t: '공간 정보 공개 범위 확인 (양식 01)', who: 'l', kind: 'ok', vis: 'all', form: 'F1' },
      { t: '무료 검토 범위와 다음 단계 비용 안내', who: 'gb', vis: 'all' },
    ],
  },
  {
    id: 'G2', name: '서류·현장 진단', stage: 'diagnosis', cust: '자료 확인 중', sub: '서류·현장 진단',
    aim: '서류와 현장을 대조해 공실의 원인과 막힌 조건을 찾습니다.',
    record: '실측·현황, 점유와 권리 일정, 비교 근거, 미확인 항목, 현장 제약',
    decide: 'PM이 진단 파일을 승인하고, 전문가는 관청 판단이 필요한 쟁점을 표시합니다.',
    out: 'R3 사전검토 의견 · R4 현장 실사 보고',
    l_now: '서류와 현장을 맞춰 보며 공실의 원인과 확인할 조건을 찾고 있습니다.',
    l_todo: '현장 방문 일정과 출입을 도와주세요.',
    items: [
      { t: '사전검토 의견 정리와 회신', core: 1, who: 'gb', vis: 'all' },
      { t: '하드게이트 10개 확인 (위반·용도·주차·소방·권리 등)', who: 'gb', vis: 'team' },
      { t: '현장 방문 일정 확인과 출입 협조', core: 1, who: 'l', vis: 'all' },
      { t: '현장 진단과 결과 보고', core: 1, who: 'gb', vis: 'all' },
      { t: '전문가 검토 의뢰와 서면 의견 (양식 03)', who: 'p', vis: 'team', form: 'F3' },
      { t: '비교 사례·시장 근거 정리 (기준일·출처 표시)', who: 'gb', vis: 'team' },
    ],
  },
  {
    id: 'G3', name: '전략·방향 결정', stage: 'proposal', cust: '검토 방향 제안', sub: '방향 결정 요청',
    aim: '임대·개발·운영·매각을 같은 기간으로 비교하고, 임대인이 갈 길을 고릅니다.',
    record: '대안 비교, 현금 한도와 손실 한도, 대안이 바뀌는 조건(되돌림 경로)',
    decide: '임대인이 경로·예산·일정을 승인하고, 공백은 자기 부담과 역할을 따로 승인합니다.',
    out: 'R5 기획·제안서',
    l_now: '임대·운영·매각 중 어떤 길이 나은지 같은 기간 기준으로 비교해 제안드리는 단계입니다.',
    l_todo: '제안서의 방향·예산·일정을 확인하고 승인하거나 수정 의견을 남겨 주세요.',
    items: [
      { t: '임대·개발운영·매각·보유 대안 비교 (같은 기간 기준)', who: 'gb', vis: 'all' },
      { t: '현금 한도·손실 한도와 되돌림 조건 정리', who: 'gb', vis: 'team' },
      { t: '대안 비교와 제안서', core: 1, who: 'gb', vis: 'all' },
      { t: '진행 방향·예산·일정 결정', core: 1, who: 'l', kind: 'ok', vis: 'all' },
      { t: '공백 부담·역할 내부 승인', who: 'gb', vis: 'internal' },
      { t: '거래가 필요하면 등록 중개사 직접 의뢰 안내', who: 'gb', vis: 'all' },
    ],
  },
  {
    id: 'G4', name: '시장 준비·후보 비교', stage: 'contract', cust: '협의·실행 준비', sub: '후보 검토',
    aim: '승인된 방향에 맞춰 공개 자료를 만들고, 운영사·임차 후보의 조건을 받아 비교합니다.',
    record: '공개 자료 버전과 받는 곳, 후보 조건서, 매칭 필수조건 점검, 응답·만료일',
    decide: 'PM이 공개 대상과 후보별 매칭 기록을 남기고, 임대인이 후보를 고릅니다.',
    out: '후보 비교표 · 삼자 조건 정리표',
    l_now: '승인하신 방향에 맞춰 운영사·임차 후보의 조건을 받아 비교하고 있습니다.',
    l_todo: '후보에게 공개할 자료 범위를 확인하고, 비교표를 보고 선택해 주세요.',
    items: [
      { t: '공개용 공간 자료 준비 (별칭·면적대·승인 사진)', core: 1, who: 'gb', vis: 'team' },
      { t: '후보에게 공개할 자료 범위 승인', who: 'l', kind: 'ok', vis: 'all', form: 'F1' },
      { t: '후보 입점·운영 조건서 접수 (양식 02)', who: 'p', vis: 'team', form: 'F2' },
      { t: '매칭 필수조건 5가지 점검과 적합도 비교', who: 'gb', vis: 'internal' },
      { t: '후보 조건 비교와 선택', core: 1, who: 'l', kind: 'ok', vis: 'all' },
      { t: '삼자 조건 정리표 작성 (양식 04)', who: 'gb', vis: 'team', form: 'F4' },
    ],
  },
  {
    id: 'G5', name: '계약·착수', stage: 'contract', cust: '협의·실행 준비', sub: '계약·착수 준비',
    aim: '계약 주체와 조건을 확정하고, 착수 자금과 발주 권한을 확인합니다.',
    record: '체결된 계약, 착수에 필요한 자금, 승인된 공사·설치 범위, 발주 권한',
    decide: '계약 서명권자와 지출 권한자가 착수를 승인합니다.',
    out: '계약서 · 착수 승인',
    l_now: '계약 주체와 조건을 확정하고 착수를 준비하고 있습니다.',
    l_todo: '계약 내용을 확인하고 서명해 주세요. 계약은 각 계약 당사자 사이에서 직접 체결합니다.',
    items: [
      { t: '계약서 검토와 서명 주체·권한 확인', core: 1, who: 'gb', vis: 'all' },
      { t: '계약 체결 (임대차·운영·용역)', core: 1, who: 'l', kind: 'ok', vis: 'all' },
      { t: '착수 자금과 지급 권한 확인', who: 'gb', vis: 'internal' },
      { t: '공사·설치 범위 확정과 발주 승인', who: 'gb', vis: 'team' },
      { t: '참여자·열람 권한 정리', who: 'gb', vis: 'internal' },
    ],
  },
  {
    id: 'G6', name: '인도·오픈', stage: 'execution', cust: '실행 진행', sub: '공사·검수·인도',
    aim: '공사·설치와 인도를 마치고 운영 테스트 후 문을 엽니다.',
    record: '검수 결과, 점유 이전, 운영 테스트, 열쇠·출입, 남은 하자',
    decide: '계약상 검수 책임자와 운영사가 각자 맡은 구역을 인수합니다.',
    out: 'R6 진행 보고 · 현장 인도 기록',
    l_now: '공사·설치와 인도, 오픈 준비를 진행하고 있습니다.',
    l_todo: '검수 결과를 확인해 주세요. 바뀌는 조건이 있으면 변경 요청서로 먼저 안내드립니다.',
    items: [
      { t: '공사·설치 일정 관리와 변경 요청 처리 (양식 05)', who: 'gb', vis: 'team', form: 'F5' },
      { t: '시공·설치 완료와 하자 목록', core: 1, who: 'p', vis: 'team' },
      { t: '현장 인도 기록 (양식 06)', who: 'gb', vis: 'all', form: 'F6' },
      { t: '검수 결과 확인', core: 1, who: 'l', kind: 'ok', vis: 'all' },
      { t: '운영 테스트와 오픈', core: 1, who: 'p', vis: 'all' },
    ],
  },
  {
    id: 'G7', name: '운영 안정화·정산', stage: 'closing', cust: '운영·정산', sub: '운영 보고',
    aim: '실제 현금·이용·장애를 예측과 비교하고, 계속할지 바꿀지 결정합니다.',
    record: '월 실적과 정산, 장애·민원, 예측 대비 차이, 다음 선택지',
    decide: '임대인이 계속·변경·재임대·매각 중에서 결정합니다.',
    out: '월 정산서 · 성과 보고',
    l_now: '운영 실적과 정산을 매월 확인해 예측과 비교해 보고드리고 있습니다.',
    l_todo: '정산 내역을 확인하고, 계속 운영할지 조건을 바꿀지 결정해 주세요.',
    items: [
      { t: '월 실적·정산서 제출 (양식 07)', who: 'p', vis: 'team', form: 'F7' },
      { t: '예측 대비 실적 보고 (점유·수납·운영 유지)', core: 1, who: 'gb', vis: 'all' },
      { t: '서비스 장애·민원 기록과 조치', who: 'gb', vis: 'team', form: 'F6' },
      { t: '계속·변경·재임대·매각 결정', core: 1, who: 'l', kind: 'ok', vis: 'all' },
    ],
  },
  {
    id: 'G8', name: '종료·사후관리', stage: 'done', cust: '종료', sub: '결과와 남은 의무',
    aim: '정산을 마치고 남은 의무와 후속 확인 일정을 정리합니다.',
    record: '최종 입출금, 계속되는 의무, 반환한 자료, 다음 확인일',
    decide: 'PM이 과업을 닫고, 남은 의무는 정해진 담당이 끝까지 챙깁니다.',
    out: '종료 보고 · 원상복구·잔여 의무 확인서',
    l_now: '정산을 마치고 남은 의무와 후속 확인 일정을 정리했습니다.',
    l_todo: '최종 결과를 확인해 주세요. 추가로 맡기실 일은 새 문의로 남겨 주시면 됩니다.',
    items: [
      { t: '원상복구·반환과 잔여 의무 확인 (양식 08)', who: 'gb', vis: 'all', form: 'F8' },
      { t: '최종 정산과 남은 의무 정리', core: 1, who: 'gb', vis: 'all' },
      { t: '공유 자료·열람 권한 회수', who: 'gb', vis: 'internal' },
      { t: '6·12개월 후속 확인 일정 등록', who: 'gb', vis: 'team' },
      { t: '사례 공개 동의 여부 확인', who: 'l', kind: 'ok', vis: 'all' },
    ],
  },
];
export const GATE_IDS = GATES.map(g => g.id);
export const gateOf = id => GATES.find(g => g.id === id) || null;
// 프로젝트 단계(stage)에서 기본 G로: 예전 프로젝트에 G 값이 없을 때 씁니다.
export const STAGE_GATE = { intake: 'G0', diagnosis: 'G2', proposal: 'G3', contract: 'G4', execution: 'G6', closing: 'G7', done: 'G8' };
export const gateStage = id => (gateOf(id) || GATES[0]).stage;

// 고객에게 보이는 상태 7가지 (임대인센터)
// 모두가 같이 보는 다섯 단계 — 임대인·파트너·관리자 화면의 기본 표시. G0~G8은 이 아래의 세부 단계로만 씁니다.
export const STEPS = [
  { id: 'S1', label: '접수', stages: ['intake'], gates: ['G0'], note: '문의를 받고 담당자를 정합니다.' },
  { id: 'S2', label: '진단', stages: ['diagnosis'], gates: ['G1', 'G2'], note: '자료와 현장을 확인해 공실 원인을 찾습니다.' },
  { id: 'S3', label: '제안', stages: ['proposal'], gates: ['G3'], note: '갈 수 있는 방향을 비교해 제안드리고 함께 정합니다.' },
  { id: 'S4', label: '실행', stages: ['contract', 'execution'], gates: ['G4', 'G5', 'G6'], note: '후보 협의, 계약, 공사와 오픈을 진행합니다.' },
  { id: 'S5', label: '운영·마무리', stages: ['closing', 'done'], gates: ['G7', 'G8'], note: '운영 실적과 정산을 확인하고 결과를 정리합니다.' },
];
export const stepOf = gate => STEPS.find(x => x.gates.includes(gate)) || STEPS[0];
export const stepOfStage = stage => STEPS.find(x => x.stages.includes(stage)) || null;

export const CUST_STATUS = [
  { stage: 'intake', label: '문의 접수', note: '보내주신 내용을 확인하고 담당자를 정합니다.' },
  { stage: 'diagnosis', label: '자료 확인 중', note: '기본 자료와 권한을 확인하고, 서류와 현장을 맞춰 봅니다.' },
  { stage: 'proposal', label: '검토 방향 제안', note: '갈 수 있는 길을 비교해 제안드리고, 방향을 결정합니다.' },
  { stage: 'contract', label: '협의·실행 준비', note: '후보 조건을 비교하고 계약과 착수를 준비합니다.' },
  { stage: 'execution', label: '실행 진행', note: '공사·설치와 인도, 오픈을 진행합니다.' },
  { stage: 'closing', label: '운영·정산', note: '운영 실적과 정산을 확인하고 다음 결정을 돕습니다.' },
  { stage: 'done', label: '종료', note: '결과를 정리하고 남은 의무를 챙깁니다.' },
];

// G3에서 고르는 진행 경로
export const ROUTES = {
  lease: { label: '현 상태 임대', note: '첫 임대료가 들어오기까지 걸리는 기간과 기다리는 비용을 비교합니다. 거래는 임대인이 고른 등록 중개사가 맡습니다.' },
  operate: { label: '개발·운영', note: '인건비·청소·휴무·철수까지 뺀 순현금을 임대·매각과 비교합니다.' },
  sell: { label: '현 상태 매각', note: '공실 인도 조건과 임차 승계 조건의 가격·일정을 비교합니다. 거래는 임대인의 중개사와 함께 봅니다.' },
  fix: { label: '보유·하자 보완', note: '기다려서 얻을 근거, 그 비용, 다시 판단할 날짜를 정합니다.' },
};

// 보류 사유 (주간 점검에서 묶어 보는 기준)
export const HOLD_REASONS = {
  reply: '회신·자료 대기', title: '권리·권한 확인', use: '용도·인허가 확인', cash: '자금·예산', demand: '수요·후보 부족', capacity: '실행 여력', owner: '임대인 결정 대기', etc: '기타',
};

/* ---------------- 진단 기준 (업무 프로세스 v1.0) ---------------- */
export const AXES = {
  price: ['가격', '보증금·월세·관리비·렌트프리가 주변 실거래 범위와 맞는지'],
  physical: ['물리', '층·면적·형태·전면 폭·층고·동선'],
  facility: ['설비', '전기 용량·급배수·배기·냉난방·화장실'],
  law: ['법규', '용도·위반 여부·주차·소방·정화조 등 인허가 조건'],
  market: ['상권', '유동·배후 수요·업종 구성·경쟁 점포'],
  contract: ['계약', '기간·원상복구·권리금·업종 제한 같은 조건'],
  exposure: ['노출', '간판·가시성·온라인 매물 노출·중개 네트워크'],
  management: ['관리', '청결·보안·관리비 구조·임대인 응대'],
};
export const AXIS_GRADES = { ok: '양호', mid: '보통', weak: '취약', unk: '미확인' };
export const EVIDENCE = { fact: '확인', said: '진술', guess: '추정', unk: '미확인' };
export const HARD_GATES = {
  violation: '위반건축물', floor_use: '층별 용도', zoning: '용도지역·행위제한', parking: '추가 주차', septic: '정화조 용량',
  fire: '소방·다중이용업소', school: '교육환경보호구역', title: '권리관계', access: '장애인 편의시설', egress: '승강기·피난',
};
export const HARD_STATES = { pass: '문제없음', check: '확인 필요', block: '불가' };
export const SOLUTIONS = {
  terms: '조건 조정', exposure: '노출·유치 강화', space: '공간 보완', use: '용도·업종 전환',
  operate: '직접 운영·마스터리스·운영위탁', md: '건물 단위 MD·밸류업', exit: '보유·매각 재검토',
};
export const VERDICTS = { fit: '적합', cond: '조건부', hold: '보류', unfit: '부적합' };
export const PRIORITY_CRITERIA = { scale: '규모', will: '실행 의지', fit: '해법 적합도', revenue: '수익 구조', relation: '관계·확장성' };
export const priorityGrade = n => (n >= 13 ? 'A' : n >= 10 ? 'B' : n >= 7 ? 'C' : 'D');
export const PURPOSES = {
  A: '공실해결·임차유치', B: '상가MD', C: '공간개발·운영', D: '밸류업·리모델링', E: '매각·매각전략', F: '매입·투자전략', G: '명도전략', H: '기타',
};

/* ---------------- 파트너 트랙 K0~K6 ---------------- */
export const KSTAGES = [
  { id: 'K0', name: '확인', record: '법인·상호, 알게 된 경로, 연락 창구' },
  { id: 'K1', name: '등록', record: '역할, 권한 있는 담당자, 공백이 공유해도 되는 자료' },
  { id: 'K2', name: '검증', record: '비슷한 수행 실적, 자금 여력, 인력, 장애 대응, 정산 근거' },
  { id: 'K3', name: '수요 활성', record: '면적·층·지역, 총 점유비 한도, 자금, 시작일, 실행 여력, 만료일' },
  { id: 'K4', name: '매칭 검토', record: '특정 공간 하나와 요청 하나를 짝지어 필수조건 5가지를 점검하고 현장 확인을 잡습니다' },
  { id: 'K5', name: '계약·실행', record: '계약 주체, 지급 금액·일정, 검수, 첫 정산, 철수 의무' },
  { id: 'K6', name: '성과·종료', record: '실제 인력, 서비스 수준, 순지급액, 남은 쟁점, 다음 여력' },
];
export const KSTAGE_IDS = KSTAGES.map(k => k.id);
export const RQ_MODES = { store: '입점·운영', pilot: '단기 실증·팝업', supply: '설치·유통 제휴', service: '운영·설비 서비스', other: '기타' };
export const RQ_STATUS = { active: '활성', hold: '보류', closed: '종료', expired: '만료' };

// 매칭 필수조건 5가지 — 하나라도 미확인이면 점수를 비워 두고(보류), 확인된 충돌이 있으면 그 조건으로는 제외합니다.
export const MATCH_CHECKS = {
  auth: ['권한·공유', '임대인 또는 위임받은 대리인이고, 이 자료를 이 상대에게 줄 수 있으며, 파트너가 계약할 수 있는지'],
  use: ['용도·안전', '하려는 영업이 정해졌고, 그 결정에 필요한 현장·인허가 조건을 확인했는지'],
  physical: ['물리 적합', '실측 면적, 출입, 전력, 반입, 고객 동선이 요청과 맞는지'],
  commercial: ['사업조건·예산', '임대인과 운영사가 각자 부담을 감당할 수 있고, 점유비와 철수 의무가 맞는지'],
  timing: ['일정·실행 여력', '입점 가능일, 실제 시공·운영 여력, 영업 기간, 반환일이 맞는지'],
};
export const CHECK_STATES = { pass: '통과', unk: '미확인', conf: '충돌' };
export const MATCH_SCORES = {
  demand: ['입지·수요', 25], physical: ['물리 적합', 25], cost: ['비용·계약', 20], delivery: ['실행·일정', 20], evidence: ['근거·확장성', 10],
};
export const MATCH_STATUS = { review: '검토 중', hold: '보류(미확인)', excluded: '제외(충돌)', shortlist: '후보 선정', offered: '제안 발송', selected: '최종 선택', declined: '거절·철회', closed: '종료' };
// 5가지 모두 통과일 때만 점수 계산 (가중치 × 등급 ÷ 5)
export function matchScore(checks, grades) {
  const c = checks || {};
  const keys = Object.keys(MATCH_CHECKS);
  if (keys.some(k => c[k] === 'conf')) return { state: 'excluded', score: null };
  if (keys.some(k => c[k] !== 'pass')) return { state: 'hold', score: null };
  const g = grades || {};
  let sum = 0;
  for (const [k, [, w]] of Object.entries(MATCH_SCORES)) {
    const v = Math.max(0, Math.min(5, +g[k] || 0));
    if (!v) return { state: 'review', score: null };
    sum += w * v / 5;
  }
  const score = Math.round(sum);
  return { state: 'review', score, band: score >= 80 ? 'priority' : score >= 65 ? 'improve' : 'reconsider' };
}
export const SCORE_BANDS = { priority: '우선 검토 (80점 이상)', improve: '보완 후 검토 (65~79점)', reconsider: '재검토 (65점 미만)' };

/* ---------------- 결정 권한 · 공개 수준 · 운영 주기 (핸드북 운영 모델) ---------------- */
export const DECISION_RIGHTS = [
  ['임대인 전략 승인', 'PM이 대안을 만들고, 재무·기술 담당이 가정을 확인합니다.', '임대인 또는 위임받은 대리인이 경로·예산·일정을 승인합니다.'],
  ['공백 자금 지출', 'PM이 쓰임새와 손실 노출을 제안하고, 재무가 가용 현금을 봅니다.', '공백의 위임 결재권자가 금액·시기·받는 곳을 승인합니다. 한도와 만료일을 남깁니다.'],
  ['현장 정보 공개', 'PM이 줄 자료와 받는 곳을 정하고, 민감 정보는 따로 확인합니다.', '임대인이 허락한 사람과 공백의 공개 절차가 그 버전을 승인합니다. 전달 기록을 남깁니다.'],
  ['거래 조건 변경', '협상 담당이 맞바꾼 조건을 적고, 재무·전문가가 영향을 봅니다.', '영향을 받는 당사자가 서명해야 새 버전이 효력을 갖습니다.'],
  ['검수·대금 지급', '현장 담당이 물량과 예외를, 재무가 계좌·증빙·기한을 확인합니다.', '계약상 검수 책임자가 서명하고, 지급 권한자가 합의한 금액을 지급합니다.'],
  ['중단·재개', '현장 책임자가 위험하면 먼저 보호 조치를 하고, PM이 기록하고 전문 의견을 받습니다.', '안전한 재개에 책임 있는 사람이 근거를 남기고 해당 구역을 엽니다.'],
];
export const DISCLOSURE = [
  ['처음 접촉·공개 자료', '일반 방법, 공개 출처, 가상 사례, 가린 현장 개요, 회신 양식', '현장 별칭·면적대·승인 사진만 씁니다. 개인 연락처, 출입 번호, 숨은 메모를 지웁니다.'],
  ['임대인과 임대인이 지정한 자문', '정확한 호실, 대안별 현금 흐름, 임대인 검토용 조건, 관련 위험', '그 받는 사람에게 허락된 제안만 공유합니다. 민감한 숫자는 볼 사람을 정해 둡니다.'],
  ['후보 파트너 한 곳', '승인된 도면 또는 제안 구역, 필요한 서비스, 운영 날짜, 그 회사가 낸 조건', '다른 후보의 견적, 공백의 마진과 협상 권한은 제한 기록에 둡니다.'],
  ['지정 전문가', '질문에 필요한 현장 자료, 출입 방법, 추가 도면 요청 권한', '필요한 자료만 기한을 정해 열고, 버전을 남깁니다.'],
  ['계약 후 운영팀', '맡은 업무 범위의 계약 조건, 운영 매뉴얼, 비상·인계 역할, 정산 항목', '예약 기록·CCTV 열람은 실제 책임과 국내 기준에 맞춰 다룹니다.'],
];
export const CADENCE = [
  ['주간 진행 점검', 'PM과 파트너 담당이 보류 건을 자금·권리·용도·수요·여력으로 나눠 봅니다. 같은 공간·장비를 두고 겹치는 제안도 확인합니다.', '건마다 다음 조치 하나, 담당, 날짜. 만료된 요청은 다시 확인한 뒤에만 돌립니다.'],
  ['약속 전 검토', '임대인, 공백 결재권자, 운영사, 전문가가 같은 버전을 봅니다.', '승인·조건부 승인·거절·보류 중 하나를 기록. 조건부면 지출 전에 누가 무엇을 확인할지 적습니다.'],
  ['운영 점검', '현장 담당과 재무가 실제 이용·수납·이슈를 비교합니다.', '책임자, 걸린 금액, 고객 영향, 조치, 날짜를 담은 짧은 예외 보고'],
  ['중대한 변경', '조기 매각, 공사 범위 변경, 운영사 자금 만료, 권한 변경', '원래 버전을 남기고 영향·순현금·기간·승인을 다시 본 뒤 공개합니다.'],
  ['종료 점검', '현장·임대인·재무가 점유 반환과 지급, 남은 보증 의무를 맞춰 봅니다.', '서명한 목록과 미결 항목 대장, 6·12개월 후속 확인'],
];
export const METRICS = [
  ['실제 점유율', '점유된 호실·일수 ÷ 가능한 호실·일수. 물리적 사용, 법적 점유, 유료 일수를 따로 셉니다.'],
  ['수납률', '해당 기간에 받은 금액 ÷ 계약상 받을 금액. 연체·환불·보증금·무상 기간을 함께 봅니다.'],
  ['최초 운영자 유지', '같은 호실에서 계속 영업하는 최초 운영자 ÷ 범위 안의 최초 운영자'],
  ['순효과', '같은 기간 개입한 현장의 변화에서 비교 현장의 변화를 뺀 값'],
];

/* ---------------- 양식 8종 (파트너 워크북) ---------------- */
// 칸 형식: [key, 이름, 형식] 형식: d 날짜 · n 금액·숫자 · t 여러 줄 · 없으면 한 줄
// by: x = 담당(assignee)이 쓰는 칸 · gb = 공백이 쓰는 칸
export const FORMS = {
  F1: {
    no: '01', name: '공간 정보·공개 범위서', gate: 'G1', who: 'l',
    lead: '임대인 또는 위임받은 대리인이 씁니다. 이번 버전을 누구에게 어디까지 보여줄지 PM이 함께 확인합니다.',
    next: '임대인이 공개 범위를 확인하면 PM이 버전을 기록하고 다음 결정일을 잡습니다.',
    sections: [
      { h: '목표와 기한', by: 'x', f: [['outcome', '원하는 결과', 't'], ['decide_by', '결정 희망일', 'd'], ['handover', '늦어도 인도 가능한 날', 'd']] },
      { h: '공간과 현재 상태', by: 'x', f: [['district', '시·구'], ['floor', '층'], ['area', '전용면적(㎡)', 'n'], ['occupancy', '현재 점유·용도']] },
      { h: '논의할 조건', by: 'x', f: [['deposit', '보증금(원)', 'n'], ['rent', '월 임대료(원)', 'n'], ['service', '관리비'], ['vat', '부가세 기준']] },
      { h: '제약과 승인 권한', by: 'x', f: [['permitted', '허용 용도·공사 범위', 't'], ['budget', '임대인 예산'], ['signer', '서명 권한자(역할)']] },
      { h: '이번 버전 공개 범위', by: 'x', f: [['recipient', '받는 곳(기관·역할)'], ['purpose', '목적'], ['cleared', '공개하는 항목', 't'], ['withheld', '공개하지 않는 항목', 't'], ['expires', '공개 만료일', 'd']] },
      { h: '남은 확인 자료', by: 'x', f: [['pending_item', '항목'], ['pending_owner', '담당 역할'], ['pending_due', '기한', 'd']] },
    ],
  },
  F2: {
    no: '02', name: '입점·운영 조건서', gate: 'G4', who: 'p',
    lead: '운영사·공급사가 콘셉트와 운영 방식마다 한 장씩 씁니다. 공간 조건은 꼭 필요한 것과 있으면 좋은 것을 나눠 적어 주세요.',
    next: '파트너 승인권자가 공유해도 되는 조건을 확인하면, 매칭 담당이 후보 목록이나 부족한 현장 자료, 거절 사유를 회신합니다.',
    sections: [
      { h: '요청과 역량', by: 'x', f: [['rq', '요청 번호'], ['org', '회사·제안 역할'], ['concept', '콘셉트'], ['capacity', '가능한 점포·팀 수']] },
      { h: '공간·설비 조건', by: 'x', f: [['region', '지역·층'], ['area', '전용면적(㎡)'], ['power', '전력(kW)'], ['access', '출입·반입'], ['essential', '꼭 필요한 조건', 't']] },
      { h: '제안 조건', by: 'x', f: [['fixed', '고정 임대료(원/월)', 'n'], ['pct', '매출 연동(%)'], ['base', '산정 기준'], ['minimum', '최저 보장'], ['vat', '부가세 기준']] },
      { h: '분담과 지원 요청', by: 'x', f: [['capex', '파트너 설비·공사 부담(원)', 'n'], ['owner_support', '임대인에게 요청하는 공사·무상 기간'], ['deposit', '보증금']] },
      { h: '운영 약속', by: 'x', f: [['staffing', '인력·보충 방식'], ['hours', '운영 시간'], ['contact_role', '대응 담당 역할'], ['removal', '철수에 걸리는 기간']] },
      { h: '제안 상태', by: 'x', f: [['status', '검토용 / 내부 승인'], ['expires', '유효 기한', 'd'], ['earliest', '가장 빠른 시작일', 'd'], ['dependency', '승인에 필요한 조건']] },
    ],
  },
  F3: {
    no: '03', name: '전문가 검토 의뢰·의견서', gate: 'G2', who: 'p',
    lead: 'PM이 결정을 바꿀 질문 하나를 맡기고, 전문가는 확인한 조건과 의견의 한계를 적습니다.',
    next: '검토 전문가가 의견 날짜를 적고, 결정권자가 진행·수정·보류를 기록한 뒤 다음 검토일을 정합니다.',
    sections: [
      { h: '프로젝트·구역·운영 계획', by: 'gb', f: [['unit', '프로젝트·호실'], ['drawings', '도면과 버전'], ['activity', '영업 내용·시간·인원', 't']] },
      { h: '결정을 바꾸는 질문', by: 'gb', f: [['decision', '내려야 할 결정'], ['question', '기술·법규 질문', 't'], ['needed_by', '필요한 날', 'd']] },
      { h: '맡기는 범위와 자료', by: 'gb', f: [['role', '전문가 역할·자격'], ['mode', '현장 방문 / 서면 검토'], ['files', '제공 자료']] },
      { h: '근거와 날짜', by: 'x', f: [['source', '확인 방법·출처'], ['date', '확인일', 'd'], ['measure', '핵심 수치와 단위']] },
      { h: '의견과 한계', by: 'x', f: [['observed', '직접 확인한 것', 't'], ['inferred', '추정한 것', 't'], ['unknown', '확인하지 못한 것', 't'], ['ref', '근거 법령·기준']] },
      { h: '조치 또는 관청 회신', by: 'x', f: [['action', '조치'], ['party', '조치할 주체'], ['cost_time', '대략 비용·기간'], ['evidence', '필요한 승인·추가 자료']] },
    ],
  },
  F4: {
    no: '04', name: '삼자 조건 정리표', gate: 'G4', who: 'gb',
    lead: '조건 협의를 마친 뒤 정리하는 작업용 기록입니다. 각 계약에 서명할 주체와 역할을 적고, 서명 전에 법률 자문이 효력을 검토합니다.',
    next: '임대인·운영사·공백 담당이 이 버전을 확인하면 작성 담당이 다음 버전을 돌립니다. 정식 승인과 계약 체결은 따로 기록합니다.',
    sections: [
      { h: '당사자와 대상', by: 'gb', f: [['unit', '프로젝트·호실'], ['owner_entity', '임대인 측 주체'], ['operator_entity', '운영사 측 주체'], ['coordinator', '공백 역할과 범위']] },
      { h: '사용·기간', by: 'gb', f: [['use_area', '허용 용도·구역'], ['subject_to', '전제 조건'], ['handover', '인도일', 'd'], ['term', '기간'], ['return', '원상복구 상태·반환일']] },
      { h: '금액과 지급', by: 'gb', f: [['deposit', '보증금(원)', 'n'], ['fee', '고정 임대료·수수료(원/월)', 'n'], ['share', '매출 연동(%)'], ['basis', '산정 기준·공제'], ['vat', '부가세'], ['due', '지급일']] },
      { h: '공사·운영·철수', by: 'gb', f: [['fitout', '공사 부담과 소유'], ['trading', '영업 주체와 기록 보관'], ['loss', '손실·환불'], ['exit', '조기 종료와 철거']] },
      { h: '진행 상태', by: 'gb', f: [['agreed', '원칙적으로 합의한 항목', 't'], ['open', '남은 쟁점', 't'], ['expires', '유효 기한', 'd'], ['conditions', '확정 전 조건']] },
      { h: '법적 효력 검토', by: 'gb', f: [['binding', '구속력을 둘 조항'], ['effect', '효력 발생 조건'], ['until_contract', '본계약까지 열어 둘 사항']] },
    ],
  },
  F5: {
    no: '05', name: '변경 요청·지출 결정서', gate: 'G6', who: 'gb',
    lead: '범위·금액·운영 시간·오픈일에 영향이 생기면 요청한 사람이 바로 엽니다. PM은 현재 계약상 누가 결정하는지 적습니다.',
    next: '결재권자가 결정을 기록하면 PM이 예산과 일정을 고치고 영향받는 당사자에게 알립니다.',
    sections: [
      { h: '변경 내용', by: 'x', f: [['change_id', '변경 번호'], ['req_date', '요청일', 'd'], ['signed_scope', '기존 승인 범위·도면 버전'], ['trigger', '사유', 't']] },
      { h: '범위와 대안', by: 'x', f: [['add', '추가'], ['delete', '삭제'], ['keep', '유지'], ['alt', '원래 범위를 지키는 대안', 't']] },
      { h: '비용 영향', by: 'x', f: [['add_amt', '추가 금액(원)', 'n'], ['credit', '감액(원)', 'n'], ['net', '순증감(원)', 'n'], ['vat', '부가세 기준'], ['revised_total', '변경 후 총액(원)', 'n']] },
      { h: '영향 부담', by: 'x', f: [['payer', '부담 주체'], ['days', '늘어나는 일수'], ['revenue_impact', '예약·임대료 영향(원)', 'n'], ['safety', '설비·안전 영향']] },
      { h: '결정', by: 'gb', f: [['decision', '승인 / 수정 / 거절 / 보류'], ['conditions', '집행 조건'], ['effective', '적용일', 'd'], ['ref', '계약 변경·근거 번호']] },
    ],
  },
  F6: {
    no: '06', name: '현장 인도·서비스 장애 기록', gate: 'G6', who: 'p',
    lead: '관리 책임이 넘어갈 때 앞부분을, 하자나 서비스 중단이 생기면 뒷부분을 씁니다. 사람이 위험하면 현장 비상 절차가 먼저입니다.',
    next: '인수자가 인수 또는 미결 항목을 확인하고, 재개 권한자가 확인 시각을 남깁니다. 출입 번호와 고객 신원은 이 문서에 적지 않습니다.',
    sections: [
      { h: '인도 시점', by: 'x', f: [['unit', '프로젝트·호실'], ['time', '인도 일시'], ['releasing', '인계하는 역할'], ['receiving', '인수하는 역할']] },
      { h: '상태와 관리', by: 'x', f: [['photos', '상태표·사진 번호'], ['equipment', '설비 번호'], ['meters', '계량기 지침'], ['custodian', '출입 관리 역할']] },
      { h: '서비스 약속', by: 'x', f: [['hours', '대응 시간'], ['ack', '접수 목표'], ['restore', '출동·복구 목표'], ['escalation', '상위 보고 역할']] },
      { h: '장애가 생기면', by: 'x', f: [['incident_id', '장애 번호'], ['detected', '발견 일시'], ['affected', '영향 구역·예약'], ['immediate', '즉시 조치']] },
      { h: '복구', by: 'x', f: [['acked', '접수 일시'], ['attended', '출동 일시'], ['restored', '복구 일시'], ['service_party', '책임 서비스 주체']] },
      { h: '남은 의무', by: 'x', f: [['remedy', '하자·고객 보상'], ['owner', '담당'], ['due', '기한', 'd'], ['reopen', '재개 근거']] },
    ],
  },
  F7: {
    no: '07', name: '월 정산·차이 설명서', gate: 'G7', who: 'p',
    lead: '계약·호실·회계 기간마다 한 장씩 씁니다. 운영사가 실적과 환불을 확인하고, 받는 쪽은 지급액을 합의한 기준과 증빙까지 따라갈 수 있어야 합니다.',
    next: '작성자와 운영사 검토자가 대사 날짜를 적고, 상대방 의견 기한을 둔 뒤 지급 권한자가 금액·송금일·참조 번호를 기록합니다.',
    sections: [
      { h: '기간과 계약 기준', by: 'x', f: [['contract', '호실·계약 버전'], ['period', '정산 기간'], ['recognition', '매출 인식 기준'], ['vat', '부가세 기준']] },
      { h: '결제에서 입금까지', by: 'x', f: [['gross', '총 결제(원)', 'n'], ['refunds', '환불(원)', 'n'], ['fees', '수수료 공제(원)', 'n'], ['timing', '정산 시차·조정'], ['banked', '입금액(원)', 'n']] },
      { h: '매출 산정 기준', by: 'x', f: [['net', '순결제(원)', 'n'], ['future', '선수금 차감(원)', 'n'], ['prior', '이전 선수금 사용(원)', 'n'], ['excl', '세금·계약 제외(원)', 'n'], ['base', '산정 매출(원)', 'n']] },
      { h: '배분', by: 'x', f: [['pct', '배분율(%)'], ['fixed_rule', '고정·최저 기준'], ['gross_ent', '총 배분액(원)', 'n'], ['adj', '조정·세금(원)', 'n'], ['net_pay', '지급액(원)', 'n']] },
      { h: '차이와 처리', by: 'x', f: [['diff', '계산과 기록의 차이(원)', 'n'], ['source_ref', '원거래 번호'], ['disputed', '이견 있는 금액(원)', 'n'], ['undisputed', '이견 없는 금액(원)', 'n']] },
    ],
  },
  F8: {
    no: '08', name: '원상복구·잔여 의무 확인서', gate: 'G8', who: 'gb',
    lead: '임대차·실증·운영이 끝날 때 씁니다. 공간, 영업, 돈이 서로 다른 날 넘어갈 수 있으니 남은 항목마다 담당과 종료 기준을 둡니다.',
    next: '임대인과 운영사 담당이 상태를 확인한 날을 적고, PM이 미결 항목을 배정해 종료 또는 다음 확인일을 정합니다.',
    sections: [
      { h: '권한과 점유', by: 'x', f: [['contract', '프로젝트·계약'], ['last_day', '마지막 영업일', 'd'], ['returned', '점유 반환일', 'd'], ['receiving', '인수 역할']] },
      { h: '시설과 출입', by: 'x', f: [['condition', '상태·사진 번호'], ['equipment', '철거·이전·존치 설비'], ['repairs', '수리 필요'], ['access_revoked', '출입 권한 회수 확인']] },
      { h: '보증금과 고객', by: 'x', f: [['deposit', '보증금(원)', 'n'], ['deductions', '합의한 공제'], ['refund', '반환 예정·완료일', 'd'], ['open_bookings', '남은 예약·선수금(원)', 'n'], ['seller', '책임 판매자']] },
      { h: '남은 책임', by: 'x', f: [['claim', '청구·보증·분쟁'], ['est', '예상 금액(원)', 'n'], ['role', '책임 역할'], ['due', '기한', 'd'], ['closure', '종료 근거']] },
      { h: '후속 연락', by: 'x', f: [['recontact', '다시 연락해도 되는지'], ['followup', '목적과 후속일'], ['share', '외부에 공개해도 되는 범위'], ['approval_exp', '동의 만료일', 'd']] },
    ],
  },
};
export const FORM_IDS = Object.keys(FORMS);
export const FORM_STATUS = { draft: '작성 중', shared: '공유됨', review: '확인 요청 중', agreed: '확정', superseded: '이전 버전', void: '폐기' };
// 양식 칸 이름 목록 (저장할 때 이 칸만 받습니다)
export const formKeys = (fid, by = null) => {
  const F = FORMS[fid]; if (!F) return [];
  return F.sections.filter(s => !by || s.by === by).flatMap(s => s.f.map(x => x[0]));
};

/* ---------------- 프로젝트 화면용 요약 ---------------- */
// 보는 사람 역할에 맞춰 단계 기준을 줄여서 내려줍니다 (임대인에게는 내부 기준을 보내지 않습니다).
export function gatesFor(role) {
  if (role === 'landlord') return GATES.map(g => ({ id: g.id, step: stepOf(g.id).id, stage: g.stage, cust: g.cust, sub: g.sub, l_now: g.l_now, l_todo: g.l_todo }));
  return GATES.map(g => ({ id: g.id, step: stepOf(g.id).id, name: g.name, stage: g.stage, cust: g.cust, sub: g.sub, aim: g.aim, record: g.record, decide: g.decide, out: g.out, l_now: g.l_now, l_todo: g.l_todo,
    items: role === 'admin' ? g.items : g.items.filter(i => i.vis !== 'internal') }));
}
export function defsFor(role) {
  const base = { gates: gatesFor(role), steps: STEPS, cust: CUST_STATUS, routes: ROUTES, forms: FORMS, form_status: FORM_STATUS };
  if (role === 'landlord') return base;
  return { ...base, hold_reasons: HOLD_REASONS, axes: AXES, axis_grades: AXIS_GRADES, evidence: EVIDENCE, hard_gates: HARD_GATES, hard_states: HARD_STATES, solutions: SOLUTIONS, verdicts: VERDICTS,
    priority: PRIORITY_CRITERIA, purposes: PURPOSES, kstages: KSTAGES, rq_modes: RQ_MODES, rq_status: RQ_STATUS, match_checks: MATCH_CHECKS, check_states: CHECK_STATES, match_scores: MATCH_SCORES,
    match_status: MATCH_STATUS, score_bands: SCORE_BANDS };
}
export function fullDefs() {
  return { ...defsFor('admin'), decision_rights: DECISION_RIGHTS, disclosure: DISCLOSURE, cadence: CADENCE, metrics: METRICS };
}
