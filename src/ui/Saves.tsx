/** 시작화면, 새 게임, 저장 슬롯, 설정 */
import { useCallback, useEffect, useState } from 'react';
import type { Difficulty } from '../engine/types';
import { DIFF, VERSION } from '../engine/data/config';
import { fmtDate, won } from '../engine/util';
import * as db from '../save/db';
import { Career, newDraft, type Draft } from './Career';
import { Confirm, FileButton, Modal, Panel, type Ask } from './parts';
import { act, autosaveOn, download, go, manualSave, openGame, replaceGame, startTour, requestExit, openEditor, setAutosave, setTheme, takeFresh, themeOf, toast, useApp, useGame } from './store';
import { setVolume, volumeOf } from './sound';
import { Collection, hasAlbum } from './Ending';
import { useMobile } from './Mobile';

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

/** 에디터와 업데이트가 남긴 자동 백업. 게임 안에서는 에디터의 로스터 관리에서도 되돌린다 */
function Backups() {
  const [list, set] = useState<db.SaveMeta[]>([]), [ask, setAsk] = useState<Ask | null>(null);
  useEffect(() => { db.listOf('backup').then((l) => set(l.filter((m) => m.slot > 0)), () => undefined); }, []);
  if (!list.length) return null;
  const run = async (m: db.SaveMeta) => { try { const g = await db.load(m.key); openGame(g); replaceGame(g); go('home'); toast('백업한 게임을 열었습니다.', 'ok'); } catch (e) { toast(msg(e), 'bad'); } };
  return <div><h3 style={{ marginBottom: 4 }}>자동 백업</h3><ul className="items">{list.map((m) => <li key={m.key} className="row"><div className="grow" style={{ flexBasis: 120 }}>{m.agency}, {fmtDate(m.date)}<div className="sub small">슬롯 {m.slot}, {m.note}</div></div><button className="btn sm" onClick={() => void exportSave(m)}>JSON 내보내기</button><button className="btn sm" onClick={() => setAsk({ title: '이 백업을 열까요?', body: `슬롯 ${m.slot}의 자동 저장이 이 백업으로 바뀝니다. 수동 저장은 그대로 남습니다.`, yes: '열기', run: () => void run(m) })}>열기</button></li>)}</ul><Confirm ask={ask} onClose={() => setAsk(null)} /></div>;
}

/* ---------- 시작화면 ---------- */
export function Title() {
  const { saves, reload } = useSaves();
  const [open, setOpen] = useState<'new' | 'load' | 'set' | 'end' | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const last = saves?.[0], mob = useMobile(), look = (gold: boolean) => (mob ? `tbtn${gold ? ' main' : ''}` : `plate ${gold ? 'gold' : 'silver'}`), base = import.meta.env.BASE_URL;
  useEffect(() => { if (saves && takeFresh()) { setDraft(newDraft(saves)); setOpen('new'); } }, [saves]);
  if (open === 'new' && draft) return <Career draft={draft} setDraft={setDraft} saves={saves ?? []} onClose={() => setOpen(null)} />;
  return (
    <main className={mob ? 'title tm' : 'title'}>
      <img className="art" src={`${base}${mob ? 'm/title' : 'title'}.webp`} alt="" />
      <div className="menu">
        {mob ? <h1><img src={`${base}m/logo.webp`} width={644} height={176} alt="BASEBALL AGENT 2027" /></h1> : <h1 className="sr">BASEBALL AGENT 2027</h1>}
        <nav aria-label="시작 메뉴">
          {last && <button className={`${look(true)} cont`} onClick={() => void loadKey(last.key)}>이어하기<small>{last.agency}, {fmtDate(last.date)}</small></button>}
          <button className={look(!mob || !last)} disabled={!saves} onClick={() => { setDraft(draft ?? newDraft(saves ?? [])); setOpen('new'); }}>새 게임</button>
          <button className={look(false)} disabled={!saves} onClick={() => setOpen('load')}>불러오기</button>
          <button className={look(false)} onClick={() => openEditor()}>에디터</button>
          <button className={look(false)} onClick={() => setOpen('set')}>설정</button>
          <a className="support" href={SUPPORT_URL} target="_blank" rel="noopener noreferrer">개발자 후원하기</a>
        </nav>
        <div className="links"><span>등장 구단과 선수는 모두 가상입니다</span>{hasAlbum() && <button className="link" onClick={() => setOpen('end')}>엔딩 컬렉션</button>}</div>
      </div>
      {open === 'end' && <Collection onClose={() => setOpen(null)} />}
      {open === 'load' && <Modal label="불러오기" onClose={() => setOpen(null)} sheet><div className="dhead"><h2 className="grow">불러오기</h2><FileButton label="JSON 파일 불러오기" accept=".json,application/json" onFile={(f) => void importJson(f)} /><button className="btn" onClick={() => setOpen(null)}>닫기</button></div><div style={{ overflowY: 'auto' }}><SlotList saves={saves ?? []} reload={() => void reload()} /></div></Modal>}
      {open === 'set' && <Modal label="설정" onClose={() => setOpen(null)} narrow><div className="dhead"><h2 className="grow">설정</h2><button className="btn" onClick={() => setOpen(null)}>닫기</button></div><div className="dbody">
        <div><h3 style={{ marginBottom: 4 }}>에디터</h3><p className="sub small" style={{ marginBottom: 8 }}>선수, 구단, 리그를 고쳐 새 게임의 시작 로스터를 만듭니다.</p><div className="row"><button className="btn pri" onClick={() => { setOpen(null); openEditor(); }}>에디터 열기</button><button className="btn" onClick={() => { setOpen(null); openEditor({ tab: 'roster' }); }}>로스터 ZIP</button></div></div>
        <div><h3 style={{ marginBottom: 8 }}>화면 모드</h3><ThemeSwitch /></div>
        <div><h3 style={{ marginBottom: 8 }}>효과음</h3><SoundSwitch /></div>
        <div><h3 style={{ marginBottom: 8 }}>자동 저장</h3><AutoSwitch /></div>
        <div><h3 style={{ marginBottom: 8 }}>저장 파일</h3><FileButton label="JSON 불러오기" accept=".json,application/json" onFile={(f) => void importJson(f)} />
          {saves?.length ? <ul className="items" style={{ marginTop: 8 }}>{saves.map((m) => <li key={m.key} className="row"><div className="grow">{m.agency}<div className="sub small">슬롯 {m.slot} {m.kind === 'manual' ? '수동' : '자동'} 저장, {fmtDate(m.date)}</div></div><button className="btn sm" onClick={() => void exportSave(m)}>JSON 내보내기</button></li>)}</ul> : <p className="sub small" style={{ marginTop: 6 }}>저장된 게임이 있으면 여기에서 JSON 파일로 내보낼 수 있습니다.</p>}</div>
        <Backups />
        <p className="sub small">버전 {VERSION}. 난이도는 게임 안의 설정에서 바꿀 수 있습니다.</p></div></Modal>}
    </main>
  );
}

/* ---------- 설정 ---------- */
function ThemeSwitch() { useApp(); return <div className="row" role="group" aria-label="화면 모드">{(['dark', 'light'] as const).map((t) => <button key={t} className={`btn ${themeOf() === t ? 'pri' : ''}`} aria-pressed={themeOf() === t} onClick={() => setTheme(t)}>{t === 'dark' ? '다크 모드' : '라이트 모드'}</button>)}</div>; }
function SoundSwitch() { useApp(); const [v, set] = useState(volumeOf()); return <div className="row" role="group" aria-label="효과음">{([['off', '끄기'], ['low', '작게'], ['on', '보통']] as const).map(([k, t]) => <button key={k} className={`btn ${v === k ? 'pri' : ''}`} aria-pressed={v === k} onClick={() => { setVolume(k); set(k); }}>{t}</button>)}</div>; }
function AutoSwitch() { useApp(); return <label className="row"><input type="checkbox" checked={autosaveOn()} onChange={(e) => setAutosave(e.target.checked)} />행동하거나 날짜를 진행할 때마다 저장</label>; }
export function Settings() {
  const g = useGame();
  const { savedAt, saveError } = useApp();
  const { saves, reload } = useSaves();
  const [ask, setAsk] = useState<Ask | null>(null);
  useEffect(() => { void reload(); }, [savedAt, reload]);
  return (
    <div className="page"><div className="two">
      <Panel title="저장 슬롯" extra={<button className="btn sm pri" onClick={() => void manualSave(g.slot).then(reload)}>슬롯 {g.slot}에 저장</button>} flush>
        <SlotList saves={saves ?? []} reload={() => void reload()} onSave={(s) => void manualSave(s).then(reload)} />
      </Panel>
      <div className="stack">
        <Panel title="에디터"><p className="sub" style={{ marginBottom: 10 }}>선수, 구단, 리그, 에이전시, 계약을 고치고 로스터 ZIP을 넣거나 내보냅니다. 저장을 승인하기 전에는 커리어가 바뀌지 않습니다.</p><div className="row"><button className="btn pri" onClick={() => openEditor()}>에디터 열기</button><button className="btn" onClick={() => openEditor({ tab: 'roster' })}>로스터 ZIP</button></div></Panel>
        <Panel title="화면 모드"><ThemeSwitch /></Panel>
        <Panel title="효과음"><SoundSwitch /><p className="sub small" style={{ marginTop: 6 }}>버튼과 메뉴, 날짜 진행, 저장, 돈의 출입, 계약, 지명, 수상, 부상, 회사 성장, 국제대회 등에 짧은 소리가 납니다.</p></Panel>
        <Panel title="난이도"><div className="row" role="group" aria-label="난이도">{(Object.keys(DIFF) as Difficulty[]).map((k) => <button key={k} className={`btn ${g.difficulty === k ? 'pri' : ''}`} aria-pressed={g.difficulty === k} onClick={() => act((s) => { s.difficulty = k; })}>{DIFF[k].label}</button>)}</div><p className="sub small" style={{ marginTop: 6 }}>{DIFF[g.difficulty].desc}</p></Panel>
        <Panel title="자동 저장"><AutoSwitch /><p className={`small ${saveError ? 'bad' : 'sub'}`} style={{ marginTop: 6 }}>{saveError ? `저장 오류: ${saveError}` : savedAt ? `마지막 저장 ${when(savedAt)}` : ''}</p></Panel>
        <Panel title="저장 파일"><p className="sub" style={{ marginBottom: 10 }}>브라우저 데이터를 지우면 저장도 사라집니다. 중요한 게임은 파일로 보관하세요.</p><div className="row"><button className="btn" onClick={() => download(fileName(g.agency.name, g.date), db.toJson(g), 'application/json')}>JSON 내보내기</button><FileButton label="JSON 불러오기" accept=".json,application/json" onFile={(f) => setAsk({ title: '저장 파일을 불러올까요?', body: '빈 슬롯에 저장한 뒤 그 게임으로 이동합니다. 현재 게임은 자동 저장에 남습니다.', yes: '불러오기', run: () => void importJson(f) })} /></div></Panel>
        <Panel title="게임"><p className="sub" style={{ marginBottom: 10 }}>버전 {VERSION}</p><div className="row"><button className="btn" onClick={startTour}>튜토리얼 보기</button><button className="btn" onClick={requestExit}>타이틀 화면으로</button><a className="support" href={SUPPORT_URL} target="_blank" rel="noopener noreferrer">개발자 후원하기</a></div></Panel>
      </div>
    </div><Confirm ask={ask} onClose={() => setAsk(null)} /></div>
  );
}
