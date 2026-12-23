/** 소속 선수 관리, 광고 제안, 사무실. 일상적인 선수 관리는 전담팀이 매달 자동으로 처리한다. */
import type { GameState, InboxItem, Player } from './types';
import { OFFICES } from './data/config';
import { teamName, teamShort } from './data/teams';
import {
  addDays, addNews, addReputation, addTrust, chance, clamp, clients, diffDays, fmtShort, josa, nextId, pick, range, teamSkill, tidy, won,
} from './util';
import { perfOvr, targetSalary } from './value';
import { canPay, feeOf, post, rentOf, wageOf } from './finance';
import { effect, learn } from './founding';
import type { Result } from './recruiting';
import { leave, rivalSign } from './recruiting';
import { checkLegacy } from './legacy';

const no = (msg: string): Result => ({ ok: false, msg });
export const SPONSOR_FEE = 15;
export const MEET_GAP = 30;

/** 지금 면담할 수 없는 이유. 가능하면 null */
export const meetBlock = (s: GameState, p: Player) => (p.lastMeeting && diffDays(p.lastMeeting, s.date) < MEET_GAP && p.favKnown ? `${fmtShort(addDays(p.lastMeeting, MEET_GAP))}부터 가능` : s.agency.ap < 1 ? '활동력 부족' : null);

export function meet(s: GameState, pid: string): Result {
  const p = s.players[pid];
  if (p?.agencyId !== 'me') return no('소속 선수가 아닙니다.');
  const b = meetBlock(s, p); if (b) return no(b);
  s.agency.ap--;
  p.lastMeeting = s.date;
  const first = !p.favKnown;
  p.favKnown = true;
  const gain = Math.round((range(s, 4, 8) + (p.priority === '세심한 관리' ? 2 : 0) + (p.personality === '의리' ? 1 : p.personality === '다혈질' ? -1 : 0) + effect.meet(s)) * 10) / 10;
  learn(s, 'care', 0.15);
  addTrust(p, gain);
  return { ok: true, msg: `${josa(p.name, '과/와')} 면담했습니다. 신뢰도 +${gain}.${first ? ` 희망 구단은 ${p.favTeams.map(teamShort).join(', ')}입니다.` : ''}` };
}

/* ---------- 광고 제안 ---------- */
const BRANDS = ['한결 은행', '비상 스포츠', '새참 식품', '푸른 음료', '모아 카드', '든든 보험', '바로 렌터카', '별빛 게임즈', '산들 화장품', '굿핏 의류', '온누리 통신', '정성 치킨'];
function sponsorOffer(s: GameState, p: Player) {
  const amount = Math.max(50, tidy(40 * Math.exp(p.fame * 0.065) * range(s, 0.7, 1.4) * (1 + teamSkill(s) / 250) * effect.sponsorPay(s)));
  const brand = pick(s, BRANDS);
  const it: InboxItem = {
    id: nextId(s, 'i'), type: 'sponsor', blocking: false, date: s.date, expires: addDays(s.date, 45), playerId: p.id, amount,
    title: `${brand}, ${p.name} 광고 제안`, body: `계약금 ${won(amount)}. 에이전시 수수료는 ${SPONSOR_FEE}%인 ${won(feeOf(amount, SPONSOR_FEE))}입니다.`,
    data: { brand },
    options: [{ id: 'accept', label: '계약 승인', primary: true }, { id: 'decline', label: '거절' }],
  };
  s.inbox.unshift(it);
}

/* ---------- 월간 선수 관리 (자동) ---------- */
export function monthlyClients(s: GameState) {
  const m = Number(s.date.slice(5, 7)), team = teamSkill(s);
  for (const p of clients(s)) {
    learn(s, 'care', 0.02);
    // 신뢰도는 전담팀 수준에 맞는 값으로 천천히 움직인다
    const calm = 50 + team * 0.2 + (p.personality === '의리' ? 5 : 0);
    addTrust(p, p.trust > calm ? -Math.min(2, (p.trust - calm) * 0.08) * effect.decay(s) : 0.8);
    const season = m >= 5 && m <= 10 && p.status === '프로' && !p.injury;
    if (season && p.squad === '2군' && p.ovr >= 54 && !(p.favorUntil && p.favorUntil >= s.date)) {
      // 1군에 어울리는 실력인데 2군에 있으면 구단에 출전 기회를 요청한다
      if (chance(s, clamp(0.3 + s.agency.reputation / 220 + team / 400 + (p.ovr - 55) * 0.012 + effect.club(s), 0.15, 0.85))) {
        p.favorUntil = addDays(s.date, 30);
        addTrust(p, 2);
        addNews(s, '선수', `${teamName(p.teamId)}, ${p.name} 기용 검토`, '에이전시의 요청에 한 달 동안 1군 기용을 긍정적으로 검토하기로 했다.', { playerId: p.id });
      } else addTrust(p, -1.5);
    } else if (season && p.squad === '1군') { const v = perfOvr(p); if (v && v.v > p.ovr + 2) addTrust(p, 1); }
    if (p.contract && !p.nextContract && p.contract.endYear > s.year && p.contract.salary < targetSalary(s, p) * 0.7) addTrust(p, -1);
    if ((p.status === '프로' || p.status === '해외') && !s.inbox.some((i) => i.type === 'sponsor' && i.playerId === p.id) && chance(s, clamp((p.fame - 12) / 260 + team / 700 + effect.sponsor(s) / 3, 0, 0.4))) sponsorOffer(s, p);
    // 신뢰를 잃은 선수는 경고한 뒤 경쟁 에이전시로 이적할 수 있다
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
        s.inbox.unshift({
          id: nextId(s, 'i'), type: 'notice', blocking: false, date: s.date, expires: addDays(s.date, 45), playerId: p.id,
          title: `${p.name}, 에이전시 변경 고민`, body: '신뢰도가 매우 낮습니다. 면담으로 회복하지 않으면 다른 에이전시로 떠날 수 있습니다.',
          options: [{ id: 'open', label: '선수 화면 열기', primary: true }, { id: 'ok', label: '확인' }],
        });
      }
    } else delete s.done[`warn:${p.id}`];
  }
}

/* ---------- 사무실 ---------- */
export function moveOffice(s: GameState, level: number): Result {
  const o = OFFICES[level];
  if (!o || level === s.agency.office) return no('이미 사용 중인 사무실입니다.');
  if (clients(s).length > o.clients) return no(`이 사무실에서는 선수를 ${o.clients}명까지만 관리할 수 있습니다.`);
  const up = level > s.agency.office, cost = up ? o.price : 0;
  if (!canPay(s, cost)) return no(`이전 비용이 ${won(cost - s.agency.cash)} 부족합니다.`);
  if (cost) post(s, `office:${nextId(s, 'o')}`, '사무실 확장', -cost, `${o.name} 이전`);
  // 명성은 등급마다 처음 한 번만 오른다
  const key = `office-lv${level}`;
  if (up && !s.done[key]) { s.done[key] = true; s.agency.reputation = Math.round(Math.min(100, s.agency.reputation + o.rep) * 10) / 10; }
  s.agency.office = level;
  if (up) s.legacy.timeline.push({ date: s.date, text: `${o.name} 입주` });
  addNews(s, '에이전시', `${s.agency.name}, ${josa(o.name, '으로/로')} 이전`, `월 임대료 ${won(rentOf(s, level))}, 인건비 ${won(wageOf(s, level))}. 선수를 ${o.clients}명까지 관리할 수 있다.`, { mine: true });
  checkLegacy(s);
  return { ok: true, msg: `${josa(o.name, '으로/로')} 이전했습니다.` };
}
