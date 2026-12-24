/** 담당 직원. 사무실이 커지면 분야별 담당자가 생긴다. 직원은 검토 의견과 추천안만 내고, 실행은 언제나 사용자가 승인한다 */
import type { CrewRole, GameState, TaskImg } from './types';
import { clamp, hash01, teamSkill } from './util';

export const CREW: Record<CrewRole, { name: string; office: number; imgs: TaskImg[] }> = {
  care: { name: '선수 매니저', office: 1, imgs: ['counseling', 'medical', 'family', 'retirement', 'club_meeting', 'management'] },
  deal: { name: '계약 담당자', office: 1, imgs: ['contract', 'player_analysis', 'management'] },
  brand: { name: '마케팅 담당자', office: 1, imgs: ['sponsorship', 'media'] },
  law: { name: '법무 담당자', office: 2, imgs: ['legal'] },
  global: { name: '해외 담당자', office: 2, imgs: ['overseas'] },
};
const NAMES = ['강서윤', '문태호', '배지안', '손도윤', '신예린', '안재희', '오세진', '윤가람', '임하늘', '장민서', '정이든', '조은별', '차현우', '한유진', '홍수빈'];
export interface Staff { role: CrewRole; name: string; title: string; skill: number }
export function crewOf(s: GameState): Staff[] {
  return (Object.keys(CREW) as CrewRole[]).filter((r) => s.agency.office >= CREW[r].office).map((role, i) => ({ role, title: CREW[role].name, name: NAMES[(Math.floor(hash01(`${s.id}crew`) * NAMES.length) + i * 4) % NAMES.length], skill: Math.round(clamp(teamSkill(s) + (hash01(`${s.id}${role}`) - 0.5) * 20, 30, 95)) }));
}
/** 이 종류의 업무를 맡을 직원 */
export const staffFor = (s: GameState, img: TaskImg) => crewOf(s).find((x) => CREW[x.role].imgs.includes(img));
/** 한 사람이 함께 맡을 수 있는 업무 수 */
export const crewRoom = (s: GameState) => (s.agency.office >= 3 ? 2 : 1);
export const reviewDays = (x: Staff) => Math.max(2, Math.round(8 - x.skill / 16));
