/** 시작화면, 새 게임, 저장 슬롯, 설정 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Difficulty } from '../engine/types';
import { DIFF } from '../engine/data/config';
import { newGame, validateNewGame } from '../engine/newGame';
import { applyRosterPatch } from '../engine/rosterPatch';
import { fmtDate, won } from '../engine/util';
import * as db from '../save/db';
import { makeRosterZip, readRosterZip } from '../save/rosterZip';
import { Confirm, Modal, Panel, type Ask } from './parts';
import { autosaveOn, download, exitGame, go, manualSave, openGame, replaceGame, setAutosave, shrinkPhoto, startGame, toast, useApp, useGame } from './store';

export const SUPPORT_URL = 'https://fairy.hada.io/@gm2027';
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

function useSaves() {
  const [saves, set] = useState<db.SaveMeta[] | null>(null);
  const reload = useCallback(() => db.list().then((l) => set(l.sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1)))).catch((e) => { set([]); toast(`저장 목록을 읽지 못했습니다: ${msg(e)}`, 'bad'); }), []);
  useEffect(() => { void reload(); }, [reload]);
  return { saves, reload };
}
async function loadKey(key: string) {
  try { openGame(await db.load(key)); go('home'); } catch (e) { toast(msg(e), 'bad'); }
}
const when = (iso: string) => new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

function SlotList({ saves, reload, onSave }: { saves: db.SaveMeta[]; reload: () => void; onSave?: (slot: number) => void }) {
  const [ask, setAsk] = useState<Ask | null>(null);
  return (
    <ul className="items">{db.SLOTS.map((slot) => {
      const mine = saves.filter((s) => s.slot === slot).sort((a) => (a.kind === 'manual' ? -1 : 1));
      return (
        <li key={slot} className="stack" style={{ gap: 6 }}>
          <div className="row"><b className="grow">슬롯 {slot}</b>{onSave && <button className="btn sm" onClick={() => {
            const other = mine.find((m) => m.kind === 'manual');
            if (other) setAsk({ title: `슬롯 ${slot}에 덮어쓸까요?`, body: `${other.agency}의 ${fmtDate(other.date)} 저장이 현재 게임으로 바뀝니다.`, yes: '덮어쓰기', run: () => onSave(slot) }); else onSave(slot);
          }}>여기에 저장</button>}</div>
          {mine.length ? mine.map((m) => (
            <div key={m.key} className="row"><span className="tag">{m.kind === 'manual' ? '수동' : '자동'}</span><div className="grow">{m.agency} <span className="sub small">{m.agent} · {fmtDate(m.date)} · 선수 {m.clients}명 · {won(m.cash)}</span><div className="sub small">{when(m.savedAt)} 저장</div></div>
              <button className="btn sm pri" onClick={() => (onSave ? setAsk({ title: '이 저장을 불러올까요?', body: '저장하지 않은 현재 진행 내용은 사라질 수 있습니다.', yes: '불러오기', run: () => void loadKey(m.key) }) : void loadKey(m.key))}>불러오기</button>
              <button className="btn sm danger" onClick={() => setAsk({ title: '저장을 삭제할까요?', body: `${m.agency}의 ${fmtDate(m.date)} 저장은 복구할 수 없습니다.`, yes: '삭제', danger: true, run: () => { db.remove(m.key).then(reload, (e) => toast(msg(e), 'bad')); } })}>삭제</button></div>
          )) : <span className="sub small">비어 있음</span>}
        </li>);
    })}<Confirm ask={ask} onClose={() => setAsk(null)} /></ul>
  );
}

function FileButton({ label, accept, onFile, pri }: { label: string; accept: string; onFile: (f: File) => void; pri?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  return <><button className={`btn ${pri ? 'pri' : ''}`} onClick={() => ref.current?.click()}>{label}</button><input ref={ref} hidden type="file" accept={accept} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} /></>;
}
async function importJson(f: File) {
  try {
    const text = await f.text();
    const used = new Set((await db.list()).map((m) => m.slot));
    const slot = db.SLOTS.find((s) => !used.has(s));
    if (!slot) throw new Error('빈 슬롯이 없습니다. 저장을 하나 삭제한 뒤 다시 불러오세요.');
    const g = db.fromJson(text, slot);
    await db.save(g, 'manual');
    openGame(g); go('home');
    toast(`저장 파일을 슬롯 ${slot}에 불러왔습니다.`, 'ok');
  } catch (e) { toast(msg(e), 'bad'); }
}

/* ---------- 시작화면 ---------- */
export function Title() {
  const { saves, reload } = useSaves();
  const [open, setOpen] = useState<'new' | 'load' | null>(null);
  const last = saves?.[0];
  return (
    <main className="title">
      <img className="art" src={`${import.meta.env.BASE_URL}title.webp`} alt="" />
      <div className="menu">
        <h1 className="sr">BASEBALL AGENT 2027</h1>
        <nav aria-label="시작 메뉴">
          {last && <button className="btn pri" onClick={() => void loadKey(last.key)}>이어하기 <small>{last.agency}, {fmtDate(last.date)}</small></button>}
          <button className="plate gold" disabled={!saves} onClick={() => setOpen('new')}>새 게임</button>
          <button className="plate silver" disabled={!saves} onClick={() => setOpen('load')}>불러오기</button>
          <a className="btn support" href={SUPPORT_URL} target="_blank" rel="noopener noreferrer">♥ 개발자 후원하기 <small>새 창</small></a>
        </nav>
        <div className="links"><span>등장 구단과 선수는 모두 가상입니다</span></div>
      </div>
      {open === 'new' && <NewGame saves={saves ?? []} onClose={() => setOpen(null)} />}
      {open === 'load' && <Modal label="불러오기" onClose={() => setOpen(null)}><div className="dhead"><h2 className="grow">불러오기</h2><FileButton label="JSON 파일 불러오기" accept=".json,application/json" onFile={(f) => void importJson(f)} /><button className="btn" onClick={() => setOpen(null)}>닫기</button></div><div style={{ overflowY: 'auto' }}><SlotList saves={saves ?? []} reload={() => void reload()} /></div></Modal>}
    </main>
  );
}

function NewGame({ saves, onClose }: { saves: db.SaveMeta[]; onClose: () => void }) {
  const used = new Set(saves.map((s) => s.slot));
  const [f, setF] = useState({ agentName: '', agentAge: '32', agencyName: '', difficulty: 'normal' as Difficulty, slot: db.SLOTS.find((s) => !used.has(s)) ?? 1 });
  const [err, setErr] = useState('');
  const submit = async () => {
    const o = { ...f, agentAge: Number(f.agentAge) };
    const e = validateNewGame(o);
    if (e) { setErr(e); return; }
    try {
      const g = newGame(o);
      // 덮어쓰는 슬롯의 이전 게임 저장을 남겨 두면 서로 다른 게임이 섞인다
      if (used.has(f.slot)) await Promise.all([db.remove(db.keyOf(f.slot, 'manual')), db.remove(db.keyOf(f.slot, 'auto'))]);
      startGame(g); go('home');
    } catch (x) { setErr(msg(x)); }
  };
  return (
    <Modal label="새 게임" onClose={onClose} narrow>
      <form style={{ display: 'contents' }} onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <div className="dbody">
          <h2>새 게임</h2><p className="sub">2027년 1월, 자본금 5,000만 원과 소형 사무실로 시작합니다.</p>
          <label className="field"><span>에이전트 이름</span><input autoFocus maxLength={12} value={f.agentName} onChange={(e) => setF({ ...f, agentName: e.target.value })} /></label>
          <label className="field"><span>나이</span><input type="number" inputMode="numeric" min={20} max={70} value={f.agentAge} onChange={(e) => setF({ ...f, agentAge: e.target.value })} /></label>
          <label className="field"><span>에이전시 이름</span><input maxLength={20} value={f.agencyName} onChange={(e) => setF({ ...f, agencyName: e.target.value })} /></label>
          <fieldset className="diff"><legend>난이도</legend>{(Object.keys(DIFF) as Difficulty[]).map((d) => <label key={d}><input type="radio" name="d" checked={f.difficulty === d} onChange={() => setF({ ...f, difficulty: d })} /><span><b>{DIFF[d].label}</b> <span className="sub small">{DIFF[d].desc}</span></span></label>)}</fieldset>
          <label className="field"><span>저장 슬롯</span><select value={f.slot} onChange={(e) => setF({ ...f, slot: Number(e.target.value) })}>{db.SLOTS.map((s) => <option key={s} value={s}>슬롯 {s}{used.has(s) ? ' (기존 저장 삭제)' : ' (비어 있음)'}</option>)}</select></label>
          {used.has(f.slot) && <p className="warn small">시작하면 슬롯 {f.slot}의 기존 저장이 삭제됩니다.</p>}
          {err && <p className="bad" role="alert">{err}</p>}
        </div>
        <div className="dfoot"><button type="button" className="btn" onClick={onClose}>취소</button><button className="btn pri">게임 시작</button></div>
      </form>
    </Modal>
  );
}

/* ---------- 설정 ---------- */
export function Settings() {
  const g = useGame();
  const { savedAt, saveError } = useApp();
  const { saves, reload } = useSaves();
  const [ask, setAsk] = useState<Ask | null>(null);
  useEffect(() => { void reload(); }, [savedAt, reload]);
  const stamp = `${g.agency.name}_${g.date}`.replace(/[\\/:*?"<>|\s]+/g, '_');
  const roster = async (f: File) => {
    try {
      if (!/\.zip$/i.test(f.name)) throw new Error('ZIP 파일을 선택하세요.');
      if (f.size > 60 * 1024 * 1024) throw new Error('60MB 이하의 ZIP만 사용할 수 있습니다.');
      const patch = await readRosterZip(await f.arrayBuffer(), shrinkPhoto);
      const r = applyRosterPatch(g, patch);
      setAsk({
        title: '로스터 패치를 적용할까요?', yes: '적용',
        body: <><p>선수 {r.updated}명을 수정하고 {r.added}명을 추가합니다.</p><p className="sub">진행 중인 날짜, 재정, 기록은 유지됩니다. 되돌리려면 적용 전에 수동 저장해 두세요.</p></>,
        run: () => { replaceGame(r.state); toast(`로스터 패치를 적용했습니다. 수정 ${r.updated}명, 추가 ${r.added}명`, 'ok'); },
      });
    } catch (e) { toast(msg(e), 'bad'); }
  };
  return (
    <div className="page"><div className="two">
      <Panel title="저장 슬롯" extra={<button className="btn sm pri" onClick={() => void manualSave(g.slot).then(reload)}>슬롯 {g.slot}에 저장</button>} flush>
        <SlotList saves={saves ?? []} reload={() => void reload()} onSave={(s) => void manualSave(s).then(reload)} />
      </Panel>
      <div className="stack">
        <Panel title="자동 저장"><label className="row"><input type="checkbox" checked={autosaveOn()} onChange={(e) => setAutosave(e.target.checked)} />행동하거나 날짜를 진행할 때마다 저장</label><p className={`small ${saveError ? 'bad' : 'sub'}`} style={{ marginTop: 6 }}>{saveError ? `저장 오류: ${saveError}` : savedAt ? `마지막 저장 ${when(savedAt)}` : ''}</p></Panel>
        <Panel title="저장 파일"><p className="sub" style={{ marginBottom: 10 }}>브라우저 데이터를 지우면 저장도 사라집니다. 중요한 게임은 파일로 보관하세요.</p><div className="row"><button className="btn" onClick={() => download(`${stamp}.json`, db.toJson(g), 'application/json')}>JSON 내보내기</button><FileButton label="JSON 불러오기" accept=".json,application/json" onFile={(f) => setAsk({ title: '저장 파일을 불러올까요?', body: '빈 슬롯에 저장한 뒤 그 게임으로 이동합니다. 현재 게임은 자동 저장에 남습니다.', yes: '불러오기', run: () => void importJson(f) })} /></div></Panel>
        <Panel title="로스터 패치"><p className="sub" style={{ marginBottom: 10 }}>ZIP 파일로 선수 이름, 소속, 능력치, 연봉, 사진을 바꾸거나 선수를 추가합니다. 양식에는 현재 로스터와 작성 방법이 들어 있습니다.</p><div className="row"><FileButton pri label="패치 ZIP 넣기" accept=".zip,application/zip" onFile={(f) => void roster(f)} /><button className="btn" onClick={() => download('baseball-agent-roster.zip', makeRosterZip(g) as BlobPart, 'application/zip')}>양식 ZIP 내려받기</button></div></Panel>
        <Panel title="게임"><p className="sub" style={{ marginBottom: 10 }}>난이도 {DIFF[g.difficulty].label} · 버전 1.1.0</p><div className="row"><button className="btn" onClick={() => { exitGame(); go('home'); }}>시작화면으로</button><a className="btn support" href={SUPPORT_URL} target="_blank" rel="noopener noreferrer">♥ 개발자 후원하기</a></div></Panel>
      </div>
    </div><Confirm ask={ask} onClose={() => setAsk(null)} /></div>
  );
}
