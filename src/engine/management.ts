/** 소속 선수 관리, 광고 제안, 사무실. 일상적인 선수 관리는 전담팀이 매달 자동으로 처리한다. */
import type { GameState, Player } from './types';
import { BRANCH_GRADE, HQ, OFFICES } from './data/config';
import { hasBranch, seated } from './branch';
import { teamName, teamShort } from './data/teams';
import {
  addDays, addNews, addTrust, chance, clamp, clients, diffDays, fmtShort, josa, nextId, range, teamSkill, won,
} from './util';
import { perfOvr } from './value';
import { canPay, post, rentOf, wageOf } from './finance';
import { effect } from './founding';
import type { Result } from './recruiting';
import { checkLegacy } from './legacy';
import { addClubSat, addDealSat, clubRel, monthlyRelations } from './relations';
import { monthlyAds } from './ads';
import { JOB_MEET } from './jobs';
import { gain as learn, originOf } from './skill';

const no = (msg: string): Result => ({ ok: false, msg });
export const MEET_GAP = 30;

/** 지금 면담할 수 없는 이유. 가능하면 null */
export const meetBlock = (s: GameState, p: Player) => (p.lastMeeting && diffDays(p.lastMeeting, s.date) < MEET_GAP && p.favKnown ? `${fmtShort(addDays(p.lastMeeting, MEET_GAP))}부터 가능` : s.agency.ap < 1 ? '활동력 부족' : null);

/** job이면 이전 직업의 경험을 살린 대화를 한다 */
export function meet(s: GameState, pid: string, job = false): Result {
  const p = s.players[pid];
  if (p?.agencyId !== 'me') return no('소속 선수가 아닙니다.');
  const b = meetBlock(s, p); if (b) return no(b);
  s.agency.ap--;
  p.lastMeeting = s.date;
  const first = !p.favKnown;
  p.favKnown = true;
  // 이미 신뢰가 두터우면 면담만으로는 거의 오르지 않는다
  const room = clamp((88 - p.trust) / 40, 0, 1);
  const J = job ? JOB_MEET[originOf(s)] : null, k = J ? J.run(s, p) : 1;
  const gain = Math.round(k * (range(s, 4, 8) + (p.priority === '세심한 관리' ? 2 : 0) + (p.personality === '의리' ? 1 : p.personality === '다혈질' ? -1 : 0) + effect.meet(s)) * room * 10) / 10;
  addDealSat(p, 1); addClubSat(p, 1);
  addTrust(p, gain); learn(s, 'care', 1.5);
  return { ok: true, msg: `${josa(p.name, '과/와')} ${J ? `${J.label} 면담을 했습니다` : '면담했습니다'}. 신뢰도 +${gain}.${first ? ` 희망 구단은 ${p.favTeams.map(teamShort).join(', ')}입니다.` : ''}` };
}

/* ---------- 월간 선수 관리 (자동) ---------- */
export function monthlyClients(s: GameState) {
  const m = Number(s.date.slice(5, 7)), team = teamSkill(s);
  for (const p of clients(s)) {
    // 신뢰도는 전담팀 수준에 맞는 값으로 천천히 움직인다
    const calm = 50 + team * 0.2 + (p.personality === '의리' ? 5 : 0);
    addTrust(p, p.trust > calm ? -Math.min(3, (p.trust - calm) * 0.1) * effect.decay(s) : 0.8);
    const season = m >= 5 && m <= 10 && p.status === '프로' && !p.injury && !p.duty?.until;
    if (season && p.squad === '2군' && p.ovr >= 54 && !(p.favorUntil && p.favorUntil >= s.date)) {
      // 1군에 어울리는 실력인데 2군에 있으면 구단에 출전 기회를 요청한다
      if (chance(s, clamp(0.3 + s.agency.reputation / 220 + team / 400 + (p.ovr - 55) * 0.012 + effect.club(s) + (clubRel(s, p.teamId) - 50) / 250, 0.15, 0.85))) {
        p.favorUntil = addDays(s.date, 30);
        addTrust(p, 2);
        addNews(s, '선수', `${teamName(p.teamId)}, ${p.name} 기용 검토`, '에이전시의 요청에 한 달 동안 1군 기용을 긍정적으로 검토하기로 했다.', { playerId: p.id });
      } else addTrust(p, -1.5);
    } else if (season && p.squad === '1군') { const v = perfOvr(p); if (v && v.v > p.ovr + 2) addTrust(p, 1); }
  }
  // 관계 수치와 광고 제안. 신뢰를 잃은 선수도 계약 기간에는 저절로 떠나지 않고 요청으로 알린다
  monthlyRelations(s);
  monthlyAds(s);
}

/* ---------- 사무실 ---------- */
export function moveOffice(s: GameState, level: number): Result {
  const o = OFFICES[level];
  if (!o || level === s.agency.office) return no('이미 사용 중인 사무실입니다.');
  // 정원이 줄기 전의 저장은 정원을 넘길 수 있다. 넓히는 이전은 막지 않는다
  if (level < HQ && hasBranch(s)) return no('해외 지사를 먼저 철수해야 사무실을 줄일 수 있습니다.');
  if (level < s.agency.office && seated(s, 'home').length > o.clients) return no(`이 사무실에서는 선수를 ${o.clients}명까지만 관리할 수 있습니다.`);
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
  return { ok: true, msg: `${josa(o.name, '으로/로')} 이전했습니다.${level === HQ && up ? ` ${s.legacy.top >= BRANCH_GRADE ? '이제' : '글로벌 에이전시까지 성장하면'} 해외 지사를 열 수 있습니다.` : ''}` };
}
