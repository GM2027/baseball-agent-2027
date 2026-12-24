/** 시작화면, 새 게임, 저장 슬롯, 설정 */
import { useCallback, useEffect, useState } from 'react';
import type { Difficulty } from '../engine/types';
import { DIFF } from '../engine/data/config';
import { applyRosterPatch, clubText, dropHidden } from '../engine/rosterPatch';
import { fmtDate, won } from '../engine/util';
import * as db from '../save/db';
import { Career, newDraft, type Draft } from './Career';
import { readPatch, saveForm, TitleRoster } from './RosterZip';
import { Confirm, FileButton, Modal, Panel, type Ask } from './parts';
import { act, autosaveOn, download, go, manualSave, openGame, replaceGame, startTour, requestExit, setAutosave, setEdit, setTheme, themeOf, toast, useApp, useGame } from './store';
import { setVolume, volumeOf } from './sound';

export const SUPPORT_URL = 'https://fairy.hada.io/@gm2027';
export const VERSION = '1.21.0';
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
const fileName = (agency: string, date: string, tag = '') => `${`${agency}_${date}${tag}`.replace(/[\\/:*?"<>|\s]+/g, '_')}.json`;
/** 게임을 열지 않고 저장된 게임을 파일로 받는다 */
async function exportSave(m: db.SaveMeta) {
  try { download(fileName(m.agency, m.date, m.kind === 'auto' ? '_자동' : ''), db.toJson(await db.load(m.key)), 'application/json'); toast(`${m.agency}의 ${fmtDate(m.date)} 저장을 JSON 파일로 내보냈습니다.`, 'ok'); } catch (e) { toast(msg(e), 'bad'); }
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
            <div key={m.key} className="row" style={{ flexWrap: 'wrap' }}><span className="tag">{m.kind === 'manual' ? '수동' : '자동'}</span><div className="grow" style={{ flexBasis: 220 }}>{m.agency} <span className="sub small">{m.agent} · {fmtDate(m.date)} · 선수 {m.clients}명 · {won(m.cash)}</span><div className="sub small">{when(m.savedAt)} 저장</div></div>
              <button className="btn sm pri" onClick={() => (onSave ? setAsk({ title: '이 저장을 불러올까요?', body: '저장하지 않은 현재 진행 내용은 사라질 수 있습니다.', yes: '불러오기', run: () => void loadKey(m.key) }) : void loadKey(m.key))}>불러오기</button>
              <button className="btn sm" onClick={() => void exportSave(m)}>내보내기</button>
              <button className="btn sm danger" onClick={() => setAsk({ title: '저장을 삭제할까요?', body: `${m.agency}의 ${fmtDate(m.date)} 저장은 복구할 수 없습니다.`, yes: '삭제', danger: true, run: () => { db.remove(m.key).then(reload, (e) => toast(msg(e), 'bad')); } })}>삭제</button></div>
          )) : <span className="sub small">비어 있음</span>}
        </li>);
    })}<Confirm ask={ask} onClose={() => setAsk(null)} /></ul>
  );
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
  const [open, setOpen] = useState<'new' | 'load' | 'set' | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const last = saves?.[0];
  if (open === 'new' && draft) return <Career draft={draft} setDraft={setDraft} saves={saves ?? []} onClose={() => setOpen(null)} />;
  return (
    <main className="title">
      <img className="art" src={`${import.meta.env.BASE_URL}title.webp`} alt="" />
      <div className="menu">
        <h1 className="sr">BASEBALL AGENT 2027</h1>
        <nav aria-label="시작 메뉴">
          {last && <button className="plate gold cont" onClick={() => void loadKey(last.key)}>이어하기<small>{last.agency}, {fmtDate(last.date)}</small></button>}
          <button className="plate gold" disabled={!saves} onClick={() => { setDraft(draft ?? newDraft(saves ?? [])); setOpen('new'); }}>새 게임</button>
          <button className="plate silver" disabled={!saves} onClick={() => setOpen('load')}>불러오기</button>
          <button className="plate silver" onClick={() => setOpen('set')}>설정</button>
          <a className="support" href={SUPPORT_URL} target="_blank" rel="noopener noreferrer">개발자 후원하기</a>
        </nav>
        <div className="links"><span>등장 구단과 선수는 모두 가상입니다</span></div>
      </div>
      {open === 'load' && <Modal label="불러오기" onClose={() => setOpen(null)}><div className="dhead"><h2 className="grow">불러오기</h2><FileButton label="JSON 파일 불러오기" accept=".json,application/json" onFile={(f) => void importJson(f)} /><button className="btn" onClick={() => setOpen(null)}>닫기</button></div><div style={{ overflowY: 'auto' }}><SlotList saves={saves ?? []} reload={() => void reload()} /></div></Modal>}
      {open === 'set' && <Modal label="설정" onClose={() => setOpen(null)} narrow><div className="dhead"><h2 className="grow">설정</h2><button className="btn" onClick={() => setOpen(null)}>닫기</button></div><div className="dbody">
        <div><h3 style={{ marginBottom: 8 }}>화면 모드</h3><ThemeSwitch /></div>
        <div><h3 style={{ marginBottom: 8 }}>효과음</h3><SoundSwitch /></div>
        <div><h3 style={{ marginBottom: 8 }}>자동 저장</h3><AutoSwitch /></div>
        <div><h3 style={{ marginBottom: 8 }}>저장 파일</h3><FileButton label="JSON 불러오기" accept=".json,application/json" onFile={(f) => void importJson(f)} />
          {saves?.length ? <ul className="items" style={{ marginTop: 8 }}>{saves.map((m) => <li key={m.key} className="row"><div className="grow">{m.agency}<div className="sub small">슬롯 {m.slot} {m.kind === 'manual' ? '수동' : '자동'} 저장, {fmtDate(m.date)}</div></div><button className="btn sm" onClick={() => void exportSave(m)}>JSON 내보내기</button></li>)}</ul> : <p className="sub small" style={{ marginTop: 6 }}>저장된 게임이 있으면 여기에서 JSON 파일로 내보낼 수 있습니다.</p>}</div>
        <div><h3 style={{ marginBottom: 8 }}>로스터 패치</h3><TitleRoster saves={saves ?? []} onNew={(roster) => { setDraft({ ...(draft ?? newDraft(saves ?? [])), roster }); setOpen('new'); }} /></div>
        <p className="sub small">버전 {VERSION}. 난이도와 LIVE EDITOR는 게임 안의 설정에서 바꿀 수 있습니다.</p></div></Modal>}
    </main>
  );
}

/* ---------- 설정 ---------- */
function ThemeSwitch() { useApp(); return <div className="row" role="group" aria-label="화면 모드">{(['dark', 'light'] as const).map((t) => <button key={t} className={`btn ${themeOf() === t ? 'pri' : ''}`} aria-pressed={themeOf() === t} onClick={() => setTheme(t)}>{t === 'dark' ? '다크 모드' : '라이트 모드'}</button>)}</div>; }
function SoundSwitch() { useApp(); const [v, set] = useState(volumeOf()); return <div className="row" role="group" aria-label="효과음">{([['off', '끄기'], ['low', '작게'], ['on', '보통']] as const).map(([k, t]) => <button key={k} className={`btn ${v === k ? 'pri' : ''}`} aria-pressed={v === k} onClick={() => { setVolume(k); set(k); }}>{t}</button>)}</div>; }
function AutoSwitch() { useApp(); return <label className="row"><input type="checkbox" checked={autosaveOn()} onChange={(e) => setAutosave(e.target.checked)} />행동하거나 날짜를 진행할 때마다 저장</label>; }
export function Settings() {
  const g = useGame();
  const { savedAt, saveError, edit } = useApp();
  const { saves, reload } = useSaves();
  const [ask, setAsk] = useState<Ask | null>(null);
  useEffect(() => { void reload(); }, [savedAt, reload]);
  const roster = async (f: File) => {
    try {
      const file = await readPatch(f);
      // 비공개 성장 값은 편집 모드에서만 바꿀 수 있다
      const { patch, hid } = edit ? { patch: file, hid: false } : dropHidden(file);
      const r = applyRosterPatch(g, patch);
      setAsk({
        title: '로스터 패치를 적용할까요?', yes: '적용',
        body: <><p>{clubText(r) && `${clubText(r)}을 바꾸고 `}선수 {r.updated}명을 수정하고 {r.added}명을 추가합니다.</p>{hid && <p>파일에 든 비공개 성장 값은 LIVE EDITOR를 켠 상태에서만 적용됩니다.</p>}<p className="sub">진행 중인 날짜, 재정, 기록은 유지됩니다. 되돌리려면 적용 전에 수동 저장해 두세요.</p></>,
        run: () => { replaceGame(r.state); toast(`로스터 패치를 적용했습니다. ${clubText(r) ? `${clubText(r)}, ` : ''}수정 ${r.updated}명, 추가 ${r.added}명`, 'ok'); },
      });
    } catch (e) { toast(msg(e), 'bad'); }
  };
  return (
    <div className="page"><div className="two">
      <Panel title="저장 슬롯" extra={<button className="btn sm pri" onClick={() => void manualSave(g.slot).then(reload)}>슬롯 {g.slot}에 저장</button>} flush>
        <SlotList saves={saves ?? []} reload={() => void reload()} onSave={(s) => void manualSave(s).then(reload)} />
      </Panel>
      <div className="stack">
        <Panel title="화면 모드"><ThemeSwitch /></Panel>
        <Panel title="효과음"><SoundSwitch /><p className="sub small" style={{ marginTop: 6 }}>계약 체결, 지명, 회사 성장, 업적, 결재 요청에 짧은 소리가 납니다.</p></Panel>
        <Panel title="난이도"><div className="row" role="group" aria-label="난이도">{(Object.keys(DIFF) as Difficulty[]).map((k) => <button key={k} className={`btn ${g.difficulty === k ? 'pri' : ''}`} aria-pressed={g.difficulty === k} onClick={() => act((s) => { s.difficulty = k; })}>{DIFF[k].label}</button>)}</div><p className="sub small" style={{ marginTop: 6 }}>{DIFF[g.difficulty].desc}</p></Panel>
        <Panel title="자동 저장"><AutoSwitch /><p className={`small ${saveError ? 'bad' : 'sub'}`} style={{ marginTop: 6 }}>{saveError ? `저장 오류: ${saveError}` : savedAt ? `마지막 저장 ${when(savedAt)}` : ''}</p></Panel>
        <Panel title="저장 파일"><p className="sub" style={{ marginBottom: 10 }}>브라우저 데이터를 지우면 저장도 사라집니다. 중요한 게임은 파일로 보관하세요.</p><div className="row"><button className="btn" onClick={() => download(fileName(g.agency.name, g.date), db.toJson(g), 'application/json')}>JSON 내보내기</button><FileButton label="JSON 불러오기" accept=".json,application/json" onFile={(f) => setAsk({ title: '저장 파일을 불러올까요?', body: '빈 슬롯에 저장한 뒤 그 게임으로 이동합니다. 현재 게임은 자동 저장에 남습니다.', yes: '불러오기', run: () => void importJson(f) })} /></div></Panel>
        <Panel title="로스터 패치"><p className="sub" style={{ marginBottom: 10 }}>ZIP 파일로 리그 명칭, 국내·해외·독립리그 구단의 이름과 로고, 구장, 선수 이름, 소속, 능력치, 연봉, 사진을 바꾸거나 선수를 추가합니다. 양식에는 현재 로스터와 작성 방법이 들어 있습니다.</p><div className="row"><FileButton pri label="패치 ZIP 넣기" accept=".zip,application/zip" onFile={(f) => void roster(f)} /><button className="btn" onClick={() => saveForm(g, edit)}>양식 ZIP 내려받기</button></div></Panel>
        <Panel title="LIVE EDITOR" extra={edit && <span className="tag gold">켜짐</span>}><label className="row"><input type="checkbox" checked={edit} onChange={(e) => setEdit(e.target.checked)} />편집 모드</label><p className="sub small" style={{ marginTop: 6 }}>켜면 선수 정보 창에 편집 버튼이 나오고, 일반 플레이에서 감춰 둔 성장 수치까지 보고 바꿀 수 있습니다. 게임을 나가면 꺼집니다.</p></Panel>
        <Panel title="게임"><p className="sub" style={{ marginBottom: 10 }}>버전 {VERSION}</p><div className="row"><button className="btn" onClick={startTour}>튜토리얼 보기</button><button className="btn" onClick={requestExit}>타이틀 화면으로</button><a className="support" href={SUPPORT_URL} target="_blank" rel="noopener noreferrer">개발자 후원하기</a></div></Panel>
      </div>
    </div><Confirm ask={ask} onClose={() => setAsk(null)} /></div>
  );
}
