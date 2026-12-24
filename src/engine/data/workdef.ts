/** 업무 템플릿의 형식과 분류. 그림(img)이 업무의 종류이며, 분류·전문 분야·대응 방법이 모두 여기에서 정해진다 */
import type { GameState, Player, RequestKind, SkillArea, TaskImg } from '../types';
import type { Ctx, Firm } from './events';

export type WorkWho = '구단' | '언론' | '의료진' | '광고주' | '전문가' | '해외 구단' | '가족' | '선수' | '직원';
/** biz 기업 관계, media 언론 평가, all 소속 선수 전체 신뢰도 */
export interface WorkFx { trust?: number; deal?: number; club?: number; play?: number; career?: number; rel?: number; rep?: number; fame?: number; biz?: number; media?: number; all?: number }
export interface WorkDef {
  id: string; img: TaskImg; title: string; want: string; who: WorkWho;
  /** 중요도 1~3, 예상 소요 기간(일), 비용(만원), 기본 성공률 */
  hi: 1 | 2 | 3; days: number; cost: number; base: number;
  when: (c: Ctx, s: GameState, p: Player) => boolean;
  body: string; ok: string; mid: string; no: string; fx: WorkFx;
  /** 같은 주제의 기존 선수 요청. 둘이 겹쳐 생기지 않게 발생 기록을 함께 쓴다 */
  twin?: RequestKind;
  /** 잘 풀렸을 때 실제로 바뀌는 것. ad는 기업의 실제 제안을 수신함으로 부른다 */
  act?: 'pledge' | 'favor' | 'calm' | 'adapt' | 'convert' | 'ad';
  /** 회사 업무가 생기는 조건. 있으면 선수가 없는 업무다 */
  firm?: (f: Firm, s: GameState) => boolean;
  /** 앞선 업무에서만 이어진다 */
  chain?: true;
  /** 결과에 따라 이어지는 업무와 며칠 뒤인지 */
  next?: { ok?: string; mid?: string; no?: string; d: number };
  /** 최종 승인하면 들어오는 수수료의 기준(만원) */
  pay?: number;
  /** 같은 업무가 다시 생기는 간격. 없으면 WORK.every */
  every?: number;
}
export type Extra = Pick<WorkDef, 'twin' | 'act' | 'chain' | 'next' | 'pay' | 'every'>;
export const between = (c: { md: string }, a: string, b: string) => c.md >= a && c.md <= b;
export const w = (id: string, img: TaskImg, who: WorkWho, hi: 1 | 2 | 3, days: number, cost: number, base: number, title: string, want: string, when: WorkDef['when'], body: string, [ok, mid, no]: [string, string, string], fx: WorkFx, x: Extra = {}): WorkDef => ({ id, img, who, hi, days, cost, base, title, want, when, body, ok, mid, no, fx, ...x });
/** 회사 업무 */
export const firm = (id: string, who: WorkWho, hi: 1 | 2 | 3, days: number, cost: number, base: number, title: string, want: string, when: NonNullable<WorkDef['firm']>, body: string, [ok, mid, no]: [string, string, string], fx: WorkFx, x: Extra = {}): WorkDef => ({ id, img: 'management', who, hi, days, cost, base, title, want, when: () => false, firm: when, body, ok, mid, no, fx, ...x });

export type WorkCat = '선수 관리' | '계약 협상' | '구단 관계' | '광고·브랜드' | '언론·법무' | '회사 운영';
export const CATS: WorkCat[] = ['선수 관리', '계약 협상', '구단 관계', '광고·브랜드', '언론·법무', '회사 운영'];
/** 그림 이름은 public/task/task_*.webp */
export const TASKS: Record<TaskImg, { name: string; cat: WorkCat; area: SkillArea }> = {
  contract: { name: '계약 협상', cat: '계약 협상', area: 'deal' }, counseling: { name: '선수 상담', cat: '선수 관리', area: 'care' }, club_meeting: { name: '구단 미팅', cat: '구단 관계', area: 'club' }, player_analysis: { name: '선수 가치 분석', cat: '계약 협상', area: 'data' },
  sponsorship: { name: '광고·스폰서', cat: '광고·브랜드', area: 'brand' }, media: { name: '언론 대응', cat: '언론·법무', area: 'brand' }, medical: { name: '의료·재활', cat: '선수 관리', area: 'care' }, legal: { name: '계약서·분쟁', cat: '언론·법무', area: 'deal' },
  overseas: { name: '해외 협의', cat: '계약 협상', area: 'global' }, family: { name: '가족 면담', cat: '선수 관리', area: 'care' }, management: { name: '회사 운영', cat: '회사 운영', area: 'data' }, retirement: { name: '은퇴·진로', cat: '선수 관리', area: 'care' },
};
/** 달마다 자주 들어오는 업무 종류 */
export const SEASON: Record<number, TaskImg[]> = {
  1: ['contract', 'player_analysis', 'management'], 2: ['medical', 'club_meeting', 'sponsorship'], 3: ['medical', 'club_meeting', 'sponsorship'], 4: ['counseling', 'club_meeting'], 5: ['counseling', 'club_meeting', 'family'], 6: ['counseling', 'medical', 'media'],
  7: ['sponsorship', 'media', 'player_analysis'], 8: ['sponsorship', 'media', 'player_analysis'], 9: ['player_analysis', 'contract', 'family'], 10: ['contract', 'overseas', 'club_meeting'], 11: ['contract', 'overseas', 'legal'], 12: ['management', 'retirement', 'counseling'],
};
