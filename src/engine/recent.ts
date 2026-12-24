/** 선수의 가장 최근 성적. 1군과 2군 가운데 더 많이 뛴 곳의 기록을 고르고, 어디서 낸 성적인지 늘 함께 적는다 */
import type { BatLine, PitLine, Player } from './types';
import { stageText, youthStage } from './gems';
import { lineText } from './stats';

export interface Recent { y: number; at: string; bat?: BatLine; pit?: PitLine }
type Lines = { bat?: BatLine; pit?: PitLine; minorBat?: BatLine; minorPit?: PitLine; osBat?: BatLine; osPit?: PitLine };
/** 타석과 상대한 타자 수를 같은 잣대로 쓴다. 투수가 3이닝을 던지면 1군 기록으로 볼 만하다 */
const size = (b?: BatLine, p?: PitLine) => Math.max(b?.pa ?? 0, p ? p.bf || p.outs : 0);
function top(y: number, l: Lines, abroad: boolean): Recent | null {
  const list: [string, BatLine | undefined, PitLine | undefined][] = [['1군', l.bat, l.pit], ['해외 1군', l.osBat, l.osPit], [abroad ? '하부리그' : '2군', l.minorBat, l.minorPit]];
  const best = list.filter((x) => size(x[1], x[2]) > 0).sort((a, b) => size(b[1], b[2]) - size(a[1], a[2]))[0];
  return best ? { y, at: best[0], ...(best[1] ? { bat: best[1] } : {}), ...(best[2] ? { pit: best[2] } : {}) } : null;
}
/** 진행 중인 시즌, 없으면 가장 최근에 뛴 시즌 */
export function recentLine(s: { year: number }, p: Player): Recent | null {
  const stage = youthStage(p), now = top(s.year, p, p.status === '해외');
  if (now) return stage && now.at === '2군' ? { ...now, at: stage.at } : now;
  for (const c of [...p.career].reverse()) { const r = top(c.year, c, !!c.overseas); if (r) return r; }
  return null;
}
/** 목록에 쓰는 한 줄. 1군 기록이 없어도 2군, 하부리그, 학교 성적을 보여 준다 */
export function recentText(s: { year: number }, p: Player): string {
  if (youthStage(p)) return stageText(p) || '아직 출전 기록 없음';
  const r = recentLine(s, p);
  return r ? `${r.y < s.year ? `${r.y}년 ` : ''}${r.at === '1군' ? '' : `${r.at} `}${lineText(r.bat, r.pit)}` : p.youth?.length ? `${p.youth.at(-1)!.y}년 ${p.youth.at(-1)!.t}` : '아직 출전 기록 없음';
}
