/**
 * 선수 요청. 실제 출장, 연봉, 관계 수치, 부상, 계약 기간을 보고 일어나며 사용자가 고를 때까지 알림함에 남는다.
 * 같은 선택도 성격과 상황에 따라 결과가 다르다. 계약, 지출, 이적은 여기서 저절로 확정되지 않는다.
 */
import { keepTeam } from './clubs';
import type { CupKey, GameState, InboxItem, Personality, Player, Position, RequestKind } from './types';
import { FEE_MIN } from './data/config';
import { partFee } from './agentTerms';
import { teamName } from './data/teams';
import { addDays, addNews, addReputation, addTrust, ageOf, chance, clamp, clients, diffDays, fmtShort, isPitcher, josa, nextId, pick, shuffle, teamSkill, won } from './util';
import { calcOvr, valueOvr } from './value';
import { era, ops } from './stats';
import { married } from './needs';
import { cupDef, fallCup, served, skipIntl } from './intl';
import { ARM, ARM_WHY, type ArmRole, armRole, newArm, setArm } from './arms';
import { gripes, gripeText, isRookie, soothe } from './restless';
import { landLine, landOrder } from './taste';
import { dutyText, MIL, planBlock, setPlan, smView } from './duty';
import { canPay, post } from './finance';
import { effect } from './founding';
import { serviceDays } from './season';
import { addClubRel, addClubSat, addDealSat, addSat, clubRel, fairSalary, games, playShare, relOf, yearPay } from './relations';
import { activeNeg, availableKind, openNegotiation, roleOf } from './negotiation';
import { outlook, POSTING_SEASONS } from './overseas';
import { leave, recruitChance, rivalSign, wishes, type Result } from './recruiting';
import { raider, raidGo, raidPay, raidWord } from './raid';
import { appeal, rivalFee } from './rivals';
import { adPull, liveAds, offerAd } from './ads';

type Data = Record<string, number | string>;
type Fx = Partial<Record<'trust' | 'deal' | 'club' | 'rel' | 'rep' | 'fame', number>>;
interface Option { label: string; hint: string; /** 지금 고를 수 없는 답은 내놓지 않는다 */ can?: (s: GameState, p: Player) => boolean; run: (s: GameState, p: Player, d: Data) => string | { no: string } }
interface Kind { every: number; odds: number; urgent?: boolean; when: (s: GameState, p: Player) => Data | null; title: (p: Player) => string; body: (s: GameState, p: Player, d: Data) => string; options: Record<string, Option> }

const by = (p: Player, m: Partial<Record<Personality, number>>, other: number) => m[p.personality] ?? other;
const NAME: Record<keyof Fx, string> = { trust: '신뢰도', deal: '계약 만족도', club: '구단 만족도', rel: '구단과의 관계', rep: '명성', fame: '인지도' };
/** 변화를 적용하고, 결과를 숨기지 않고 문장으로 알려 준다 */
function fx(s: GameState, p: Player, text: string, f: Fx): string {
  if (f.trust) addTrust(p, f.trust);
  if (f.deal) addDealSat(p, f.deal);
  if (f.club) addClubSat(p, f.club);
  if (f.rel) addClubRel(s, p.teamId, f.rel, `${p.name}의 요청 협의`);
  if (f.rep) addReputation(s, f.rep);
  if (f.fame) p.fame = clamp(p.fame + f.fame, 0, 100);
  const list = (Object.keys(f) as (keyof Fx)[]).filter((k) => f[k]).map((k) => `${NAME[k]} ${f[k]! > 0 ? '+' : ''}${f[k]}`);
  return `${text}${list.length ? ` (${list.join(', ')})` : ''}`;
}
const pull = (s: GameState, p: Player) => (clubRel(s, p.teamId) - 50) / 160 + s.agency.reputation / 400 + effect.club(s) + teamSkill(s) / 700;
const active = (s: GameState, p: Player) => p.status === '프로' && !p.duty?.until && !!p.contract && p.contract.startYear <= s.year && p.contract.endYear >= s.year;
const md = (s: GameState) => s.date.slice(5);
const left = (s: GameState, p: Player) => diffDays(s.date, p.agent!.end);
/** 트레이드할 수 있는 때 */
const tradeTime = (s: GameState) => md(s) <= '07-25' || md(s) >= '11-15';
/** 이적을 원하는 선수와 이적 상담을 시작할 수 없는 까닭 */
export function transferBlock(s: GameState, p: Player): string | null {
  const last = p.rel?.asked.transfer;
  return p.agencyId !== 'me' || !p.rel?.want ? '이적을 원하는 선수만 가능' : !active(s, p) || p.nextContract ? '구단 계약 기간이 아님' : p.injury ? '부상에서 돌아온 뒤 가능' : !tradeTime(s) ? '11월 15일~7월 25일에 가능' : s.inbox.some((i) => i.type === 'request' && i.playerId === p.id) ? '답을 기다리는 상담 있음' : last && diffDays(last, s.date) < 30 ? `${fmtShort(addDays(last, 30))}부터` : null;
}
/** 이적 상담을 먼저 연다. 이적은 상대 구단이 나타난 뒤 다시 승인해야 이뤄진다 */
export function openTransfer(s: GameState, pid: string): Result {
  const p = s.players[pid], b = p ? transferBlock(s, p) : '선수를 찾을 수 없습니다.'; if (b) return { ok: false, msg: b };
  p.rel!.asked.transfer = s.date; push(s, p, 'transfer', {});
  return { ok: true, msg: '처리할 일에 이적 상담이 올라왔습니다.' };
}
const rival = (s: GameState, d: Data) => s.rivals.find((r) => r.id === d.rid);

/** 전력과 포지션이 비슷한 다른 구단의 선수. 두 구단 모두 선수 수가 변하지 않는다 */
export function tradePartner(s: GameState, p: Player): Player | null {
  if (p.duty?.until) return null;
  const list = Object.values(s.players).filter((q) => q.teamId && q.teamId !== p.teamId && q.agencyId !== 'me' && active(s, q) && q.nationality === '대한민국' && !q.nextContract && !q.injury
    && q.pos === p.pos && Math.abs(valueOvr(q) - valueOvr(p)) <= 3.5 && Math.abs(ageOf(s, q) - ageOf(s, p)) <= 6);
  if (!list.length) return null;
  const fav = list.filter((q) => p.favTeams.includes(q.teamId!));
  return pick(s, fav.length ? fav : list);
}

/** 올해 성적이 크게 부진한지. 표본이 충분할 때만 본다 */
export const slumping = (p: Player) => (p.pit ? p.pit.outs >= (p.pos === 'SP' ? 150 : 75) && era(p.pit) > 6.2 : p.bat ? p.bat.pa >= 120 && ops(p.bat) < 0.62 : false);
const NEAR: Partial<Record<Position, Position[]>> = { C: ['1B'], SS: ['2B', '3B'], '2B': ['3B', 'SS'], '3B': ['1B', '2B'], CF: ['LF', 'RF'], LF: ['RF', '1B'], RF: ['LF', '1B'] };
const RANK = { 주전: 3, '주전 경쟁': 2, 백업: 1, 육성: 0 };
/** 지금 팀에서 자리가 막힌 야수가 옮기면 역할이 나아지는 포지션 */
function newSpot(s: GameState, p: Player): Position | null {
  const now = RANK[roleOf(s, p, p.teamId!)];
  if (now > 1) return null;
  const list = (NEAR[p.pos] ?? []).map((pos) => ({ pos, v: RANK[roleOf(s, { ...p, pos, ovr: Math.round(calcOvr(pos, p.ratings)) }, p.teamId!)] })).filter((x) => x.v > now).sort((a, b) => b.v - a.v);
  return list[0]?.pos ?? null;
}
export const REQUESTS: Record<RequestKind, Kind> = {
  play: {
    every: 150, odds: 0.2, title: (p) => `${p.name}, 출전 기회 상담`,
    when: (s, p) => {
      if (!active(s, p) || p.injury || games(s, p.teamId) < 25 || md(s) > '09-20' || (p.favorUntil && p.favorUntil >= s.date)) return null;
      const share = playShare(s, p);
      return p.squad === '2군' ? (p.ovr >= 55 ? { how: '2군' } : null) : p.ovr >= 62 && share < 0.32 ? { how: '벤치' } : null;
    },
    body: (_s, p, d) => (d.how === '2군' ? `OVR ${p.ovr}인데 2군에 머물러 있어 답답해합니다. ${teamName(p.teamId)}에 어떻게 이야기할까요?` : '1군에 있지만 경기에 거의 나서지 못하고 있습니다. 어떻게 도울까요?'),
    options: {
      push: { label: '기용을 강하게 요구', hint: '통하면 크게 만족하지만 구단과 서먹해집니다', run: (s, p) => {
        if (chance(s, clamp(0.4 + pull(s, p) + (p.ovr - 58) * 0.012, 0.15, 0.85))) { p.favorUntil = addDays(s.date, 45); return fx(s, p, '구단이 기회를 약속했습니다.', { trust: by(p, { 야심: 6, 다혈질: 6 }, 4), club: 8, rel: -3 }); }
        return fx(s, p, '구단이 불쾌해하며 거절했습니다.', { trust: by(p, { 다혈질: 2, 야심: 1 }, -2), club: -4, rel: -5 });
      } },
      plan: { label: '기용 계획을 조용히 논의', hint: '구단과의 관계를 지키지만 급한 선수는 답답해합니다', run: (s, p) => {
        if (chance(s, clamp(0.6 + pull(s, p), 0.3, 0.92))) p.favorUntil = addDays(s.date, 21);
        return fx(s, p, '코치진과 앞으로의 기용 계획을 나눴습니다.', { trust: by(p, { 야심: -1, 다혈질: -3, 신중: 3 }, 2), club: 4, rel: 1 });
      } },
      wait: { label: '실력으로 보여 주자고 조언', hint: '묵묵한 선수에게 어울립니다', run: (s, p) => fx(s, p, '지금은 훈련에 집중하기로 했습니다.', { trust: by(p, { 성실: 4, 신중: 2, 낙천: 1, 야심: -4, 다혈질: -5 }, -1) }) },
    },
  },
  salary: {
    every: 240, odds: 0.16, title: (p) => `${p.name}, 연봉에 대한 불만`,
    when: (s, p) => (active(s, p) && !p.nextContract && !activeNeg(s, p.id) && relOf(p).deal < 36 && !relOf(p).promise && yearPay(p) < fairSalary(s, p) * 0.95 ? { last: p.contract!.endYear === s.year ? 1 : 0 } : null),
    body: (s, p, d) => `현재 연봉 ${won(p.contract!.salary)}이 활약에 못 미친다고 느낍니다. 비슷한 선수의 연봉은 ${won(Math.round(fairSalary(s, p) / 100) * 100)} 안팎입니다.${d.last ? '' : ` 계약은 ${p.contract!.endYear}년까지입니다.`}`,
    options: {
      promise: { label: '다음 협상에서 인상을 약속', hint: '지금은 만족하지만, 지키지 못하면 신뢰를 크게 잃습니다', can: (s, p) => p.contract!.endYear <= s.year, run: (s, p) => {
        if (p.contract!.endYear > s.year) return { no: `계약이 ${p.contract!.endYear}년까지라 다음 협상을 약속하기 어렵습니다. 다른 방법을 고르세요.` };
        relOf(p); p.rel!.promise = { kind: 'raise', by: `${s.year + 1}-02-28`, base: p.contract!.salary };
        return fx(s, p, '다음 협상에서 10% 넘게 올리기로 약속했습니다.', { trust: 4, deal: 8 });
      } },
      fee: { label: '우리 수수료를 0.5%p 낮춘다', hint: '확실하게 달래지만 회사 수입이 줄어듭니다', can: (_s, p) => p.agent!.fee - 0.5 >= FEE_MIN, run: (s, p) => {
        if (p.agent!.fee - 0.5 < FEE_MIN) return { no: `수수료가 이미 가장 낮은 ${p.agent!.fee}%입니다.` };
        p.agent!.fee -= 0.5; return fx(s, p, `수수료를 ${p.agent!.fee}%로 낮췄습니다.`, { trust: p.priority === '낮은 수수료' ? 6 : 3, deal: 10 });
      } },
      explain: { label: '구단 사정을 설명한다', hint: '비용이 들지 않지만 야심 있는 선수는 실망합니다', run: (s, p) => fx(s, p, '연봉 체계와 앞으로의 계획을 설명했습니다.', { trust: by(p, { 신중: 2, 의리: 2, 성실: 1, 야심: -5, 다혈질: -5 }, -1), deal: by(p, { 야심: 0, 다혈질: 0 }, 5), rel: 1 }) },
    },
  },
  club: {
    every: 200, odds: 0.2, title: (p) => `${p.name}, 구단과의 불화`,
    when: (s, p) => (active(s, p) && relOf(p).club < 37 && relOf(p).club >= 26 ? {} : null),
    body: (_s, p) => `${teamName(p.teamId)}의 처우에 서운함이 쌓였습니다. 팀 분위기에도 영향을 주고 있습니다.`,
    options: {
      mediate: { label: '구단과 만나 중재', hint: '성공 여부는 구단과의 관계와 인맥에 달려 있습니다', run: (s, p) => (chance(s, clamp(0.5 + pull(s, p), 0.25, 0.9)) ? fx(s, p, '오해를 풀었습니다.', { trust: 2, club: 14, rel: 2 }) : fx(s, p, '서로의 입장만 확인했습니다.', { trust: -1, club: 2 })) },
      side: { label: '공개적으로 선수 편에 선다', hint: '선수는 고마워하지만 구단이 불편해합니다', run: (s, p) => fx(s, p, '선수의 입장을 언론에 밝혔습니다.', { trust: by(p, { 신중: 2, 야심: 7, 다혈질: 8 }, 5), club: -5, rel: -7, fame: 1 }) },
      calm: { label: '시즌에 집중하자고 달랜다', hint: '차분한 선수에게 어울립니다', run: (s, p) => fx(s, p, '당분간 경기에만 집중하기로 했습니다.', { trust: by(p, { 성실: 2, 낙천: 3, 신중: 1, 야심: -3, 다혈질: -4 }, 0), club: by(p, { 야심: 1, 다혈질: 0 }, 5) }) },
    },
  },
  renew: {
    every: 300, odds: 0.1, title: (p) => `${p.name}, 구단과 계약 연장 희망`,
    when: (s, p) => (availableKind(s, p)?.kind === '다년' && !activeNeg(s, p.id) && relOf(p).club >= 60 && valueOvr(p) >= 64 ? {} : null),
    body: (s, p) => `${teamName(p.teamId)}에 오래 남고 싶어 합니다. 현재 계약은 ${s.year}년까지입니다.`,
    options: {
      open: { label: '구단에 다년 계약을 문의', hint: '제안만 받아 봅니다. 계약은 협상 화면에서 직접 승인합니다', run: (s, p) => { const r = openNegotiation(s, p.id); return typeof r === 'string' ? fx(s, p, r, { trust: 1, club: -6 }) : fx(s, p, '구단의 제안이 협상 화면에 도착했습니다.', { trust: 3, club: 3 }); } },
      later: { label: '시즌 뒤에 이야기하자', hint: '성적이 더 좋아지면 유리하지만 애착이 큰 선수는 서운해합니다', run: (s, p) => fx(s, p, '연장 논의를 시즌 뒤로 미뤘습니다.', { trust: by(p, { 의리: -4, 신중: -2, 야심: 2 }, -1), club: -2 }) },
      market: { label: '시장에서 가치를 확인하자', hint: '도전을 즐기는 선수가 좋아합니다', run: (s, p) => fx(s, p, '다른 구단의 평가도 들어 보기로 했습니다.', { trust: by(p, { 야심: 4, 다혈질: 1, 의리: -5, 신중: -3 }, -1), club: -5, rel: -1 }) },
    },
  },
  transfer: {
    every: 150, odds: 0.5, title: (p) => `${p.name}, 이적 희망`,
    when: (s, p) => (active(s, p) && !p.nextContract && !p.injury && relOf(p).exit !== p.teamId && (relOf(p).want || (relOf(p).club < 26 && !isRookie(s, p))) && tradeTime(s) ? {} : null),
    body: (s, p) => `${josa(teamName(p.teamId), '을/를')} 떠나고 싶다고 말합니다. ${gripes(s, p).length ? `쌓인 불만은 ${gripeText(s, p)}입니다.` : '새로운 환경에서 뛰고 싶어 합니다.'} 이대로 두면 신뢰도가 조금씩 떨어집니다.`,
    options: {
      trade: { label: '구단에 트레이드를 요청', hint: '상대 구단이 나타나면 한 번 더 승인을 받습니다', run: (s, p) => {
        const q = chance(s, clamp(0.45 + pull(s, p), 0.2, 0.85)) ? tradePartner(s, p) : null;
        if (!q) return fx(s, p, '구단이 응하지 않았습니다.', { trust: 1, club: -3, rel: -4 });
        push(s, p, 'trade', { qid: q.id, to: q.teamId! });
        return fx(s, p, `${josa(teamName(q.teamId), '이/가')} 관심을 보였습니다. 알림함에서 이적을 승인하거나 취소하세요.`, { trust: 3, rel: -3 });
      } },
      fix: { label: '불만부터 풀어 본다', hint: '활동력 1. 구단과 만나 출전, 대우 문제를 이야기합니다. 구단과의 관계에 달려 있습니다', run: (s, p) => {
        if (s.agency.ap < 1) return { no: '활동력 1이 필요합니다. 월요일에 회복됩니다.' };
        s.agency.ap--; const l = gripes(s, p);
        if (!chance(s, clamp(0.5 + pull(s, p), 0.25, 0.88))) return fx(s, p, '구단에서 뚜렷한 답을 얻지 못했습니다.', { trust: 1, rel: -1 });
        if (l.includes('play')) { p.favorUntil = addDays(s.date, 45); addSat(p, 'play', 10); }
        soothe(p, 6);
        return fx(s, p, `구단이 ${l.includes('play') ? '출전 기회를 더 주기로 하고 ' : ''}선수의 이야기를 받아들였습니다.`, { trust: 3, club: 8, ...(l.includes('deal') ? { deal: 8 } : {}), rel: 1 });
      } },
      stay: { label: '남도록 설득', hint: '정이 많거나 신중한 선수에게 통합니다', run: (s, p) => (soothe(p, by(p, { 의리: 7, 신중: 5, 야심: 1, 다혈질: 1 }, 3)), fx)(s, p, '조금 더 지켜보기로 했습니다.', { trust: by(p, { 의리: 2, 신중: 1, 야심: -6, 다혈질: -6 }, -3), club: by(p, { 의리: 14, 신중: 11 }, 7), rel: 2 }) },
      exit: { label: '계약이 끝나면 새 팀을 찾기로 약속', hint: '앞으로 현 구단과의 재계약을 꺼립니다', run: (s, p) => { relOf(p); p.rel!.exit = p.teamId!; soothe(p, 3); return fx(s, p, '계약을 마친 뒤 새 팀을 찾기로 했습니다.', { trust: 4, club: 3 }); } },
    },
  },
  trade: {
    every: 0, odds: 0, title: (p) => `${p.name} 트레이드 승인`, when: () => null,
    body: (s, p, d) => { const q = s.players[d.qid]; return q ? `${teamName(p.teamId)}의 ${p.name}(OVR ${p.ovr}), ${teamName(String(d.to))}의 ${q.name}(${q.pos}, OVR ${q.ovr}) 선수를 맞바꿉니다. 현재 연봉 계약은 그대로 옮겨 갑니다.` : '상대 선수를 찾을 수 없습니다.'; },
    options: {
      ok: { label: '이적 승인', hint: '바로 새 구단으로 옮깁니다', run: (s, p, d) => {
        const q = s.players[d.qid], from = p.teamId;
        if (!q || q.teamId !== d.to || !active(s, q) || !active(s, p) || q.nextContract || p.nextContract) return fx(s, p, '그사이 상황이 바뀌어 트레이드가 무산됐습니다.', {});
        const to = q.teamId!;
        for (const [x, t] of [[p, to], [q, from!]] as const) { keepTeam(s, x); x.teamId = t; x.contract!.teamId = t; }
        s.negotiations.forEach((n) => { if ((n.playerId === p.id || n.playerId === q.id) && n.status === '진행') n.status = '종료'; });
        delete p.favorUntil; delete p.rel!.exit; delete p.rel!.want; delete p.rel!.woe; p.rel!.play = 50; p.rel!.at = to;
        p.rel!.club = p.favTeams.includes(to) ? 66 : 56;
        addNews(s, '계약', `${p.name}, 트레이드로 ${teamName(to)}행`, `${josa(teamName(from), '은/는')} ${josa(q.name, '을/를')} 받았다.`, { playerId: p.id, teamId: to, mine: true, ev: 'fa_introduction' });
        return fx(s, p, `${josa(teamName(to), '으로/로')} 이적했습니다.`, { trust: 5, rep: 0.4 });
      } },
      no: { label: '취소', hint: '지금 구단에 남습니다', run: (s, p) => fx(s, p, '트레이드를 취소했습니다.', { trust: -3, rel: -1 }) },
    },
  },
  abroad: {
    every: 330, odds: 0.45, title: (p) => `${p.name}, 해외 진출 희망`,
    when: (s, p) => (active(s, p) && !p.nextContract && ageOf(s, p) <= 32 && md(s) >= '10-05' && md(s) <= '11-08' && p.service + (p.regDays + (p.faDays ?? 0) >= serviceDays(s) ? 1 : 0) >= POSTING_SEASONS && landOrder(s, p)[0] !== 'KR' && outlook(s, p).some((o) => o.clubs > 0) ? {} : null),
    body: (s, p) => `더 큰 무대에서 뛰고 싶어 합니다. ${landLine(s, p)}. ${outlook(s, p).filter((o) => o.clubs).map((o) => `${o.name} 구단의 관심 ${o.label}`).join(', ')}.`,
    options: {
      support: { label: '올겨울 포스팅을 약속', hint: '12월 15일까지 신청하지 않으면 신뢰를 크게 잃습니다', run: (s, p) => { relOf(p); p.rel!.promise = { kind: 'abroad', by: `${s.year}-12-15`, base: 0 }; return fx(s, p, '11월 10일부터 선수 화면의 계약 관리에서 포스팅을 신청할 수 있습니다.', { trust: 5, rel: -2 }); } },
      delay: { label: '1년 더 준비하자', hint: '구단은 반기지만 야심 있는 선수는 실망합니다', run: (s, p) => fx(s, p, '내년에 다시 이야기하기로 했습니다.', { trust: by(p, { 야심: -7, 다혈질: -4, 신중: 1, 성실: 0 }, -2), rel: 2 }) },
      home: { label: '국내 FA가 낫다고 설득', hint: '선수의 성향에 따라 반응이 크게 다릅니다', run: (s, p) => fx(s, p, '국내에서 가치를 더 키우기로 했습니다.', { trust: by(p, { 야심: -9, 신중: 2, 낙천: 0 }, -3), club: 3, rel: 3 }) },
    },
  },
  rehab: {
    every: 0, odds: 0.9, urgent: true, title: (p) => `${p.name}, 재활 상담`,
    when: (s, p) => (p.injury && diffDays(s.date, p.injury.until) >= 40 && !p.injuries[0]?.care && p.injuries[0]?.from !== relOf(p).asked.rehabOf ? { from: p.injuries[0]?.from ?? '', cost: 300 + Math.round(diffDays(s.date, p.injury.until) / 10) * 40 } : null),
    body: (s, p, d) => `${josa(p.injury?.name ?? '부상', '으로/로')} 치료 중입니다. 복귀 예정일은 ${p.injury?.until ?? s.date}이고, 외부 재활센터 비용은 ${won(Number(d.cost))}입니다.`,
    options: {
      rest: { label: '완치될 때까지 쉬게 한다', hint: '복귀가 늦어지지만 후유증이 줄어듭니다', run: (s, p) => { heal(s, p, 1.15, 'rest'); return fx(s, p, '서두르지 않기로 했습니다.', { trust: by(p, { 야심: -1, 다혈질: 0, 신중: 5 }, 3), club: -2, rel: -2 }); } },
      center: { label: '외부 재활센터 지원', hint: '회사 비용으로 회복을 돕습니다', run: (s, p, d) => {
        const c = Number(d.cost); if (!canPay(s, c)) return { no: `재활 비용이 ${won(c - s.agency.cash)} 부족합니다.` };
        post(s, `rehab:${p.id}:${d.from}`, '훈련·재활 지원', -c, `${p.name} 외부 재활`, p.id); heal(s, p, 0.88, 'rest');
        return fx(s, p, '전문 재활을 시작했습니다.', { trust: 6, rel: 1 });
      } },
      rush: { label: '구단과 조기 복귀를 협의', hint: '빨리 돌아오지만 다시 다칠 수 있습니다', run: (s, p) => { heal(s, p, 0.78, 'rush'); return fx(s, p, '복귀 일정을 앞당겼습니다.', { trust: by(p, { 야심: 3, 다혈질: 2, 신중: -5 }, -1), club: 5, rel: 3 }); } },
    },
  },
  national: {
    every: 300, odds: 0.35, title: (p) => `${p.name}, 국제대회 참가 상담`,
    when: (s, p) => (md(s) >= '11-02' && md(s) <= '11-11' && !p.injury && p.awards.includes(`${s.year} 국가대표`) ? {} : null),
    body: (s, p) => `국가대표로 뽑혀 11월 12일에 시작하는 ${fallCup(s.year).name}에 부름을 받았습니다. ${p.teamId ? `${josa(teamName(p.teamId), '은/는')} 휴식을 바랍니다.` : ''}`,
    options: {
      join: { label: '참가를 권한다', hint: '이름을 알릴 기회지만 구단이 걱정합니다', run: (s, p) => fx(s, p, '태극마크를 달고 국제대회에 나가기로 했습니다.', { trust: by(p, { 신중: 0, 야심: 4 }, 2), fame: 3, rep: 0.3, club: -2, rel: -2 }) },
      rest: { label: '휴식을 권한다', hint: '대회에 나가지 않습니다. 구단이 반기지만 아쉬워하는 선수도 있습니다', run: (s, p) => { skipIntl(s, p); return fx(s, p, '정중히 양해를 구하고 회복에 전념하기로 했습니다.', { trust: by(p, { 야심: -5, 다혈질: -3, 신중: 3 }, 0), fame: -1, club: 4, rel: 3 }); } },
    },
  },
  // 대표를 발표한 날에만 온다. 답하지 않으면 그대로 참가한다
  cup: {
    every: 9999, odds: 0, title: (p) => `${p.name}, 대표팀 합류 상담`, when: () => null,
    body: (s, p, d) => { const c = cupDef({ k: (d.k ?? 'og') as CupKey }), at = `${s.year}-${c.days[0]}`; return `${s.year} ${c.name} 대표로 뽑혔습니다. 대회는 ${fmtShort(at)}부터 ${fmtShort(`${s.year}-${c.days.at(-1)}`)}까지이고, 시즌 중이면 그동안 구단 경기에 나오지 않습니다.${c.free && !served(s, p) ? ` ${c.free === 1 ? '금메달을' : '동메달 이상을'} 따면 병역 특례를 받습니다.` : ''} ${fmtShort(addDays(at, -3))}까지 답하지 않으면 그대로 참가합니다.`; },
    options: {
      join: { label: '참가를 권한다', hint: '이름을 알리고, 메달이 걸린 대회라면 병역 특례도 노릴 수 있습니다', run: (s, p) => fx(s, p, '태극마크를 달기로 했습니다.', { trust: by(p, { 신중: 1, 야심: 4 }, 2), fame: 2, club: -1 }) },
      rest: { label: '휴식을 권한다', hint: '대표팀에서 빠집니다. 병역을 마치지 않은 선수는 특례 기회를 놓쳐 크게 아쉬워합니다', run: (s, p, d) => { const c = cupDef({ k: (d.k ?? 'og') as CupKey }); skipIntl(s, p, c.k); return fx(s, p, '정중히 양해를 구하고 대표팀에서 빠지기로 했습니다.', { trust: c.free && !served(s, p) ? -7 : by(p, { 야심: -4, 다혈질: -3, 신중: 2 }, -1), club: 3, rel: 2 }); } },
    },
  },
  duty: {
    every: 9999, odds: 0, title: (p) => `${p.name}, 병역 상담`, when: () => null,
    body: (s, p) => { const age = ageOf(s, p), sm = planBlock(s, p, 'SM'); return `${age}세, ${dutyText(s, p)}입니다. ${sm ? '' : `상무 합격 전망은 '${smView(s, p)}'입니다. ${age === MIL.smAge ? '상무에 지원할 수 있는 마지막 해입니다. ' : ''}`}${age >= MIL.last ? '올해 12월 1일에는 반드시 입대해야 합니다. ' : ''}입대하면 18개월 동안 연봉과 수수료가 없고, 구단 계약은 멈췄다가 전역 뒤 이어집니다. 올해 끝나는 계약은 같은 연봉으로 전역하는 해까지 이어집니다.`; },
    options: {
      sm: { label: '상무에 지원한다', hint: '11월 20일 발표, 12월 1일 입대. 퓨처스리그에서 뛰며 실력을 이어 갑니다', can: (s, p) => !planBlock(s, p, 'SM'), run: (s, p) => { const r = setPlan(s, p.id, 'SM'); return r.ok ? fx(s, p, r.msg, { trust: 1 }) : { no: r.msg }; } },
      army: { label: '현역으로 입대한다', hint: '12월 1일 입대. 경기에 나서지 못해 실력이 늘지 않지만 일찍 마칠 수 있습니다', can: (s, p) => !planBlock(s, p, 'army'), run: (s, p) => { const r = setPlan(s, p.id, 'army'); return r.ok ? fx(s, p, r.msg, { trust: by(p, { 신중: 1, 야심: -2 }, 0) }) : { no: r.msg }; } },
      later: { label: '한 해 더 미룬다', hint: '올림픽이나 아시안게임 메달로 특례를 노릴 수 있습니다. 28세가 되는 해에는 입대해야 합니다', can: (s, p) => ageOf(s, p) < MIL.last, run: (s, p) => fx(s, p, '내년 가을에 다시 이야기하기로 했습니다.', { trust: by(p, { 야심: 1, 신중: -1 }, 0) }) },
    },
  },
  ad: {
    every: 330, odds: 0.05, title: (p) => `${p.name}, 광고 활동 희망`,
    when: (s, p) => (adPull(s, p) >= 32 && !liveAds(s, p.id).length && (p.status === '프로' || p.status === '해외') && !s.inbox.some((i) => i.type === 'sponsor' && i.playerId === p.id) ? {} : null),
    body: (_s, p) => `인지도 ${p.fame}입니다. 야구장 밖에서도 얼굴을 알리고 싶어 합니다.`,
    options: {
      seek: { label: '광고주를 찾아본다', hint: '활동력 1을 씁니다. 못 찾으면 실망합니다', run: (s, p) => {
        if (s.agency.ap < 1) return { no: '이번 주 활동력이 부족합니다. 월요일에 회복됩니다.' };
        s.agency.ap--;
        return chance(s, clamp(0.45 + adPull(s, p) / 250 + effect.sponsor(s), 0.3, 0.9)) && offerAd(s, p) ? fx(s, p, '제안이 알림함에 도착했습니다. 승인해야 계약됩니다.', { trust: 2 }) : fx(s, p, '이번에는 나서는 기업이 없었습니다.', { trust: -2 });
      } },
      focus: { label: '지금은 야구에 집중하자', hint: '훈련을 중시하는 선수는 수긍합니다', run: (s, p) => fx(s, p, '시즌 준비에 집중하기로 했습니다.', { trust: by(p, { 성실: 3, 신중: 2, 야심: -4, 낙천: -3 }, -2), club: 2, rel: 1 }) },
      good: { label: '유소년 야구 봉사부터 하자', hint: '당장 돈은 안 되지만 평판이 오릅니다', run: (s, p) => fx(s, p, '유소년 야구 교실에 참여했습니다.', { trust: by(p, { 의리: 3, 낙천: 2, 야심: -3 }, 0), fame: 1, rep: 0.4 }) },
    },
  },
  doubt: {
    every: 90, odds: 0.3, urgent: true, title: (p) => `${p.name}, 재계약 고민`,
    when: (s, p) => (left(s, p) <= 100 && left(s, p) >= 25 && p.trust >= 30 && p.trust < 68 && !p.promised ? {} : null),
    body: (s, p) => `우리와의 계약이 ${left(s, p)}일 남았습니다. 계속 함께할지 고민하고 있습니다.`,
    options: {
      listen: { label: '원하는 조건을 듣는다', hint: '조건을 말하면 7일 안에 그대로 계약할 수 있습니다', run: (s, p) => {
        const w = wishes(s, p);
        if (!chance(s, clamp(recruitChance(s, p, w.fee, w.years) + 0.1, 0.05, 0.95))) return fx(s, p, '아직 마음을 정하지 못했다고 합니다.', { trust: 1 });
        p.promised = { fee: Math.max(FEE_MIN, w.fee - 0.5), years: w.years, date: s.date };
        return fx(s, p, `수수료 ${p.promised.fee}%, ${w.years}년이면 재계약하겠다고 합니다. 선수 화면에서 7일 안에 제안하세요.`, { trust: 2 });
      } },
      vision: { label: '앞으로의 커리어 계획을 보여 준다', hint: '큰 목표가 있는 선수에게 통합니다', run: (s, p) => fx(s, p, '몇 년 뒤의 모습까지 함께 그렸습니다.', { trust: by(p, { 야심: 6, 성실: 4, 신중: 4, 낙천: 2, 다혈질: 1 }, 2) + (p.priority === '장기 동행' ? 2 : 0) }) },
      space: { label: '시간을 주고 기다린다', hint: '재촉을 싫어하는 선수가 고마워합니다', run: (s, p) => fx(s, p, '결정을 재촉하지 않기로 했습니다.', { trust: by(p, { 신중: 5, 의리: 4, 야심: -3, 다혈질: -3 }, 1) }) },
    },
  },
  retire: {
    every: 330, odds: 0.4, title: (p) => `${p.name}, 은퇴 고민`,
    when: (s, p) => (ageOf(s, p) >= 35 && md(s) >= '09-05' && md(s) <= '11-01' && (p.status === '무소속' || (p.status === '프로' && !!p.contract && p.contract.endYear <= s.year && !p.nextContract)) ? {} : null),
    body: (s, p) => `${ageOf(s, p)}세, 올 시즌을 마지막으로 유니폼을 벗을지 묻습니다.`,
    options: {
      end: { label: '은퇴를 함께 준비한다', hint: '11월 6일에 은퇴합니다. 되돌릴 수 없습니다', run: (s, p) => { relOf(p); p.rel!.farewell = s.year; return fx(s, p, '마지막 시즌을 정중히 마무리하기로 했습니다.', { trust: by(p, { 야심: -2, 의리: 6 }, 4), rep: 0.5, rel: 2 }); } },
      keep: { label: '1년 더 뛰자고 설득', hint: '현역 의지가 강해지지만 구단의 선택은 별개입니다', run: (s, p) => { relOf(p); p.rel!.keepOn = s.year; return fx(s, p, '한 번 더 도전하기로 했습니다.', { trust: by(p, { 야심: 4, 성실: 3, 낙천: 3, 신중: -3 }, 0) }); } },
      wait: { label: '시즌이 끝난 뒤 정하자', hint: '결정을 선수에게 맡깁니다', run: (s, p) => fx(s, p, '남은 경기에 집중하기로 했습니다.', { trust: by(p, { 신중: 2, 다혈질: -2 }, 0) }) },
    },
  },
  poach: {
    every: 150, odds: 0.22, urgent: true, title: (p) => `${p.name}, 다른 에이전시의 영입 제안`,
    when: (s, p) => {
      if (left(s, p) > 118 || left(s, p) < 7 || p.trust >= 82 || p.promised) return null;
      const list = s.rivals.filter((r) => r.reputation >= Math.min(55, p.fame * 0.6)).map((r) => ({ r, fee: rivalFee(s, r, p) })).map((x) => ({ ...x, v: appeal(s, p, x.r, x.fee) })).sort((a, b) => b.v - a.v).slice(0, 5);
      if (!list.length) return null;
      const x = pick(s, list);
      return { rid: x.r.id, fee: x.fee };
    },
    body: (s, p, d) => `${josa(rival(s, d)?.name ?? '경쟁 에이전시', '이/가')} 수수료 ${d.fee}%를 제시했습니다. 우리와의 계약은 ${p.agent!.end}까지이고 수수료는 ${p.agent!.fee}%입니다. 계약 기간에는 떠나지 않습니다.`,
    options: {
      match: { label: '조건을 맞춰 재계약을 제안', hint: '받아들이면 7일 안에 서명할 수 있습니다. 수입은 줄어듭니다', run: (s, p, d) => {
        const w = wishes(s, p), fee = Math.max(FEE_MIN, Math.min(p.agent!.fee, Number(d.fee)));
        if (!chance(s, clamp(recruitChance(s, p, fee, w.years) + 0.12, 0.05, 0.96))) { suitor(s, p, d); return fx(s, p, '생각할 시간이 필요하다고 합니다.', { trust: -1 }); }
        p.promised = { fee, years: w.years, date: s.date };
        return fx(s, p, `수수료 ${fee}%, ${w.years}년에 재계약하겠다고 합니다. 선수 화면에서 7일 안에 제안하세요.`, { trust: p.priority === '낮은 수수료' ? 4 : 1 });
      } },
      show: { label: '함께한 성과로 설득', hint: '신뢰가 두터울수록 잘 통합니다', run: (s, p, d) => { if (chance(s, clamp((p.trust - 25) / 60 + s.agency.reputation / 400, 0.1, 0.95))) { delete p.rel?.suitor; return fx(s, p, '우리와 이룬 것들을 떠올리며 제안을 물리쳤습니다.', { trust: 5 }); } suitor(s, p, d); return fx(s, p, '마음이 흔들린 채로 돌아갔습니다.', { trust: -3 }); } },
      free: { label: '선수의 선택에 맡긴다', hint: '존중받는다고 느끼는 선수도, 서운해하는 선수도 있습니다', run: (s, p, d) => { const t = by(p, { 의리: 5, 신중: 2, 야심: -5, 다혈질: -4 }, 0); if (t <= 0) suitor(s, p, d); return fx(s, p, '충분히 비교해 보라고 했습니다.', { trust: t }); } },
    },
  },
  raid: {
    every: 200, odds: 0.12, urgent: true, title: (p) => `${p.name}, 다른 에이전시의 접근`,
    when: (s, p) => { const x = raider(s, p); return x && { rid: x.rid, fee: x.fee, by: x.by }; },
    body: (s, p, d) => `${josa(rival(s, d)?.name ?? '경쟁 에이전시', '이/가')} 계약 기간이 남은 선수에게 수수료 ${d.fee}%로 함께하자고 제안했습니다. ${raidWord(s, p)} ${fmtShort(String(d.by))}에 마음을 정합니다. 떠나면 이적 보상금 ${won(raidPay(s, p))}을 받습니다.`,
    options: {
      care: { label: '직접 만나 부족했던 점을 사과한다', hint: '활동력 2. 신뢰도가 크게 회복되고 마음을 돌릴 가장 좋은 방법입니다', run: (s, p) => { if (s.agency.ap < 2) return { no: '활동력 2가 필요합니다. 월요일에 회복됩니다.' }; s.agency.ap -= 2; if (p.rel?.raid) p.rel.raid.held = 0.18; return fx(s, p, '오래 이야기를 나누며 앞으로의 계획을 약속했습니다. 결정일까지 계속 관심을 보여 주세요.', { trust: by(p, { 의리: 11, 낙천: 10, 다혈질: 6 }, 8) }); } },
      fee: { label: '제시한 수수료에 맞춘다', hint: '지금부터 수수료가 내려갑니다. 조건을 중요하게 여기는 선수에게 통합니다', can: (_s, p) => !!p.rel?.raid && p.rel.raid.fee < (p.agent?.fee ?? 0), run: (s, p, d) => { if (!p.agent) return { no: '에이전트 계약이 없습니다.' }; p.agent.fee = Math.min(p.agent.fee, Number(d.fee)); if (p.rel?.raid) p.rel.raid.held = p.priority === '낮은 수수료' ? 0.3 : 0.14; return fx(s, p, `수수료를 ${p.agent.fee}%로 낮췄습니다. 결정일까지 기다립니다.`, { trust: p.priority === '낮은 수수료' ? 6 : 3, deal: 5 }); } },
      support: { label: '전담 관리와 훈련 지원을 약속한다', hint: '회사 비용 300만 원. 관리에 불만이 있던 선수가 반깁니다', run: (s, p) => { const c = 300; if (!canPay(s, c)) return { no: `비용이 ${won(c - s.agency.cash)} 부족합니다.` }; post(s, `raidcare:${p.id}:${s.date}`, '선수 관리비', -c, `${p.name} 전담 관리 지원`, p.id); if (p.rel?.raid) p.rel.raid.held = p.priority === '세심한 관리' ? 0.28 : 0.16; return fx(s, p, '트레이너와 담당 직원을 붙이기로 했습니다. 결정일까지 기다립니다.', { trust: 5 }); } },
      hold: { label: '남은 계약을 지켜 달라고 한다', hint: '비용은 없지만 선수가 답답해할 수 있습니다', run: (s, p) => { if (p.rel?.raid) p.rel.raid.held = 0.06; return fx(s, p, '계약의 의미를 설명했습니다. 결정일까지 기다립니다.', { trust: by(p, { 의리: 2, 신중: 1, 다혈질: -3, 야심: -2 }, -1) }); } },
      go: { label: '보상금을 받고 보내 준다', hint: '바로 떠납니다. 되돌릴 수 없습니다', run: (s, p) => { if (!p.rel?.raid) return fx(s, p, '이미 마음을 정했습니다.', {}); return `${raidGo(s, p, '서로의 앞날을 응원하며 합의했습니다.')}. 업계 소식에서 정산 내용을 볼 수 있습니다.`; } },
    },
  },
  first: {
    every: 9999, odds: 0.9, title: (p) => `${p.name}, 첫 프로 계약의 기쁨`,
    when: (s, p) => (p.story?.some((x) => x.k === 'pro' && diffDays(x.d, s.date) <= 45) ? {} : null),
    body: () => '꿈꾸던 프로 유니폼을 입게 됐습니다. 첫걸음을 어떻게 함께할지 묻습니다.',
    options: {
      family: { label: '가족과 함께 축하한다', hint: '정이 많은 선수가 오래 기억합니다', run: (s, p) => fx(s, p, '가족과 함께 첫 계약을 축하했습니다.', { trust: by(p, { 의리: 6, 낙천: 5, 야심: 2 }, 4) }) },
      plan: { label: '1군까지의 계획을 세운다', hint: '성실하고 목표가 큰 선수에게 어울립니다', run: (s, p) => fx(s, p, '1군에 오르기까지의 목표를 함께 정했습니다.', { trust: by(p, { 성실: 6, 야심: 6, 신중: 5, 낙천: 2 }, 3) }) },
      press: { label: '언론에 소개한다', hint: '이름을 알리지만 부담스러워하는 선수도 있습니다', run: (s, p) => fx(s, p, '신인 인터뷰로 팬들에게 첫인사를 했습니다.', { trust: by(p, { 야심: 3, 낙천: 3, 신중: -2 }, 1), fame: 2 }) },
    },
  },
  breakout: {
    every: 9999, odds: 0.35, title: (p) => `${p.name}, 주전으로 도약`,
    when: (s, p) => (active(s, p) && p.squad === '1군' && !p.injury && ageOf(s, p) <= 27 && p.service <= 4 && games(s, p.teamId) >= 40 && playShare(s, p) >= 0.6 && !slumping(p) ? {} : null),
    body: (_s, p) => `${teamName(p.teamId)}에서 꾸준히 기회를 받고 있습니다. 높아진 관심을 어떻게 활용할까요?`,
    options: {
      focus: { label: '경기에만 집중하게 돕는다', hint: '구단이 반깁니다', run: (s, p) => fx(s, p, '외부 일정을 줄이고 경기에 집중했습니다.', { trust: by(p, { 성실: 4, 신중: 4, 야심: 0 }, 2), club: 3, rel: 1 }) },
      media: { label: '인터뷰를 늘린다', hint: '인지도가 오르지만 피곤해하는 선수도 있습니다', run: (s, p) => fx(s, p, '새 얼굴로 여러 매체에 소개됐습니다.', { trust: by(p, { 야심: 4, 낙천: 3, 신중: -2, 성실: -1 }, 1), fame: 4 }) },
      role: { label: '구단에 주전 자리를 확인받는다', hint: '선수는 든든해하지만 구단은 부담스러워합니다', run: (s, p) => fx(s, p, '구단과 앞으로의 기용 계획을 확인했습니다.', { trust: by(p, { 야심: 5, 다혈질: 4 }, 3), club: 1, rel: -2 }) },
    },
  },
  award: {
    every: 330, odds: 0.6, title: (p) => `${p.name}, 개인상 수상`,
    when: (s, p) => (md(s) >= '11-02' && md(s) <= '12-20' && p.awards.some((a) => a.startsWith(`${s.year} `) && !/국가대표|영구결번/.test(a)) ? { t: p.awards.filter((a) => a.startsWith(`${s.year} `) && !/국가대표|영구결번/.test(a)).map((a) => a.slice(5)).slice(0, 2).join(', ') } : null),
    body: (_s, _p, d) => `${d.t ?? '개인상'} 수상으로 최고의 한 해를 보냈습니다. 기쁨을 어떻게 나눌까요?`,
    options: {
      fans: { label: '팬들과 만나는 자리를 연다', hint: '인지도와 명성이 오릅니다', run: (s, p) => fx(s, p, '팬 사인회에서 수상의 기쁨을 나눴습니다.', { trust: by(p, { 낙천: 4, 신중: 0 }, 2), fame: 3, rep: 0.3 }) },
      thank: { label: '구단과 동료에게 공을 돌린다', hint: '구단과의 관계가 좋아집니다', run: (s, p) => fx(s, p, '동료들에게 감사를 전했습니다.', { trust: by(p, { 의리: 5, 성실: 3, 야심: -1 }, 2), club: 4, rel: 3 }) },
      raise: { label: '연봉 협상 자료로 준비한다', hint: '선수는 기대하지만 구단은 긴장합니다', run: (s, p) => fx(s, p, '수상 실적을 협상 자료로 정리했습니다.', { trust: by(p, { 야심: 5, 다혈질: 4, 의리: 0 }, 2), deal: 4, rel: -1 }) },
    },
  },
  family: {
    every: 9999, odds: 0.5, title: (p) => `${p.name}, 결혼 소식`,
    when: (s, p) => (md(s) >= '11-10' && md(s) <= '12-28' && married(s, p) && !married({ year: s.year - 1 }, p) ? {} : null),
    body: () => '올겨울 결혼을 앞두고 있습니다. 에이전시가 도울 일이 있을까요?',
    options: {
      gift: { label: '신혼집과 이사를 지원한다', hint: '회사 비용 200만 원', run: (s, p) => { const c = 200; if (!canPay(s, c)) return { no: `비용이 ${won(c - s.agency.cash)} 부족합니다.` }; post(s, `family:${p.id}:${s.date}`, '선수 관리비', -c, `${p.name} 신혼집 이사 지원`, p.id); return fx(s, p, '신혼집 마련을 도왔습니다.', { trust: by(p, { 의리: 8 }, 6) }); } },
      time: { label: '비시즌 일정을 비워 준다', hint: '가족과 보낼 시간을 줍니다', run: (s, p) => fx(s, p, '광고와 행사 일정을 뒤로 미뤘습니다.', { trust: by(p, { 신중: 4, 의리: 4, 야심: 1 }, 3), fame: -1 }) },
      news: { label: '축하 소식을 알린다', hint: '팬들이 반기지만 조용히 지내고 싶은 선수도 있습니다', run: (s, p) => fx(s, p, '팬들의 축하를 받았습니다.', { trust: by(p, { 낙천: 4, 야심: 3, 신중: -3 }, 1), fame: 2 }) },
    },
  },
  fans: {
    every: 500, odds: 0.05, title: (p) => `${p.name}, 높아진 인기`,
    when: (s, p) => (active(s, p) && p.fame >= 42 && !p.injury ? {} : null),
    body: (_s, p) => `인지도가 ${p.fame}까지 올랐습니다. 팬들의 관심에 어떻게 답할까요?`,
    options: {
      meet: { label: '팬 행사를 연다', hint: '활동력 1을 씁니다', run: (s, p) => { if (s.agency.ap < 1) return { no: '이번 주 활동력이 부족합니다. 월요일에 회복됩니다.' }; s.agency.ap--; return fx(s, p, '팬들과 즐거운 시간을 보냈습니다.', { trust: by(p, { 낙천: 4, 신중: -1 }, 2), fame: 3 }); } },
      give: { label: '이름을 건 기부에 나선다', hint: '회사의 명성도 함께 오릅니다', run: (s, p) => fx(s, p, '유소년 야구에 기부했습니다.', { trust: by(p, { 의리: 4, 야심: -1 }, 2), rep: 0.3, fame: 1 }) },
      quiet: { label: '사생활을 지켜 준다', hint: '조용한 선수가 고마워합니다', run: (s, p) => fx(s, p, '지나친 관심에서 선수를 보호했습니다.', { trust: by(p, { 신중: 5, 성실: 4, 야심: -3, 낙천: -1 }, 1) }) },
    },
  },
  slump: {
    every: 200, odds: 0.25, title: (p) => `${p.name}, 성적 부진으로 고민`,
    when: (s, p) => (active(s, p) && !p.injury && games(s, p.teamId) >= 40 && md(s) <= '09-10' && slumping(p) ? {} : null),
    body: (_s, p) => (p.pit ? `올해 ERA ${josa(era(p.pit).toFixed(2), '으로/로')} 고전하고 있습니다. 자신감을 잃은 모습입니다.` : p.bat ? `올해 OPS ${josa(ops(p.bat).toFixed(3), '으로/로')} 고전하고 있습니다. 자신감을 잃은 모습입니다.` : '성적이 오르지 않아 자신감을 잃은 모습입니다.'),
    options: {
      coach: { label: '심리 상담을 지원한다', hint: '회사 비용 150만 원. 경기력 기복을 가라앉힙니다', run: (s, p) => { const c = 150; if (!canPay(s, c)) return { no: `비용이 ${won(c - s.agency.cash)} 부족합니다.` }; post(s, `mind:${p.id}:${s.date}`, '훈련·재활 지원', -c, `${p.name} 심리 상담`, p.id); p.form = Math.max(p.form, 0); return fx(s, p, '상담을 받으며 마음을 다잡았습니다.', { trust: 4 }); } },
      talk: { label: '직접 만나 이야기를 듣는다', hint: '활동력 1을 씁니다', run: (s, p) => { if (s.agency.ap < 1) return { no: '이번 주 활동력이 부족합니다. 월요일에 회복됩니다.' }; s.agency.ap--; return fx(s, p, '오래 이야기를 나누며 부담을 덜었습니다.', { trust: by(p, { 의리: 5, 낙천: 4, 야심: 1 }, 3) }); } },
      trust: { label: '스스로 이겨 내도록 믿고 기다린다', hint: '간섭을 싫어하는 선수에게 통합니다', run: (s, p) => fx(s, p, '묵묵히 응원하기로 했습니다.', { trust: by(p, { 성실: 3, 다혈질: 2, 의리: -2, 신중: -1 }, 0) }) },
    },
  },
  move: {
    every: 700, odds: 0.12, title: (p) => (isPitcher(p) ? `${p.name}, 투수 보직 변경 제안` : `${p.name}, 포지션 변경 고민`),
    when: (s, p) => {
      if (isPitcher(p)) { if (!active(s, p) || p.injury || p.nextContract) return null; const off = md(s) <= '03-10' || md(s) >= '11-05', to = newArm(s, p); return to && (off || (to === 'CL' && md(s) <= '08-31')) ? { to } : null; }
      if (!active(s, p) || p.injury || p.nextContract || ageOf(s, p) < 23 || ageOf(s, p) > 33 || (md(s) > '03-10' && md(s) < '11-05')) return null; const to = newSpot(s, p); return to ? { to } : null; },
    body: (_s, p, d) => isPitcher(p) ? `${josa(teamName(p.teamId), '이/가')} 보직 변경을 제안했습니다. ${ARM[armRole(p)]} 대신 ${josa(ARM[d.to as ArmRole] ?? '다른 보직', '을/를')} 맡는 내용입니다. ${ARM_WHY[d.to as ArmRole] ?? ''}` : `${teamName(p.teamId)}에는 같은 자리에 좋은 선수가 많습니다. ${p.pos} 대신 ${d.to ?? '다른'} 자리를 맡으면 기회가 늘 수 있습니다.`,
    options: {
      go: { label: '새 자리에 도전', hint: '야수는 구단이 받아들이면 바뀌고 수비 능력이 조금 떨어집니다. 투수는 승인하면 바로 바뀌고 선발은 정신력, 불펜은 체력이 조금 떨어집니다', run: (s, p, d) => {
        if (isPitcher(p)) {
          const arm = d.to as ArmRole;
          if (!ARM[arm] || !active(s, p) || armRole(p) === arm) return fx(s, p, '그사이 팀 사정이 바뀌어 없던 일이 됐습니다.', {});
          const old = ARM[armRole(p)]; setArm(p, arm);
          addNews(s, '선수', `${p.name}, ${arm === 'CL' ? '마무리 낙점' : `${ARM[arm]} 전환`}`, `${josa(teamName(p.teamId), '과/와')} 논의해 ${old}에서 보직을 바꾸고 새 역할을 준비한다.`, { playerId: p.id });
          return fx(s, p, arm === 'CL' ? '마무리를 맡기로 했습니다. 부진하면 다른 투수에게 자리를 내줄 수 있습니다.' : `${ARM[arm]} 투수로 옮겼습니다. 새 보직에서 OVR은 ${p.ovr}입니다.`, { trust: 3, club: 4 });
        }
        const to = d.to as Position | undefined;
        if (!to || !NEAR[p.pos]?.includes(to) || !active(s, p)) return fx(s, p, '그사이 팀 사정이 바뀌어 없던 일이 됐습니다.', {});
        if (!chance(s, clamp(0.65 + pull(s, p), 0.35, 0.92))) return fx(s, p, '구단은 지금 자리에서 경쟁하기를 바랍니다.', { trust: 1, club: -2 });
        const r = p.ratings as { defense: number }, was = p.ovr, from = p.pos;
        r.defense = Math.max(20, r.defense - 4); p.pos = to; p.ovr = Math.round(calcOvr(to, p.ratings)); p.pot = Math.max(p.ovr, Math.min(99, p.pot + p.ovr - was)); if (p.yr) p.yr.v += p.ovr - was;
        addNews(s, '선수', `${p.name}, ${to}로 포지션 변경`, `${josa(teamName(p.teamId), '과/와')} 논의해 ${from}에서 자리를 옮기고 새 경쟁을 시작한다.`, { playerId: p.id });
        return fx(s, p, `${to}로 자리를 옮겼습니다. 새 자리에서 OVR은 ${p.ovr}입니다.`, { trust: 3, club: 4 });
      } },
      stay: { label: '지금 자리에서 경쟁', hint: '자부심이 강한 선수가 좋아합니다', run: (s, p) => fx(s, p, '지금 자리에서 승부를 보기로 했습니다.', { trust: by(p, { 야심: 4, 다혈질: 3, 성실: 2, 신중: -1 }, 1) }) },
      later: { label: '한 시즌 더 지켜본다', hint: '신중한 선수에게 어울립니다', run: (s, p) => fx(s, p, '시즌을 치르며 다시 생각하기로 했습니다.', { trust: by(p, { 신중: 3, 다혈질: -3, 야심: -2 }, 0) }) },
    },
  },
  crisis: {
    every: 120, odds: 0.6, urgent: true, title: (p) => `${p.name}, 에이전트 계약 해지 요구`,
    when: (_s, p) => (p.trust < 20 ? {} : null),
    body: (s, p) => `더는 믿기 어렵다며 계약을 끝내자고 합니다. 남은 계약은 ${left(s, p)}일이고, 우리가 동의하지 않으면 계약은 유지됩니다.`,
    options: {
      sorry: { label: '사과하고 관리 계획을 다시 세운다', hint: '활동력 2를 씁니다. 마음을 돌릴 가장 확실한 방법입니다', run: (s, p) => { if (s.agency.ap < 2) return { no: '활동력 2가 필요합니다. 월요일에 회복됩니다.' }; s.agency.ap -= 2; return fx(s, p, '부족했던 점을 인정하고 새 계획을 약속했습니다.', { trust: by(p, { 다혈질: 9, 의리: 14, 낙천: 14 }, 11) }); } },
      part: { label: '합의하고 계약을 끝낸다', hint: '선수가 떠납니다. 되돌릴 수 없습니다. 위약금을 무겁게 정한 계약이면 우리가 위약금을 받습니다', run: (s, p) => { const name = p.name, got = partFee(s, p); if (got) post(s, `part:${nextId(s, 'q')}`, '해지 위약금', got, `${name} 요청으로 계약 종료`, p.id); leave(s, p, '합의 해지'); addReputation(s, -0.5); addNews(s, '에이전시', `${josa(name, '과/와')} 합의로 계약 종료`, '서로의 앞날을 응원하며 헤어졌다.', { playerId: p.id, mine: true }); return `${josa(name, '과/와')} 합의로 헤어졌습니다. (명성 -0.5)${got ? ` 위약금 ${won(got)}을 받았습니다.` : ''}`; } },
      hold: { label: '남은 계약을 지키자고 한다', hint: '떠나지는 않지만 관계는 더 나빠질 수 있습니다', run: (s, p) => fx(s, p, '계약은 유지됩니다.', { trust: by(p, { 신중: 1, 의리: 1, 다혈질: -4 }, -2), rep: -0.3 }) },
    },
  },
};
function heal(s: GameState, p: Player, k: number, care: 'rest' | 'rush') {
  const x = p.injuries[0]; if (!p.injury || !x) return;
  const rest = Math.max(5, Math.round(diffDays(s.date, p.injury.until) * k));
  p.injury.until = addDays(s.date, rest); x.days = diffDays(x.from, p.injury.until); x.care = care;
}
function suitor(s: GameState, p: Player, d: Data) { if (rival(s, d) && p.rel) p.rel.suitor = { agencyId: String(d.rid), fee: Number(d.fee) }; }

export function push(s: GameState, p: Player, kind: RequestKind, d: Data) {
  const K = REQUESTS[kind];
  s.inbox.unshift({
    id: nextId(s, 'i'), type: 'request', blocking: false, date: s.date, playerId: p.id, title: K.title(p), body: K.body(s, p, d), data: { ...d, kind },
    options: Object.entries(K.options).filter(([, o]) => !o.can || o.can(s, p)).map(([id, o]) => ({ id, label: o.label, hint: o.hint })),
  });
}
export const requestsOf = (s: GameState) => s.inbox.filter((i) => i.type === 'request');
const ORDER = Object.keys(REQUESTS).filter((k) => k !== 'trade') as RequestKind[];
export const REQUEST_GAP = 50;

/** 월요일마다: 상황에 맞는 요청을 찾는다. 한 선수에게 몰리거나 한꺼번에 쏟아지지 않게 제한한다 */
export function weeklyRequests(s: GameState) {
  const mine = clients(s), max = mine.length > 14 ? 2 : 1;
  let n = 0;
  for (const p of shuffle(s, mine)) {
    if (n >= max) break;
    if (!p.rel || s.inbox.some((i) => i.type === 'request' && i.playerId === p.id)) continue;
    const army = !!p.duty?.until;
    const a = p.rel.asked, last = Object.entries(a).filter(([k]) => k !== 'rehabOf').map(([, d]) => d).sort().at(-1);
    const open = requestsOf(s).length;
    const list = ORDER.filter((k) => {
      const K = REQUESTS[k];
      // 복무 중에는 에이전트 계약에 관한 일만 상의한다
      if (army && k !== 'crisis' && k !== 'doubt' && k !== 'poach' && k !== 'raid') return false;
      if (!K.urgent && (open >= 4 || (last && diffDays(last, s.date) < REQUEST_GAP))) return false;
      return !(a[k] && diffDays(a[k], s.date) < K.every);
    }).sort((x, y) => Number(!!REQUESTS[y].urgent) - Number(!!REQUESTS[x].urgent));
    for (const k of list) {
      const d = REQUESTS[k].when(s, p);
      if (!d || !chance(s, REQUESTS[k].odds)) continue;
      a[k] = s.date; if (k === 'rehab') a.rehabOf = String(d.from);
      if (k === 'raid') p.rel.raid = { agencyId: String(d.rid), fee: Number(d.fee), by: String(d.by) };
      push(s, p, k, d); n++;
      break;
    }
  }
}
export function resolveRequest(s: GameState, it: InboxItem, opt: string, done: (m: string) => Result): Result {
  const o = REQUESTS[it.data?.kind as RequestKind]?.options[opt];
  if (!o) return done('확인했습니다.');
  // 남은 요청을 먼저 지우지 않으면 leave()가 정리한 목록과 어긋난다
  const r = o.run(s, s.players[it.playerId!], it.data!);
  return typeof r === 'string' ? done(r) : { ok: false, msg: r.no };
}

/** 매일: 지키지 못한 약속 */
export function checkPromises(s: GameState) {
  for (const p of clients(s)) {
    const q = p.rel?.promise;
    if (!q || q.by >= s.date) continue;
    delete p.rel!.promise;
    addTrust(p, -8);
    addNews(s, '선수', `${p.name}, 지켜지지 않은 약속에 실망`, q.kind === 'raise' ? '약속한 연봉 인상이 이뤄지지 않았다.' : '약속한 포스팅 신청이 이뤄지지 않았다.', { playerId: p.id });
  }
}
/** 한 달 넘게 답하지 않은 요청이 있으면 신뢰도가 조금씩 떨어진다 */
export function nagRequests(s: GameState) { for (const i of requestsOf(s)) { const p = s.players[i.playerId!]; if (p && diffDays(i.date, s.date) > 30) addTrust(p, -1); } }
/** 계약이 끝나 떠난 선수가 마음에 둔 에이전시와 바로 계약한다 */
export function joinSuitor(s: GameState, p: Player, x?: { agencyId: string; fee: number }) {
  const r = x && s.rivals.find((y) => y.id === x.agencyId);
  if (!r) return;
  rivalSign(s, p, r.id, x!.fee);
  addNews(s, '업계', `${p.name}, ${josa(r.name, '과/와')} 계약`, '우리와의 계약이 끝난 뒤 영입 제안을 받아들였다.', { playerId: p.id, mine: true });
}
