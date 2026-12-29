import { ensureRank } from '../engine/ranking';
import { ensureReg } from '../engine/intl';
import { ensureRings } from '../engine/rings';
import { STARTERS } from '../engine/negotiation';
import type { GameState } from '../engine/types';
import { SAVE_VERSION } from '../engine/types';
import { newLogo } from '../engine/data/logos';
import { assignFaces } from '../engine/faces';
import { fillRivals, renameAgencies } from '../engine/rivals';
import { ensureRelations } from '../engine/relations';
import { ensureMarket, refreshValue } from '../engine/market';
import { estimate } from '../engine/value';
import { dropClosed, ensureNatives } from '../engine/foreign';
import { spreadStars } from '../engine/world';
import { startAdapt } from '../engine/overseas';
import { OLD_NAMES, leagueOf } from '../engine/data/overseas';
import { ensureBase } from '../engine/gala';
import { ensureTally } from '../engine/report';
import { ensureTrips } from '../engine/trip';
import { ensureDuty } from '../engine/duty';
import { ensureFa } from '../engine/fa';
import { ensureScouts } from '../engine/clubScouts';
import { dropLetters, ensureLegacy } from '../engine/legacy';

const SCHOOLS: Record<string, string> = {
  한강고: '서울고', 북악고: '덕수고', 동래제일고: '부산고', 금정고: '경남고', 달구벌고: '경북고', 수성상고: '대구상원고', 무등고: '광주제일고', 빛고을고: '광주동성고', 한밭고: '대전고', 대덕고: '북일고',
  미추홀고: '인천고', 송도제일고: '동산고', 화성고: '유신고', 팔달고: '장안고', 마산포고: '마산용마고', 가야고: '김해고', 온고을고: '전주고', 청풍고: '세광고', 치악고: '강릉고', 비사벌고: '군산상일고',
  한라대: '연세대', 백두대: '고려대', 중앙체대: '한양대', 동방대: '동국대', 서림대: '성균관대', 남해대: '동의대', 해동대: '동아대', 새빛대: '원광대',
};
const SCHOOL_RE = new RegExp(Object.keys(SCHOOLS).join('|'), 'g');

/** 이름을 바꾸기 전의 독립리그 구단 */
const INDIE_OLD: Record<string, string> = { '한강 챌린저스': '파주 호크스', '중원 프런티어': '연천 피닉스', '남해 웨이브': '가평 블루웨이브', '백두 파이오니어': '성남 팔콘스' };
const INDIE_RE = new RegExp(Object.keys(INDIE_OLD).join('|'), 'g');
/** 선수, 드래프트, 뉴스, 성장 기록에 남은 예전 독립리그 구단명을 새 이름으로 바꾼다. 다른 값은 건드리지 않는다 */
function renameIndie(v: unknown) {
  if (typeof v !== 'object' || v === null) return;
  const o = v as Record<string, unknown>;
  for (const k in o) { const x = o[k]; if (typeof x === 'string') { if (x.includes(' ')) o[k] = x.replace(INDIE_RE, (n) => INDIE_OLD[n]); } else renameIndie(x); }
}

/**
 * 저장 버전별 변환 단계. 키는 "변환 전 버전".
 * 예) SAVE_VERSION을 12로 올릴 때: 11: (s) => { s.newField ??= 기본값; }
 */
const STEPS: Record<number, (s: Record<string, unknown>) => void> = {
  // 2 → 3: 가상 학교 이름을 실제 학교 이름으로. 선수와 지난 뉴스에 같은 규칙을 적용한다
  2: (s) => {
    if (isObj(s.players)) for (const p of Object.values(s.players)) if (isObj(p) && isObj(p.school) && typeof p.school.name === 'string') p.school.name = SCHOOLS[p.school.name] ?? p.school.name;
    if (Array.isArray(s.news)) for (const n of s.news) if (isObj(n)) for (const k of ['title', 'body']) if (typeof n[k] === 'string') n[k] = n[k].replace(SCHOOL_RE, (x) => SCHOOLS[x]);
  },
  // 3 → 4: 직원 고용이 사무실 등급별 전담팀으로 바뀌었다. 자금, 선수, 계약, 기록은 건드리지 않는다
  3: (s) => {
    const a = s.agency;
    if (isObj(a)) {
      const had = Array.isArray(a.staff) && a.staff.length;
      delete a.staff; delete a.candidates; delete a.goalAsk;
      if (had && Array.isArray(s.news) && isNum(s.seq)) s.news.unshift({ id: `n${++(s.seq as number)}`, date: s.date, category: '에이전시', title: '직원들이 사무실 전담팀으로 합류', body: '직원을 한 명씩 고용하는 대신 사무실 등급에 맞는 전담팀이 영입, 협상, 스카우팅, 선수 관리를 돕는다. 인건비는 월 정산에 포함된다.', mine: true, read: false });
    }
    if (Array.isArray(s.inbox)) s.inbox = s.inbox.filter((i) => !(isObj(i) && i.type === 'issue'));
  },
  // 5 → 6: 광고 계약 목록. 관계 수치와 경쟁사 정보는 검사를 마친 뒤 현재 상황에서 계산한다
  5: (s) => { s.ads ??= []; },
  // 6 → 7: 발굴 보고서 목록. 시장 가치는 검사를 마친 뒤 남아 있는 기록에서 계산한다
  6: (s) => { s.finds ??= []; },
  // 7 → 8: 시상식과 연간 보고서. 올해 집계는 검사를 마친 뒤 장부와 계약에서 되살린다
  7: (s) => { s.honors ??= []; s.reports ??= []; },
  // 8 → 9: 에이전트 능력을 없애고 에이전시 성장 단계가 대신한다. 단계, 자금, 계약, 기록은 그대로다
  8: (s) => { if (isObj(s.agent)) delete s.agent.skills; },
  // 9 → 10: 에이전시 로고 전면 교체. 경쟁사 로고는 검사를 마친 뒤 fillRivals가 이름에 맞춰 다시 정한다
  9: (s) => {
    if (isObj(s.agency) && typeof s.agency.logo === 'string') s.agency.logo = newLogo(s.agency.logo);
    if (Array.isArray(s.rivals)) for (const r of s.rivals) if (isObj(r)) delete r.logo;
  },
  // 10 → 11: 고교야구 대회 기록. 드래프트 기록은 다음 드래프트부터 남는다
  10: (s) => { s.cups ??= []; },
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** 외부에서 들어온 데이터를 검사하고 최신 버전으로 올린다. 문제가 있으면 예외를 던진다. */
export function upgrade(input: unknown): GameState {
  if (!isObj(input)) throw new Error('저장 파일 형식이 아닙니다.');
  const s = structuredClone(input) as Record<string, unknown>;
  if (!isNum(s.version)) throw new Error('BASEBALL AGENT 저장 파일이 아닙니다.');
  if (s.version > SAVE_VERSION) throw new Error('더 새로운 버전에서 만든 저장 파일입니다. 게임을 새로고침해 업데이트하세요.');
  while ((s.version as number) < SAVE_VERSION) {
    STEPS[s.version as number]?.(s);
    s.version = (s.version as number) + 1;
  }
  const arrays = ['rivals', 'schedule', 'negotiations', 'inbox', 'news', 'ledger', 'missions', 'history', 'ads', 'finds', 'cups', 'honors', 'reports'];
  const bad = (what: string) => new Error(`저장 파일이 손상됐습니다. (${what})`);
  for (const k of arrays) if (!Array.isArray(s[k])) throw bad(k);
  for (const k of ['players', 'teams', 'agency', 'agent', 'done']) if (!isObj(s[k])) throw bad(k);
  if (typeof s.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s.date) || Number.isNaN(Date.parse(s.date))) throw bad('날짜');
  const g = s as unknown as GameState;
  if (![g.year, g.rng, g.seq, g.agency.cash, g.agency.reputation, g.agency.ap].every(isNum)) throw bad('숫자 데이터');
  if (Object.keys(g.teams).length !== 10) throw bad('구단');
  for (const [id, p] of Object.entries(g.players)) {
    if (!isObj(p) || p.id !== id || typeof p.name !== 'string' || !isNum(p.ovr) || !isObj(p.ratings) || !Array.isArray(p.career)) throw bad(`선수 ${id}`);
  }
  if (g.ledger.some((l) => !isNum(l.amount)) || new Set(g.ledger.map((l) => l.key)).size !== g.ledger.length) throw bad('장부');
  // 얼굴 이미지가 생기기 전에 만든 저장에도 얼굴을 배정한다
  assignFaces(g);
  // 4 → 5: 등급, 업적, 해외 에이전시. 검사를 마친 기록에서 되살린다
  ensureLegacy(g);
  dropLetters(g);
  renameAgencies(g);
  // 로스터 패치로 직접 정한 이름은 건드리지 않는다
  if (!g.labels?.indie) for (const x of [g.players, g.news, g.inbox, g.draft, g.finds, g.reports, g.history, g.legacy]) renameIndie(x);
  fillRivals(g);
  ensureRelations(g);
  // 8 → 9: 해외 현지 선수와 적응도. 기존 선수, 계약, 장부는 바꾸지 않는다
  // v1.20은 바꾸지 않은 해외 구단과 리그 이름까지 저장했다
  for (const [k, l] of [['abroad', g.labels?.abroad], ['leagues', g.labels?.leagues]] as const) if (l) for (const [id, x] of Object.entries(l)) if (OLD_NAMES.has(typeof x === 'string' ? x : x.name)) delete g.labels![k]![id];
  dropClosed(g);
  ensureNatives(g);
  if (g.world) spreadStars(g.world, g.id);
  for (const p of Object.values(g.players)) { const L = leagueOf(p.overseas); if (p.status === '해외' && L && !p.adapt) startAdapt(p, L.id); }
  ensureMarket(g);
  ensureBase(g);
  ensureTally(g);
  ensureTrips(g);
  ensureFa(g);
  ensureScouts(g);
  ensureDuty(g);
  // v1.63: 지난 시즌의 남은 등록일을 모으고, 열려 있는 협상에 주전 보장을 붙인다
  ensureReg(g);
  STARTERS(g);
  // v1.64: 지난 우승을 선수 기록에 옮긴다
  ensureRings(g);
  const before160 = !g.rank;
  ensureRank(g);
  // v1.59는 대만 선수의 시장 가치를 국내 시세로 적었다. 그 뒤의 세이브는 고칠 것이 없으니 한 번만 한다
  if (before160) for (const p of Object.values(g.players)) if (p.status === '해외' && p.nationality === '대만' && leagueOf(p.overseas)?.id === 'TWL' && p.mv?.length && p.mv.at(-1)!.v > estimate(g, p) * 1.8) refreshValue(g, p);
  return g;
}
