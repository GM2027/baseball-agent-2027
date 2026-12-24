/**
 * 선수의 성장 스토리와 커리어 타임라인. 이미 일어난 경기, 계약, 부상, 수상 기록만 읽는다.
 * 성적이나 능력치를 바꾸지 않고, 숨은 성장 데이터도 읽지 않는다.
 */
import type { GameState, Player, StoryKind } from './types';
import { teamName } from './data/teams';
import { leagueOf } from './data/overseas';
import { addDays, addNews, ageOf, clients, josa, won } from './util';
import { latestLine, lineText } from './stats';

const REPEAT = new Set<StoryKind>(['release', 'resign', 'type', 'client']);
export const hasStory = (p: Player, k: StoryKind) => !!p.story?.some((x) => x.k === k);
function mark(s: GameState, p: Player, k: StoryKind, t: string, body?: string) {
  if (!REPEAT.has(k) && hasStory(p, k)) return;
  (p.story ??= []).push({ d: s.date, k, t });
  if (p.story.length > 30) p.story.splice(0, p.story.length - 30);
  if (body && p.agencyId === 'me') addNews(s, '선수', `${p.name}, ${t}`, body, { playerId: p.id, teamId: p.teamId ?? undefined, mine: true });
}
const local = (p: Player) => p.nationality === '대한민국';

/** 구단과 계약이 확정된 직후. 이전 소속 정보가 지워지기 전에 부른다 */
export function storyDeal(s: GameState, p: Player, kind: string, teamId: string, total: number) {
  if (!local(p)) return;
  const club = teamName(teamId), L = leagueOf(teamId);
  if (L) mark(s, p, 'abroad', `${club} 입단, 해외 진출`);
  else if (kind === 'FA') mark(s, p, 'fa', `첫 FA 계약, ${josa(club, '과/와')} 총액 ${won(total)}`);
  else if (kind === '입단' && p.story?.filter((x) => x.k === 'release' || x.k === 'resign').at(-1)?.k === 'release') mark(s, p, 'resign', `${club} 입단, 방출 뒤 재취업`, '새 유니폼을 입고 다시 도전한다.');
  if ((kind === '신인' || kind === '입단') && !p.career.length) mark(s, p, 'pro', p.contract?.trainee || p.contract?.prep ? `${club}에 육성선수로 입단` : `${josa(club, '과/와')} 프로 첫 계약`, '프로 선수로 첫발을 내디딘다.');
}
export const storyRelease = (s: GameState, p: Player) => { if (local(p)) mark(s, p, 'release', `${teamName(p.teamId)}에서 방출`); };
export const storyClient = (s: GameState, p: Player) => mark(s, p, 'client', `${josa(s.agency.name, '과/와')} 에이전트 계약`);

/** 하루 경기가 끝난 뒤: 1군 데뷔, 첫 승리, 첫 홈런 */
export function dailyFirsts(s: GameState) {
  for (const p of Object.values(s.players)) {
    if (p.status !== '프로' || p.squad !== '1군' || !local(p)) continue;
    const b = p.bat, t = p.pit;
    if (!(b && (b.g === 1 || (b.hr > 0 && b.hr <= 4))) && !(t && (t.g === 1 || t.w === 1))) continue;
    // 기록이 일부만 남은 베테랑은 처음인지 확인할 수 없다
    if (p.service > 6 && p.career.length < p.service) continue;
    const old = p.career.filter((c) => (c.bat?.g ?? 0) + (c.pit?.g ?? 0) > 0);
    if (!old.length && (b?.g === 1 || t?.g === 1)) mark(s, p, 'debut', '1군 데뷔', `${teamName(p.teamId)} 유니폼을 입고 처음 1군 경기에 나섰다.`);
    if (b && b.hr > 0 && b.hr <= 4 && !old.some((c) => c.bat?.hr)) mark(s, p, 'hr', '프로 첫 홈런', '1군 무대에서 첫 홈런을 쳤다.');
    if (t?.w === 1 && !old.some((c) => c.pit?.w)) mark(s, p, 'win', '프로 첫 승리', '1군 무대에서 첫 승리를 챙겼다.');
  }
}
/** 시즌 기록을 보관한 직후: 처음으로 한 시즌을 1군에서 보냈는지 */
export function storySeason(s: GameState, p: Player) {
  if (!local(p) || p.career.at(-1)?.year !== s.year || p.career.at(-1)!.regDays < FULL || p.career.slice(0, -1).some((c) => c.regDays >= FULL) || p.service > 6) return;
  mark(s, p, 'regular', '첫 1군 풀타임 시즌', `${lineText(p.career.at(-1)!.bat, p.career.at(-1)!.pit)}. 처음으로 시즌 내내 1군을 지켰다.`);
}
const FULL = 145;

/* ---------- 성장 유형 ---------- */
export interface Arc { name: string; text: string }
/** 해마다 기록된 시즌 말 OVR과 지금의 OVR */
export const ovrs = (s: GameState, p: Player) => {
  const list = p.career.filter((c) => c.ovr !== undefined).map((c) => ({ year: c.year, v: c.ovr! }));
  if (p.status !== '은퇴' && list.at(-1)?.year !== s.year) list.push({ year: s.year, v: p.ovr });
  return list;
};
export function arcOf(s: GameState, p: Player): Arc | null {
  if (p.status === '아마추어' || !local(p)) return null;
  const age = ageOf(s, p), h = ovrs(s, p), now = h.at(-1)?.v ?? p.ovr, peak = Math.max(...h.map((x) => x.v), now), top = p.awards.filter((a) => !a.endsWith('국가대표')), line = latestLine(p), rec = lineText(line.bat, line.pit);
  const season = rec && rec !== '-' ? ` 가장 최근 시즌 성적은 ${rec}입니다.` : '';
  const full = (from: string) => p.career.find((c) => `${c.year}-04-01` >= from && c.regDays >= 100);
  const last = (k: StoryKind) => p.story?.filter((x) => x.k === k).at(-1);
  const back = last('resign'), out = last('release');
  if (back && out && Number(back.d.slice(0, 4)) >= s.year - 3 && p.status === '프로') return { name: '방출 후 재취업', text: `${out.d.slice(0, 4)}년 방출된 뒤 ${teamName(p.teamId)}에서 다시 기회를 잡았습니다.${season}` };
  const hurt = p.injuries.find((x) => x.days >= 100 && Number(x.from.slice(0, 4)) >= s.year - 3 && addDays(x.from, x.days) < s.date), again = hurt && full(addDays(hurt.from, hurt.days));
  if (hurt && again) return { name: '부상 후 재기', text: `${josa(hurt.name, '으로/로')} ${hurt.days}일을 쉬었지만 ${again.year}시즌에 돌아와 1군을 ${again.regDays}일 지켰습니다.${season}` };
  if (p.draft && p.draft.round >= 5 && (now >= 72 || top.length)) return { name: '하위 라운드 출신 스타', text: `${p.draft.year}년 ${p.draft.round}라운드 지명 선수가 OVR ${now}까지 올라왔습니다.${top.length ? ` 개인상 ${top.length}개를 받았습니다.` : ''}` };
  if (age <= 24 && now >= 70 && p.service >= 1) return { name: '어린 스타', text: `${age}세에 OVR ${now}의 기량을 갖추고 1군에서 뛰고 있습니다.${season}` };
  const young = h.filter((x) => x.year - p.birthYear <= 27).at(-1);
  if (age >= 29 && young && now - young.v >= 4 && now >= peak - 1) return { name: '늦은 전성기', text: `${young.year - p.birthYear}세에 ${young.v}였던 OVR이 ${age}세인 지금 ${now}입니다. 남들보다 늦게 전성기를 맞았습니다.` };
  if (age >= 33 && peak - now >= 4) return { name: '점진적으로 하락하는 베테랑', text: `한때 ${peak}였던 OVR이 ${now}까지 내려왔습니다. 경험으로 버티고 있습니다.${season}` };
  const t3 = h.slice(-4);
  if (t3.length >= 3 && age <= 30) {
    const gain = now - t3[0].v;
    if (gain >= 4 && t3.every((x, i) => !i || x.v >= t3[i - 1].v)) return { name: '꾸준한 성장', text: `${t3[0].year}년 ${t3[0].v}에서 한 해도 뒷걸음치지 않고 OVR ${now}까지 올랐습니다.` };
    if (gain <= 1 && age >= 22 && age <= 27 && now < 64 && p.draft && p.draft.round <= 3) return { name: '정체된 유망주', text: `${p.draft.round}라운드 지명으로 기대를 모았지만 ${t3[0].year}년 이후 OVR 변화가 ${gain > 0 ? '+' : ''}${gain}에 그쳤습니다.` };
  }
  return null;
}
/** 1월 1일: 소속 선수의 유형이 바뀌면 타임라인과 뉴스에 남긴다 */
export function yearlyArcs(s: GameState) {
  for (const p of clients(s)) {
    const a = arcOf(s, p);
    if (!a || a.name === p.arc) continue;
    p.arc = a.name;
    mark(s, p, 'type', a.name, a.text);
  }
}

/* ---------- 타임라인 ---------- */
export interface Moment { date: string; text: string }
/** 저장된 순간에 드래프트, 풀타임 시즌, 수상, 부상, 은퇴 기록을 더해 시간순으로 정리한다 */
export function timelineOf(s: GameState, p: Player): Moment[] {
  const out: Moment[] = (p.story ?? []).map((x) => ({ date: x.d, text: x.t }));
  if (p.draft) out.push({ date: `${p.draft.year}-09-13`, text: `신인 드래프트 ${p.draft.round}라운드 ${p.draft.pick}순위, ${teamName(p.draft.teamId)} 지명` });
  const top = p.career.find((c) => c.bat || c.pit || c.osBat || c.osPit), first = top ?? p.career[0], full = p.career.find((c) => c.regDays >= FULL);
  if (first && !hasStory(p, 'debut') && (p.service <= 6 || p.career.length >= p.service)) out.push({ date: `${first.year}-04-01`, text: `${top ? '첫 1군 시즌' : '첫 프로 시즌'}, ${teamName(first.overseas ?? first.teamId)}${top || first.overseas ? '' : ' 2군'}` });
  if (full && !hasStory(p, 'regular') && p.service <= 6) out.push({ date: `${full.year}-10-01`, text: '첫 1군 풀타임 시즌' });
  const by = new Map<string, string[]>();
  for (const a of p.awards) by.set(a.slice(0, 4), [...(by.get(a.slice(0, 4)) ?? []), a.slice(5)]);
  [...by].forEach(([y, a], i) => out.push({ date: `${y}-11-01`, text: `${i ? '' : '첫 수상, '}${a.join(', ')}` }));
  for (const x of p.injuries) if (x.days >= 60) { out.push({ date: x.from, text: `${x.name}, ${x.days}일 이탈` }); const d = addDays(x.from, x.days); if (d <= s.date && !(p.injury && x === p.injuries[0])) out.push({ date: d, text: '부상 복귀' }); }
  if (p.retired) out.push({ date: `${p.retired}-11-06`, text: '현역 은퇴' });
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
