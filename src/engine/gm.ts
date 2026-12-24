/**
 * 구단 단장의 협상 성향, 말투, 우리와의 지난 거래에 대한 기억.
 * 성향은 첫 제안과 수락 확률, 철회 위험만 바꾸고 구단의 예산 상한은 바꾸지 않는다. 해외 구단에는 적용하지 않는다.
 */
import type { GameState } from './types';
import { clamp, diffDays, hash01 } from './util';

export type Style = '원칙' | '승부' | '분석' | '의리' | '실리';
export type Moment = 'open' | 'yes' | 'no' | 'walk' | 'counter' | 'final' | 'hold' | 'sign';
/** first: 첫 제안 비율, odds: 요구 폭(up)에 따른 수락 확률, walk: 철회 위험 배수, counter: 거절한 뒤 다가오는 폭, memory: 지난 거래를 무겁게 보는 정도 */
interface Trait { name: string; hint: string; first: number; odds: (up: number) => number; walk: number; counter: number; memory: number; say: Record<Moment, string[]> }

export const STYLES: Record<Style, Trait> = {
  원칙: {
    name: '원칙주의', hint: '첫 제안이 후한 대신 한번 정한 금액을 잘 바꾸지 않습니다', first: 0.03, odds: () => -0.05, walk: 0.8, counter: 0.7, memory: 1,
    say: {
      open: ['저희 기준에 맞춰 드릴 수 있는 금액을 처음부터 말씀드렸습니다.', '규정과 예산 안에서 정한 조건입니다. 검토해 주십시오.'],
      yes: ['근거가 충분하군요. 그 조건으로 하겠습니다.'], no: ['기준에서 벗어납니다. 처음 조건이 최종안입니다.'], walk: ['더 논의할 사안이 아닌 것 같습니다. 제안을 거두겠습니다.'],
      counter: ['조금 조정했습니다. 큰 변화는 어렵습니다.'], final: ['이 금액이 저희의 최종안입니다.'], hold: ['알겠습니다. 약속한 날짜에 다시 뵙죠.'], sign: ['약속한 조건은 빠짐없이 지키겠습니다.'],
    },
  },
  승부: {
    name: '승부사', hint: '큰 요구일수록 잘 받아들이지만, 수가 틀리면 쉽게 자리를 뜹니다', first: 0, odds: (up) => (up >= 0.1 ? 0.07 : -0.03), walk: 1.35, counter: 1, memory: 1,
    say: {
      open: ['돌려 말하지 맙시다. 원하는 게 있으면 크게 부르세요.', '이 선수, 꼭 데려가고 싶습니다. 시원하게 갑시다.'],
      yes: ['좋습니다. 그 배짱에 걸어 보죠.'], no: ['그건 아닙니다. 처음 조건에서 끝냅시다.'], walk: ['여기까지 합시다. 저희는 빠지겠습니다.'],
      counter: ['그럼 이 정도는 어떻습니까?'], final: ['마지막 패를 꺼냈습니다. 이게 끝입니다.'], hold: ['오래 기다리는 성격은 아닙니다. 12일 드리죠.'], sign: ['좋은 승부였습니다. 이제 우승만 남았군요.'],
    },
  },
  분석: {
    name: '데이터파', hint: '작은 폭의 요구는 잘 들어주지만, 지나친 요구에는 단호합니다', first: 0.01, odds: (up) => (up <= 0.08 ? 0.07 : up >= 0.15 ? -0.08 : 0), walk: 1, counter: 1.1, memory: 0.6,
    say: {
      open: ['최근 세 시즌 기록과 비슷한 선수들의 계약을 놓고 계산한 금액입니다.', '숫자는 거짓말을 하지 않습니다. 저희 평가를 보내 드립니다.'],
      yes: ['저희 모델의 오차 범위 안입니다. 받아들이겠습니다.'], no: ['그 금액을 뒷받침할 기록이 없습니다. 처음 조건이 최종안입니다.'], walk: ['계산이 맞지 않습니다. 이번에는 물러나겠습니다.'],
      counter: ['다시 계산해 봤습니다. 이 정도까지는 가능합니다.'], final: ['저희가 산출한 최대치입니다.'], hold: ['그동안 자료를 더 검토해 두겠습니다.'], sign: ['합리적인 계약이라고 생각합니다.'],
    },
  },
  의리: {
    name: '의리파', hint: '좋은 거래도 나쁜 거래도 오래 기억합니다. 요구가 거절돼도 잘 물러나지 않습니다', first: 0, odds: () => 0, walk: 0.6, counter: 1, memory: 1.9,
    say: {
      open: ['오래 볼 사이 아닙니까. 서로 섭섭하지 않게 해 봅시다.', '선수를 가족처럼 생각합니다. 편하게 말씀하세요.'],
      yes: ['그동안의 정을 봐서 맞춰 드리겠습니다.'], no: ['마음은 굴뚝같지만 어렵습니다. 처음 조건으로 이해해 주세요.'], walk: ['솔직히 섭섭합니다. 이번에는 없던 일로 하시죠.'],
      counter: ['조금 더 보탰습니다. 제 성의로 봐 주세요.'], final: ['더는 어렵습니다. 부디 받아 주세요.'], hold: ['천천히 생각하세요. 기다리겠습니다.'], sign: ['고맙습니다. 이 인연 잊지 않겠습니다.'],
    },
  },
  실리: {
    name: '실리파', hint: '첫 제안은 낮게 부르지만 협상으로 올릴 여지가 큽니다', first: -0.04, odds: () => 0.06, walk: 1, counter: 1.35, memory: 0.8,
    say: {
      open: ['우선 이 정도에서 시작해 보시죠. 이야기는 나눠 봐야 아는 거니까요.', '예산이 빠듯합니다. 그래도 자리는 마련했습니다.'],
      yes: ['하하, 역시 만만치 않으시네요. 그렇게 합시다.'], no: ['그건 남는 장사가 아니네요. 처음 조건이 마지막입니다.'], walk: ['다른 선수를 알아보는 편이 낫겠습니다.'],
      counter: ['조금 더 얹었습니다. 이만하면 괜찮지 않습니까?'], final: ['주머니를 다 털었습니다. 이게 끝입니다.'], hold: ['급할 것 없죠. 서로 계산기를 다시 두드려 봅시다.'], sign: ['서로 남는 거래였습니다. 다음에도 부탁드립니다.'],
    },
  },
};
/** 가상의 10개 구단 단장 */
export const GMS: Record<string, { name: string; style: Style }> = {
  SD: { name: '한도겸', style: '의리' }, SG: { name: '윤세라', style: '분석' }, GD: { name: '백승도', style: '실리' }, DH: { name: '노경식', style: '의리' }, IE: { name: '차유진', style: '승부' },
  DL: { name: '문정환', style: '원칙' }, CR: { name: '서이안', style: '분석' }, SW: { name: '오태경', style: '원칙' }, BT: { name: '강무열', style: '승부' }, GP: { name: '임채원', style: '실리' },
};
/** 구단의 단장. s를 주면 게임 안에서 바뀐 단장을 본다 */
export const gmOf = (teamId: string, s?: GameState) => { const g = (GMS[teamId] && s?.gms?.[teamId]) || GMS[teamId]; return g ? { ...g, trait: STYLES[g.style] } : null; };
/** 단장의 한마디. 같은 상황에서는 늘 같은 말을 한다 */
export function gmLine(teamId: string, at: Moment, key = '', s?: GameState): string {
  const l = gmOf(teamId, s)?.trait.say[at];
  return l ? l[Math.floor(hash01(teamId + at + key) * l.length)] : '';
}

/* ---------- 지난 거래에 대한 기억 ---------- */
const KEEP = 8, YEARS = 3;
export function remember(s: GameState, teamId: string | null | undefined, t: string, v: number) {
  const T = teamId ? s.teams[teamId] : undefined;
  if (T && gmOf(teamId!)) T.memo = [{ d: s.date, t, v }, ...(T.memo ?? [])].slice(0, KEEP);
}
/** 3년에 걸쳐 흐려지는 기억의 합 */
export const memoryOf = (s: GameState, teamId: string) => (s.teams[teamId]?.memo ?? []).reduce((n, m) => n + m.v * Math.max(0, 1 - diffDays(m.d, s.date) / (365 * YEARS)), 0);
/** 기억이 수락 확률에 주는 영향. 최대 ±7%p */
export const memoryOdds = (s: GameState, teamId: string) => { const g = gmOf(teamId, s); return g ? clamp(memoryOf(s, teamId) * 0.01 * g.trait.memory, -0.07, 0.07) : 0; };
export const memoryText = (s: GameState, teamId: string) => { const v = memoryOf(s, teamId); return !s.teams[teamId]?.memo?.length ? '아직 거래한 적 없음' : v >= 2.5 ? '우리를 믿고 있음' : v >= 0.8 ? '좋은 기억' : v > -0.8 ? '특별한 감정 없음' : v > -2.5 ? '조금 경계함' : '우리를 껄끄러워함'; };
/** 단장의 성향과 기억이 이번 요구의 수락 확률에 주는 영향. up은 지금 제안에서 올려 달라는 비율 */
export const gmOdds = (s: GameState, teamId: string, up: number) => { const g = gmOf(teamId, s); return g ? g.trait.odds(up) + memoryOdds(s, teamId) : 0; };
