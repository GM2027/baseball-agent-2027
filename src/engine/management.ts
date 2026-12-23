/** 소속 선수 관리, 광고, 직원, 사무실 */
import type { GameState, InboxItem, Player, Staff, StaffRole } from './types';
import { OFFICES, REHAB_COST, TRAIN_COST } from './data/config';
import { koreanName } from './data/names';
import { teamName, teamShort } from './data/teams';
import {
  addDays, addNews, addReputation, addTrust, chance, clamp, clients, diffDays, fmtShort, int, josa, nextId, pick, range, staffSkill, tidy, won,
} from './util';
import { targetSalary } from './value';
import { canPay, feeOf, post, rentOf } from './finance';
import { effect, learn } from './founding';
import type { Result } from './recruiting';
import { leave, rivalSign } from './recruiting';

const no = (msg: string): Result => ({ ok: false, msg });
const mineOr = (s: GameState, pid: string): Player | null => (s.players[pid]?.agencyId === 'me' ? s.players[pid] : null);
export const SPONSOR_FEE = 15;
export const MEET_GAP = 14;

/** 각 행동을 지금 할 수 없는 이유. 가능하면 null */
export const block = {
  meet: (s: GameState, p: Player) => (p.lastMeeting && diffDays(p.lastMeeting, s.date) < MEET_GAP && p.favKnown ? `${fmtShort(addDays(p.lastMeeting, MEET_GAP))}부터 가능` : s.agency.ap < 1 ? '활동력 부족' : null),
  club: (s: GameState, p: Player) => (p.status === '해외' ? '해외 구단은 불가' : p.status !== '프로' ? '소속 구단이 없음' : p.injury ? '부상 중' : s.done[`club:${p.id}:${s.date.slice(0, 7)}`] ? '이번 달 면담 완료' : p.favorUntil && p.favorUntil >= s.date ? `${fmtShort(p.favorUntil)}까지 효과 유지` : s.agency.ap < 1 ? '활동력 부족' : null),
  train: (s: GameState, p: Player) => (p.injury ? '부상 중' : p.trainUntil && p.trainUntil >= s.date ? `${fmtShort(p.trainUntil)}까지 지원 중` : !canPay(s, TRAIN_COST) ? '자금 부족' : null),
  rehab: (s: GameState, p: Player) => (!p.injury ? '부상 없음' : p.rehabFor === p.injury.name + (p.injuries[0]?.from ?? '') ? '이미 지원함' : !canPay(s, REHAB_COST) ? '자금 부족' : null),
  sponsor: (s: GameState, p: Player) => (p.status === '아마추어' ? '프로 입단 후 가능' : p.lastSponsorPitch && diffDays(p.lastSponsorPitch, s.date) < 30 ? `${fmtShort(addDays(p.lastSponsorPitch, 30))}부터 가능` : s.agency.ap < 1 ? '활동력 부족' : null),
};

export function meet(s: GameState, pid: string): Result {
  const p = mineOr(s, pid); if (!p) return no('소속 선수가 아닙니다.');
  const b = block.meet(s, p); if (b) return no(b);
  s.agency.ap--;
  p.lastMeeting = s.date;
  const first = !p.favKnown;
  p.favKnown = true;
  const gain = Math.round((range(s, 2.5, 6) + (p.priority === '세심한 관리' ? 2 : 0) + (p.personality === '의리' ? 1 : p.personality === '다혈질' ? -1 : 0) + effect.meet(s)) * 10) / 10;
  learn(s, 'care', 0.08);
  addTrust(p, gain);
  return { ok: true, msg: `${josa(p.name, '과/와')} 면담했습니다. 신뢰도 +${gain}.${first ? ` 희망 구단은 ${p.favTeams.map(teamShort).join(', ')}입니다.` : ''}` };
}

export function clubMeeting(s: GameState, pid: string): Result {
  const p = mineOr(s, pid); if (!p) return no('소속 선수가 아닙니다.');
  const b = block.club(s, p); if (b) return no(b);
  s.agency.ap--;
  s.done[`club:${p.id}:${s.date.slice(0, 7)}`] = true;
  const prob = clamp(0.3 + s.agency.reputation / 220 + staffSkill(s, '계약 담당자') / 400 + (p.ovr - 55) * 0.012 + effect.club(s), 0.15, 0.85);
  learn(s, 'network', 0.15);
  if (chance(s, prob)) {
    p.favorUntil = addDays(s.date, 30);
    addTrust(p, 4);
    return { ok: true, msg: `${josa(teamName(p.teamId), '이/가')} 한 달 동안 ${p.name}의 기용을 긍정적으로 검토하기로 했습니다.` };
  }
  addTrust(p, 1);
  return no(`${josa(teamName(p.teamId), '은/는')} "경쟁에서 이겨야 한다"고 답했습니다. 선수는 노력에 고마워합니다.`);
}

export function train(s: GameState, pid: string): Result {
  const p = mineOr(s, pid); if (!p) return no('소속 선수가 아닙니다.');
  const b = block.train(s, p); if (b) return no(b);
  p.trainUntil = addDays(s.date, 30);
  post(s, `train:${nextId(s, 't')}`, '훈련·재활 지원', -TRAIN_COST, `${p.name} 개인 훈련 지원`, p.id);
  addTrust(p, 2);
  learn(s, 'care', 0.08);
  return { ok: true, msg: `${p.name}의 개인 훈련을 30일 동안 지원합니다.` };
}

export function rehab(s: GameState, pid: string): Result {
  const p = mineOr(s, pid); if (!p) return no('소속 선수가 아닙니다.');
  const b = block.rehab(s, p); if (b) return no(b);
  const left = diffDays(s.date, p.injury!.until);
  const cut = Math.max(1, Math.round(left * 0.25));
  p.rehabFor = p.injury!.name + (p.injuries[0]?.from ?? '');
  p.injury!.until = addDays(p.injury!.until, -cut);
  post(s, `rehab:${nextId(s, 't')}`, '훈련·재활 지원', -REHAB_COST, `${p.name} 재활 지원`, p.id);
  addTrust(p, 4);
  learn(s, 'care', 0.08);
  return { ok: true, msg: `전문 재활로 복귀가 ${cut}일 앞당겨집니다.` };
}

const BRANDS = ['한결 은행', '비상 스포츠', '새참 식품', '푸른 음료', '모아 카드', '든든 보험', '바로 렌터카', '별빛 게임즈', '산들 화장품', '굿핏 의류', '온누리 통신', '정성 치킨'];
export function sponsorOffer(s: GameState, p: Player): InboxItem {
  const amount = Math.max(50, tidy(40 * Math.exp(p.fame * 0.065) * range(s, 0.7, 1.4) * (1 + staffSkill(s, '홍보 담당자') / 250) * effect.sponsorPay(s)));
  const brand = pick(s, BRANDS);
  const it: InboxItem = {
    id: nextId(s, 'i'), type: 'sponsor', blocking: false, date: s.date, expires: addDays(s.date, 14), playerId: p.id, amount,
    title: `${brand}, ${p.name} 광고 제안`, body: `계약금 ${won(amount)}. 에이전시 수수료는 ${SPONSOR_FEE}%인 ${won(feeOf(amount, SPONSOR_FEE))}입니다.`,
    data: { brand },
    options: [{ id: 'accept', label: '계약 승인', primary: true }, { id: 'decline', label: '거절' }],
  };
  s.inbox.unshift(it);
  return it;
}
export function pitchSponsor(s: GameState, pid: string): Result {
  const p = mineOr(s, pid); if (!p) return no('소속 선수가 아닙니다.');
  const b = block.sponsor(s, p); if (b) return no(b);
  s.agency.ap--;
  p.lastSponsorPitch = s.date;
  learn(s, 'market', 0.25);
  if (chance(s, clamp(0.12 + p.fame / 110 + staffSkill(s, '홍보 담당자') / 300 + effect.sponsor(s), 0.1, 0.9))) {
    const it = sponsorOffer(s, p);
    return { ok: true, msg: `${it.title}이 도착했습니다. 대시보드의 결재함에서 확인하세요.` };
  }
  return no('관심을 보인 광고주가 없습니다. 인지도가 오르면 가능성이 높아집니다.');
}

/* ---------- 월간 선수 이벤트 ---------- */
export function monthlyClients(s: GameState) {
  const m = Number(s.date.slice(5, 7));
  for (const p of clients(s)) {
    const gap = p.lastMeeting ? diffDays(p.lastMeeting, s.date) : 999;
    if (gap > 60) addTrust(p, (p.priority === '세심한 관리' ? -4 : -2.5) * effect.decay(s));
    if ((p.status === '프로' || p.status === '해외') && chance(s, clamp((p.fame - 15) / 420 + staffSkill(s, '홍보 담당자') / 900, 0, 0.35))) sponsorOffer(s, p);
    if (s.inbox.some((i) => i.type === 'issue' && i.playerId === p.id)) continue;
    const temper = p.personality === '다혈질' ? 1.6 : p.personality === '야심' ? 1.3 : p.personality === '낙천' ? 0.5 : 1;
    let kind = '', body = '';
    if (m >= 5 && m <= 9 && p.status === '프로' && !p.injury && p.squad === '2군' && p.ovr >= 54 && chance(s, 0.3 * temper)) {
      kind = '출전 기회'; body = '"1군에서 뛸 준비가 됐는데 기회가 없습니다. 구단과 이야기해 주세요."';
    } else if (p.contract && !p.nextContract && p.contract.endYear > s.year && p.contract.salary < targetSalary(s, p) * 0.7 && chance(s, 0.2 * temper)) {
      kind = '계약 불만'; body = '"성적에 비해 연봉이 너무 낮습니다. 계약을 이렇게 맺은 게 맞는지 모르겠어요."';
    } else if (gap > 75 && chance(s, 0.35 * temper)) {
      kind = '관리 소홀'; body = '"요즘 연락이 뜸하시네요. 제가 우선순위에서 밀린 건가요?"';
    }
    if (kind) {
      s.inbox.unshift({
        id: nextId(s, 'i'), type: 'issue', blocking: false, date: s.date, expires: addDays(s.date, 14), playerId: p.id,
        title: `${p.name}: ${kind}`, body, data: { kind },
        options: [
          { id: 'talk', label: '직접 만나 대화', hint: '활동력 1', primary: true },
          ...(kind === '출전 기회' ? [{ id: 'club', label: '구단에 전달', hint: '활동력 1' }] : []),
          { id: 'ignore', label: '참으라고 한다', hint: '신뢰도 하락' },
        ],
      });
    }
    // 신뢰를 잃은 선수는 경쟁 에이전시로 이적할 수 있다
    if (p.trust < 30) {
      if (s.done[`warn:${p.id}`] && chance(s, (32 - p.trust) / 45)) {
        const r = pick(s, s.rivals.filter((x) => x.reputation >= Math.min(60, p.fame * 0.6)));
        leave(s, p);
        rivalSign(s, p, r.id);
        delete s.done[`warn:${p.id}`];
        addReputation(s, -1.5);
        addNews(s, '업계', `${p.name}, ${r.name}(으)로 이적`, '에이전트와의 신뢰 관계가 무너진 것이 이유로 알려졌다.', { playerId: p.id, mine: true });
      } else if (!s.done[`warn:${p.id}`]) {
        s.done[`warn:${p.id}`] = true;
        addNews(s, '에이전시', `${p.name}, 에이전시 변경 고민`, '신뢰도가 매우 낮습니다. 면담이나 지원으로 회복하지 않으면 다른 에이전시로 떠날 수 있습니다.', { playerId: p.id, mine: true });
      }
    } else delete s.done[`warn:${p.id}`];
  }
}

export function resolveIssue(s: GameState, it: InboxItem, opt: string): Result {
  const p = s.players[it.playerId!];
  if (opt === 'ignore') { addTrust(p, -6); return { ok: true, msg: `${josa(p.name, '은/는')} 실망한 기색입니다. 신뢰도 -6.` }; }
  if (s.agency.ap < 1) return no('이번 주 활동력이 부족합니다.');
  if (opt === 'club') {
    const b = block.club(s, p);
    if (b) return no(b);
    const r = clubMeeting(s, p.id);
    addTrust(p, 2);
    return { ok: true, msg: r.msg };
  }
  s.agency.ap--;
  p.lastMeeting = s.date;
  learn(s, 'care', 0.12);
  addTrust(p, 4);
  return { ok: true, msg: `${josa(p.name, '이/가')} 이야기를 듣고 마음을 풀었습니다. 신뢰도 +4.` };
}

/* ---------- 직원·사무실 ---------- */
const ROLES: StaffRole[] = ['스카우터', '계약 담당자', '홍보 담당자'];
export function refreshCandidates(s: GameState) {
  s.agency.candidates = Array.from({ length: 6 }, (_, i): Staff => {
    const skill = int(s, 30, clamp(62 + Math.round(s.agency.reputation * 0.4), 62, 97));
    return { id: nextId(s, 'f'), name: koreanName(s, new Set()), role: ROLES[i % 3], skill, salary: Math.round((180 + Math.pow(skill, 1.35) * 0.75 + range(s, -20, 20)) / 10) * 10 };
  });
}
export function hire(s: GameState, id: string): Result {
  const c = s.agency.candidates.find((x) => x.id === id);
  if (!c) return no('이미 지원이 마감됐습니다.');
  if (s.agency.staff.length >= OFFICES[s.agency.office].staff) return no('사무실 자리가 부족합니다. 사무실을 확장하세요.');
  s.agency.candidates = s.agency.candidates.filter((x) => x.id !== id);
  s.agency.staff.push({ ...c, hiredOn: s.date });
  addNews(s, '에이전시', `${c.role} ${c.name} 채용`, `능력 ${c.skill}, 월급 ${won(c.salary)}. 급여는 다음 달 1일 결재부터 청구됩니다.`, { mine: true });
  return { ok: true, msg: `${josa(c.name, '을/를')} 채용했습니다.` };
}
export function fire(s: GameState, id: string): Result {
  const c = s.agency.staff.find((x) => x.id === id);
  if (!c) return no('직원을 찾을 수 없습니다.');
  if (!canPay(s, c.salary)) return no(`퇴직금 ${won(c.salary)}이 부족합니다.`);
  post(s, `fire:${id}`, '채용·퇴직', -c.salary, `${c.name} 퇴직금`);
  s.agency.staff = s.agency.staff.filter((x) => x.id !== id);
  return { ok: true, msg: `${josa(c.name, '이/가')} 퇴사했습니다.` };
}
export function moveOffice(s: GameState, level: number): Result {
  const o = OFFICES[level];
  if (!o || level === s.agency.office) return no('이미 사용 중인 사무실입니다.');
  if (s.agency.staff.length > o.staff || clients(s).length > o.clients) return no('현재 직원이나 선수 수를 수용할 수 없습니다.');
  const cost = level > s.agency.office ? o.price : 0;
  if (!canPay(s, cost)) return no(`이전 비용이 ${won(cost - s.agency.cash)} 부족합니다.`);
  if (cost) post(s, `office:${nextId(s, 'o')}`, '사무실 확장', -cost, `${o.name} 이전`);
  if (level > s.agency.office) addReputation(s, 2 * level);
  s.agency.office = level;
  addNews(s, '에이전시', `${s.agency.name}, ${o.name}(으)로 이전`, `월 임대료 ${won(rentOf(s, level))}, 직원 ${o.staff}명, 선수 ${o.clients}명까지 수용합니다.`, { mine: true });
  return { ok: true, msg: `${josa(o.name, '으로/로')} 이전했습니다.` };
}
