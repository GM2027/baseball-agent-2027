/** 새 게임: 한 화면에서 끝난다. 시작 버튼을 누르기 전에는 저장이나 지출이 일어나지 않는다. */
import { patchText } from '../engine/rosterPatch';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { AgentOrigin } from '../engine/types';
import { OFFICES, START_CASH, START_DATE } from '../engine/data/config';
import { agencyName, koreanName } from '../engine/data/names';
import { TEAMS } from '../engine/data/teams';
import { ORIGINS, REGIONS, rentFactor } from '../engine/founding';
import { GRADES } from '../engine/legacy';
import { newGame, validateNewGame, type NewGameOptions } from '../engine/newGame';
import { fmtDate, won } from '../engine/util';
import * as db from '../save/db';
import { Emblem } from './Art';
import { preloadPrologue } from './Intro';
import { primeBgm } from './prologueBgm';
import { AgencyLogo, COLORS, DEFAULT_COLOR, LOGOS, OfficePhoto, shrinkLogo } from './Brand';
import { Confirm, FileButton, Logo, type Ask } from './parts';
import { readStartRoster, type StartRoster } from './RosterZip';
import { autosaveOn, playIntro, setTheme, themeOf, toast, useApp } from './store';

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export interface Draft { agentName: string; origin: AgentOrigin; agencyName: string; logo: string; color: string; region: string; slot: number; roster?: StartRoster; /** 커스텀 로스터의 저장 키. 빈 문자열이면 기본 로스터, 없으면 가장 최근 것 */ start?: string }
export const newDraft = (saves: db.SaveMeta[]): Draft => ({
  agentName: '', origin: 'player', agencyName: '', logo: LOGOS[0], color: DEFAULT_COLOR, region: '서울',
  slot: db.SLOTS.find((s) => !saves.some((m) => m.slot === s)) ?? 1,
});
const toOptions = (d: Draft): NewGameOptions => ({ ...d, roster: d.roster?.patch, agentAge: 32, difficulty: 'normal' });

/** 랜덤 이름은 게임 난수와 무관하며, 방금 나온 이름은 다시 나오지 않는다. */
const dice = () => ({ rng: Math.floor(Math.random() * 2 ** 31) });

const JOB: Record<AgentOrigin, ReactNode> = {
  player: <path d="m5 19 9.500-9.500M14 6.500l3.500-3 3 3-3 3.500zM4 17.500 6.500 20M6 7.500a2.500 2.500 0 1 0 0-.1" />,
  scout: <><circle cx="7" cy="15.500" r="3.500" /><circle cx="17" cy="15.500" r="3.500" /><path d="M10.500 15.500h3M4 14l2-8h3l1 6M20 14l-2-8h-3l-1 6" /></>,
  front: <path d="M4 20V9l8-5 8 5v11M3 20h18M9 20v-5h6v5M8.500 11h.01M12 11h.01M15.500 11h.01" />,
  marketing: <path d="M4 10v4h3l8 4.500v-13L7 10zM18 9.500c1.300 1.400 1.300 3.600 0 5M8 14.500 9.500 20" />,
  rookie: <path d="M4 8h16v11H4zM9 8V5h6v3M4 13h16M12 12v2" />,
};
/** 성장 단계마다 새로 영입할 수 있는 선수 (recruiting.ts의 recruitScope) */
const ROAD = ['고교·대학 유망주와 독립리그 선수', '프로 2군과 무소속 선수', '프로 1군과 FA 선수'];
const Head = ({ n, title, sub }: { n: number; title: string; sub: string }) => <header className="cstep"><i className="num">{n}</i><h2>{title}</h2><span className="sub small">{sub}</span></header>;

export function Career({ draft: d, setDraft, saves, onClose }: { draft: Draft; setDraft: (d: Draft) => void; saves: db.SaveMeta[]; onClose: () => void }) {
  useApp(); // 화면 모드가 바뀌면 다시 그린다
  const light = themeOf() === 'light';
  const [err, setErr] = useState('');
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const latest = useRef(d);
  useEffect(() => { latest.current = d; }, [d]);
  useEffect(() => { void preloadPrologue(); }, []);
  const [starts, setStarts] = useState<db.SaveMeta[]>([]), start0 = d.start ?? starts[0]?.key ?? '';
  useEffect(() => { db.listOf('start').then(setStarts, () => undefined); }, []);
  const set = (p: Partial<Draft>) => { const next = { ...latest.current, ...p }; latest.current = next; setErr(''); setDraft(next); };
  const full = db.SLOTS.every((s) => saves.some((m) => m.slot === s));
  const inSlot = (slot: number) => saves.filter((s) => s.slot === slot).sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1))[0];

  const start = async () => {
    if (busy) return;
    setBusy(true);
    primeBgm();
    try {
      const g = newGame({ ...toOptions(d), ...(start0 ? { base: await db.load(start0) } : {}) });
      const kind: db.SaveKind = autosaveOn() ? 'auto' : 'manual';
      try {
        // 새 게임을 먼저 저장한 뒤, 같은 슬롯에 남은 이전 게임의 다른 저장을 지운다
        const meta = await db.save(g, kind);
        await db.remove(db.keyOf(d.slot, kind === 'auto' ? 'manual' : 'auto'));
        playIntro(g, meta.savedAt);
      } catch (e) { toast(`저장하지 못한 상태로 시작합니다: ${msg(e)}`, 'bad'); playIntro(g, null); }
    } catch (e) { setErr(msg(e)); setBusy(false); }
  };
  const confirmStart = () => {
    const e = validateNewGame(toOptions(d)), old = inSlot(d.slot);
    if (e) { setErr(e); return; }
    if (old) setAsk({ title: `슬롯 ${d.slot}에 덮어쓸까요?`, body: `${old.agency}의 ${fmtDate(old.date)} 저장은 복구할 수 없습니다.`, yes: '덮어쓰고 시작', danger: true, run: () => void start() });
    else void start();
  };
  const upload = (f: File) => { shrinkLogo(f).then((logo) => set({ logo }), (e) => toast(msg(e), 'bad')); };
  const roster = (f: File) => { readStartRoster(f).then((r) => set({ roster: r }), (e) => toast(msg(e), 'bad')); };
  const mark = { name: d.agencyName, logo: d.logo, color: d.color };
  const local = TEAMS.filter((t) => t.city === d.region).map((t) => t.name);
  return (
    <main className="career">
      <img className="cbg" src={`${import.meta.env.BASE_URL}title.webp`} alt="" />
      <header className="chead"><h1 className="grow">새 게임</h1>
        <button className="btn" onClick={() => setTheme(light ? 'dark' : 'light')}>{light ? '다크 모드' : '라이트 모드'}</button>
        <button className="btn" onClick={onClose}>시작화면</button></header>
      <div className="cbody"><form className="cgrid" onSubmit={(e) => e.preventDefault()}>
        <section className="cbox csum" aria-label="창립 미리보기" style={{ '--co': d.color } as CSSProperties}>
          <div className="hq"><OfficePhoto level={0} /><div><AgencyLogo a={mark} size={76} /><div><b>{d.agencyName.trim() || '에이전시 이름'}</b><span>{d.region} {OFFICES[0].name}</span></div></div></div>
          <div className="ccard" aria-hidden="true"><div><small>대표 에이전트</small><b>{d.agentName.trim() || '에이전트 이름'}</b><span>{ORIGINS[d.origin].label} 출신</span></div><AgencyLogo a={mark} size={54} /><footer>{d.agencyName.trim() || '에이전시 이름'}<i>{d.region}</i></footer></div>
          <dl className="cfacts"><div><dt>창립일</dt><dd className="num">{fmtDate(START_DATE)}</dd></div><div><dt>자본금</dt><dd className="num gold">{won(START_CASH)}</dd></div><div><dt>월 임대료</dt><dd className="num">{won(Math.round(OFFICES[0].rent * rentFactor(d.region)))}</dd></div><div><dt>선수 정원</dt><dd className="num">{OFFICES[0].clients}명</dd></div></dl>
          <div className="croad"><h2>성장하면 만날 수 있는 선수</h2><ol>{ROAD.map((text, i) => <li key={text} data-now={!i}><Emblem grade={i} size={44} now /><div><b>{GRADES[i].name}</b><span>{text}</span></div>{!i && <span className="tag gold">시작</span>}</li>)}</ol></div>
        </section>
        <div className="cstack">
          <section className="cbox">
            <Head n={1} title="대표 에이전트" sub="회사를 이끌 사람입니다." />
            <div className="field"><label htmlFor="agent-name">이름</label><div className="withbtn"><input id="agent-name" autoFocus maxLength={12} autoComplete="off" placeholder="12자까지" value={d.agentName} onChange={(e) => set({ agentName: e.target.value })} /><button type="button" className="btn" onClick={() => set({ agentName: koreanName(dice(), new Set([d.agentName])) })}>랜덤 이름</button></div></div>
            <fieldset className="cgroup"><legend>이전 직업</legend><div className="choices jobs">{(Object.keys(ORIGINS) as AgentOrigin[]).map((k) => <label key={k} className="choice"><input type="radio" className="sr" name="origin" checked={d.origin === k} onChange={() => set({ origin: k })} /><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.700" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{JOB[k]}</svg><b>{ORIGINS[k].label}</b></label>)}</div><p className="sub small cnote">{ORIGINS[d.origin].desc} 능력 차이는 없습니다.</p></fieldset>
          </section>
          <section className="cbox">
            <Head n={2} title="에이전시" sub="이름과 본사를 정합니다." />
            <div className="field"><label htmlFor="agency-name">회사 이름</label><div className="withbtn"><input id="agency-name" maxLength={20} autoComplete="off" value={d.agencyName} onChange={(e) => set({ agencyName: e.target.value })} /><button type="button" className="btn" onClick={() => set({ agencyName: agencyName(dice(), d.agencyName) })}>랜덤 이름</button></div></div>
            <fieldset className="cgroup"><legend>본사 지역</legend><div className="choices areas">{REGIONS.map((r) => <label key={r.id} className="choice"><input type="radio" className="sr" name="region" checked={d.region === r.id} onChange={() => set({ region: r.id })} /><b>{r.id}</b><span className="small sub"><span className="nw">임대료</span> {Math.round(r.rent * 100)}%</span><span className="alogos">{TEAMS.filter((t) => t.city === r.id).map((t) => <Logo key={t.id} id={t.id} size={19} />)}</span></label>)}</div>
              <p className="sub small cnote">{local.length ? `연고 구단 ${local.join(', ')} 선수를 영입하기 쉽습니다.` : '연고 구단이 없습니다.'}</p></fieldset>
          </section>
        </div>
        <div className="cstack">
          <section className="cbox">
            <Head n={3} title="로고와 색상" sub={`로고 ${LOGOS.length}종`} />
            <fieldset className="cgroup"><legend className="sr">회사 로고</legend><div className="choices logos">{LOGOS.map((l, i) => <label key={l} className="choice pic"><input type="radio" className="sr" name="logo" checked={d.logo === l} onChange={() => set({ logo: l })} /><AgencyLogo a={{ ...mark, logo: l }} size={48} /><span className="sr">로고 {i + 1}</span></label>)}</div></fieldset>
            <div className="row"><button type="button" className="btn" onClick={() => set({ logo: LOGOS.filter((l) => l !== d.logo)[Math.floor(Math.random() * (LOGOS.length - 1))] })}>랜덤 로고</button><FileButton label="내 로고 올리기" accept="image/*" onFile={upload} />{d.logo.startsWith('data:') && <button type="button" className="btn" onClick={() => set({ logo: LOGOS[0] })}>올린 로고 지우기</button>}</div>
            <fieldset className="cgroup"><legend>대표 색상</legend><div className="choices colors">{COLORS.map((c, i) => <label key={c} className="choice swatch"><input type="radio" className="sr" name="color" checked={d.color === c} onChange={() => set({ color: c })} /><i style={{ background: c }} /><span className="sr">색상 {i + 1}</span></label>)}
              <label className="swatch custom" title="직접 고르기"><span className="sr">색상 직접 고르기</span><input type="color" value={d.color} onChange={(e) => set({ color: e.target.value })} /></label></div></fieldset>
          </section>
          <section className="cbox">
            <Head n={4} title="추가 설정" sub="건너뛰어도 됩니다." />
            <label className="field"><span>시작 로스터</span><select value={start0} onChange={(e) => set({ start: e.target.value })}><option value="">기본 로스터 (선수를 새로 만듭니다)</option>{starts.map((m) => <option key={m.key} value={m.key}>{m.agency}</option>)}</select></label>
            <div className="field"><span>로스터 ZIP 추가</span><div className="row">{d.roster ? <><span className="grow" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{d.roster.file}, {patchText(d.roster.patch)}</span><button type="button" className="btn" onClick={() => set({ roster: undefined })}>빼기</button></> : <FileButton label="ZIP 넣기" accept=".zip,application/zip" onFile={roster} />}</div></div>
            <label className="field"><span>{full ? '저장 슬롯 (빈 슬롯이 없습니다)' : '저장 슬롯'}</span><select value={d.slot} onChange={(e) => set({ slot: Number(e.target.value) })}>{db.SLOTS.map((s) => <option key={s} value={s}>슬롯 {s}: {inSlot(s)?.agency ?? '비어 있음'}</option>)}</select></label>
          </section>
        </div>
      </form></div>
      <footer className="cfoot"><p className="grow" role="alert">{err ? <span className="bad">{err}</span> : null}</p><button type="button" className="btn pri big" disabled={busy} onClick={confirmStart}>게임 시작</button></footer>
      <Confirm ask={ask} onClose={() => setAsk(null)} />
    </main>
  );
}
