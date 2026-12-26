/**
 * 리그 환경. 평균적인 타자와 평균적인 투수가 만났을 때 타석이 끝나는 비율이다.
 * KBO 1군과 퓨처스는 2026년, 미국 1군과 하부리그는 2025~2026년, 일본 1군과 2군은 2025년 공식 기록을 모두 더해 구했다.
 * 고교·대학, 독립리그, 대만과 아직 열지 않은 리그는 공개된 합계가 없어 비슷한 무대에 맞춘 추정값이다.
 */
import type { LeagueId } from './overseas';
import type { FarmId } from './farm';

export interface Env {
  /** 타석당 삼진, 볼넷, 몸에 맞는 공, 홈런 */
  so: number; bb: number; hbp: number; hr: number;
  /** 인플레이 타구가 안타가 되는 비율, 그 안타 가운데 2루타와 3루타의 비율 */
  hip: number; s2: number; s3: number;
  /** 한 팀의 경기당 도루 */
  sb: number;
  /** 리그 평균자책점. 성적을 그 리그의 평균과 견줄 때 쓴다 */
  era: number;
}
export type EnvId = 'KBO' | 'FUT' | 'IND' | 'YTH' | LeagueId | FarmId;
const e = (so: number, bb: number, hbp: number, hr: number, hip: number, s2: number, s3: number, sb: number, era: number): Env => ({ so, bb, hbp, hr, hip, s2, s3, sb, era });
export const ENV: Record<EnvId, Env> = {
  KBO: e(0.195, 0.094, 0.0148, 0.0241, 0.312, 0.19, 0.017, 0.63, 4.66),
  FUT: e(0.169, 0.111, 0.0183, 0.0151, 0.312, 0.19, 0.024, 0.94, 4.84),
  AMB: e(0.2215, 0.0865, 0.0115, 0.0306, 0.2885, 0.2216, 0.0192, 0.7, 4.16),
  AAA: e(0.2245, 0.1105, 0.013, 0.029, 0.316, 0.224, 0.025, 1.13, 4.95),
  AA: e(0.2395, 0.106, 0.0145, 0.0255, 0.302, 0.219, 0.026, 1.35, 4.4),
  HA: e(0.2395, 0.115, 0.0175, 0.024, 0.304, 0.226, 0.028, 1.52, 4.6),
  SA: e(0.2395, 0.122, 0.0185, 0.0187, 0.314, 0.211, 0.034, 1.72, 4.6),
  RK: e(0.215, 0.147, 0.0275, 0.0144, 0.323, 0.206, 0.044, 1.98, 5.6),
  JPL: e(0.1944, 0.071, 0.0093, 0.0171, 0.2851, 0.179, 0.019, 0.54, 3.02),
  JDL: e(0.1831, 0.0809, 0.0102, 0.0126, 0.2962, 0.185, 0.027, 0.7, 3.3),
  TDL: e(0.18, 0.1, 0.016, 0.011, 0.312, 0.18, 0.026, 0.9, 4.4),
  TWL: e(0.185, 0.085, 0.013, 0.016, 0.31, 0.185, 0.022, 0.7, 4.2),
  AUL: e(0.205, 0.1, 0.016, 0.022, 0.315, 0.2, 0.025, 0.8, 4.9),
  MXL: e(0.175, 0.1, 0.014, 0.025, 0.325, 0.19, 0.018, 0.6, 5.2),
  IND: e(0.17, 0.115, 0.02, 0.018, 0.322, 0.19, 0.024, 0.9, 5.2),
  YTH: e(0.175, 0.115, 0.03, 0.007, 0.318, 0.175, 0.04, 1.3, 4.5),
};
/** 그 리그에서 평균적인 타자의 OPS */
export function envOps(x: Env): number {
  const hit = (1 - x.so - x.bb - x.hbp - x.hr) * x.hip, ab = 1 - x.bb - x.hbp - 0.009;
  return hit + x.hr + x.bb + x.hbp + (hit * (1 + x.s2 + 2 * x.s3) + 4 * x.hr) / ab;
}
/** 성적을 견줄 때 쓰는 그 리그의 평균 */
export function envAvg(x: Env): { ops: number; era: number; whip: number; k9: number } {
  const h = (1 - x.so - x.bb - x.hbp - x.hr) * x.hip + x.hr, outs = 1 - x.bb - x.hbp - h + 0.018;
  return { ops: envOps(x), era: x.era, whip: (3 * (h + x.bb)) / outs, k9: (27 * x.so) / outs };
}
