/** 밸런스 확인용 출력. REPORT=1일 때만 실행된다. */
import { test } from 'vitest';
import { newGame } from '../src/engine/newGame';
import { play } from './bot';
import { clients } from '../src/engine/util';
import { avg, era, ops, sumLines } from '../src/engine/stats';
import type { BatLine, PitLine } from '../src/engine/types';
import { payroll } from '../src/engine/negotiation';
import { TEAMS } from '../src/engine/data/teams';
import { myRank } from '../src/engine/rivals';
import { summarize } from '../src/engine/finance';

test.runIf(process.env.REPORT)('years', () => {
  for (const seed of [Number(process.env.REPORT)]) {
    const s = newGame({ agentName: '봇', agentAge: 35, agencyName: '봇 에이전시', difficulty: 'normal', slot: 1, seed });
    let t0 = Date.now();
    let year = s.year;
    const rows: string[] = [];
    play(s, 365 * 8, (g) => {
      if (g.year === year) return;
      const ps = Object.values(g.players);
      const pro = ps.filter((p) => p.status === '프로');
      const rec = ps.flatMap((p) => p.career.filter((c) => c.year === year));
      const b = sumLines<BatLine>(rec.map((r) => r.bat))!, pi = sumLines<PitLine>(rec.map((r) => r.pit))!;
      const first = pro.filter((p) => p.squad === '1군');
      const q = rec.filter((r) => r.bat && r.bat.pa >= 446).map((r) => r.bat!);
      const qp = rec.filter((r) => r.pit && r.pit.outs >= 432).map((r) => r.pit!);
      const f = summarize(g, `${year}-01-01`, `${year}-12-31`);
      const sal = pro.filter((p) => p.nationality === '대한민국').map((p) => p.contract!.salary).sort((x, z) => z - x);
      rows.push(`${seed}/${year} avg ${avg(b).toFixed(3)} ops ${ops(b).toFixed(3)} era ${era(pi).toFixed(2)} R/G ${(b.r / 1440).toFixed(2)} | maxAvg ${Math.max(...q.map(avg)).toFixed(3)} HR ${Math.max(...q.map((x) => x.hr))} era ${Math.min(...qp.map(era)).toFixed(2)} W ${Math.max(...qp.map((x) => x.w))} SV ${Math.max(...rec.map((r) => r.pit?.sv ?? 0))} q${q.length}/${qp.length}`
        + ` | ovr1 ${(first.reduce((n, p) => n + p.ovr, 0) / first.length).toFixed(1)} n1 ${first.length} pro ${pro.length} am ${ps.filter((p) => p.status === '아마추어').length} fa ${ps.filter((p) => p.status === '무소속').length} ret ${ps.filter((p) => p.status === '은퇴').length} 80+ ${pro.filter((p) => p.ovr >= 80).length}`
        + ` | pay ${Math.round(TEAMS.reduce((n, t) => n + payroll(g, t.id), 0) / 10)} top ${sal[0]} med ${sal[Math.floor(sal.length / 2)]}`
        + ` | me cash ${g.agency.cash} rep ${g.agency.reputation} n ${clients(g).length} rank ${myRank(g)} rev ${f.revenue} exp ${f.expense} office ${g.agency.office} W-L ${g.history[0].standings.map((x) => x.w).join(',')} ${JSON.stringify(g).length >> 10}KB ${Date.now() - t0}ms`);
      t0 = Date.now(); year = g.year;
    });
    console.log(rows.join('\n'), s.gameOver ?? '');
  }
}, 600000);
