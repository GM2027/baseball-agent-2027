/**
 * 미국 APDL(AAA, AA, High-A, Single-A, 루키 리그 각 30개), 일본 JDL(산하 2군 12개, 독립 참가 2개), 대만 TDL(산하 2군 6개)의 구단.
 * 지역은 실제 지명이고 애칭과 엠블럼은 게임에서 만든 것이다. 코드는 '단계-모구단'이라 모구단을 바로 알 수 있다.
 */
import type { Player } from '../types';
import { ABROAD_BASE, GROUPS, OVERSEAS, OVERSEAS_CLUBS, type Group, type OpenId } from './overseas';

export type FarmId = 'AAA' | 'AA' | 'HA' | 'SA' | 'RK' | 'JDL' | 'TDL';
export const FARMS: readonly FarmId[] = ['AAA', 'AA', 'HA', 'SA', 'RK', 'JDL', 'TDL'];
/** 단계가 하나뿐인 2군 리그. 무승부가 있고 승률 1위와 2위가 결승을 치른다 */
export const single = (k: FarmId) => k === 'JDL' || k === 'TDL';
export interface FarmLevel {
  id: FarmId; name: string; of: OpenId;
  /** 다른 나라 선수를 영입할 때 요구하는 기준 기량 */
  bar: number;
  /** 상대 전력 수준 */
  level: number; games: number;
}
/** 개막일과 우승이 정해지기 전까지의 일수. 루키 리그는 6월부터 8월까지만 열린다 */
export const farmWhen = (k: FarmId) => (k === 'RK' ? { open: '06-03', days: 84, close: '08-26' } : { open: '04-03', days: 164, close: '09-25' });
export const FARM: Record<FarmId, FarmLevel> = {
  AAA: { id: 'AAA', name: 'AAA', of: 'AMB', bar: 79, level: 70, games: 150 },
  AA: { id: 'AA', name: 'AA', of: 'AMB', bar: 71, level: 64, games: 138 },
  HA: { id: 'HA', name: 'High-A', of: 'AMB', bar: 63, level: 57, games: 132 },
  SA: { id: 'SA', name: 'Single-A', of: 'AMB', bar: 55, level: 50, games: 132 },
  RK: { id: 'RK', name: '루키 리그', of: 'AMB', bar: 48, level: 44, games: 60 },
  JDL: { id: 'JDL', name: '2군', of: 'JPL', bar: 70, level: 62, games: 130 },
  TDL: { id: 'TDL', name: '2군', of: 'TWL', bar: 58, level: 53, games: 80 },
};
/** 하부리그의 이름. 로스터 패치로 바꿀 수 있다 */
export const FARM_BASE = { APDL: 'APDL', JDL: 'JDL', TDL: 'TDL' };
export const FARM_NAME = { ...FARM_BASE };
export const FARM_FULL = { APDL: 'American Pro Development League', JDL: 'Japan Development League', TDL: 'Taiwan Development League' };
export const farmTitle = (k: FarmId) => (k === 'JDL' || k === 'TDL' ? FARM_NAME[k] : `${FARM_NAME.APDL} ${FARM[k].name}`);

export interface FarmClub { id: string; name: string; short: string; color: string; level: FarmId; /** 모구단. 독립 참가 구단은 없다 */ parent?: string }
/** 엠블럼에 그리는 상징 */
export type Mark = 'star' | 'bolt' | 'wave' | 'flame' | 'anchor' | 'crown' | 'peak' | 'leaf' | 'paw' | 'wing' | 'gear' | 'wheel' | 'fish' | 'feather' | 'gem' | 'sun' | 'moon' | 'arrow' | 'hammer' | 'shoe' | 'ship' | 'tree' | 'snow' | 'bell' | 'fruit' | 'horn' | 'tower' | 'drop';
export const MARKS: Record<string, Mark> = {};
const marks = (k: string, t: string) => t.split(' ').forEach((x) => { const [id, m] = x.split(':'); MARKS[`${k}-${id}`] = m as Mark; });
marks('AMB', 'NY:crown BO:paw LA:wave SE:anchor CH:paw DA:horn MI:fish SD:ship TO:wing BA:wing TB:wave CW:hammer CL:tower DE:gear KC:crown MN:snow HO:star AN:sun SC:gem AT:flame NM:tower PH:bell WA:star CI:bolt MW:drop PI:feather ST:wing SF:arrow AZ:fish CO:peak');
marks('JPL', 'TK:crown OS:horn FK:wing NG:flame SP:paw YK:anchor TS:feather HS:bolt HI:gem SN:feather SI:star CB:wave');
marks('TWL', 'TP:flame TC:horn KH:ship TN:fruit TY:wing NT:anchor');
const make = (level: FarmId, list: string[]): FarmClub[] => list.map((x) => {
  const [code, name, mark, color] = x.split(':'), id = `${level}-${code}`, parent = `${FARM[level].of}-${code}`;
  MARKS[id] = mark as Mark;
  return { id, name, short: name.split(' ').at(-1)!, color: color ?? OVERSEAS[parent].color, level, ...(color ? {} : { parent }) };
});
export const FARM_CLUBS: FarmClub[] = [
  ...make('AAA', [
    'NY:스크랜턴 콜파이어스:flame', 'BO:우스터 밀워커스:gear', 'LA:오클라호마시티 레드더츠:sun', 'SE:타코마 레인메이커스:drop', 'CH:아이오와 프레리독스:paw',
    'DA:라운드록 스톤커터스:hammer', 'MI:잭슨빌 브리지러너스:arrow', 'SD:엘패소 선셋츠:sun', 'TO:버펄로 스노벨츠:snow', 'BA:노퍽 독마스터스:anchor',
    'TB:더럼 스톤월스:tower', 'CW:샬럿 퀸즈가즈:crown', 'CL:콜럼버스 디스커버러스:ship', 'DE:톨레도 글라스웍스:gem', 'KC:오마하 그레인킹스:leaf',
    'MN:세인트폴 노스라이츠:star', 'HO:슈거랜드 로켓티어스:arrow', 'AN:솔트레이크 솔트플랫츠:peak', 'SC:라스베이거스 네온즈:bolt', 'AT:귀넷 스톤힐스:peak',
    'NM:시러큐스 솔트시티즈:gem', 'PH:리하이밸리 스틸비츠:hammer', 'WA:로체스터 플라워시티즈:leaf', 'CI:루이빌 더비즈:shoe', 'MW:내슈빌 스트링스:bell',
    'PI:인디애나폴리스 스피드스터즈:bolt', 'ST:멤피스 블루노츠:bell', 'SF:프레즈노 레이즌스:fruit', 'AZ:리노 하이롤러스:gem', 'CO:앨버커키 벌룬즈:drop',
  ]),
  ...make('AA', [
    'NY:서머싯 브라이틀라이츠:star', 'BO:포틀랜드 라이트키퍼스:tower', 'LA:털사 오일러너스:flame', 'SE:아칸소 다이아몬드컷터스:gem', 'CH:녹스빌 스모크스택스:flame',
    'DA:프리스코 와이드혼스:horn', 'MI:펜서콜라 화이트샌즈:sun', 'SD:샌안토니오 리버워크스:wave', 'TO:맨체스터 그래나이츠:gem', 'BA:체서피크 스키프스:ship',
    'TB:몽고메리 트롤리스:wheel', 'CW:버밍햄 포지스:hammer', 'CL:애크런 휠메이커스:wheel', 'DE:이리 레이크스톰스:bolt', 'KC:노스웨스트아칸소 오자크스:tree',
    'MN:위치타 윈드밀스:wheel', 'HO:코퍼스크리스티 걸프윈즈:wave', 'AN:로켓시티 오비터스:moon', 'SC:미들랜드 데릭스:hammer', 'AT:미시시피 매그놀리아스:leaf',
    'NM:빙엄턴 캐러셀스:wheel', 'PH:레딩 아이언호스:shoe', 'WA:해리스버그 캐피털벨스:bell', 'CI:채터누가 레일야즈:wheel', 'MW:빌럭시 오이스터즈:drop',
    'PI:알투나 레일스파이크스:hammer', 'ST:스프링필드 하이웨이맨:arrow', 'SF:리치먼드 레드브릭스:tower', 'AZ:애머릴로 캐틀맨:horn', 'CO:하트퍼드 찰터오크스:tree',
  ]),
  ...make('HA', [
    'NY:허드슨밸리 리버가즈:wave', 'BO:그린빌 블루리지스:peak', 'LA:그레이트레이크스 빅웨이브즈:wave', 'SE:에버렛 페리스:ship', 'CH:사우스벤드 리버벤즈:wave',
    'DA:힉커리 우드크래프츠:tree', 'MI:벨로이트 록리버스:fish', 'SD:포트웨인 파이어플라이즈:flame', 'TO:밴쿠버 에버그린스:tree', 'BA:프레더릭 페어그라운즈:star',
    'TB:볼링그린 케이브라이츠:gem', 'CW:윈스턴세일럼 트윈스타즈:star', 'CL:레이크카운티 브리즈:wing', 'DE:웨스트미시간 듄라이더스:sun', 'KC:쿼드시티스 리버보츠:ship',
    'MN:시더래피즈 콘필즈:leaf', 'HO:애슈빌 마운틴포크스:peak', 'AN:트라이시티 컬럼비아스:wave', 'SC:랜싱 래그타임스:bell', 'AT:로마 세븐힐스:crown',
    'NM:브루클린 보드워크스:tower', 'PH:저지쇼어 샌드캐슬스:tower', 'WA:윌밍턴 브랜디와인스:fruit', 'CI:데이턴 프로펠러스:wing', 'MW:위스콘신 치즈휠스:wheel',
    'PI:그린즈버러 캐츠아이즈:paw', 'ST:피오리아 리버벨스:drop', 'SF:유진 트랙스타즈:star', 'AZ:힐즈버러 로즈가든스:leaf', 'CO:스포캔 실버폴스:wave',
  ]),
  ...make('SA', [
    'NY:탬파 선코스트:sun', 'BO:세일럼 문위버스:moon', 'LA:온타리오 빅베어즈:paw', 'SE:모데스토 선도그스:paw', 'CH:머틀비치 코스트가즈:anchor',
    'DA:킨스턴 카누즈:arrow', 'MI:주피터 문라이더스:moon', 'SD:레이크엘시노어 서펀츠:fish', 'TO:더니든 샌드파이퍼스:wing', 'BA:델마바 솔트윈즈:wave',
    'TB:찰스턴 포트스톤스:crown', 'CW:캐너폴리스 텍스타일스:gear', 'CL:힐시티 하이커스:peak', 'DE:레이크랜드 시트러스:fruit', 'KC:컬럼비아 콩가리스:fish',
    'MN:포트마이어스 셸백스:drop', 'HO:페이엣빌 롱리프스:leaf', 'AN:인랜드 오렌지즈:fruit', 'SC:스톡턴 포트딩기스:anchor', 'AT:오거스타 아젤리아즈:fruit',
    'NM:세인트루시 망그로브스:tree', 'PH:클리어워터 걸프스타즈:star', 'WA:프레더릭스버그 콜로니얼스:crown', 'CI:데이토나 스피드웨이즈:arrow', 'MW:캐롤라이나 파인즈:tree',
    'PI:브레이든턴 버커니어즈:ship', 'ST:팜비치 코럴스:fish', 'SF:산호세 오차즈:leaf', 'AZ:바이세일리아 세쿼이아스:tree', 'CO:포트콜린스 문라이츠:moon',
  ]),
  // 루키 리그는 구단의 훈련장이 모인 애리조나와 플로리다의 도시에서 열린다
  ...make('RK', [
    'NY:키시미 리틀크라운스:crown', 'BO:케이프코럴 나이트아울즈:moon', 'LA:글렌데일 데저트웨이브즈:wave', 'SE:피오리아 선트레일스:sun', 'CH:메사 레드메사스:peak',
    'DA:퀸크리크 카우벨스:bell', 'MI:네이플스 그린글레이즈:leaf', 'SD:선시티 사와로스:tree', 'TO:타폰스프링스 스펀지다이버스:fish', 'BA:새러소타 서커스텐츠:star',
    'TB:포트샬럿 하버라이츠:tower', 'CW:굿이어 스위프트윙스:wing', 'CL:애번데일 코퍼마인즈:gear', 'DE:윈터헤이븐 체인레이크스:wave', 'KC:서프라이즈 골든레인즈:drop',
    'MN:리하이에이커스 파인콘즈:tree', 'HO:웨스트팜 시브리즈:wing', 'AN:템피 뷰트클라이머스:peak', 'SC:챈들러 샌드스톰스:bolt', 'AT:노스포트 웜스프링스:drop',
    'NM:스튜어트 블루인렛츠:anchor', 'PH:세이프티하버 벨부이스:bell', 'WA:웰링턴 페어웨이즈:arrow', 'CI:벅아이 스파크스:flame', 'MW:메리베일 배럴메이커스:gear',
    'PI:팔메토 파인애플스:fruit', 'ST:보인턴비치 샌드달러스:gem', 'SF:스코츠데일 캑터스블룸스:leaf', 'AZ:길버트 스콜피온테일스:hammer', 'CO:파운틴힐스 페블스:gem',
  ]),
  ...make('JDL', [
    'TK:이나기 리틀엠퍼러스:crown', 'OS:마이시마 블랙카프스:horn', 'FK:지쿠고 팔코네츠:wing', 'NG:나고야 와이번킷츠:flame', 'SP:가마가야 노스커브스:paw',
    'YK:요코스카 독사이드스타즈:anchor', 'TS:도다 스카이레츠:feather', 'HS:아마가사키 선더키튼즈:bolt', 'HI:이와쿠니 레드드레이크스:gem', 'SN:이즈미 골든페더스:feather',
    'SI:도코로자와 레오네스:star', 'CB:우라와 블루타이즈:wave', 'NI:니가타 스완레이크스:drop:#4fa3b8', 'SZ:시즈오카 티가든즈:leaf:#6f9f3f',
  ]),
  ...make('TDL', ['TP:타이베이 스파클러스:star', 'TC:타이중 실버혼스:horn', 'KH:가오슝 패들러스:wave', 'TN:타이난 애플망고스:fruit', 'TY:타오위안 글라이더스:feather', 'NT:신베이 하버도그스:paw']),
];
export const FARM_CLUB: Record<string, FarmClub> = Object.fromEntries(FARM_CLUBS.map((c) => [c.id, c]));
/** 모구단의 그 단계 산하 구단 */
export const farmClub = (parent: string, k: FarmId) => FARM_CLUB[`${k}-${parent.split('-')[1]}`];
/** 하부리그 연봉(만원). 단계마다 정해져 있고, JDL은 육성선수 금액이다 */
export const FARM_PAY: Record<FarmId, number> = { AAA: 4500, AA: 3200, HA: 2600, SA: 2200, RK: 1900, JDL: 3000, TDL: 3000 };
/** JDL 지배하 선수의 연봉 */
export const JDL_PAY = 6000;
/** 지금 실제로 뛰는 구단. 해외 하부리그 선수는 모구단이 아니라 산하 구단이다 */
export const clubAt = (p: Pick<Player, 'teamId' | 'overseas' | 'minor'>): string | null => (p.overseas && p.minor?.at ? farmClub(p.overseas, p.minor.at).id : p.teamId ?? p.overseas ?? null);
/** 제안한 구단. 하부리그 계약이면 산하 구단이다 */
export const offerClub = (o: { teamId: string; farm?: FarmId }): string => (o.farm ? farmClub(o.teamId, o.farm).id : o.teamId);
/** 이름과 로고를 바꿀 수 있는 모든 해외 구단과 원래 정보 */
export const ABROAD_ALL: { id: string; name: string; short: string; color: string }[] = [...OVERSEAS_CLUBS, ...FARM_CLUBS];
export const ALL_BASE = [...ABROAD_BASE, ...FARM_CLUBS.map(({ name, short, color }) => ({ name, short, color }))];
export const abroadClub = (id: string | null | undefined) => (id ? OVERSEAS[id] ?? FARM_CLUB[id] : undefined);
/** 순위를 함께 매기는 조. 미국은 모구단의 지구를 따르고, 일본은 지역으로 나눈다 */
export const farmGroups = (k: FarmId): Group[] => (k === 'JDL'
  ? ([['동부', 'SP SN NI TS SI'], ['중부', 'TK CB YK SZ NG'], ['서부', 'HS OS HI FK']] as const).map(([name, ids]) => ({ name, union: name, ids: ids.split(' ').map((x) => `JDL-${x}`) }))
  : k === 'TDL' ? [{ name: '2군', union: '대만', ids: GROUPS.TWL[0].ids.map((x) => `TDL-${x.split('-')[1]}`) }]
  : k === 'RK' ? ([['애리조나 조', 'LA SE CH SD CW CL KC AN SC MW SF AZ CO DA CI'], ['플로리다 조', 'NY BO MI TO BA TB DE MN HO AT NM PH WA PI ST']] as const).map(([name, ids]) => ({ name, union: name, ids: ids.split(' ').map((x) => `RK-${x}`) }))
  : GROUPS.AMB.map((g) => ({ ...g, ids: g.ids.map((x) => `${k}-${x.split('-')[1]}`) })));
