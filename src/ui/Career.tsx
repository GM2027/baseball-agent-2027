/** 새 커리어: 에이전시 창립 4단계. 마지막 확인 전에는 저장이나 지출이 일어나지 않는다. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { AgentOrigin, Difficulty, Philosophy } from '../engine/types';
import { DIFF, OFFICES, START_DATE } from '../engine/data/config';
import { TEAMS } from '../engine/data/teams';
import { budget, budgetError, CAPITALS, HOMETOWNS, OFFICE_REP, ORIGINS, PHILOSOPHY, REGIONS, rentFactor, RESERVE_MONTHS, SKILLS, START_CLIENTS, START_REPS } from '../engine/founding';
import { newGame, validateNewGame, type NewGameOptions } from '../engine/newGame';
import { applyRosterPatch, type RosterPatch } from '../engine/rosterPatch';
import { fmtDate, won } from '../engine/util';
import * as db from '../save/db';
import { readRosterZip } from '../save/rosterZip';
import { AGENT_FACES, AgencyLogo, AgentPhoto, COLORS, DEFAULT_COLOR, LOGOS, shrinkLogo } from './Brand';
import { Confirm, FileButton, Logo, type Ask } from './parts';
import { autosaveOn, playIntro, setAutosave, shrinkPhoto, toast } from './store';

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export interface Draft {
  agentName: string; agentAge: string; agentFace: string; agentPhoto: string; hometown: string; origin: AgentOrigin;
  agencyName: string; logo: string; color: string; region: string; office: number; philosophy: Philosophy;
  difficulty: Difficulty; capital: number; startClients: number; startRep: number; autosave: boolean; slot: number;
  roster: { file: string; patch: RosterPatch; updated: number; added: number } | null;
}
export const newDraft = (saves: db.SaveMeta[]): Draft => ({
  agentName: '', agentAge: '32', agentFace: AGENT_FACES[0], agentPhoto: '', hometown: '서울', origin: 'player',
  agencyName: '', logo: LOGOS[0], color: DEFAULT_COLOR, region: '서울', office: 0, philosophy: 'care',
  difficulty: 'normal', capital: 5000, startClients: 0, startRep: 0, autosave: autosaveOn(), slot: db.SLOTS.find((s) => !saves.some((m) => m.slot === s)) ?? 1, roster: null,
});
const toOptions = (d: Draft): NewGameOptions => ({
  agentName: d.agentName, agentAge: Number(d.agentAge), origin: d.origin, hometown: d.hometown, agentFace: d.agentPhoto ? undefined : d.agentFace, agentPhoto: d.agentPhoto || undefined,
  agencyName: d.agencyName, logo: d.logo, color: d.color, region: d.region, office: d.office, philosophy: d.philosophy,
  difficulty: d.difficulty, capital: d.capital, startClients: d.startClients, startRep: d.startRep, slot: d.slot, roster: d.roster?.patch,
});
/** 해당 단계에서 입력한 값만 검사한다 */
function stepError(d: Draft, step: number): string | null {
  const base = { agentName: '-', agentAge: 30, agencyName: '-', difficulty: d.difficulty, slot: d.slot };
  if (step === 0) return validateNewGame({ ...base, agentName: d.agentName, agentAge: Number(d.agentAge) });
  if (step === 1) return validateNewGame({ ...base, agencyName: d.agencyName });
  return validateNewGame(toOptions(d));
}

/* ---------- 선택 카드 ---------- */
function Choice({ name, checked, onPick, disabled, art, title, children, why }: { name: string; checked: boolean; onPick: () => void; disabled?: boolean; art?: ReactNode; title: ReactNode; children?: ReactNode; why?: string }) {
  return (
    <label className={`choice ${disabled ? 'off' : ''}`}>
      <input type="radio" className="sr" name={name} checked={checked} disabled={disabled} onChange={onPick} />
      {art && <span className="cart">{art}</span>}
      <span className="ctext"><b>{title}</b>{children && <span className="sub small">{children}</span>}{disabled && why && <span className="bad small">{why}</span>}</span>
    </label>
  );
}
const Group = ({ title, hint, cls, children }: { title: string; hint?: ReactNode; cls: string; children: ReactNode }) => (
  <fieldset className="cgroup"><legend>{title}</legend>{hint && <p className="sub small">{hint}</p>}<div className={`choices ${cls}`}>{children}</div></fieldset>
);

const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const icon = (d: string) => <svg viewBox="0 0 48 48" width="40" height="40" aria-hidden="true"><path {...S} d={d} /></svg>;
const ORIGIN_ART: Record<AgentOrigin, ReactNode> = {
  player: icon('M9 39l4-4M13 35c10-6 17-14 24-25 3-3 6 0 4 3-9 9-17 17-26 24zM33 35a5 5 0 1 0 10 0 5 5 0 1 0-10 0'),
  scout: icon('M6 33a7 7 0 1 0 14 0 7 7 0 1 0-14 0M28 33a7 7 0 1 0 14 0 7 7 0 1 0-14 0M20 31h8M7 29l5-17h7l2 14M41 29l-5-17h-7l-2 14'),
  front: icon('M6 41h36M10 41V15l14-7 14 7v26M17 21h4M27 21h4M17 28h4M27 28h4M21 41v-6h6v6'),
  marketing: icon('M8 20v9h7l18 9V11l-18 9zM15 29l3 11h5l-3-9M38 19c3 3 3 8 0 11'),
  rookie: icon('M7 16h34v24H7zM18 16v-5h12v5M7 26h34M22 24h4v5h-4z'),
};
const PHIL_ART: Record<Philosophy, ReactNode> = {
  care: icon('M24 40C12 32 7 26 7 19a8 8 0 0 1 17-3 8 8 0 0 1 17 3c0 7-5 13-17 21z'),
  deal: icon('M12 6h19l7 7v29H12zM31 6v7h7M18 21h14M18 28h14M18 35h7'),
  youth: icon('M24 42V22M24 28c-9 0-14-5-14-13 9 0 14 5 14 13zM24 22c0-8 5-13 14-13 0 8-5 13-14 13z'),
  star: icon('M24 6l5.500 11.500 12.500 1.600-9.200 8.700 2.400 12.500L24 34l-11.200 6.300 2.400-12.500L6 19.100l12.500-1.600z'),
  lean: icon('M8 40V28h8v12M20 40V20h8v20M32 40V10h8v30M5 40h38'),
};
/** 사무실 규모가 한눈에 보이는 건물 그림 */
function Building({ level }: { level: number }) {
  const [w, h, cols] = [[26, 22, 2], [36, 38, 3], [44, 58, 4], [56, 74, 5]][level];
  const x = 60 - w / 2, y = 84 - h, cw = w / cols, rows = Math.floor((h - 8) / 9);
  return (
    <svg viewBox="0 0 120 90" className="building" aria-hidden="true">
      <path fill="#1b2c47" d="M0 84V60h12V46h14v16h12V52h12v32zM74 84V56h12V40h13v18h10v-8h11v34z" />
      <rect x={x} y={y} width={w} height={h} fill="#8fa6c4" /><rect x={x} y={y} width={w * 0.36} height={h} fill="#b9c8dc" />
      {level > 1 && <rect x={x + 5} y={y - 5} width={w - 10} height={5} fill="#d9b566" />}
      {level > 2 && <path stroke="#d9b566" strokeWidth="1.500" d={`M60 ${y - 5}V${y - 9}`} />}
      {Array.from({ length: rows * cols }, (_, i) => <rect key={i} x={x + (i % cols) * cw + 2} y={y + 4 + Math.floor(i / cols) * 9} width={cw - 4} height={5} fill={(i * 7 + level) % 3 ? '#1f3353' : '#f0d28e'} />)}
      <rect x={57} y={77} width={6} height={7} fill="#0e192c" /><path stroke="#5b7296" strokeWidth="1.500" d="M0 84.500h120" />
    </svg>
  );
}

/* ---------- 단계 ---------- */
interface StepProps { d: Draft; set: (p: Partial<Draft>) => void; saves: db.SaveMeta[] }

function AgentStep({ d, set }: StepProps) {
  const o = ORIGINS[d.origin];
  const upload = (f: File) => { shrinkPhoto(f).then((agentPhoto) => set({ agentPhoto }), (e) => toast(msg(e), 'bad')); };
  return (
    <div className="cgrid">
      <section className="cbox">
        <div className="who"><AgentPhoto key={d.agentFace} a={{ faceId: d.agentFace, photo: d.agentPhoto || undefined }} size={132} />
          <div className="stack grow" style={{ gap: 10 }}>
            <label className="field"><span>에이전트 이름</span><input autoFocus maxLength={12} autoComplete="off" value={d.agentName} onChange={(e) => set({ agentName: e.target.value })} /></label>
            <div className="pair"><label className="field"><span>나이 (20~70세)</span><input type="number" inputMode="numeric" min={20} max={70} value={d.agentAge} onChange={(e) => set({ agentAge: e.target.value })} /></label>
              <label className="field"><span>출신 지역</span><select value={d.hometown} onChange={(e) => set({ hometown: e.target.value })}>{HOMETOWNS.map((h) => <option key={h}>{h}</option>)}</select></label></div>
          </div></div>
        <Group title="프로필 이미지" cls="faces">{AGENT_FACES.map((f, i) => (
          <label key={f} className="choice pic"><input type="radio" className="sr" name="face" checked={!d.agentPhoto && d.agentFace === f} onChange={() => set({ agentFace: f, agentPhoto: '' })} /><AgentPhoto a={{ faceId: f }} size={64} /><span className="sr">프로필 {i + 1}</span></label>))}</Group>
        <div className="row"><FileButton label="사진 업로드" accept="image/*" onFile={upload} />{d.agentPhoto && <button className="btn" onClick={() => set({ agentPhoto: '' })}>업로드한 사진 지우기</button>}</div>
      </section>
      <section className="cbox">
        <Group title="이전 직업" cls="origins">{(Object.keys(ORIGINS) as AgentOrigin[]).map((k) => <Choice key={k} name="origin" checked={d.origin === k} onPick={() => set({ origin: k })} art={ORIGIN_ART[k]} title={ORIGINS[k].label}>{ORIGINS[k].desc}</Choice>)}</Group>
        <div className="skills" aria-live="polite">{SKILLS.map(([k, label, hint]) => <div key={k} className="skill" title={hint}><span>{label}</span><span className="bar"><i style={{ width: `${o.skills[k]}%` }} /></span><b className="num">{o.skills[k]}</b></div>)}</div>
        <p className="sub small">능력치는 협상, 스카우팅, 면담 같은 활동을 할수록 오릅니다.{o.grow > 1 && ' 신입 에이전트는 1.5배 빠르게 성장합니다.'}</p>
      </section>
    </div>
  );
}

function AgencyStep({ d, set }: StepProps) {
  const upload = (f: File) => { shrinkLogo(f).then((logo) => set({ logo }), (e) => toast(msg(e), 'bad')); };
  const f = DIFF[d.difficulty].cost * rentFactor(d.region, d.philosophy);
  return (
    <div className="cgrid">
      <section className="cbox">
        <div className="who brandcard" style={{ borderColor: d.color }}><AgencyLogo a={{ name: d.agencyName, logo: d.logo, color: d.color }} size={88} /><div className="grow"><b className="bname">{d.agencyName.trim() || '회사 이름'}</b><div className="sub">대한민국 {d.region}</div></div></div>
        <label className="field"><span>회사 이름</span><input autoFocus maxLength={20} autoComplete="off" value={d.agencyName} onChange={(e) => set({ agencyName: e.target.value })} /></label>
        <Group title="회사 로고" cls="logos">{LOGOS.map((l, i) => <label key={l} className="choice pic"><input type="radio" className="sr" name="logo" checked={d.logo === l} onChange={() => set({ logo: l })} /><AgencyLogo a={{ name: d.agencyName, logo: l, color: d.color }} size={48} /><span className="sr">로고 {i + 1}</span></label>)}</Group>
        <div className="row"><FileButton label="로고 업로드" accept="image/*" onFile={upload} />{d.logo.startsWith('data:') && <button className="btn" onClick={() => set({ logo: LOGOS[0] })}>업로드한 로고 지우기</button>}</div>
        <Group title="대표 색상" cls="colors">{COLORS.map((c, i) => <label key={c} className="choice swatch"><input type="radio" className="sr" name="color" checked={d.color === c} onChange={() => set({ color: c })} /><i style={{ background: c }} /><span className="sr">색상 {i + 1}</span></label>)}
          <label className="swatch custom" title="직접 고르기"><span className="sr">색상 직접 고르기</span><input type="color" value={d.color} onChange={(e) => set({ color: e.target.value })} /></label></Group>
      </section>
      <section className="cbox">
        <Group title="본사 지역" hint="임대료가 다르고, 연고 구단 선수를 영입하기 쉬워집니다." cls="regions">{REGIONS.map((r) => <Choice key={r.id} name="region" checked={d.region === r.id} onPick={() => set({ region: r.id })} art={<>{TEAMS.filter((t) => t.city === r.id).map((t) => <Logo key={t.id} id={t.id} size={22} />)}</>} title={r.id}>임대료 {Math.round(r.rent * 100)}%</Choice>)}</Group>
        <Group title="초기 사무실" cls="offices">{OFFICES.map((o, i) => <Choice key={o.name} name="office" checked={d.office === i} onPick={() => set({ office: i })} art={<Building level={i} />} title={o.name}>
          <span className="ospec"><span>시설비</span><b>{o.price ? won(o.price) : '없음'}</b><span>월 임대료</span><b>{won(Math.round(o.rent * f))}</b><span>직원 · 선수</span><b>{o.staff}명 · {o.clients}명</b><span>명성</span><b>+{OFFICE_REP[i]}</b></span></Choice>)}</Group>
        <Group title="경영 철학" cls="phils">{(Object.keys(PHILOSOPHY) as Philosophy[]).map((k) => <Choice key={k} name="phil" checked={d.philosophy === k} onPick={() => set({ philosophy: k })} art={PHIL_ART[k]} title={PHILOSOPHY[k].label}>{PHILOSOPHY[k].desc}</Choice>)}</Group>
      </section>
    </div>
  );
}

function CareerStep({ d, set, saves }: StepProps) {
  const [busy, setBusy] = useState(false);
  const b = budget(d);
  const fits = (p: Partial<Draft>) => budget({ ...d, ...p }).ok;
  const roster = async (f: File) => {
    setBusy(true);
    try {
      if (!/\.zip$/i.test(f.name)) throw new Error('ZIP 파일을 선택하세요.');
      if (f.size > 60 * 1024 * 1024) throw new Error('60MB 이하의 ZIP만 사용할 수 있습니다.');
      const patch = await readRosterZip(await f.arrayBuffer(), shrinkPhoto);
      // 임시 게임에 적용해 보고 문제가 없을 때만 받는다. 저장은 하지 않는다.
      const r = applyRosterPatch(newGame({ agentName: '-', agentAge: 30, agencyName: '-', difficulty: 'normal', slot: 1 }), patch, { create: true });
      set({ roster: { file: f.name, patch, updated: r.updated, added: r.added } });
    } catch (e) { toast(msg(e), 'bad'); } finally { setBusy(false); }
  };
  return (
    <div className="cgrid">
      <section className="cbox">
        <Group title="난이도" cls="c3">{(Object.keys(DIFF) as Difficulty[]).map((k) => <Choice key={k} name="diff" checked={d.difficulty === k} disabled={!fits({ difficulty: k }) && d.difficulty !== k} why="고정비를 감당할 수 없음" onPick={() => set({ difficulty: k })} title={DIFF[k].label}>{DIFF[k].desc}</Choice>)}</Group>
        <Group title="시작 자본금" hint={`${OFFICES[d.office].name} 시설비와 ${RESERVE_MONTHS}개월 고정비를 낼 수 있는 금액만 고를 수 있습니다.`} cls="c5">{CAPITALS.map((c) => <Choice key={c} name="cap" checked={d.capital === c} disabled={!fits({ capital: c })} why="자본금 부족" onPick={() => set({ capital: c })} title={won(c)} />)}</Group>
        <Group title="초기 소속 선수" cls="c4">{START_CLIENTS.map((n) => <Choice key={n} name="cli" checked={d.startClients === n} disabled={!fits({ startClients: n })} why="자본금 부족" onPick={() => set({ startClients: n })} title={n ? `${n}명` : '없음'} />)}</Group>
        <Group title="시작 명성" cls="c4">{START_REPS.map((n, i) => <Choice key={n} name="rep" checked={d.startRep === n} onPick={() => set({ startRep: n })} title={['무명', '신생', '유망', '유명'][i]}>명성 {n}{OFFICE_REP[d.office] ? ` + ${OFFICE_REP[d.office]}` : ''}</Choice>)}</Group>
        <dl className="kv budget"><dt>시작 자본금</dt><dd className="num">{won(b.capital)}</dd><dt>사무실 시설비</dt><dd className="num">{b.office ? `-${won(b.office)}` : '없음'}</dd><dt className="b">창립 후 자금</dt><dd className="num gold b">{won(b.left)}</dd><dt>예상 월 고정비</dt><dd className="num">약 {won(b.monthly)}</dd></dl>
      </section>
      <section className="cbox">
        <Group title="로스터" cls="c2">
          <Choice name="roster" checked={!d.roster} onPick={() => set({ roster: null })} title="기본 로스터">가상 10개 구단의 기본 선수단</Choice>
          {d.roster && <Choice name="roster" checked onPick={() => undefined} title={d.roster.file}>수정 {d.roster.updated}명, 추가 {d.roster.added}명</Choice>}
        </Group>
        <div className="row"><FileButton label={busy ? '확인하는 중' : '로스터 패치 ZIP 선택'} accept=".zip,application/zip" onFile={(f) => void roster(f)} /></div>
        <Group title="자동 저장" cls="c2"><Choice name="auto" checked={d.autosave} onPick={() => set({ autosave: true })} title="켜기">행동하거나 날짜를 진행할 때마다 저장</Choice><Choice name="auto" checked={!d.autosave} onPick={() => set({ autosave: false })} title="끄기">설정에서 직접 저장</Choice></Group>
        <Group title="저장 슬롯" cls="slots">{db.SLOTS.map((s) => { const m = saves.filter((x) => x.slot === s).sort((x, y) => (x.savedAt < y.savedAt ? 1 : -1))[0]; return <Choice key={s} name="slot" checked={d.slot === s} onPick={() => set({ slot: s })} title={`슬롯 ${s}`}>{m ? `${m.agency}, ${fmtDate(m.date)}` : '비어 있음'}</Choice>; })}</Group>
        {saves.some((s) => s.slot === d.slot) && <p className="warn small">게임을 시작하면 슬롯 {d.slot}의 기존 저장이 새 게임으로 바뀝니다. 그 전까지는 그대로 있습니다.</p>}
      </section>
    </div>
  );
}

function ReportStep({ d, saves }: StepProps) {
  const b = budget(d), o = ORIGINS[d.origin];
  const old = saves.find((s) => s.slot === d.slot);
  const part = (title: string, rows: [string, ReactNode][]) => <div><h3>{title}</h3><dl className="kv">{rows.map(([k, v]) => <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></div>;
  return (
    <section className="report">
      <header><AgencyLogo a={{ name: d.agencyName, logo: d.logo, color: d.color }} size={72} /><div className="grow"><h2>{d.agencyName.trim()}</h2><p>창립 보고서, {fmtDate(START_DATE)}</p></div><AgentPhoto a={{ faceId: d.agentFace, photo: d.agentPhoto || undefined }} size={84} /></header>
      <div className="rgrid">
        {part('대표 에이전트', [['이름', d.agentName.trim()], ['나이', `${d.agentAge}세`], ['출신 지역', d.hometown], ['이전 직업', o.label], ...SKILLS.map(([k, l]) => [l, o.skills[k]] as [string, ReactNode])])}
        {part('회사', [['본사', d.region], ['사무실', OFFICES[d.office].name], ['정원', `직원 ${OFFICES[d.office].staff}명, 선수 ${OFFICES[d.office].clients}명`], ['경영 철학', PHILOSOPHY[d.philosophy].label], ['대표 색상', <i key="c" className="dot" style={{ background: d.color }} />]])}
        {part('재정', [['시작 자본금', won(b.capital)], ['시설비', b.office ? won(b.office) : '없음'], ['창립 후 자금', <b key="b">{won(b.left)}</b>], ['예상 월 고정비', `약 ${won(b.monthly)}`]])}
        {part('커리어', [['난이도', DIFF[d.difficulty].label], ['초기 소속 선수', d.startClients ? `${d.startClients}명` : '없음'], ['시작 명성', d.startRep + OFFICE_REP[d.office]], ['로스터', d.roster ? d.roster.file : '기본 로스터'], ['자동 저장', d.autosave ? '켜기' : '끄기'], ['저장 슬롯', `슬롯 ${d.slot}`]])}
      </div>
      <p className="rnote">{old ? `게임을 시작하면 슬롯 ${d.slot}의 ${old.agency} 저장이 이 게임으로 바뀝니다.` : `게임을 시작하면 슬롯 ${d.slot}에 저장합니다.`}</p>
    </section>
  );
}

const STEPS = [['에이전트 생성', AgentStep], ['에이전시 설립', AgencyStep], ['커리어 설정', CareerStep], ['창립 보고서', ReportStep]] as const;

export function Career({ draft: d, setDraft, saves, onClose }: { draft: Draft; setDraft: (d: Draft) => void; saves: db.SaveMeta[]; onClose: () => void }) {
  const [step, setStep] = useState(0);
  const [err, setErr] = useState('');
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const latest = useRef(d);
  useEffect(() => { latest.current = d; }, [d]);
  const set = (p: Partial<Draft>) => {
    const next = { ...latest.current, ...p };
    // 사무실·지역을 바꿔 자본금이 모자라게 되면 고를 수 있는 가장 적은 금액으로 올린다
    if (('office' in p || 'region' in p || 'philosophy' in p) && !budget(next).ok) next.capital = CAPITALS.find((c) => budget({ ...next, capital: c }).ok) ?? next.capital;
    latest.current = next; setErr(''); setDraft(next);
  };
  const move = (to: number) => {
    for (let i = 0; i < to; i++) { const e = stepError(d, i); if (e) { setErr(e); if (i !== step) { setStep(i); top.current?.scrollTo(0, 0); } return; } }
    setErr(''); setStep(to); top.current?.scrollTo(0, 0);
  };
  const start = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const g = newGame(toOptions(d));
      setAutosave(d.autosave);
      const kind: db.SaveKind = d.autosave ? 'auto' : 'manual';
      try {
        // 새 게임을 먼저 저장한 뒤, 같은 슬롯에 남은 이전 게임의 다른 저장을 지운다
        const meta = await db.save(g, kind);
        await db.remove(db.keyOf(d.slot, kind === 'auto' ? 'manual' : 'auto'));
        playIntro(g, meta.savedAt);
      } catch (e) { toast(`저장하지 못한 상태로 시작합니다: ${msg(e)}`, 'bad'); playIntro(g, null); }
    } catch (e) { setErr(msg(e)); setBusy(false); }
  };
  const confirmStart = () => {
    const old = saves.find((s) => s.slot === d.slot);
    if (old) setAsk({ title: `슬롯 ${d.slot}에 덮어쓸까요?`, body: `${old.agency}의 ${fmtDate(old.date)} 저장은 복구할 수 없습니다.`, yes: '덮어쓰고 시작', danger: true, run: () => void start() });
    else void start();
  };
  const Step = STEPS[step][1];
  const warn = err || (step === 2 ? budgetError(d) : null);
  return (
    <main className="career" style={{ '--brand': d.color } as React.CSSProperties}>
      <img className="cbg" src={`${import.meta.env.BASE_URL}title.webp`} alt="" />
      <header className="chead">
        <h1>새 커리어</h1>
        <ol className="steps">{STEPS.map(([t], i) => <li key={t}><button aria-current={i === step ? 'step' : undefined} data-done={i < step} onClick={() => move(i)}><b>{i + 1}</b><span>{t}</span></button></li>)}</ol>
        <button className="btn" onClick={onClose}>시작화면</button>
      </header>
      <div className="cbody" ref={top}><div className="cstep" key={step}><h2 className="ctitle">{STEPS[step][0]}</h2><Step d={d} set={set} saves={saves} /></div></div>
      <footer className="cfoot">
        <p className="bad grow" role="alert">{warn}</p>
        {step > 0 && <button className="btn big" onClick={() => { setErr(''); setStep(step - 1); top.current?.scrollTo(0, 0); }}>이전</button>}
        {step < 3 ? <button className="btn pri big" onClick={() => move(step + 1)}>다음</button> : <button className="btn pri big" disabled={busy} onClick={confirmStart}>게임 시작</button>}
      </footer>
      <Confirm ask={ask} onClose={() => setAsk(null)} />
    </main>
  );
}
