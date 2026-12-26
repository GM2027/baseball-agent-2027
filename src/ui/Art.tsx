/** 성장 단계 엠블럼, 업적 아이콘, 뉴스 썸네일, 시상식 트로피. 화면에 보일 때만 불러오고, 파일을 못 읽으면 대신할 그림을 쓴다 */
import { useState, type ReactNode } from 'react';
import type { NewsItem } from '../engine/types';
import { ABROAD_BASE, OLD_NAMES, OVERSEAS_CLUBS } from '../engine/data/overseas';
import { isEvent, type Pic } from '../engine/data/visuals';
import { awardCup, type CupId } from '../engine/cabinet';
import { CUPS as WORLD } from '../engine/data/cupdef';

export function Art({ src, w, h, cls, at, alt = '', instead = null, now }: { src: string; w: number; h: number; cls?: string; at?: string; alt?: string; instead?: ReactNode; now?: boolean }) {
  const [broken, setBroken] = useState('');
  if (broken === src) return instead;
  return <img className={cls} src={`${import.meta.env.BASE_URL}${src}.webp`} width={w} height={h} style={at ? { objectPosition: at } : undefined} alt={alt} loading={now ? 'eager' : 'lazy'} decoding="async" onError={() => setBroken(src)} />;
}

/** 성장 단계(0~7)에 맞는 엠블럼 */
export const Emblem = ({ grade, size, now }: { grade: number; size: number; now?: boolean }) => <Art src={`emblem/g${grade}`} w={size} h={size} cls="emblem" now={now} />;

const Medal = () => <svg className="lg-medal on" viewBox="0 0 40 40" width="40" height="40" aria-hidden="true"><path d="M12 3h6l4 11h-6zM28 3h-6l-4 11h6z" /><circle cx="20" cy="25" r="11" /></svg>;
/** 업적 아이콘. 파일 이름은 업적 id와 같다 */
export const FeatIcon = ({ id, on, size = 60, now }: { id: string; on: boolean; size?: number; now?: boolean }) => <span className="feat" data-on={on} style={{ width: size, height: size }}><Art src={`feat/${id}`} w={size} h={size} now={now} instead={<Medal />} /></span>;

export const NEWS_ART = ['sign', 'nego', 'draft', 'league', 'interview', 'injury', 'abroad', 'gala', 'deal', 'press', 'rookie', 'major', 'join', 'seal', 'brief', 'talk', 'airport', 'chat', 'live', 'studio', 'jersey', 'opening', 'depart', 'scout', 'bullpen', 'farewell', 'stall', 'move', 'tryout', 'hero', 'award', 'leave', 'champion'] as const;
type ArtName = (typeof NEWS_ART)[number];
/** 제목에 해외 구단이 있는지. 패치로 이름을 바꾸기 전의 소식도 찾는다 */
const abroadClub = (t: string) => OVERSEAS_CLUBS.some((c, i) => t.includes(c.name) || t.includes(ABROAD_BASE[i].name)) || [...OLD_NAMES].some((n) => t.includes(n));
const ABROAD = /해외 (진출|구단|리그)|포스팅|현지 적응/;
const CUP = `(${WORLD.map((d) => d.name).join('|')})`;
/** 위에서부터 처음 맞는 것을 쓴다. 분류를 비우면 모든 분류에 쓴다 */
const RULES: [RegExp, ArtName, NewsItem['category'][]?][] = [
  // 국제대회
  [new RegExp(`^대한민국, \\d+ ${CUP} (우승|금메달)$`), 'champion'],
  [new RegExp(`${CUP} MVP$|^[^\\d]+, (올림픽|아시안게임) 금메달$`), 'award'],
  [/^대한민국, .*승리$|, [^\d]*(다이아몬드컵|넥스트컵|챔피언십|토너먼트|야구 월드컵) 우승$|, U-(18|23) 야구 월드컵 우승$|, (올림픽|아시안게임) [은동]메달$|병역 특례$/, 'hero', ['리그', '선수']],
  [new RegExp(`${CUP} (개막|대표 .*발표|예비 엔트리 .*발표)$`), 'press'],
  // 선수 개인의 수상은 트로피를 든 선수, 에이전트의 수상은 시상식장
  [/정규시즌 .*시상식|시즌 시상식| 수상$/, 'award', ['리그', '선수']],
  [/시상식|올해의 에이전트| 수상$/, 'gala'],
  // 구단을 떠나거나 1군에서 내려간 소식
  [/ 방출$|옵션 포기$|2군행$/, 'leave'],
  // 선수의 거취가 갑자기 바뀐 소식
  [/트레이드로|옵트아웃|폐업$|계약 (해지|만료|종료)$/, 'live'],
  [/은퇴|영구결번|명예의 전당/, 'farewell'],
  [/결렬$/, 'stall'],
  [/선수 발굴 완료$|고교야구대회|(청람기|백호기|태양배) (우승|준우승|MVP)$/, 'scout'],
  [/독립리그/, 'tryout', ['선수']],
  [/1군 (승격|데뷔)$|프로 첫 홈런$|풀타임 시즌$/, 'hero', ['선수']],
  [/스프링캠프/, 'bullpen', ['리그', '선수', '계약']],
  [/재개$|제안( 상향)?$/, 'talk', ['계약']],
  [/연봉 조정 신청$/, 'stall', ['계약']],
  [/연봉 조정 결정$/, 'brief', ['계약']],
  [/광고/, 'sign', ['계약']],
  [/행$/, 'jersey', ['계약']],
  [/FA\].*계약$/, 'jersey', ['계약']],
  [/ 잔류$|년까지$/, 'seal', ['계약']],
  [/계약$/, 'deal', ['계약']],
  [/./, 'nego', ['계약']],
  [/눈에 띄는 성장|시장 가치/, 'studio', ['선수']],
  [/기용 검토|커리어 목표|약속|이어지는 인연$|새 출발$|새 삶으로$/, 'chat', ['선수']],
  [/가장 뜨거운 이름$|응원|책에 담다$|주목한 유망주$/, 'studio', ['선수']],
  [/./, 'interview', ['선수']],
  [/공식 입장$|기자회견$|공동 발표$|사실관계 정정$/, 'press', ['에이전시']],
  [/분쟁 종결$/, 'brief', ['에이전시']],
  [/영입$|재계약$|계약$|선택$/, 'join', ['에이전시', '업계']],
  [/보고서|업적|목표 달성|인정$/, 'chat', ['에이전시']],
  [/이전$/, 'move', ['에이전시']],
  [/ 개업$/, 'opening', ['에이전시']],
  [/야구 교실$|장비 후원$/, 'scout', ['에이전시']],
  [/선수가 먼저인 에이전시$|새로운 강자$|다큐멘터리$/, 'studio', ['에이전시']],
  [/나눔 실천$/, 'gala', ['에이전시']],
  [/로 성장$|하락$|영입 시작$/, 'brief', ['에이전시']],
  [/순위 확정$|하락세$/, 'studio', ['업계']],
  [/설립$/, 'move', ['업계']],
  [/./, 'nego', ['에이전시', '업계']],
  [/시장 개장$|샐러리캡/, 'live', ['리그']],
  [/ 발표$/, 'press', ['리그']],
  [/새해$|협상 막바지$|정규시즌 (개막|종료)/, 'studio', ['리그']],
];
/** 소식의 분류와 제목으로 고른 사진 */
export function newsArt(x: Pick<NewsItem, 'category' | 'title'>): ArtName {
  if (x.category === '부상') return / 회복$/.test(x.title) ? 'bullpen' : 'injury';
  if (x.category === '드래프트') return /결렬$/.test(x.title) ? 'stall' : / 지명$/.test(x.title) ? 'rookie' : /재도전 실패$|새 출발$/.test(x.title) ? 'tryout' : 'draft';
  if (/해외 진출 무산$|포스팅 불허$/.test(x.title)) return 'stall';
  if (/포스팅 공시$/.test(x.title)) return 'depart';
  if (x.category === '선수' && / 승격$/.test(x.title)) return 'hero';
  const club = abroadClub(x.title);
  if (!/ 수상$/.test(x.title) && (club || ABROAD.test(x.title))) {
    // 해외 구단과 계약을 마치면 입단식, 떠나거나 오가는 소식이면 공항
    if (club && x.category === '계약') return /(계약|행)$/.test(x.title) ? 'major' : /제안$/.test(x.title) ? 'talk' : 'airport';
    return /포스팅|무산|적응/.test(x.title) ? 'airport' : 'abroad';
  }
  return RULES.find(([re, , cats]) => (!cats || cats.includes(x.category)) && re.test(x.title))?.[1] ?? 'league';
}
/** 좁은 화면에서 좌우를 잘라 보여 줄 때 가운데에 둘 곳 */
const FOCUS: Partial<Record<ArtName, string>> = { sign: '46%', nego: '16%', league: '46%', injury: '58%', gala: '40%', deal: '50% 30%', press: '50% 22%', rookie: '50% 6%', opening: '50% 72%', depart: '52% 20%', scout: '26% 30%', bullpen: '52% 20%', farewell: '60% 15%', stall: '38% 30%', move: '46% 20%', tryout: '66% 20%', hero: '46% 15%', award: '50% 8%', leave: '45% 10%' };
/** 16:9 사진. 주요 소식 자리에 먼저 쓴다 */
const PHOTO = new Set<string>(['deal', 'press', 'rookie', 'major', 'join', 'seal', 'brief', 'talk', 'airport', 'chat', 'live', 'studio', 'jersey', 'opening', 'depart', 'scout', 'bullpen', 'farewell', 'stall', 'move', 'tryout', 'hero', 'award', 'leave', 'champion']);
export const hasPhoto = (x: Pick<NewsItem, 'category' | 'title'>) => PHOTO.has(newsArt(x));
/** 상황 그림을 쓸 소식인지. 같은 그림이 이어지면 두 번째는 분류와 제목으로 고른 사진을 쓴다 */
export function mixArt(list: NewsItem[]): Set<string> { const on = new Set<string>(); let last = ''; for (const x of list) { if (isEvent(x.ev) && x.ev !== last) { on.add(x.id); last = x.ev; } else last = ''; } return on; }
type NewsPic = Pick<NewsItem, 'category' | 'title' | 'ev'>;
export const NewsThumb = ({ x, cls, now, ev }: { x: NewsPic; cls: string; now?: boolean; /** 상황 그림을 먼저 쓴다 */ ev?: boolean }) => {
  const old = <Art src={`news/${newsArt(x)}`} w={760} h={hasPhoto(x) ? 428 : 210} at={FOCUS[newsArt(x)]} cls={cls} now={now} />;
  return ev && isEvent(x.ev) ? <Art src={`event/${x.ev}`} w={352} h={352} at="50% 25%" cls={cls} now={now} instead={old} /> : old;
};

/** 업무와 이벤트의 상황 그림. 못 읽으면 기본 업무 아이콘 */
const NoPic = () => <span className="nopic" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.600"><path d="M4 8h16v11H4zM9 8V5h6v3M4 13h16" /></svg></span>;
export const ScenePic = ({ pic, cls = '', now }: { pic: Pic; cls?: string; now?: boolean }) => <span className={`spic ${cls}`}><Art src={pic} w={352} h={352} now={now} instead={<NoPic />} /></span>;
/** 가로 배너. 정사각형 그림을 억지로 늘리지 않고, 흐린 배경 위 오른쪽에 원본 비율로 놓는다 */
export const SceneBanner = ({ pic, children, now, cls = '' }: { pic: Pic; children?: ReactNode; now?: boolean; cls?: string }) => <div className={`sban ${cls}`}><Art src={pic} w={352} h={352} cls="sban-bg" now={now} /><Art src={pic} w={352} h={352} cls="sban-pic" now={now} /><div className="sban-txt">{children}</div></div>;

/** 트로피. 원본의 가로세로 비율을 지킨다 */
export type CupKind = CupId | 'mvp' | 'glove';
const CUPS: Record<CupKind, [number, number]> = { player_of_year: [206, 351], rookie_of_year: [204, 353], most_improved: [214, 349], best_contract: [235, 349], brand_award: [198, 351], distinguished_service: [283, 340], best_batter: [281, 350], best_pitcher: [246, 352], overseas_award: [249, 344], loyalty_award: [282, 353], career_achievement: [206, 353], retirement_award: [260, 343], mvp: [340, 710], glove: [470, 720] };
export const cupRatio = (k: CupKind) => CUPS[k][0] / CUPS[k][1];
const CupIcon = ({ h }: { h: number }) => <svg className="trophy" viewBox="0 0 64 80" width={h * 0.8} height={h} aria-hidden="true"><path className="t2" d="M14 12H4c0 14 5 22 15 24l-1-5c-5-2-8-7-8.500-13H15zM50 12h10c0 14-5 22-15 24l1-5c5-2 8-7 8.500-13H49z" /><path d="M13 6h38c0 22-4 36-15 40v10h-8V46C17 42 13 28 13 6z" /><path className="t2" d="M24 56h16l3 8H21zM16 64h32v10H16z" /></svg>;
export const Cup = ({ kind, h, now }: { kind: CupKind; h: number; now?: boolean }) => <Art src={`trophy/${kind}`} w={Math.round(h * cupRatio(kind))} h={h} cls="cup" now={now} instead={<CupIcon h={h} />} />;
export const cupOf = (award: string): CupKind | null => awardCup(award);
