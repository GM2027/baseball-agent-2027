import type { LeagueId } from './data/overseas';
import type { FarmId } from './data/farm';
import type { EventImg } from './data/visuals';
/**
 * 게임 전체 데이터 모델.
 * 금액 단위는 모두 "만원" 정수, 날짜는 'YYYY-MM-DD' 문자열이다.
 * 구조를 바꿀 때는 SAVE_VERSION을 올리고 save/migrate.ts에 변환 단계를 추가한다.
 */
export const SAVE_VERSION = 11;

export type AgentOrigin = 'player' | 'scout' | 'front' | 'marketing' | 'rookie';
export type Philosophy = 'care' | 'deal' | 'youth' | 'star' | 'lean';
export type FirstGoal = 'prospect' | 'free' | 'pro';
export interface AgentProfile {
  name: string;
  age: number;
  origin?: AgentOrigin;
  region?: string;
  /** 분야별로 쌓은 경험 (v1.38) */
  exp?: Partial<Record<SkillArea, number>>;
}

export type Difficulty = 'easy' | 'normal' | 'hard';
export type Position = 'SP' | 'RP' | 'C' | '1B' | '2B' | '3B' | 'SS' | 'LF' | 'CF' | 'RF';
export type PlayerStatus = '프로' | '아마추어' | '무소속' | '해외' | '은퇴';
export type Squad = '1군' | '2군';
export type Personality = '성실' | '야심' | '의리' | '다혈질' | '신중' | '낙천';
export type GrowthType = '조숙' | '꾸준' | '대기만성';
export type CareerGoal = '1군 정착' | '주전 확보' | '개인 타이틀' | '우승' | 'FA 대박' | '신인왕' | '베스트9' | '국가대표 발탁' | '해외 진출' | '명예로운 은퇴';
/** 에이전트를 고를 때 가장 중요하게 보는 것 */
export type AgentPriority = '낮은 수수료' | '에이전시 명성' | '세심한 관리' | '짧은 계약' | '장기 동행';

export interface BatRatings { contact: number; power: number; eye: number; speed: number; defense: number }
export interface PitRatings { velocity: number; control: number; breaking: number; stamina: number; mental: number }
export type Ratings = BatRatings | PitRatings;

export interface BatLine {
  g: number; pa: number; ab: number; h: number; d: number; t: number; hr: number;
  rbi: number; r: number; bb: number; so: number; sb: number; cs: number;
  /** 몸에 맞는 공 (v1.46부터) */
  hbp?: number;
}
export interface PitLine {
  g: number; gs: number; outs: number; w: number; l: number; sv: number; hld: number;
  h: number; hr: number; r: number; er: number; bb: number; so: number; bf: number;
  hbp?: number;
}

export interface SeasonRecord {
  year: number;
  teamId: string | null;
  regDays: number;
  bat?: BatLine;
  pit?: PitLine;
  minorBat?: BatLine;
  minorPit?: PitLine;
  /** 해외 구단에서 뛴 시즌 */
  overseas?: string;
  /** 시즌을 군 복무로 보낸 해. SM이면 2군 성적은 상무에서 낸 것이다 */
  mil?: 'SM' | 'army';
  /** 해외 하부리그에서 시즌을 마친 단계. 그 성적은 minorBat, minorPit에 있다 */
  farm?: FarmId;
  osBat?: BatLine;
  osPit?: PitLine;
  salary: number;
  awards: string[];
  /** 시즌이 끝났을 때의 OVR (v1.8부터) */
  ovr?: number;
}

/** 세부 계약 옵션 */
export type OptKey = 'play' | 'perf' | 'bonus' | '연장' | '선수' | '구단' | '상호' | 'out' | 'role' | 'start' | 'honor' | 'ring' | 'post';
/** 신인은 드래프트로 지명된 선수의 첫 계약, 육성은 지명받지 못한 선수의 육성선수 계약, 입단은 그 밖의 정식 계약 */
export type ContractType = '연봉' | 'FA' | '신인' | '육성' | '다년' | '입단' | '외국인' | '해외';
export interface Contract {
  type: ContractType;
  teamId: string;
  /** 연봉 */
  salary: number;
  startYear: number;
  endYear: number;
  /** 계약금 총액 */
  bonus: number;
  /** 시즌별 인센티브 (출전 조건 달성 시) */
  incentive: number;
  signedOn: string;
  /** 아시아쿼터 계약 */
  aq?: true;
  /** 시즌별 성적 인센티브 */
  perf?: number;
  /** 계약 뒤에 붙는 1년 옵션 */
  opt?: '연장' | '선수' | '구단' | '상호';
  /** 이 시즌이 끝나면 옵트아웃할 수 있다 */
  out?: number;
  /** 첫 시즌 초반의 기용 약속 */
  role?: true;
  /** 주전 보장이 이어지는 마지막 시즌 */
  start?: number;
  /** 수상 인센티브, 리그 우승 인센티브(연), 구단이 포스팅을 막지 않기로 한 조항 */
  honor?: number; ring?: number; post?: true;
  /** 지금까지 달성해 받은 인센티브 합계 */
  earned?: number;
  /** 육성선수 계약. 정식 전환 전에는 1군에 등록할 수 없다 */
  trainee?: true;
  /** 해외 하부리그 계약: 처음 배정된 단계, 하부리그 연봉, 1군에 있는 동안의 연봉, JDL 육성선수, 스프링캠프 초청 */
  farm?: FarmId; low?: number; up?: number; prep?: true; invite?: true;
}

export interface AgentContract {
  since: string;
  end: string;
  /** 연봉·인센티브 수수료율(%) */
  fee: number;
  /** 계약금 수수료율. 없으면 fee와 같다 */
  bonusFee?: number;
  /** 광고 수수료율. 없으면 15 */
  adFee?: number;
  /** 해지 위약금 조건. 없으면 mutual */
  exit?: 'free' | 'mutual' | 'lock';
  /** 선수에게 한 약속과 기한. 기한이 빈 것은 다음 구단 계약 때 판단한다 */
  vows?: { k: VowKey; by: string }[];
}
export type VowKey = 'meet' | 'ad' | 'raise' | 'debut';
/** 영입·재계약을 제안할 때 고르는 조항 */
export interface AgentExtra { bonusFee?: number; adFee?: number; exit?: AgentContract['exit']; vows?: VowKey[] }

export interface Injury { name: string; until: string }
/** care: 재활 방식. rest는 후유증이 줄고 rush는 다시 다칠 수 있다 */
export interface InjuryRecord { name: string; from: string; days: number; care?: 'rest' | 'rush' }

/** 소속 선수의 관계 수치와 요청 기록. 신뢰도는 Player.trust에 있다 */
export interface Relation {
  /** 계약 만족도와 구단 만족도 0~100 */
  deal: number; club: number;
  /** 출전 기회 만족도와 커리어 만족도. 없으면 50 */
  play?: number; career?: number;
  /** 요청 종류별 마지막 날짜 */
  asked: Record<string, string>;
  /** 우리가 한 약속. by까지 지키지 않으면 신뢰를 잃는다 */
  promise?: { kind: 'raise' | 'abroad'; by: string; base: number };
  /** 계약이 끝나면 떠나고 싶은 구단 */
  exit?: string;
  /** 쌓인 불만, 이적을 원하기 시작한 날, 불만을 세고 있는 구단 (v1.55) */
  woe?: number; want?: string; at?: string;
  /** 마음에 둔 다른 에이전시. 우리와의 계약이 끝나야 옮긴다 */
  suitor?: { agencyId: string; fee: number };
  /** 계약 기간 중에 접근한 다른 에이전시. by에 결정하고, held는 우리가 붙잡아 낮춘 가능성 (v1.38) */
  raid?: { agencyId: string; fee: number; by: string; held?: number };
  /** 마지막으로 확인한 요구 조건과 결혼 여부. 달라지면 소식으로 알린다 */
  needs?: string; wed?: boolean;
  /** 은퇴하기로 한 해, 더 뛰기로 한 해 */
  farewell?: number; keepOn?: number;
}
export type StoryKind = 'pro' | 'debut' | 'win' | 'hr' | 'regular' | 'fa' | 'abroad' | 'release' | 'resign' | 'type' | 'client' | 'after';
export type RequestKind = 'play' | 'salary' | 'club' | 'renew' | 'transfer' | 'trade' | 'abroad' | 'rehab' | 'national' | 'ad' | 'doubt' | 'retire' | 'poach' | 'crisis' | 'first' | 'breakout' | 'award' | 'family' | 'fans' | 'slump' | 'move' | 'raid' | 'cup' | 'duty';

/** 선수의 요구 조건. 저장하지 않고 needs.ts에서 계산한다 */
export type NeedKey = 'pay' | 'fee' | 'long' | 'play' | 'pos' | 'metro' | 'local' | 'win' | 'abroad' | 'pro' | 'care' | 'ad' | 'family' | 'stay';
export interface Need { k: NeedKey; must: boolean }

/** 한 해 실적을 세는 출발점: 시작할 때의 누적 실적, 떠난 선수 수, 자유 계약의 총액과 시세 */
export interface YearBase { f: Feats; lost: number; t: number; fair: number }
export type GalaKey = 'agent' | 'rookie' | 'scout' | 'nego' | 'agency' | 'world' | 'abroad' | 'care';
/** parts는 gala.ts의 CRITERIA 순서로 0~100점 */
export interface GalaRow { id: string; name: string; area: string; parts: number[]; score: number }
export interface Honor { year: number; win: { k: GalaKey; id: string; name: string; agent: string; score: number }[]; top: GalaRow[]; world: GalaRow[]; me: GalaRow & { rank: number; of: number } }

export interface Named { id: string; name: string; t?: string }
export interface DealNote { id: string; name: string; k: string; team: string; y: number; v: number }
/** 올해 일어난 일의 집계. 새해에 연간 보고서로 굳힌다 */
export interface Tally { year: number; partial?: true; cash: number; rep: number; grade: number; joined: Named[]; left: Named[]; renewed: number; failed: number; deals: DealNote[]; awards: Named[]; nat: Named[]; drafted: Named[]; retired: Named[]; released: Named[]; /** 끝낸 업무: 해결, 부분 해결, 실패 (v1.38) */ works?: [number, number, number] }
/** 연간 결산 보고서. [a, b]는 [시작, 끝] 또는 [건수, 금액], plan은 추정이다 */
export interface AnnualReport {
  year: number; partial?: true; grade: [number, number]; rep: [number, number]; cash: [number, number]; revenue: number; expense: number; by: Record<string, number>; fees: number;
  joined: Named[]; left: Named[]; renewed: number; failed: number; kinds: Record<string, [number, number]>; ads: [number, number]; top?: DealNote;
  n: number; debut: Named[]; drafted: Named[]; nat: Named[]; awards: Named[]; abroad: Named[]; ovr: [number, number]; retired: Named[]; released: Named[]; grown?: Named; best?: Named; works?: [number, number, number];
  plan: { agents: Named[]; clubs: Named[]; fa: Named[]; watch: Named[]; sure: number; maybe: number; cost: number; goals: string[] };
}

export type AdCond = 'club' | 'first' | 'award';
/** 승인한 광고 계약. earned는 선수가, fee는 우리 회사가 지금까지 받은 금액 */
export interface AdContract {
  id: string; playerId: string; name: string; kind: string; start: string; end: string;
  total: number; feePct: number; pays: number; paid: number; next: string;
  cond: AdCond; status: '진행' | '종료' | '해지'; earned: number; fee: number; bonus?: boolean;
  /** 첫 지급에 더하는 계약금(total에 포함), 촬영 날짜, 독점 계약, 중도 해지 때 남은 금액의 10%를 선수가 부담 */
  up?: number; shoots?: string[]; only?: true; quit?: 'back';
}
export type BrandKind = '사인 유니폼' | '응원 굿즈' | '의류 협업' | '시그니처 장비';
export type FanKind = '언론 인터뷰' | '영상 콘텐츠' | '팬 사인회' | '팬 미팅' | '사회공헌 활동' | '자선 행사';
export type AidKind = 'talk' | 'home' | 'visit';
/** 제휴한 현지 에이전시. cut은 그 리그 선수의 연봉 수수료에서 나누는 비율(%), lift는 구단 관심도에 더하는 값 */
export interface Partner { id: string; league: 'AMB' | 'JPL'; since: string; end: string; cut: number; lift: number }
export interface Showcase { y: number; d: string; clubs: string[]; rows: { pid: string; name: string; v: number; t: string; up: number; down: number; ask: string[] }[] }
/** 창립 기념일에 남긴 기록 */
export interface Anniv { y: number; d: string; people: number; pros: number; abroad: number; total: number; awards: number; rank: number; grade: number; best?: { id: string; name: string } }

/** 시장 가치 평가 한 번. k: 0 시즌 초, 1 중반, 2 종료. v: 예상 FA 총액(만원) */
export interface MarketPoint { y: number; k: 0 | 1 | 2; v: number }
/** 리그 평균 성적 */
export interface LgAvg { ops: number; era: number; whip: number; k9: number }
/** base는 기준이 되는 리그 수준, shift는 그 뒤로 달라진 만큼. 선수층 전체가 좋아져도 몸값이 함께 부풀지 않게 한다. money는 구단들의 남은 예산이 수요에 주는 영향 */
export interface PayBook { base: number; shift: number; lg: Record<number, LgAvg>; money: number }
/** 마지막 평가일과 정기 평가 사이의 변동 기록. e는 이번 평가 뒤로 사건이 움직인 폭의 합 */
export interface WorthLog { on: string; e?: number; log?: { d: string; t: string; r: number }[] }
/** 고교, 대학, 독립리그에서 보낸 시즌. q는 성적의 수준(0이 보통) */
export interface YouthRecord { y: number; at: string; ovr: number; t: string; q?: number }
export type FindKind = '무명 고교' | '대학야구' | '독립리그' | '드래프트 미지명' | '프로 방출' | '장기 미계약' | '2군 저평가' | '현지 선수';
/** 발굴 보고서. ovr은 발견했을 때의 값이고, 나머지 내용은 선수의 현재 기록에서 읽는다 */
export interface Find { pid: string; d: string; kind: FindKind; ovr: number; by: '의뢰' | '제보' | '대회' }

/** 고교야구 대회 경기. r은 0(16강)~3(결승), pid와 t는 승리 팀에서 가장 잘한 선수와 그날 기록 */
export interface CupGame { r: number; a: string; b: string; as: number; bs: number; pid?: string; name?: string; t?: string }
/** next, alive, lines는 대회가 열리는 동안만 쓴다. best의 첫 선수가 MVP */
export interface Cup { id: string; name: string; y: number; next?: string; alive: string[]; games: CupGame[]; lines?: Record<string, { bat?: BatLine; pit?: PitLine }>; win?: string; lose?: string; best: { pid: string; name: string; school: string; pos: string; t: string }[] }
/** 국제대회 종류. 없으면 월드 다이아몬드컵이다. 규정은 data/cupdef */
export type CupKey = 'nx' | 'og' | 'ag' | 'wc' | 'pm' | 'u23' | 'u18';
/** 국제대회 경기. r은 data/cupdef의 STAGE. a가 홈이다. pid와 t는 대한민국 경기에서 가장 잘한 선수와 그날 기록 */
export interface IntlGame { r: number; a: string; b: string; as: number; bs: number; pid?: string; name?: string; t?: string }
/** 국제대회 한 해. next와 lines는 대회가 열리는 동안만 쓰고, team은 대한민국 선수를 활약 순서로 적는다 */
export interface Intl { k?: CupKey; /** 예비 명단, 대표 명단, 소집 여부, 병역 특례를 받은 선수 */ pre?: string[]; squad?: string[]; in?: true; free?: string[]; y: number; groups: string[][]; day: number; next?: string; games: IntlGame[]; lines?: Record<string, { bat?: BatLine; pit?: PitLine }>; team: { pid: string; name: string; pos: string; t: string }[]; win?: string; lose?: string; mvp?: string }
/** 드래프트 지명 하나. ex는 예상 라운드 범위(9는 미지명 가능) */
export interface DraftPick { r: number; n: number; t: string; id: string; name: string; pos: string; from: string; ovr: number; ex: [number, number]; by?: string; /** 얼리 드래프트 */ early?: true; /** 이 지명으로 오른 우리 회사 명성 */ up?: number }
/** 최근 드래프트. out은 지명받지 못한 소속 선수, left는 지명받지 못한 모든 선수, at은 발표를 본 곳, rep은 오른 명성 */
export interface DraftLog { year: number; picks: DraftPick[]; out: { id: string; name: string; /** 얼리 드래프트로 나왔다가 학교에 남음 */ back?: true }[]; left?: { id: string; name: string; pos: string; from: string; ovr: number; by?: string }[]; rep?: number; at?: number; seen?: true }

/** 프로필 이미지 선택과 선수별 위치 보정 */
export interface Look { kit: 'home' | 'away'; x: number; y: number; s: number }

/** 해외 진출 유형: 포스팅, FA, 프로 입단 전 직행, 드래프트 미지명 후, 방출 후 (v1.42) */
export type TripKind = 'posting' | 'fa' | 'direct' | 'undrafted' | 'released';
export type FaGrade = 'A' | 'B' | 'C';
/**
 * 해외 진출 이력. d 떠난 날, from 국내 원소속 구단, grade와 pay는 FA 등급과 직전 연봉, end 해외 계약이 실제로 끝난 날, req 임의해지 복귀 신청일,
 * free 보류권이나 드래프트 의무가 풀림, back 국내 구단과 계약한 날, go 선수와 정한 방향, est 예전 기록으로 짐작한 유형, waive 보류권 포기를 마지막으로 요청한 날
 */
/** FA 시장 (v1.44). st는 명단에 적힌 단계이고, 화면에는 faState로 실제 상태를 보여 준다 */
export interface FaEntry {
  pid: string; name: string; pos: Position; from: string | null; grade?: FaGrade; /** 직전 연봉 */ pay: number; /** 예상 총액과 기간 */ est: number; years: number;
  /** FA 재자격, 해외에서 돌아온 FA */
  again?: true; trip?: true; tag?: '최대어' | '가성비'; st: '공시' | '신청' | '포기' | '협상' | '계약' | '미계약' | '해외' | '은퇴';
  /** 관심 구단과 물러난 구단 */
  eye?: string[]; no?: string[]; by?: string; deal?: { t: string; y: number; bonus: number; salary: number; inc: number; total: number; d: string };
  /** 한 번만 내는 소식, 단기 계약 전략, 마지막으로 전략을 바꾼 날 */
  hot?: true; huge?: true; short?: true; cool?: string; log: { d: string; t: string }[];
}
/** 구단 스카우트의 조사 (v1.45). n은 조사 기간(일), e는 예상 POT, o는 그때의 OVR, see는 우리에게 보여 준 보고서 */
export interface ClubFile { d: string; n: number; k: '신인' | '국내' | '해외'; e?: number; o?: number; end?: string; see?: true }
/** 구단 스카우트 조직. f는 선수 ID별 조사 */
export interface ScoutOrg { skill: number; men: number; f: Record<string, ClubFile> }
/** n은 승인된 선수 수, told는 개장 여부 */
/** slot은 대회마다 지금 반영돼 있는 점수, log는 국가 랭킹 발표(p는 data/ranking의 나라 순서), lg는 해마다 잰 리그 경쟁력 */
export interface WorldRank { slot: Record<string, Record<string, number>>; log: { d: string; t: string; p: number[] }[]; lg: { y: number; v: Record<string, [number, number, number, number, number]> }[] }
export interface FaMarket { y: number; n?: number; told?: true; list: FaEntry[] }
export interface FaDeal { pid: string; name: string; pos: Position; from: string | null; t: string; d: string; years: number; bonus: number; salary: number; total: number; grade?: FaGrade; by?: string }
export interface OsTrip { k: TripKind; d: string; from?: string; grade?: FaGrade; pay?: number; end?: string; req?: string; free?: true; back?: string; go?: 'home' | 'stay'; est?: true; waive?: string }
/** 국내 복귀 업무. st는 해외에 있는 동안의 단계이고, 돌아온 뒤의 단계는 homecoming.ts가 계산한다 */
export interface HomeCase {
  id: string; pid: string; d: string; due: string; st: '신규 의뢰' | '자격 검토' | '구단 조사' | '결정 대기' | '계약 만료 대기'; x: string; own?: true; clubs?: { id: string; want: string; role: string }[];
  /** 원소속 구단의 제안을 받았는지, 결렬된 날, 영입 경쟁 소식을 냈는지, 마지막으로 알린 단계 */
  offer?: true; fail?: string; race?: true; seen?: string; log: { d: string; t: string }[]; end?: string; res?: '복귀 완료' | '해외 잔류' | '종료'; out?: string;
}

export interface Player {
  /** 마무리를 맡은 구단. 팀을 옮기면 효력이 없다 (v1.55) */
  closer?: string;
  id: string;
  name: string;
  birthYear: number;
  nationality: string;
  status: PlayerStatus;
  teamId: string | null;
  squad: Squad;
  pos: Position;
  hand: string;
  ratings: Ratings;
  ovr: number;
  /** 지난해 말의 OVR (v1.8부터) */
  lastOvr?: number;
  /** 내부 성장에만 쓰는 비공개 값 */
  pot: number;
  personality: Personality;
  growth: GrowthType;
  /** 개인별 성장 속도 */
  dev: number;
  /** 올해 성장을 시작할 때의 OVR과 올해 바뀔 수 있는 폭. 폭이 없으면 이전 버전에서 시작한 해다 */
  yr?: { y: number; v: number; lo?: number; hi?: number };
  goal: CareerGoal;
  goalDone: boolean;
  priority: AgentPriority;
  favTeams: string[];
  /** 인지도 0~100 */
  fame: number;
  /** 아마추어 학교 정보 */
  school?: { name: string; level: '고교' | '대학'; grade: number };
  draft?: { year: number; round: number; pick: number; teamId: string; /** 지명 당시의 에이전시 */ by?: string };
  college: boolean;

  contract: Contract | null;
  nextContract: Contract | null;
  /** 1군 등록 시즌 누계와 FA 산정 시즌 */
  service: number;
  faService: number;
  hadFa: boolean;
  regDays: number;
  /** 아직 한 시즌이 되지 않은 1군 등록일. 기준을 못 채운 시즌과 국가대표 보상일을 모은다 (v1.63) */
  faDays?: number;
  /** 1군에서 함께한 리그 우승 (v1.64) */
  rings?: { y: number; t: string }[];

  agencyId: string | null;
  agent: AgentContract | null;
  /** 현 에이전트에 대한 신뢰도 0~100 */
  trust: number;
  /** 영입·갱신 제안을 다시 할 수 있는 날짜 */
  recruitCooldown?: string;
  /** 우리 제안을 거절한 횟수와 마지막 날짜. 되풀이할수록 오래 기다려야 한다 */
  refused?: { n: number; d: string };
  /** 영입 전에 쌓은 관계 0~100과 마지막으로 만난 날 */
  tie?: number; tieAt?: string;
  /** 지금 에이전시에 합류한 날 */
  joined?: string;
  /** 영입 경쟁 중인 에이전시의 제안 */
  rivalBid?: { agencyId: string; fee: number; date: string; others?: { agencyId: string; fee: number }[] };
  /** 선수가 직접 제시한 조건. 그대로 다시 제안하면 성사된다. */
  promised?: { fee: number; years: number; date: string };
  /** FA 시장에 나온 상태. 이 경우 formerTeam은 원소속구단 */
  faMarket?: boolean;
  formerTeam?: string;
  /** FA 보상 권리: 신청한 해, 등급, 직전 연봉, 원소속 구단. 계약하거나 3년이 지나면 없어진다 (v1.44) */
  fa?: { y: number; grade: FaGrade; pay: number; from: string };
  /** 지금까지 맺은 FA 계약 수와 첫 FA 때의 등급, 보상 선수로 옮긴 날 */
  faN?: number; faG?: FaGrade; compAt?: string;
  releasedYear?: number;
  /** 해외 소속 구단과 떠나기 전 국내 구단 (status가 '해외'일 때만) */
  overseas?: string;
  homeTeam?: string;
  /** 해외 진출 유형과 국내 복귀 자격 (v1.42). turned는 지명 구단과의 계약을 거부한 해 */
  trip?: OsTrip; turned?: number;
  /** 해외 하부리그 신분: 지금 단계(1군이면 없음), 40인 명단, 마이너 옵션을 쓴 시즌, 이동 기록 */
  minor?: { at?: FarmId; man?: true; opt?: number[]; log?: { d: string; t: string }[] };
  /** 해외 리그 적응도 0~100 */
  adapt?: { v: number; at: string };
  /** 소속 선수에 대한 해외 구단의 관심 단계(구단별)와 관찰 기록 */
  watch?: { st: Record<string, number>; log: { d: string; t: string }[]; told?: string };
  osBat?: BatLine;
  osPit?: PitLine;
  /** 지명받지 못하고 육성선수로 입단한 기록. 정식 선수가 된 뒤에도 남는다 */
  entry?: { year: number; teamId: string; /** 입단할 때의 에이전시. 없으면 우리 선수였다 */ by?: string };
  /** 쇼케이스 평가가 관심도에 주는 영향과 지켜본 구단 */
  show?: { y: number; v: number; at: string[] };
  /** 포스팅 공시를 낸 해와 리그 (v1.65) */
  posted?: { y: number; to: 'AMB' | 'JPL' };
  /** 해외 현지 지원을 마지막으로 한 날 */
  aid?: Partial<Record<AidKind, string>>;
  /** 판매 중인 개인 브랜드. earned는 선수, fee는 우리 회사가 받은 금액 */
  brand?: { k: BrandKind; from: string; end: string; next: string; earned: number; fee: number };
  /** 마지막 언론·팬 활동 */
  fanAt?: string;

  bat?: BatLine;
  pit?: PitLine;
  minorBat?: BatLine;
  minorPit?: PitLine;
  psBat?: BatLine;
  psPit?: PitLine;
  career: SeasonRecord[];
  /** 시즌 기록에 남지 않는 이전 소속: 학교, 독립리그, 시즌 중에 떠난 구단 */
  past?: { id?: string; name?: string; from: number; to: number }[];
  awards: string[];
  seasonAwards: string[];
  recent?: string[];

  injury: Injury | null;
  injuries: InjuryRecord[];
  /** 마지막 등판일과 그때 어깨에 쌓인 피로(공 개수) */
  arm?: { d: string; v: number; n?: number };
  lastPitch?: string;
  /** 경기력 기복 -5~5 */
  form: number;
  /** 구단 면담 등으로 얻은 기용 가산점의 만료일 */
  favorUntil?: string;
  lastMeeting?: string;
  /** 구단이 연봉 예산을 조금 늘려 두기로 한 약속. y는 유효한 해 */
  pledge?: { t: string; y: number };
  /** 정식 전환과 방출을 마지막으로 요청한 날 */
  convertAt?: string;
  releaseAt?: string;
  /** 스카우팅 정확도 0~100 */
  scout: number;
  /** POT 조사 결과(v1.48). n은 마친 단계, lo~hi는 그때 알아낸 범위 */
  probe?: { n: 1 | 2 | 3; lo: number; hi: number; y: number; d: string };
  favKnown: boolean;
  photo?: string;
  /** 에디터로 정한 등번호 */
  no?: number;
  /** 병역. until까지는 경기에 나서지 않고 연봉도 받지 않는다. sm은 상무, medal은 특례를 받은 대회, wait는 해외 활동이나 FA로 미룬 상태 */
  duty?: { from?: string; until?: string; done?: true; medal?: string; sm?: true; wait?: true };
  /** 입대 신청: 상무 지원, 상무 합격, 현역 */
  mil?: 'SM' | 'in' | 'army';
  /** 시즌 중 국가대표로 소집된 마지막 날. 이날까지 구단 경기에 나오지 않는다 */
  called?: string;
  /** 로스터 ZIP이나 에디터로 직접 넣은 선수 */
  custom?: true;
  /** 로스터 ZIP이 바꾸기 전의 이름과 사진. 패치를 새로 적용할 때 되돌린다 */
  was?: { name: string; nationality: string; hand: string; photo?: string };
  /** 고유 얼굴 이미지 (public/face). 없으면 기본 실루엣 */
  faceId?: string;
  look?: Look;
  shortlist?: boolean;
  /** 소속 선수만 가진다 */
  rel?: Relation;
  /** 커리어의 중요한 순간과 현재 성장 스토리 유형 */
  story?: { d: string; k: StoryKind; t: string }[];
  arc?: string;
  /** 정기 평가한 시장 가치. 지난 해는 시즌 종료 평가만 남긴다 */
  mv?: MarketPoint[];
  /** 시장 가치 평가일과 변동 사유 (v1.43) */
  val?: WorthLog;
  youth?: YouthRecord[];
  /** 국제대회 출전 기록 */
  intl?: { y: number; r: string; t: string; mvp?: true; k?: CupKey; /** 보상으로 받은 FA 등록일 */ d?: number; /** 대표팀 활약 3위 안 */ top?: true; /** 합산용 기록. 타자 [1, 타수, 안타, 2루타, 3루타, 홈런, 타점, 볼넷], 투수 [2, 아웃, 자책, 탈삼진, 승, 세이브] */ n?: number[] }[];
  /** 고교야구 대회별 성적 */
  cups?: { y: number; n: string; r: string; t: string; mvp?: true }[];
  /** 드래프트 전에 구단에 추천한 기록. to는 구단별 반응(3 적극, 2 검토, 1 낮음) */
  /** 얼리 드래프트를 신청한 해 */
  early?: number;
  reco?: { y: number; to: Record<string, 1 | 2 | 3> };
  /** 독립리그에서 뛰며 다시 나갈 드래프트의 해 */
  retry?: number;
  /** 새 팀을 찾는 소속 선수의 구직 기록: 구단·리그별 제안 날짜, 기다리는 테스트, 테스트를 본 날짜 */
  job?: { pitch: Record<string, string>; test?: { t: string; d: string }; tested?: Record<string, string> };
  /** 무소속일 때 경기에 나서는 독립리그 팀 */
  indie?: string;
  /** 은퇴한 해와, 은퇴 후의 영예가 우리 회사의 기록이 되는지 */
  retired?: number;
  /** 은퇴한 뒤 고른 길. t는 지도자로 간 구단 */
  after?: { k: '지도자' | '해설위원' | '스카우트' | '에이전트' | '야구 아카데미' | '야구계 은퇴'; y: number; t?: string };
  alumni?: boolean;
}

export interface FutName { pid: string; name: string; team: string; pos: string; t?: string }
/** 퓨처스리그 한 시즌의 기록: 북부와 남부 우승, 개인 타이틀 */
export interface FutYear { y: number; win?: { id: string; w: number; l: number; t: number }[]; best?: (FutName & { k: string })[] }
/** 퓨처스리그 올해 성적 */
export interface FutRecord { w: number; l: number; t: number; rs: number; ra: number; streak: number }
/** 구단 협상 창구. rel은 해외 구단의 관계도(국내는 TeamState.rel), m은 이번 달에 내려간 폭 */
export interface ClubDesk { rel?: number; bond: number; ok: number; fail: number; cases: number; log: { d: string; t: string; v: number }[]; m?: { k: string; v: number }; /** 마지막 면담 요청일과 실제로 만난 날 */ asked?: string; last?: string }
export type WorkState = '신규 의뢰' | '검토 중' | '협의 중' | '답변 대기' | '직원 검토' | '결정 대기' | '해결 완료' | '부분 해결' | '해결 실패';
/** 업무의 종류이자 그림 이름 */
export type TaskImg = 'contract' | 'counseling' | 'club_meeting' | 'player_analysis' | 'sponsorship' | 'media' | 'medical' | 'legal' | 'overseas' | 'family' | 'management' | 'retirement';
/** 대표 에이전트의 전문 분야 */
export type SkillArea = 'deal' | 'care' | 'data' | 'brand' | 'club' | 'global';
export type CrewRole = 'care' | 'deal' | 'brand' | 'law' | 'global';
/** 계약 분쟁. us가 요구하는 금액 amt, 합의안 off와 중재 결정 dec는 그 비율. key는 장부 키, fee와 cut은 미뤄진 급여의 수수료와 제휴 몫 */
export type CaseKind = 'late' | 'inc' | 'opt' | 'exit' | 'read' | 'fee' | 'ad';
export interface Dispute {
  id: string; k: CaseKind; pid: string; who: string; tid?: string; d: string; due: string; amt: number; txt: string; merit: number; pct: number; key?: string; fee?: number; cut?: number; ref?: string;
  st: '확인 중' | '답변 대기' | '합의안 도착' | '중재 중' | '결정 도착' | '종결'; chk?: true; met?: true; more?: true; count?: true; ours?: true; ans?: string; off?: number; dec?: number; log: { d: string; t: string }[];
  end?: string; res?: '선수 측 수용' | '구단 측 수용' | '상호 합의' | '신청 철회' | '기존 계약 유지' | '조건 변경' | '조정 결정'; out?: string;
}
export type PressKind = 'fa' | 'extend' | 'abroad' | 'trade' | 'rumor' | 'conflict' | 'deal' | 'rookie' | 'comeback' | 'retire';
/** 언론 취재 요청. b는 보도의 성격, x는 근거, conf는 기자회견에서 고른 답 번호(-1은 보류), art는 최종 기사 */
export interface Press { id: string; k: PressKind; pid: string; tid?: string; d: string; due: string; b: '확인된 사실' | '언론의 추측' | '공식 발표'; t: string; x: string; big?: true; met?: true; chk?: true; conf?: number[]; end?: string; res?: string; art?: { t: string; x: string } }
/**
 * 업무. k는 업무 종류, pid는 맡긴 선수(회사 업무는 빈 문자열), due는 기한, ans는 답변이 올 날.
 * v1.38: x 접수할 때의 상황, brand 관련 기업, ways 써 본 대응 방법(마지막이 지금 것), win 상대가 받아들여 최종 결정만 남음, turn 상대의 수정 제안,
 * by 맡긴 직원, op 직원의 추천안, from 앞선 업무, late 기한을 넘김, up 추가 요구가 통함
 */
export interface Work { id: string; k: string; pid: string; d: string; due: string; hi: 1 | 2 | 3; st: WorkState; log: { d: string; t: string; who?: string }[]; met?: true; info?: string; mid?: true; held?: true; paid?: true; ans?: string; end?: string; res?: string; x?: string; brand?: string; ways?: string[]; /** 지금 방법을 시작한 날과 남긴 진행 내역 수 (v1.65) */ go?: string; pr?: number; win?: true; turn?: string; by?: CrewRole; op?: { way: string; t: string }; from?: string; late?: true; up?: true }
export interface TeamState {
  id: string;
  w: number; l: number; t: number; rs: number; ra: number;
  streak: number;
  /** 총연봉 한도 */
  cap: number;
  /** 우리 회사와의 관계 0~100. 없으면 50 */
  rel?: number;
  /** 에디터로 정한 구단 명성과 육성 능력 0~100. 없으면 50(보통) */
  fame?: number; grow?: number;
  /** 단장이 기억하는 우리와의 지난 거래. 최근 것이 앞 */
  memo?: { d: string; t: string; v: number }[];
}

export interface GameResult { d: string; h: string; a: string; hs: number; as: number; done: boolean }

export interface PostSeries {
  round: number;
  name: string;
  hi: string;
  lo: string;
  hiW: number;
  loW: number;
  needHi: number;
  needLo: number;
  games: GameResult[];
  winner?: string;
}
export interface PostSeason { seeds: string[]; series: PostSeries[]; next: string; champion?: string }

export type AgencyStyle = '공격적' | '안정적' | '관계 중시' | '실리형';
export type AgencySpecialty = '투수' | '야수' | '유망주' | '베테랑' | '스타' | '종합';
export interface RivalAgency {
  id: string;
  name: string;
  reputation: number;
  prevReputation: number;
  cash: number;
  specialty: AgencySpecialty;
  negotiation: number;
  style: AgencyStyle;
  feats: Feats;
  region: string;
  logo: string;
  /** 유망주 발굴 능력 */
  scouting: number;
  founded: number;
  /** 최근 영입 활동 */
  moves: { d: string; t: string }[];
  /** 자금난을 겪은 횟수. 해마다 하나씩 줄어든다 */
  trouble?: number;
  base?: YearBase; worn?: Feats;
}

/** 에이전시의 누적 실적. total은 체결한 구단 계약 총액(만원) */
export interface Feats { total: number; deals: number; mvp: number; roy: number; titles: number; best: number; nat: number; abroad: number; majors: number; /** 미국·일본 1군 수상에 더 주는 점수 */ lg?: number }
/** 해외 에이전시와 그 소속 선수 */
export interface WorldAgency { id: string; name: string; league: 'AMB' | 'JPL'; reputation: number; feats: Feats; base?: YearBase; worn?: Feats }
export interface WorldStar {
  id: string; name: string; pos: Position; born: number; league: 'AMB' | 'JPL'; club: string; agencyId: string; ratings: Ratings; ovr: number; salary: number;
  /** 계약 마지막 해, 받은 상, 데뷔한 해, 지난 시즌 성적 */
  end: number; titles: number; debut: number; last?: string;
  /** 지난해의 OVR과 지난 시즌 성적 점수 */
  prev?: number; pts?: number;
}
export interface World { rng: number; seq: number; agencies: WorldAgency[]; stars: WorldStar[]; settled: number }

/** 우리 회사를 거쳐 간 선수 */
export interface Person { id: string; name: string; pos: string; from: string; seasons: number; peak: number; points: number; awards: number }
export interface Legacy {
  /** 현재 등급과 지금까지의 최고 등급 (0=F … 7=SS) */
  grade: number; top: number;
  feats: Feats; bigFa: number; base?: YearBase;
  /** 오래돼 종합 점수에서 빠진 실적. 업적과 누적 기록은 feats를 그대로 쓴다 */
  worn?: Feats;
  /** 달성한 업적과 날짜 */
  done: Record<string, string>;
  /** 아직 보여 주지 않은 축하 연출 */
  queue: { type: 'award' | 'grade' | 'ending' | 'deal' | 'gala' | 'join' | 'end' | 'anniv' | 'call' | 'champ'; id: string }[];
  /** 매년 1월 1일에 확정한 순위 */
  ranks: { year: number; domestic: number; world: number; score: number; grade: number }[];
  /** 지난 확정 순위 [국내, 세계]. 해외 회사는 국내 순위가 0 */
  prev: Record<string, [number, number]>;
  timeline: { date: string; text: string }[];
  people: Person[];
  /** 업적 계산용 선수 id. 같은 선수는 한 번만 센다 */
  ids: Record<'roy' | 'mvp' | 'nat' | 'abroad' | 'majors' | 'debut' | 'first' | 'numbers' | 'hof', string[]>;
  ending?: string;
  /** 금액이 큰 계약부터. 100건까지 */
  deals?: (DealNote & { d: string })[];
}
export type EndingId = 'legend' | 'success' | 'mentor' | 'successor' | 'failure' | 'retirement';
export interface Heir { id: string; name: string; age: number; k: string }
/** 엔딩: 연 날짜, 지정한 후계자, 역대 대표, 끝난 커리어 */
export interface Endings { got: Partial<Record<EndingId, string>>; heir?: Heir; ceos?: { name: string; from: string; to: string }[]; over?: 'failure' | 'retirement' }
/** 프로필 이미지를 그리는 데 필요한 값만 */
export type Face = Pick<Player, 'faceId' | 'look' | 'status' | 'teamId' | 'overseas' | 'school' | 'draft' | 'photo'>;
/** 커리어 결산. 게임을 지워도 엔딩을 다시 볼 수 있게 따로 보관한다 */
export interface Finale {
  id: EndingId | null; d: string; gid: string; agency: string; logo?: string; color?: string; ceo: string; heir?: string; from: string; grade: number; rep: number;
  people: number; pros: number; abroad: number; total: number; income: number; cash: number; wins: number; top?: { name: string; team: string; y: number; v: number };
  honors: [string, number][]; first?: { name: string; d: string }; best?: { name: string; pos: string; peak: number; seasons: number; awards: number; face?: Face };
  kids: { name: string; face: Face }[]; time: { date: string; text: string }[]; got: EndingId[];
}

export interface Agency {
  /** 트로피 진열장의 디자인과, 마지막으로 봤을 때의 트로피 수 (v1.38) */
  cabinet?: string; shown?: Partial<Record<string, number>>;
  name: string;
  cash: number;
  reputation: number;
  office: number;
  /** 이번 주 남은 활동력 */
  ap: number;
  overdue: number;
  /** 회생 절차: 시작한 날, 남은 빚, 남은 달, 밀린 횟수. rehabbed는 마지막으로 끝난 날 */
  rehab?: { d: string; debt: number; left: number; miss: number }; rehabbed?: string;
  deferCount: number;
  /** 'm1'~'m8' 기본 로고 또는 업로드한 이미지 데이터 */
  logo?: string;
  color?: string;
  region?: string;
  philosophy?: Philosophy;
  firstGoal?: FirstGoal;
  firstGoalDone?: boolean;
  /** 영입할 수 있게 된 범위. 1 프로 2군·무소속, 2 1군·FA까지. 성장 단계가 내려가도 줄지 않는다 */
  scope?: number;
  /** 2군·무소속 다음에 1군·FA가 열리는 규칙으로 정한 범위 */
  scopeNew?: true;
  /** 사용자가 직접 켠 경우에만 월 정산을 자동으로 지급한다 */
  autoPay?: boolean;
  /** 해외 지사(v1.58): 단계, 연 날, 마지막으로 현지 발굴을 시작한 날 */
  branch?: Partial<Record<'AMB' | 'JPL' | 'TWL', { lv: number; since: string; scouted?: string }>>;
  /** 언론 평가 0~100. 없으면 50(보통) */
  media?: number;
  /** 기업과의 관계 0~100. 없으면 50 (v1.38) */
  biz?: number;
}

export type LedgerCategory =
  | '연봉 수수료' | '계약금 수수료' | '인센티브 수수료' | '광고 수수료'
  | '사무실 임대료' | '직원 급여' | '선수 관리비' | '연체료' | '영입 비용' | '스카우팅'
  | '육성 지원금' | '훈련·재활 지원' | '채용·퇴직' | '사무실 확장' | '해지 위약금' | '행사·후원' | '제휴 비용' | '인수·합병' | '분쟁 정산' | '해외 지사' | '에디터 조정';
export interface LedgerEntry {
  /** 중복 정산 방지용 고유 키 */
  key: string;
  date: string;
  category: LedgerCategory;
  memo: string;
  amount: number;
  balance: number;
  playerId?: string;
}

export interface ClubOffer {
  /** 최종안을 받은 뒤 다시 연 협상 횟수 */
  re?: number;
  teamId: string;
  interest: number;
  salary: number;
  years: number;
  bonus: number;
  incentive: number;
  perf?: number;
  opt?: '연장' | '선수' | '구단' | '상호';
  out?: number;
  role?: true;
  /** 주전 보장을 넣을 수 있는 제안. 구단이 주전이나 주전 경쟁으로 볼 때만 붙는다 */
  starter?: true;
  /** 옵션을 반영한 조건에서 주전 보장이 이어지는 시즌 수 */
  start?: number;
  honor?: number; ring?: number; post?: true;
  /** 구단이 받아들일 수 있는 연평균 상한 (UI에 노출하지 않음) */
  ceiling: number;
  maxYears: number;
  /** 협상을 이미 한 번 마쳐 더 바꿀 수 없는 제안 */
  final: boolean;
  /** 우리 요구를 구단이 수용한 상태 */
  agreed: boolean;
  /** 입단 테스트로 받은 육성선수 계약 */
  trainee?: true;
  /** 해외 하부리그 계약. teamId는 모구단이다. up은 1군에 오르면 받는 연봉 */
  farm?: FarmId; up?: number; prep?: true; invite?: true;
  /** 단장이 마지막으로 한 말 */
  say?: string;
  /** 구단마다 한 번씩 쓴 협상 방법: 조건 조정, 경쟁 제안 알리기, 답변 보류 */
  tuned?: true; lever?: true; waited?: true;
  /** v1.65: 요구한 횟수, 다음 요구에 붙는 설득력, 쓴 전술, 면담으로 짐작한 한도, 선수가 구단을 둘러봄 */
  n?: number; lift?: number; did?: Move[]; hint?: number; warm?: true;
  expires: string;
}
export type NegotiationKind = '연봉' | 'FA' | '신인' | '다년' | '입단' | '해외';
/** 구단마다 한 번씩 쓰는 협상 전술 (`moves.ts`) */
export type Move = 'data' | 'meet' | 'tour' | 'limit' | 'press' | 'give';
export interface Negotiation {
  /** 포스팅을 신청한 리그 (v1.65). 없으면 미국과 일본 모두 */
  to?: 'AMB' | 'JPL';
  /** 마지막으로 선수를 설득한 날 */
  soft?: string;
  id: string;
  playerId: string;
  kind: NegotiationKind;
  status: '진행' | '타결' | '종료';
  opened: string;
  deadline: string | null;
  startYear: number;
  /** 선수가 만족하는 연평균 금액과 최소 수용 금액 */
  want: number;
  floor: number;
  wantYears: number;
  /** 국내 시세를 1로 본 해외 리그별 시세. 해외 구단에 바라는 금액을 현지 시세로 맞춘다 (v1.64) */
  os?: Partial<Record<LeagueId, number>>;
  /** 연봉 협상에서 기간이 1년 길어질 때마다 연봉에 미리 얹는 인상분 (v1.36) */
  step?: number;
  /** 비FA 다년계약이 FA 자격 뒤의 해를 포함할 때 얹는 값 (v1.50) */
  buy?: { left: number; up: number };
  /** 기간을 바꿀 때 기준으로 삼는 조건. 여러 번 바꿔도 금액이 불어나지 않는다 */
  base?: { years: number; pay: number; ceiling: number; want: number; floor: number; first: number; /** 마지막으로 맞춘 연봉·희망·기간 */ last: string };
  offers: ClubOffer[];
  /** 육성선수 계약으로 끝난 협상 */
  dev?: true;
  /** 해외파의 복귀 협상이면 해외 진출 유형 */
  home?: TripKind;
  /** 연봉 협상: 구단의 첫 제안 연봉, 협상 횟수, 보류가 끝나는 날과 보류를 이미 썼는지 */
  talk?: { first: number; n: number; hold?: string; held?: true };
  /** 이전 직업의 협상 방법을 이미 썼는지 (v1.38) */
  job?: number;
  /** 마지막으로 추가 제안을 요청한 날 */
  seek?: string;
  /** 연봉 조정: 신청일, 결정일, 우리와 구단이 낸 금액, 받아들여질 가능성, 결과 */
  arb?: { d: string; ans: string; ask: number; club: number; odds: number; win?: boolean; res?: '조정 결정' | '신청 철회' | '상호 합의' };
  /** 우리가 거절했거나 철회한 구단. 이 협상에는 다시 나타나지 않는다 */
  no?: string[];
  /** 알림함에 마지막으로 알린 제안 수 */
  said?: number;
  log: { date: string; text: string }[];
}

export type InboxType = 'crisis' | 'bill' | 'sponsor' | 'faDeclare' | 'negDeadline' | 'agentExpiry' | 'notice' | 'request' | 'option' | 'path' | 'convert' | 'event' | 'aq' | 'long';
/** 수신함에서 처리했거나 기한이 지난 항목. how는 고른 답 */
export interface Mail { id: string; type: InboxType; title: string; body: string; date: string; done: string; how: string; msg?: string; playerId?: string; brand?: string }
export interface InboxItem {
  /** 수신함에서 펼쳐 본 항목 */
  seen?: true;
  id: string;
  type: InboxType;
  title: string;
  body: string;
  date: string;
  expires?: string;
  /** true면 처리 전까지 날짜를 진행할 수 없다 */
  blocking: boolean;
  playerId?: string;
  negId?: string;
  amount?: number;
  data?: Record<string, number | string>;
  options: { id: string; label: string; hint?: string; primary?: boolean }[];
}

export type NewsCategory = '리그' | '계약' | '에이전시' | '선수' | '드래프트' | '부상' | '업계';
export interface NewsItem {
  id: string;
  date: string;
  category: NewsCategory;
  title: string;
  body: string;
  playerId?: string;
  teamId?: string;
  image?: string;
  /** 상황 그림 (v1.38). 없으면 분류와 제목으로 고른 사진을 쓴다 */
  ev?: EventImg;
  /** 국가대표 소식이면 나라. 선수 사진에 대표팀 유니폼을 입힌다 */
  nt?: string;
  mine: boolean;
  read: boolean;
}

export interface ScoutMission { id: string; focus: '고교' | '대학' | '독립리그' | '1군' | '2군' | '무소속' | '해외' | '미국' | '일본' | '대만'; due: string; quality: number }

export interface SeasonSummary {
  year: number;
  standings: { teamId: string; w: number; l: number; t: number }[];
  champion: string;
  awards: { name: string; playerId: string; playerName: string; teamId: string | null; note: string }[];
  agencyRank: number;
  revenue: number;
  expense: number;
}

/** 국내 리그 규정: 팀당 경기 수, 구단별 외국인 선수, 드래프트 라운드, FA에 필요한 1군 시즌(고졸, 대졸, 재자격) */
export interface LeagueRules { games: number; foreign: number; rounds: number; faHigh: number; faCollege: number; faAgain: number }

export interface GameState {
  /** 구단별 협상 창구와 바뀐 단장, 선수 업무 (v1.34) */
  desk?: Record<string, ClubDesk>;
  gms?: Record<string, { name: string; style: '원칙' | '승부' | '분석' | '의리' | '실리'; since: string }>;
  works?: Work[];
  /** 앞선 업무에서 이어질 업무 (v1.38) */
  workDue?: { k: string; pid: string; on: string; from: string }[];
  /** 계약 분쟁과 언론 취재 (v1.35) */
  cases?: Dispute[];
  press?: Press[];
  /** 구단별 스카우트 조직 (v1.45) */
  clubScout?: Record<string, ScoutOrg>;
  /** 올겨울 FA 시장과 역대 FA 계약 (v1.44) */
  fa?: FaMarket;
  /** 세계 야구 랭킹 */
  rank?: WorldRank;
  /** 지난 시즌의 남은 등록일을 모아 두었는지 (v1.63) */
  regBank?: true;
  /** 지난 우승 기록을 선수에게 옮겨 적었는지 */
  ringBook?: true;
  faLog?: FaDeal[];
  /** 국내 복귀 업무 (v1.42) */
  homes?: HomeCase[];
  version: number;
  id: string;
  slot: number;
  createdAt: string;
  savedAt: string;
  rng: number;
  seq: number;
  startDate: string;
  date: string;
  year: number;
  difficulty: Difficulty;
  agent: AgentProfile;
  agency: Agency;
  players: Record<string, Player>;
  teams: Record<string, TeamState>;
  /** 로스터 패치로 바꾼 구단 이름 */
  clubNames?: Record<string, { name: string; short: string; stadium?: string; city?: string; color?: string }>;
  /** 에디터로 바꾼 리그 규정. 바꾸지 않은 것은 없다 */
  rules?: Partial<LeagueRules>;
  /** 에디터로 저장한 수정 내역. 최근 것이 앞 */
  edits?: { at: string; d: string; list: string[] }[];
  /** 로스터 패치로 바꾼 리그, 해외 구단, 독립리그 구단. 바꾸지 않은 것은 없다 */
  labels?: { leagues?: Record<string, string>; abroad?: Record<string, { name: string; short: string; color: string }>; indie?: Record<string, string>; /** 상무와 울산 */ fut?: Record<string, { name: string; short: string; color: string }> };
  /** 로스터 패치로 바꾼 구단 로고. 이미지 데이터이며 바꾸지 않은 구단은 없다 */
  clubLogos?: Record<string, string>;
  /** 퓨처스리그 순위. 상무(SM)와 울산(UL)을 더한 12팀 */
  fut?: Record<string, FutRecord>;
  /** 퓨처스리그 역대 기록. 최근 시즌이 앞 */
  futLog?: FutYear[];
  /** 미국, 일본, 대만 리그의 올해 순위(n은 치른 날 수)와 최근 경기 결과. half는 대만의 전반기 성적 */
  os?: { y: number; n: number; half?: Record<string, FutRecord>; rec: Record<string, FutRecord>; days: { d: string; g: [home: string, away: string, hs: number, as: number][] }[] };
  /** 해외 리그 역대 우승. 최근 시즌이 앞 */
  osLog?: { y: number; win: Record<string, { id: string; lose: string; g: [number, number] }>; /** 대만의 도전 시리즈 */ semi?: { id: string; lose: string; g: [number, number] }; /** 대만 리그 수상 [상, 선수 id, 이름, 구단] */ tw?: [string, string, string, string][] }[];
  rivals: RivalAgency[];
  world: World;
  legacy: Legacy;
  endings?: Endings;
  schedule: GameResult[];
  post: PostSeason | null;
  negotiations: Negotiation[];
  inbox: InboxItem[];
  /** 수신함의 처리한 기록. 최근 것이 앞 */
  mail?: Mail[];
  ads: AdContract[];
  /** 날짜를 잡아 둔 언론·팬 활동 */
  plans?: { id: string; pid: string; k: FanKind; d: string }[];
  /** 예정된 해외 쇼케이스와 지난 결과. 최근 것이 앞 */
  show?: { d: string; pids: string[] }; shows?: Showcase[];
  partners?: Partner[];
  /** 인수한 회사와 창립 기념 기록 */
  merged?: { d: string; name: string; n: number; v: number }[]; annivs?: Anniv[];
  news: NewsItem[];
  ledger: LedgerEntry[];
  missions: ScoutMission[];
  /** 병역 제도: 시작한 해, 상무의 지난 합격선과 합격자 */
  mil?: { from: number; cut?: Record<'p' | 'c' | 'f', number>; pass?: { y: number; ids: string[] } };
  /** 마지막으로 스카우팅을 시작한 날. 한 달 뒤에 다시 할 수 있다 */
  scouted?: string;
  /** 진행 중인 POT 조사 */
  probes?: { pid: string; n: 1 | 2 | 3; due: string }[];
  /** 이벤트 기록: 마지막 날짜, 회사 일의 마지막 날짜, 이어질 일 */
  events?: { at: Record<string, string>; due: { e: string; pid: string; on: string }[]; firm?: string };
  finds: Find[];
  cups: Cup[];
  /** 국제대회. 최근 대회가 앞 */
  intl?: Intl[];
  draft?: DraftLog;
  /** 포지션별 시장 수요. 1이 보통 */
  demand?: Record<string, number>;
  /** 몸값의 기준: 리그 수준 변화와 해마다의 리그 평균 (v1.43) */
  pay?: PayBook;
  /** 실제 시장에 맞춘 국내 몸값을 쓰기 시작한 때. 처음부터 쓴 커리어는 'new', 진행하던 커리어는 바뀐 날짜 (v1.56) */
  wage?: string;
  history: SeasonSummary[];
  honors: Honor[];
  reports: AnnualReport[];
  /** 연도 전환 시네마틱을 확인한 해 (v1.44) */
  yearSeen?: number;
  tally?: Tally;
  /** 연 1회 이벤트의 중복 실행 방지 */
  done: Record<string, true>;
  gameOver?: string;
}
