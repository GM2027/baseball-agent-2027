/**
 * POT 조사. 우리와 계약하지 않은 선수의 잠재력을 세 단계로 알아낸다: 넓은 범위, 좁은 범위, 정확한 값.
 * 사용자가 시작할 때만 돈과 활동력을 쓰고, 조사는 능력치와 잠재력을 바꾸지 않는다. 화면은 실제 값이 아니라 조사 결과만 읽는다.
 */
import type { GameState, Player } from './types';
import { canPay, post } from './finance';
import { found, type Result } from './recruiting';
import { addDays, ageOf, clamp, diffDays, fmtShort, hash01, josa, nextId, teamSkill, won } from './util';

/** 단계마다 비용, 기간(일), 결과의 폭 */
export const PROBE = [
  { name: '1차 조사', cost: 200, days: 10, wide: 10, gain: 'POT 범위(폭 10)' },
  { name: '2차 조사', cost: 300, days: 10, wide: 4, gain: 'POT 범위(폭 4)' },
  { name: '정밀 조사', cost: 500, days: 14, wide: 0, gain: '정확한 POT' },
] as const;
const no = (msg: string): Result => ({ ok: false, msg });

export const probeLimit = (s: GameState) => 1 + s.agency.office;
export const probing = (s: GameState, p: Player) => s.probes?.find((x) => x.pid === p.id) ?? null;
/** POT는 새해마다 조금씩 바뀌므로 지난해의 조사는 참고만 된다 */
const old = (s: GameState, p: Player) => !!p.probe && p.probe.y < s.year;
/** 다음에 할 단계(0~2). 지난해에 한 조사는 같은 단계를 다시 한다. 올해 다 알아냈으면 null */
export function probeNext(s: GameState, p: Player): number | null {
  const n = p.probe ? (old(s, p) ? p.probe.n - 1 : p.probe.n) : 0;
  return n > 2 ? null : n;
}
export function probeBlock(s: GameState, p: Player): string | null {
  if (p.agencyId === 'me') return '우리 선수의 POT는 이미 알고 있습니다.';
  if (p.status === '은퇴') return '은퇴한 선수입니다.';
  if (!found(p)) return '리포트나 발굴로 먼저 찾아낸 선수만 조사할 수 있습니다.';
  if (ageOf(s, p) >= 31) return '31세부터는 지금의 OVR이 곧 POT입니다.';
  const at = probing(s, p); if (at) return `조사 중입니다. ${fmtShort(at.due)}에 결과가 나옵니다.`;
  const n = probeNext(s, p); if (n === null) return '올해 조사를 모두 마쳤습니다.';
  if ((s.probes?.length ?? 0) >= probeLimit(s)) return `동시에 ${probeLimit(s)}명까지 조사할 수 있습니다.`;
  if (s.agency.ap < 1) return '활동력이 부족합니다. 월요일에 회복됩니다.';
  if (!canPay(s, PROBE[n].cost)) return '자금이 부족합니다.';
  return null;
}
export function startProbe(s: GameState, pid: string): Result {
  const p = s.players[pid]; if (!p) return no('선수를 찾을 수 없습니다.');
  const why = probeBlock(s, p); if (why) return no(why);
  const n = probeNext(s, p)!, P = PROBE[n], id = nextId(s, 'pr'), due = addDays(s.date, Math.round(P.days * (1 - Math.min(100, teamSkill(s)) * 0.003)));
  s.agency.ap--;
  post(s, `probe:${id}`, '스카우팅', -P.cost, `${p.name} POT ${P.name}`, p.id);
  (s.probes ??= []).push({ pid, n: (n + 1) as 1 | 2 | 3, due });
  return { ok: true, msg: `${p.name} ${josa(P.name, '을/를')} 시작했습니다. ${fmtShort(due)}에 결과가 나옵니다.` };
}

/** 날마다 확인한다. 결과가 나왔으면 true */
export function finishProbes(s: GameState): boolean {
  const due = s.probes?.filter((x) => x.due <= s.date) ?? [];
  if (!due.length) return false;
  s.probes = s.probes!.filter((x) => x.due > s.date); if (!s.probes.length) delete s.probes;
  let any = false;
  for (const x of due) {
    const p = s.players[x.pid];
    // 그사이 우리와 계약했거나 은퇴했으면 알릴 것이 없다
    if (!p || p.agencyId === 'me' || p.status === '은퇴') continue;
    const real = Math.round(Math.max(p.pot, p.ovr)), wide = PROBE[x.n - 1].wide;
    // 실제 값은 범위 안 어디에나 있을 수 있다. 가운데 값이 정답이라는 뜻이 아니다
    let lo = real - Math.round(hash01(`${p.id}${x.due}${x.n}look`) * wide), hi = lo + wide;
    if (p.probe && !old(s, p) && x.n > p.probe.n) { lo = Math.max(lo, Math.min(p.probe.lo, real)); hi = Math.min(hi, Math.max(p.probe.hi, real)); }
    p.probe = { n: x.n, lo: clamp(lo, p.ovr, 99), hi: clamp(hi, p.ovr, 99), y: s.year, d: s.date };
    any = true;
    s.inbox.unshift({
      id: nextId(s, 'i'), type: 'notice', blocking: false, date: s.date, expires: addDays(s.date, 45), playerId: p.id, title: `${p.name} POT ${PROBE[x.n - 1].name} 결과`,
      body: `${p.pos}, ${ageOf(s, p)}세, OVR ${p.ovr}. ${x.n === 3 ? 'POT는' : '예상 POT는'} ${lookOf(s, p)!.text}입니다.`, options: [{ id: 'open', label: '선수 보기', primary: true }, { id: 'ok', label: '확인' }],
    });
  }
  return any;
}

/** 화면에 보여 줄 조사 결과. 조사하지 않았으면 null */
export function lookOf(s: GameState, p: Player): { text: string; sure: boolean; old: boolean; mid: number; note: string } | null {
  if (!p.probe || p.agencyId === 'me' || p.status === '은퇴') return null;
  const lo = Math.max(p.probe.lo, p.ovr), hi = Math.max(p.probe.hi, p.ovr), was = old(s, p);
  return { text: lo === hi ? `${lo}` : `${lo}~${hi}`, sure: p.probe.n === 3 && !was, old: was, mid: (lo + hi) / 2, note: was ? `${p.probe.y}년 조사. 그 뒤에 달라졌을 수 있습니다.` : p.probe.n === 3 ? '정밀 조사로 확인' : `${PROBE[p.probe.n - 1].name} 결과, ${fmtShort(p.probe.d)}` };
}
export const probeLeft = (s: GameState, p: Player) => { const x = probing(s, p); return x ? Math.max(1, diffDays(s.date, x.due)) : 0; };
export const probeText = (n: number) => `${PROBE[n].name} · ${won(PROBE[n].cost)}, 활동력 1`;
