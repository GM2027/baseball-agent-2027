/**
 * 선수별 요구 조건. 나이, 성격, 커리어 단계, 부상, 결혼에서 계산하므로 따로 저장하지 않고, 상황이 바뀌면 조건도 바뀐다.
 * 출전 기회와 주전 자리는 구단이 정하는 일이다. 여기서는 구단의 계획과 맞는지만 보고, 보장하지 않는다.
 * 잠재력, 성장 속도 같은 숨은 값은 쓰지 않는다.
 */
import type { ClubOffer, GameState, Need, NeedKey, Negotiation, Personality, Player, SkillKey } from './types';
import { SKILLS } from './founding';
import { leagueOf } from './data/overseas';
import { adPull, liveAds } from './ads';
import { addNews, addTrust, ageOf, clamp, clients, hash01, josa } from './util';
import { agencyDemand } from './value';
import { games, playShare } from './relations';
import { annual, clubRank, roleOf, unsignedFa, wantOf, type Terms } from './negotiation';

export const NEEDS: Record<NeedKey, { name: string; hint: string }> = {
  pay: { name: '높은 연봉', hint: '희망 금액보다 3% 이상 좋은 조건' },
  fee: { name: '낮은 에이전트 수수료', hint: '선수가 말한 수수료율 이하' },
  long: { name: '안정적인 장기 계약', hint: '희망 기간을 채우는 구단 계약' },
  play: { name: '충분한 출전 기회', hint: '주전이나 주전 경쟁을 계획하는 구단. 보장이 아닌 협의 목표입니다' },
  pos: { name: '주전 자리', hint: '주전으로 쓸 계획인 구단. 보장이 아닌 협의 목표입니다' },
  metro: { name: '수도권 구단', hint: '서울, 인천, 수원 연고 구단' },
  local: { name: '연고 지역 구단', hint: '자란 지역의 구단' },
  win: { name: '우승을 노리는 구단', hint: '최근 순위 3위 이내' },
  abroad: { name: '해외 리그 진출', hint: '해외 구단과의 계약' },
  pro: { name: '빠른 프로 입단', hint: '신인 계약이나 입단 계약' },
  care: { name: '부상 관리와 재활 지원', hint: '충분한 재활과 꼼꼼한 관리' },
  ad: { name: '광고와 후원 계약', hint: '진행 중인 광고 계약' },
  family: { name: '가족과 가까운 지역', hint: '가족이 사는 지역의 구단' },
  stay: { name: '지금 구단에 남기', hint: '원소속구단과의 계약' },
};

const CITY: Record<string, string> = { SD: '수도권', SG: '수도권', GD: '수도권', IE: '수도권', SW: '수도권', DH: '충청', DL: '영남', CR: '영남', BT: '영남', GP: '호남' };
const AREAS = ['수도권', '수도권', '수도권', '영남', '영남', '충청', '호남'];
const h = (p: Player, k: string) => hash01(p.id + k);
const from = (school: string) => (/^(부산|경남|개성|경북|대구|포항|마산|김해|동의|동아|경성|영남|계명)/.test(school) ? '영남' : /^(광주|진흥|효천|전주|군산|원광|송원|세한|한일장신)/.test(school) ? '호남' : /^(대전|북일|공주|세광)/.test(school) ? '충청' : '수도권');
/** 자란 지역. 학교 기록이 있으면 학교를 따른다 */
export const homeArea = (p: Player) => { const x = p.youth?.find((y) => /[고대] /.test(y.at))?.at ?? p.school?.name; return x ? from(x) : AREAS[Math.floor(h(p, 'home') * AREAS.length)]; };
/** 결혼하는 나이. 하지 않는 선수도 있다 */
const wedAge = (p: Player) => (h(p, 'wed') < 0.25 ? 99 : 26 + Math.floor(h(p, 'wed2') * 10));
export const married = (s: { year: number }, p: Player) => ageOf(s, p) >= wedAge(p);
export const familyArea = (s: { year: number }, p: Player) => (married(s, p) && h(p, 'move') < 0.5 ? AREAS[Math.floor(h(p, 'move2') * AREAS.length)] : homeArea(p));
export const areaText = (s: GameState, p: Player, k: NeedKey) => (k === 'local' ? homeArea(p) : k === 'family' ? familyArea(s, p) : '');

const MIND: Record<Personality, Partial<Record<NeedKey, number>>> = {
  야심: { pay: 0.7, abroad: 0.8, win: 0.5 }, 의리: { stay: 1, local: 0.6 }, 성실: { play: 0.5, pos: 0.4 }, 신중: { long: 0.7, care: 0.4 }, 다혈질: { play: 0.5, pay: 0.5 }, 낙천: { metro: 0.5, ad: 0.5, family: 0.3 },
};
function weights(s: GameState, p: Player): Partial<Record<NeedKey, number>> {
  const age = ageOf(s, p), w: Partial<Record<NeedKey, number>> = {};
  const add = (m: Partial<Record<NeedKey, number>>) => { for (const k of Object.keys(m) as NeedKey[]) w[k] = (w[k] ?? 0) + m[k]!; };
  if (p.status === '아마추어') add({ pro: 1.8, play: 1.1, fee: 0.7, local: 0.9, metro: 0.8, care: 0.5, pay: 0.5 });
  else if (p.status === '무소속' && !p.faMarket) add({ ...(p.career.length ? { play: 1.7, long: 1 } : { pro: 1.8, play: 1 }), fee: 0.8, care: 0.6, local: 0.5 });
  else if (p.status === '해외') add({ pay: 1.2, long: 1, care: 0.8, fee: 0.6, ad: 0.5 });
  else if (age >= 32) add({ long: 1.3, win: 1.2, stay: 0.9, care: 0.9, pay: 0.7, family: 0.5, fee: 0.5, play: 0.6 });
  else if (p.service < 3) add({ play: 1.5, pos: 0.9, fee: 0.7, pay: 0.8, care: 0.5, win: 0.4, local: 0.5 });
  else add({ pay: 1.2, pos: 1.1, win: 0.9, long: 0.8, metro: 0.6, stay: 0.5, fee: 0.6, local: 0.5, ...(p.ovr >= 70 ? { abroad: 1 } : {}), ...(p.fame >= 35 ? { ad: 0.9 } : {}) });
  if (p.status !== '아마추어') {
    const goal: Partial<Record<Player['goal'], NeedKey>> = { '주전 확보': 'pos', '1군 정착': 'play', 우승: 'win', 'FA 대박': 'pay' }, k = goal[p.goal];
    if (k && p.status !== '해외') add({ [k]: 0.6 });
    if (married(s, p)) add({ family: 1.1, long: 0.4 });
  }
  if (p.injuries.some((x) => x.days >= 30 && Number(x.from.slice(0, 4)) >= s.year - 1)) add({ care: 1.6 });
  const mind = MIND[p.personality];
  for (const k of Object.keys(mind) as NeedKey[]) if (w[k]) w[k]! += mind[k]!;
  return w;
}
const GROUP: NeedKey[][] = [['metro', 'local', 'family'], ['play', 'pos'], ['abroad', 'stay']];

/** 이 선수의 조건 1~3개. 필수 조건은 많아야 하나이고, 없는 선수가 더 많다 */
export function needsOf(s: GameState, p: Player): Need[] {
  if (p.status === '은퇴' || p.nationality !== '대한민국') return [];
  const w = weights(s, p), max = h(p, 'n') < 0.2 ? 3 : h(p, 'n') < 0.65 ? 2 : 1, out: Need[] = [];
  const list = (Object.keys(w) as NeedKey[]).map((k) => ({ k, v: w[k]! * (0.4 + h(p, k) * 1.2) })).sort((a, b) => b.v - a.v);
  if (p.priority === '낮은 수수료') out.push({ k: 'fee', must: h(p, 'mustfee') < 0.4 });
  for (const { k, v } of list) {
    if (out.length >= max) break;
    if (out.some((x) => x.k === k || GROUP.some((g) => g.includes(k) && g.includes(x.k)))) continue;
    out.push({ k, must: !out.length && k !== 'win' && k !== 'ad' && v > 1.3 && h(p, `must${k}`) < 0.32 });
  }
  return out;
}
export const hasNeed = (s: GameState, p: Player, k: NeedKey) => needsOf(s, p).some((x) => x.k === k);
export interface Checked extends Need { /** null은 이 계약과 상관없는 조건 */ ok: boolean | null; why: string }

/* ---------- 에이전트 계약: 우리 회사가 도울 수 있는지 ---------- */
const SKILL: Partial<Record<NeedKey, SkillKey>> = { pay: 'nego', long: 'nego', stay: 'nego', play: 'network', pos: 'network', win: 'network', metro: 'network', local: 'network', family: 'network', pro: 'network', abroad: 'network', care: 'care', ad: 'market' };
export function agencyNeeds(s: GameState, p: Player, fee: number, wantFee: number): Checked[] {
  // 유명한 선수일수록 더 높은 능력을 요구한다
  const level = Math.round(clamp(33 + agencyDemand(p) * 0.35, 33, 66));
  return needsOf(s, p).map((x) => {
    if (x.k === 'fee') return { ...x, ok: fee <= wantFee, why: `수수료 ${wantFee}% 이하` };
    if (x.k === 'abroad' && s.legacy.ids.abroad.length) return { ...x, ok: true, why: `해외 진출 ${s.legacy.ids.abroad.length}명` };
    if (x.k === 'pro' && s.legacy.ids.debut.length) return { ...x, ok: true, why: `프로 입단 ${s.legacy.ids.debut.length}명` };
    if (x.k === 'ad' && s.ads.length >= 2) return { ...x, ok: true, why: `광고 계약 ${s.ads.length}건` };
    const k = SKILL[x.k]!, v = Math.floor(s.agent.skills[k]) + (k === 'care' ? s.agency.office * 8 : 0);
    return { ...x, ok: v >= level, why: `${SKILLS.find((q) => q[0] === k)![1]} ${v} / ${level}` };
  });
}

/* ---------- 구단 계약 ---------- */
export function clubNeeds(s: GameState, p: Player, n: Negotiation, o: ClubOffer | (Terms & { teamId: string })): Checked[] {
  const L = leagueOf(o.teamId), open = n.kind === 'FA' || n.kind === '입단' || n.kind === '해외';
  // 개막이 다가오도록 팀이 없으면 필수 조건도 양보한다
  const soft = unsignedFa(s, p);
  const years = L && 'maxYears' in o ? Math.min(n.wantYears, o.maxYears) : n.wantYears;
  return needsOf(s, p).map((x) => {
    const r = (ok: boolean | null, why = ''): Checked => ({ ...x, must: x.must && !soft, ok, why });
    // 정해진 구단하고만 맺는 계약에서는 고를 수 없는 조건을 따지지 않는다
    if (n.kind === '신인') return r(x.k === 'pro' ? true : null, '프로 입단');
    if (n.kind === '연봉') return r(x.k === 'pay' && annual(o) >= n.want * 1.03 ? true : null, '희망보다 좋은 연봉');
    switch (x.k) {
      case 'pay': return r(annual(o) >= wantOf(n, o.teamId) * 1.03, '희망 금액의 103% 이상');
      case 'long': return years > 1 ? r(o.years >= years, `${years}년 이상`) : r(null);
      case 'play': case 'pos': { if (L) return r(null); const role = roleOf(s, p, o.teamId); return r(role === '주전' || (x.k === 'play' && role === '주전 경쟁'), `구단 계획: ${role}`); }
      case 'win': { const rank = L ? null : clubRank(s, o.teamId); return r(rank === null ? null : rank <= 3, `최근 ${rank}위`); }
      case 'pro': return r(true, '프로 입단');
      case 'metro': case 'local': case 'family': { const a = x.k === 'metro' ? '수도권' : areaText(s, p, x.k); return open ? r(!L && CITY[o.teamId] === a, a) : r(CITY[o.teamId] === a ? true : null, a); }
      case 'abroad': return open ? r(!!L, '해외 구단') : r(null);
      case 'stay': { const t = p.teamId ?? p.formerTeam; return t ? r(t === o.teamId, '원소속구단') : r(null); }
      default: return r(null);
    }
  });
}
export const NEED_SCORE = (x: Checked) => (x.ok === null ? 0 : x.ok ? (x.must ? 6 : 5) : x.must ? -18 : -3);
/** 다른 회사 선수가 구단을 고를 때의 끌림. 지역, 순위, 잔류만 본다 */
export function clubPull(s: GameState, p: Player, teamId: string): number {
  let v = 1;
  for (const x of needsOf(s, p)) {
    const ok = x.k === 'metro' ? CITY[teamId] === '수도권' : x.k === 'local' || x.k === 'family' ? CITY[teamId] === areaText(s, p, x.k) : x.k === 'win' ? (clubRank(s, teamId) ?? 9) <= 3 : x.k === 'stay' ? p.formerTeam === teamId : false;
    if (ok) v += x.must ? 0.1 : 0.05;
  }
  return v;
}

/* ---------- 지금 상황: 소속 선수의 프로필과 신뢰도 ---------- */
export function nowNeeds(s: GameState, p: Player): Checked[] {
  const c = p.contract, on = !!c && c.startYear <= s.year && c.endYear >= s.year, home = p.status === '프로', share = home && games(s, p.teamId) >= 25 && !p.injury ? playShare(s, p) : null;
  return needsOf(s, p).map((x) => {
    const r = (ok: boolean | null, why = ''): Checked => ({ ...x, ok, why });
    switch (x.k) {
      case 'pay': return r(!on || !p.rel ? null : p.rel.deal >= 56 ? true : p.rel.deal < 38 ? false : null, '활약에 어울리는 연봉');
      case 'fee': return r(!p.agent ? null : p.agent.fee <= 5 ? true : p.agent.fee > 6 ? false : null, `현재 ${p.agent?.fee}%`);
      case 'long': return r(on ? (c!.endYear > s.year ? true : null) : null, on ? `${c!.endYear}년까지` : '');
      case 'play': return r(share === null ? null : share >= 0.35, '올해 출장');
      case 'pos': return r(share === null ? null : share >= 0.6, '올해 출장');
      case 'metro': case 'local': case 'family': return r(home ? (CITY[p.teamId!] === (x.k === 'metro' ? '수도권' : areaText(s, p, x.k)) ? true : null) : null, x.k === 'metro' ? '수도권' : areaText(s, p, x.k));
      case 'win': { const k = home ? clubRank(s, p.teamId!) : null; return r(k === null ? null : k <= 3 ? true : k >= 8 ? false : null, k ? `현재 구단 ${k}위` : ''); }
      case 'abroad': return r(p.status === '해외' ? true : null, p.status === '해외' ? '해외 구단 소속' : '');
      case 'pro': return r(p.status === '프로' ? true : p.status === '무소속' ? false : null, p.status === '프로' ? '프로 입단' : '아직 구단 없음');
      case 'care': { const i = p.injuries[0]; return r(i && Number(i.from.slice(0, 4)) >= s.year - 1 && i.care ? i.care === 'rest' : null, i?.care === 'rest' ? '충분한 재활' : i?.care ? '서두른 복귀' : ''); }
      case 'ad': return r(liveAds(s, p.id).length ? true : adPull(s, p) >= 45 ? false : null, liveAds(s, p.id).length ? '광고 진행 중' : '진행 중인 광고 없음');
      case 'stay': return r(on ? true : null, on ? '현재 구단 소속' : '');
    }
  });
}
const sign = (s: GameState, p: Player) => needsOf(s, p).map((x) => x.k + (x.must ? '!' : '')).join(',');
export const markNeeds = (s: GameState, p: Player) => { if (p.rel) { p.rel.needs = sign(s, p); p.rel.wed = married(s, p); } };
/** 매달 1일: 조건을 채운 선수의 신뢰가 조금씩 오르고, 삶이나 커리어가 달라지면 바라는 것도 달라진다 */
export function monthlyNeeds(s: GameState) {
  for (const p of clients(s)) {
    if (!p.rel) continue;
    const v = nowNeeds(s, p).reduce((n, x) => n + (x.ok ? 0.3 : x.ok === false ? (x.must ? -0.7 : -0.2) : 0), 0);
    if (v) addTrust(p, v);
    const now = sign(s, p);
    if (p.rel.needs === undefined) { markNeeds(s, p); continue; }
    if (p.rel.needs === now) continue;
    const old = p.rel.needs.replaceAll('!', '').split(','), fresh = needsOf(s, p).filter((x) => !old.includes(x.k)), wed = !p.rel.wed && married(s, p);
    markNeeds(s, p);
    if (fresh.length) addNews(s, '선수', wed ? `${p.name}, 결혼 뒤 달라진 바람` : `${p.name}, 새로 바라는 것이 생겼다`, `이제는 ${josa(fresh.map((x) => NEEDS[x.k].name).join(', '), '을/를')} 중요하게 생각한다.`, { playerId: p.id });
  }
}
