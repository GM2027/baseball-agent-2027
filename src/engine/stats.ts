import type { BatLine, PitLine, Player, SeasonRecord } from './types';

export const emptyBat = (): BatLine => ({ g: 0, pa: 0, ab: 0, h: 0, d: 0, t: 0, hr: 0, rbi: 0, r: 0, bb: 0, so: 0, sb: 0, cs: 0, hbp: 0 });
export const emptyPit = (): PitLine => ({ g: 0, gs: 0, outs: 0, w: 0, l: 0, sv: 0, hld: 0, h: 0, hr: 0, r: 0, er: 0, bb: 0, so: 0, bf: 0, hbp: 0 });

export function sumLines<T extends BatLine | PitLine>(lines: (T | undefined)[]): T | undefined {
  let out: Record<string, number> | undefined;
  for (const l of lines) {
    if (!l) continue;
    out ??= Object.fromEntries(Object.keys(l).map((k) => [k, 0]));
    for (const [k, v] of Object.entries(l)) out[k] = (out[k] ?? 0) + (v as number);
  }
  return out as T | undefined;
}

export const avg = (b: BatLine) => (b.ab ? b.h / b.ab : 0);
export const obp = (b: BatLine) => (b.pa ? (b.h + b.bb + (b.hbp ?? 0)) / b.pa : 0);
export const slg = (b: BatLine) => (b.ab ? (b.h + b.d + 2 * b.t + 3 * b.hr) / b.ab : 0);
export const ops = (b: BatLine) => obp(b) + slg(b);
export const era = (p: PitLine) => (p.outs ? (p.er * 27) / p.outs : p.er ? 99.99 : 0);
export const whip = (p: PitLine) => (p.outs ? ((p.h + p.bb) * 3) / p.outs : 0);
export const ip = (outs: number) => (outs % 3 ? `${Math.floor(outs / 3)}.${outs % 3}` : `${outs / 3}`);
export const rate3 = (v: number) => (v >= 1 ? v.toFixed(3) : v.toFixed(3).slice(1));

/** 시상에 쓰는 시즌 점수 */
export const batScore = (b: BatLine) => (ops(b) - 0.68) * b.pa + b.sb * 0.25;
export const pitScore = (p: PitLine) => ((5 - era(p)) * p.outs) / 9 + p.w * 2 + p.sv * 1.6 + p.hld * 0.7;

/** 직전 시즌(또는 진행 중 시즌) 1군 기록 */
/** at은 해외 1군 기록일 때의 구단 */
export function latestLine(p: Player): { bat?: BatLine; pit?: PitLine; at?: string } {
  if ((p.bat && p.bat.pa >= 50) || (p.pit && p.pit.outs >= 30)) return { bat: p.bat, pit: p.pit };
  if ((p.osBat && p.osBat.pa >= 50) || (p.osPit && p.osPit.outs >= 30)) return { bat: p.osBat, pit: p.osPit, at: p.overseas };
  const last = p.career[p.career.length - 1];
  return last ? { bat: last.bat ?? last.osBat, pit: last.pit ?? last.osPit, ...(last.bat || last.pit ? {} : { at: last.overseas }) } : {};
}

/** 진행 중 시즌을 포함한 커리어 통산. 아카이브는 연 1회만 되므로 중복 합산되지 않는다. */
export function careerTotal(p: Player): { bat?: BatLine; pit?: PitLine; seasons: SeasonRecord[] } {
  return {
    bat: sumLines<BatLine>([...p.career.map((c) => c.bat), p.bat]),
    pit: sumLines<PitLine>([...p.career.map((c) => c.pit), p.pit]),
    seasons: p.career,
  };
}

export function lineText(bat?: BatLine, pit?: PitLine): string {
  if (pit && pit.outs + pit.bf > 0) {
    const role = pit.sv >= 5 ? ` ${pit.sv}세이브` : pit.hld >= 5 ? ` ${pit.hld}홀드` : '';
    return `${pit.g}경기 ${pit.w}승 ${pit.l}패${role} ERA ${era(pit).toFixed(2)} ${ip(pit.outs)}이닝 ${pit.so}탈삼진`;
  }
  if (bat && bat.pa > 0) return `${bat.g}경기 타율 ${rate3(avg(bat))} ${bat.hr}홈런 ${bat.rbi}타점 OPS ${rate3(ops(bat))}`;
  return '1군 기록 없음';
}
