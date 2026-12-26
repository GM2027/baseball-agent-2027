/** 등급·순위·업적의 속도 확인용 출력. LEGACY=시드 일 때만 실행된다. */
import { test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import { play } from './bot';
import { ACHIEVEMENTS, careerPoints, GRADES, myParts, myScore } from '../src/engine/legacy';
import { worldRanking } from '../src/engine/rivals';
import { clients, won } from '../src/engine/util';
import type { GameState } from '../src/engine/types';
import { branchLv, seated } from '../src/engine/branch';
import { branchCost, expectedFeeOf } from '../src/engine/finance';
import { MAJORS } from '../src/engine/data/overseas';

const seats = (g: GameState) => MAJORS.map((k) => (branchLv(g, k) ? ` ${k}${branchLv(g, k)}:${seated(g, k).length}명(연 ${won(seated(g, k).reduce((n, p) => n + expectedFeeOf(g, p) * 10, 0))}, 운영 ${won(branchCost(g, k) * 12)})` : '')).join('');
test.runIf(process.env.LEGACY)('legacy', () => {
  const s = newGame({ agentName: '봇', agentAge: 35, agencyName: '봇 에이전시', difficulty: 'normal', slot: 1, seed: Number(process.env.LEGACY) });
  const top = () => worldRanking(s).slice(0, 4).map((r) => `${r.name}(${r.area}) ${r.score.toFixed(1)}[${Object.values(r.parts).map((v) => Math.round(v)).join('/')}]`).join(' ');
  const rows = ['시작 ' + top()], seen = new Set<string>(), pts: number[] = [];
  let year = s.year;
  play(s, 365 * Number(process.env.YEARS ?? 20), (g) => {
    for (const p of Object.values(g.players)) if (p.retired === g.year && !seen.has(p.id)) { seen.add(p.id); pts.push(careerPoints(p)); }
    if (g.year === year) return;
    const r = g.legacy.ranks.at(-1)!;
    rows.push(`${year} ${GRADES[g.legacy.grade].name} ${myScore(g).toFixed(1)}[${Object.values(myParts(g)).map((v) => Math.round(v)).join('/')}] 국내${r.domestic} 세계${r.world} n${clients(g).length} 사무${g.agency.office}${seats(g)} 자금 ${won(g.agency.cash)} 누적 ${won(g.legacy.feats.total)} | ${JSON.stringify(g).length >> 10}KB ${year % 4 ? '' : top()}`);
    year = g.year;
  });
  pts.sort((a, b) => b - a);
  console.log(rows.join('\n'), '\n업적', ACHIEVEMENTS.map((a) => `${a.name}:${s.legacy.done[a.id] ?? `${a.now(s)}/${a.goal}`}`).join(' | '), '\n은퇴 점수', pts.length, [0, 5, 10, 20, 30, 40].map((i) => pts[i]).join(','), 'FA', won(s.legacy.bigFa), s.gameOver ?? '');
}, 900000);
