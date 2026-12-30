/** 해외 현지 선수를 영입하기 전에 보는 정보. 저장된 계약과 기록, 구단의 실제 평가식만 쓰고 잠재력은 쓰지 않는다 */
import type { GameState, Player } from './types';
import { LOCAL_CUT } from './data/config';
import { isOpen, leagueOf, LEAGUES, OPEN, OVERSEAS_CLUBS } from './data/overseas';
import { isNative, OS_FA, osHold } from './foreign';
import { canMove, MIN_INTEREST, overseasInterest, STAGES, stageOf } from './interest';
import { landOf } from './branch';
import { latestLine, lineText } from './stats';
import { wishes } from './recruiting';
import { ageOf, clamp, isPitcher, tidy, won } from './util';
import { leagueSalary, valueOvr } from './value';

/** 국내 1군 선수의 평균 전력. 리그의 수준을 견주는 기준 */
const KR_LEVEL = 63;
export interface BriefRow { k: string; v: string; sub?: string }
/** 그 리그 주전 기준과 견준 말 */
export const levelText = (p: Player): string => { const L = leagueOf(p.overseas); if (!L) return ''; const d = p.ovr - L.need; return d >= 5 ? '리그 정상급' : d >= 0 ? '주전급' : d >= -5 ? '주전 경쟁' : '백업급'; };
/** 그 리그의 FA가 되기까지 남은 시즌. 구단의 관심과 관계없이 경력만 본다 */
export function faSeasons(s: GameState, p: Player): number | null {
  const L = leagueOf(p.overseas), R = L && OS_FA[L.id]; if (!R) return null;
  return Math.max(0, R.need - Math.max(new Set(p.career.filter((c) => c.overseas && !c.farm).map((c) => c.year)).size, ageOf(s, p) - R.from));
}
export function foreignBrief(s: GameState, p: Player): { rows: BriefRow[]; note: string[] } | null {
  const L = leagueOf(p.overseas); if (!L || !isNative(p) || p.status !== '해외') return null;
  const rows: BriefRow[] = [], add = (k: string, v: string, sub?: string) => { rows.push({ k, v, ...(sub ? { sub } : {}) }); }, note: string[] = [];
  const same = Object.values(s.players).filter((x) => x.status === '해외' && isNative(x) && leagueOf(x.overseas)?.id === L.id), rank = (l: Player[]) => l.filter((x) => x.ovr > p.ovr).length + 1, pos = same.filter((x) => x.pos === p.pos), diff = L.level - KR_LEVEL;
  add('리그 수준', `${L.name} (${L.country})`, `국내 1군보다 평균 전력이 ${Math.abs(diff)} ${diff >= 0 ? '높음' : '낮음'}. 주전 기준 OVR ${L.need}`);
  add('리그 안 위치', levelText(p), `파악한 현지 선수 ${same.length}명 가운데 ${rank(same)}위, ${p.pos} ${pos.length}명 가운데 ${rank(pos)}위`);
  const l = latestLine(p), last = p.career.at(-1);
  if (l.bat || l.pit) add('최근 성적', lineText(l.bat, l.pit), [last && `${last.year}년 OVR ${last.ovr}`, `지금 ${p.ovr}`].filter(Boolean).join(', '));
  const c = p.contract;
  if (c) add('구단 계약', `${c.endYear}년까지, 연봉 ${won(c.salary)}`, c.endYear <= s.year ? '올해 11월 8일부터 우리가 새 계약을 협상합니다' : `${c.endYear - s.year}년 뒤 11월 8일부터 새 계약을 협상합니다`);
  const left = faSeasons(s, p), hold = osHold(s, p), R = OS_FA[L.id];
  if (left !== null) add('FA 자격', left ? `${left}시즌 남음` : '자격을 채움', left ? `${R!.need}시즌을 채우기 전에는 ${hold?.away ? '대만 안에서 지금 구단하고만 재계약하고, 다른 나라로는 갈 수 있습니다' : '지금 구단과 먼저 재계약합니다'}` : '계약이 끝나면 여러 구단의 제안을 받습니다');
  if (p.overseas) { const v = overseasInterest(s, p, p.overseas), st = v >= 72 ? '꼭 잡고 싶어 함' : v >= 55 ? '재계약을 원함' : v >= MIN_INTEREST ? '조건이 맞으면 재계약' : '재계약에 소극적'; add('지금 구단의 생각', st); }
  const others = OPEN.map((k) => LEAGUES[k]).filter((x) => x.id !== L.id && isOpen(x.id) && canMove(p, x)).map((x) => ({ n: x.name, l: OVERSEAS_CLUBS.filter((y) => y.league === x.id).map((y) => overseasInterest(s, p, y.id)).filter((v) => v >= MIN_INTEREST) }));
  const hot = others.filter((x) => x.l.length); add('다른 리그의 관심', hot.length ? hot.map((x) => `${x.n} ${x.l.length}곳`).join(', ') : '아직 없음', hot.length ? `가장 높은 단계는 ${STAGES[Math.min(4, Math.max(...hot.map((x) => stageOf(Math.max(...x.l)))))]}` : undefined);
  const pay = Math.max(L.min, tidy(leagueSalary(s, p, L))), w = wishes(s, p), fee = p.agencyId === 'me' && p.agent ? p.agent.fee : w.fee, cut = landOf(p) ? 1 - LOCAL_CUT / 100 : 1;
  add('현지 시세', `연봉 ${won(pay)} 안팎`, c ? (c.salary < pay * 0.85 ? '지금 연봉은 시세보다 낮아 다음 계약에서 오를 여지가 있습니다' : c.salary > pay * 1.15 ? '지금 연봉이 시세보다 높아 다음 계약에서 줄 수 있습니다' : '지금 연봉은 시세와 비슷합니다') : undefined);
  if (c) add('한 해 예상 수입', won(Math.round((c.salary * fee * cut) / 100)), `수수료 ${fee}%${cut < 1 ? `에서 현지 에이전트 몫 ${LOCAL_CUT}%를 뺀 금액` : ''}`);
  if (p.agencyId !== 'me') add('바라는 조건', `수수료 ${w.fee}%, ${w.years}년`, p.priority ? `가장 중요하게 보는 것: ${p.priority}` : undefined);
  // 강점과 걱정거리: 숫자로 확인되는 것만 적는다
  const age = ageOf(s, p), hurt = p.injuries.filter((x) => Number(x.from.slice(0, 4)) >= s.year - 1).reduce((n, x) => n + x.days, 0), form = valueOvr(p) - p.ovr;
  if (age <= 25) note.push(`${age}세로 젊어 다음 계약을 여러 번 맡을 수 있습니다`); else if (age >= 34) note.push(`${age}세라 다음 계약은 짧을 가능성이 큽니다`);
  if (form >= 2) note.push('최근 성적이 능력치보다 좋습니다'); else if (form <= -2) note.push('최근 성적이 능력치에 못 미칩니다');
  if (hurt >= 30) note.push(`최근 2년 동안 부상으로 ${hurt}일을 쉬었습니다`);
  if (left !== null && c && left <= clamp(c.endYear - s.year + 1, 1, 9)) note.push('이번 계약이 끝나면 FA로 여러 구단과 협상할 수 있습니다');
  if (p.awards.length) note.push(`수상: ${p.awards.slice(-3).join(', ')}`);
  if (isPitcher(p) && age >= 33) note.push('나이가 많은 투수라 구속 저하를 살펴야 합니다');
  return { rows, note };
}
