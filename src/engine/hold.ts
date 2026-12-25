/** 구단의 보류권. 구단 계약이 끝나도 FA 승인이나 방출 전까지는 원소속구단하고만 협상한다. 에이전트 계약과는 별개다 */
import type { GameState, Player } from './types';
import { faLeft } from './value';
import { unsignedFa } from './negotiation';
import { teamName } from './data/teams';
import { josa } from './util';

export function holdText(s: GameState, p: Player): string {
  if (p.status !== '프로') return p.faMarket ? 'FA 신분이라 모든 구단과 협상할 수 있습니다. 에이전트 계약은 그대로입니다.' : '보류권을 가진 구단이 없어 자유롭게 입단 계약을 맺을 수 있습니다. 에이전트 계약은 그대로입니다.';
  const club = teamName(p.teamId), left = faLeft(p), end = p.contract?.endYear ?? s.year;
  if (left) return `${josa(club, '이/가')} 보류권을 갖고 있습니다. 구단 계약이 끝나도 자유계약선수가 되지 않고, FA 자격까지 1군 ${left}시즌이 남았습니다.`;
  return end > s.year ? `FA 자격을 채웠습니다. 구단 계약이 끝나는 ${end}년 11월에 신청할 수 있습니다.` : end < s.year ? `연봉 계약이 끝났지만 ${club}의 보류 선수입니다. 원소속구단과 협상합니다.` : 'FA 자격을 채웠습니다. 올해 11월에 신청할 수 있고, 신청하지 않으면 원소속구단이 보류권을 갖습니다.';
}

/** 목록에 쓰는 FA 표시. 시장에 나온 선수, 올해 11월에 신청할 수 있는 선수, 자격은 채웠지만 계약이 남았거나 신청하지 않은 선수 */
export function faMark(s: GameState, p: Player): { text: string; hot: boolean; note: string } | null {
  if (p.nationality !== '대한민국') return null;
  if (p.status === '무소속') return p.faMarket ? { text: unsignedFa(s, p) ? '미계약 FA' : 'FA', hot: true, note: '모든 구단과 협상할 수 있습니다' } : null;
  if (p.status !== '프로' || !p.contract) return null;
  const left = faLeft(p), md = s.date.slice(5), ends = p.contract.endYear === s.year && !p.nextContract;
  // 자격까지 한 시즌 남은 선수는 올해 시즌을 채워야 하므로 시즌이 끝나기 전까지만 예정으로 본다
  if (ends && md < '11-10' && (!left || (left === 1 && md < '11-01'))) return { text: left ? '올해 FA 예정' : '올해 FA', hot: true, note: left ? '올해 1군 시즌을 채우면 11월 8일에 신청할 수 있습니다' : '11월 8일에 신청할 수 있습니다' };
  return left ? null : { text: 'FA 자격', hot: false, note: p.nextContract || p.contract.endYear > s.year ? '구단 계약이 끝나는 해에 신청할 수 있습니다' : '신청하지 않아 원소속구단이 보류권을 갖고 있습니다' };
}
