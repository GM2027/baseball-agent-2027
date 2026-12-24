/** 선수가 거쳐 온 팀. 시즌 기록, 학교·독립리그 기록, 떠날 때 남긴 소속을 연도순으로 묶는다. 추측으로 채우지 않는다. */
import type { GameState, Player } from './types';
import { clubAt, farmClub } from './data/farm';

/** id가 있으면 국내·해외 구단, 없으면 학교나 독립리그 팀 */
export interface Stint { id?: string; name?: string; from: number; to: number; now?: true }
type Row = Stint & { rank: number };

const school = (p: Player, y: number): Row | null => (p.school && p.school.grade > 0 ? { name: p.school.name, from: y - p.school.grade + 1, to: y, rank: 0 } : null);
/** 지금 소속. 졸업 뒤 새 구단 계약 전까지는 학교, 계약이 없으면 독립리그 팀 */
function current(s: GameState, p: Player): Row | null {
  const y = s.year, id = p.status === '해외' ? clubAt(p) : p.status === '프로' ? p.teamId : null;
  if (id) return { id, from: y, to: y, rank: 2 };
  if (p.status === '아마추어') return school(p, y);
  return p.status === '무소속' && p.indie ? { name: p.indie, from: y, to: y, rank: 1 } : null;
}
/** 학교를 떠나거나 시즌 중에 팀을 옮기기 직전에 부른다. 시즌을 마친 구단은 시즌 기록에 이미 있다 */
export function keepTeam(s: GameState, p: Player) {
  const c = current(s, p);
  if (!c) return;
  const { rank: _r, ...x } = c;
  p.past = [...(p.past ?? []), x].slice(-10);
}
/** 오래된 팀부터. 지금 소속은 now가 붙어 마지막에 온다 */
export function stintsOf(s: GameState, p: Player): Stint[] {
  const rows: Row[] = [];
  for (const x of p.youth ?? []) { const m = x.at.match(/^(.*) (\d)학년$/); rows.push(m ? { name: m[1], from: x.y - Number(m[2]) + 1, to: x.y, rank: 0 } : { name: x.at, from: x.y, to: x.y, rank: 1 }); }
  for (const x of p.past ?? []) rows.push({ ...x, rank: x.id ? 2 : x.from < x.to || /고$|대$/.test(x.name ?? '') ? 0 : 1 });
  for (const c of p.career) { const id = c.overseas && c.farm && !c.osBat && !c.osPit ? farmClub(c.overseas, c.farm).id : c.overseas ?? c.teamId; if (id) rows.push({ id, from: c.year, to: c.year, rank: 3 }); }
  rows.sort((a, b) => a.to - b.to || a.rank - b.rank);
  const now = current(s, p);
  if (now) rows.push(now);
  const out: Stint[] = [];
  for (const { rank: _r, ...x } of rows) {
    // 학교와 독립리그는 두 곳에 적힐 수 있어 같은 팀을 하나로 모은다
    const same = x.id ? out.at(-1)?.id === x.id ? out.at(-1) : undefined : out.find((o) => o.name === x.name && x.from <= o.to + 1);
    if (same && x.from <= same.to + 1) { same.from = Math.min(same.from, x.from); same.to = Math.max(same.to, x.to); } else out.push({ ...x });
  }
  if (now) { const i = out.map((o) => o.id ?? o.name).lastIndexOf(now.id ?? now.name); out.push({ ...out.splice(i, 1)[0], now: true }); }
  return out;
}
