/**
 * 스카우트의 글 평가. 화면에서 직접 확인할 수 있는 사실(OVR, 나이, 능력치, 성적, 부상, 성격)만 쓴다.
 * pot, growth, dev는 읽지 않는다. 숨은 재능을 짐작하게 하는 문장이 생기지 않도록 테스트가 지킨다.
 */
import type { GameState, Personality, Player } from './types';
import { addDays, ageOf, isPitcher, josa } from './util';
import { perfOvr, ratingKeys } from './value';

const CHARACTER: Record<Personality, string> = {
  성실: '훈련 태도가 좋다는 평가가 많습니다.', 야심: '더 큰 무대에 대한 욕심을 숨기지 않습니다.', 의리: '사람과 팀에 정을 붙이면 오래 갑니다.',
  다혈질: '승부욕이 강하고 감정 기복이 있는 편입니다.', 신중: '결정을 서두르지 않고 꼼꼼히 따져 봅니다.', 낙천: '실패를 금방 털어 내는 성격입니다.',
};
const group = (p: Player) => (p.status === '아마추어' ? p.school?.level : '프로');

export function assess(s: GameState, p: Player): string[] {
  const out: string[] = [], age = ageOf(s, p);
  const peers = Object.values(s.players).filter((x) => x.id !== p.id && x.status !== '은퇴' && group(x) === group(p) && isPitcher(x) === isPitcher(p) && Math.abs(ageOf(s, x) - age) <= 1);
  if (peers.length >= 5) {
    const d = p.ovr - peers.reduce((n, x) => n + x.ovr, 0) / peers.length;
    out.push(d >= 6 ? '지금 기량은 또래 가운데 확실히 앞서 있습니다.' : d >= 2 ? '지금 기량은 또래보다 조금 앞섭니다.' : d > -3 ? '지금 기량은 또래와 비슷합니다.' : '지금 기량은 또래보다 뒤처져 있습니다.');
  }
  const r = p.ratings as unknown as Record<string, number>;
  const by = ratingKeys(p).map(([k, label]) => ({ label, v: r[k] })).sort((a, b) => b.v - a.v), top = by[0], low = by.at(-1)!;
  out.push(top.v - low.v < 6 ? '뚜렷한 약점 없이 고른 편입니다.' : `${josa(top.label, '이/가')} 가장 큰 무기이고 ${josa(low.label, '은/는')} 보완이 필요합니다.`);
  const perf = perfOvr(p);
  if (perf && perf.w > 0.3) out.push(perf.v >= p.ovr + 5 ? '최근 성적은 능력치 이상으로 좋았습니다.' : perf.v <= p.ovr - 6 ? '최근 성적은 능력치에 비해 아쉬웠습니다.' : '최근 성적은 능력치에 걸맞았습니다.');
  const hurt = p.injuries.filter((x) => x.from >= addDays(s.date, -730)).reduce((n, x) => n + x.days, 0);
  if (hurt >= 60) out.push('최근 2년 동안 부상으로 오래 쉬어 몸 상태를 살펴야 합니다.');
  out.push(CHARACTER[p.personality]);
  return out;
}
