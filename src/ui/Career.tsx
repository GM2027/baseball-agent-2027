/** 새 게임: 한 화면에서 끝난다. 시작 버튼을 누르기 전에는 저장이나 지출이 일어나지 않는다. */
import { useEffect, useRef, useState } from 'react';
import type { AgentOrigin } from '../engine/types';
import { START_CASH } from '../engine/data/config';
import { agencyName, koreanName } from '../engine/data/names';
import { TEAMS } from '../engine/data/teams';
import { ORIGINS, REGIONS } from '../engine/founding';
import { newGame, validateNewGame, type NewGameOptions } from '../engine/newGame';
import { fmtDate, won } from '../engine/util';
import * as db from '../save/db';
import { preloadPrologue } from './Intro';
import { primeBgm } from './prologueBgm';
import { AgencyLogo, COLORS, DEFAULT_COLOR, LOGOS, OfficePhoto, shrinkLogo } from './Brand';
import { Confirm, FileButton, type Ask } from './parts';
import { autosaveOn, playIntro, setTheme, themeOf, toast, useApp } from './store';

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export interface Draft { agentName: string; origin: AgentOrigin; agencyName: string; logo: string; color: string; region: string; slot: number }
export const newDraft = (saves: db.SaveMeta[]): Draft => ({
  agentName: '', origin: 'player', agencyName: '', logo: LOGOS[0], color: DEFAULT_COLOR, region: '서울',
  slot: db.SLOTS.find((s) => !saves.some((m) => m.slot === s)) ?? 1,
});
const toOptions = (d: Draft): NewGameOptions => ({ ...d, agentAge: 32, difficulty: 'normal' });

/** 랜덤 이름은 게임 난수와 무관하며, 방금 나온 이름은 다시 나오지 않는다. */
const dice = () => ({ rng: Math.floor(Math.random() * 2 ** 31) });

export function Career({ draft: d, setDraft, saves, onClose }: { draft: Draft; setDraft: (d: Draft) => void; saves: db.SaveMeta[]; onClose: () => void }) {
  useApp(); // 화면 모드가 바뀌면 다시 그린다
  const light = themeOf() === 'light';
  const [err, setErr] = useState('');
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const latest = useRef(d);
  useEffect(() => { latest.current = d; }, [d]);
  useEffect(() => { void preloadPrologue(); }, []);
  const set = (p: Partial<Draft>) => { const next = { ...latest.current, ...p }; latest.current = next; setErr(''); setDraft(next); };
  const full = db.SLOTS.every((s) => saves.some((m) => m.slot === s));
  const inSlot = (slot: number) => saves.filter((s) => s.slot === slot).sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1))[0];

  const start = async () => {
    if (busy) return;
    setBusy(true);
    primeBgm();
    try {
      const g = newGame(toOptions(d));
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
  const mark = { name: d.agencyName, logo: d.logo, color: d.color };
  const region = REGIONS.find((r) => r.id === d.region)!;
  return (
    <main className="career">
      <img className="cbg" src={`${import.meta.env.BASE_URL}title.webp`} alt="" />
      <header className="chead"><h1 className="grow">새 게임</h1>
        <button className="btn" onClick={() => setTheme(light ? 'dark' : 'light')}>{light ? '다크 모드' : '라이트 모드'}</button>
        <button className="btn" onClick={onClose}>시작화면</button></header>
      <div className="cbody"><form id="new-game" className="cgrid" onSubmit={(e) => { e.preventDefault(); confirmStart(); }}>
        <section className="cbox">
          <div className="hq"><OfficePhoto level={0} /><div><AgencyLogo a={mark} size={72} /><div><b>{d.agencyName.trim() || '에이전시 이름'}</b><span>{d.region} 소형 사무실, 자본금 {won(START_CASH)}</span></div></div></div>
          <div className="field"><label htmlFor="agent-name">에이전트 이름</label><div className="withbtn"><input id="agent-name" autoFocus maxLength={12} autoComplete="off" value={d.agentName} onChange={(e) => set({ agentName: e.target.value })} /><button type="button" className="btn" onClick={() => set({ agentName: koreanName(dice(), new Set([d.agentName])) })}>랜덤 이름</button></div></div>
          <label className="field"><span>에이전트 프로필</span><select value={d.origin} onChange={(e) => set({ origin: e.target.value as AgentOrigin })}>{(Object.keys(ORIGINS) as AgentOrigin[]).map((k) => <option key={k} value={k}>{ORIGINS[k].label}</option>)}</select><span className="sub small">{ORIGINS[d.origin].desc}</span></label>
          <div className="field"><label htmlFor="agency-name">에이전시 이름</label><div className="withbtn"><input id="agency-name" maxLength={20} autoComplete="off" value={d.agencyName} onChange={(e) => set({ agencyName: e.target.value })} /><button type="button" className="btn" onClick={() => set({ agencyName: agencyName(dice(), d.agencyName) })}>랜덤 이름</button></div></div>
          <label className="field"><span>본사 지역</span><select value={d.region} onChange={(e) => set({ region: e.target.value })}>{REGIONS.map((r) => <option key={r.id}>{r.id}</option>)}</select><span className="sub small">연고 구단 {TEAMS.filter((t) => t.city === d.region).map((t) => t.name).join(', ') || '없음'}, 임대료 {Math.round(region.rent * 100)}%</span></label>
          {full && <label className="field"><span>저장 슬롯 (빈 슬롯이 없습니다)</span><select value={d.slot} onChange={(e) => set({ slot: Number(e.target.value) })}>{db.SLOTS.map((s) => <option key={s} value={s}>슬롯 {s}: {inSlot(s)?.agency}</option>)}</select></label>}
        </section>
        <section className="cbox">
          <fieldset className="cgroup"><legend>회사 로고</legend><div className="choices logos">{LOGOS.map((l, i) => <label key={l} className="choice pic"><input type="radio" className="sr" name="logo" checked={d.logo === l} onChange={() => set({ logo: l })} /><AgencyLogo a={{ ...mark, logo: l }} size={48} /><span className="sr">로고 {i + 1}</span></label>)}</div></fieldset>
          <div className="row"><FileButton label="내 로고 올리기" accept="image/*" onFile={upload} />{d.logo.startsWith('data:') && <button type="button" className="btn" onClick={() => set({ logo: LOGOS[0] })}>올린 로고 지우기</button>}</div>
          <fieldset className="cgroup"><legend>대표 색상</legend><div className="choices colors">{COLORS.map((c, i) => <label key={c} className="choice swatch"><input type="radio" className="sr" name="color" checked={d.color === c} onChange={() => set({ color: c })} /><i style={{ background: c }} /><span className="sr">색상 {i + 1}</span></label>)}
            <label className="swatch custom" title="직접 고르기"><span className="sr">색상 직접 고르기</span><input type="color" value={d.color} onChange={(e) => set({ color: e.target.value })} /></label></div></fieldset>
        </section>
      </form></div>
      <footer className="cfoot"><p className="bad grow" role="alert">{err}</p><button type="submit" form="new-game" className="btn pri big" disabled={busy}>게임 시작</button></footer>
      <Confirm ask={ask} onClose={() => setAsk(null)} />
    </main>
  );
}
