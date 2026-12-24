/** 로스터 패치 ZIP 읽기와 시작화면의 적용 대상 고르기 */
import { useState } from 'react';
import type { GameState } from '../engine/types';
import { newGame } from '../engine/newGame';
import { applyRosterPatch, clubText, dropHidden, type RosterPatch } from '../engine/rosterPatch';
import { fmtDate } from '../engine/util';
import * as db from '../save/db';
import { makeRosterZip, readRosterZip } from '../save/rosterZip';
import { Confirm, FileButton, type Ask } from './parts';
import { autosaveOn, download, go, openGame, replaceGame, shrinkLogo, shrinkPhoto, toast } from './store';

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
export async function readPatch(f: File): Promise<RosterPatch> {
  if (!/\.zip$/i.test(f.name)) throw new Error('ZIP 파일을 선택하세요.');
  if (f.size > 60 * 1024 * 1024) throw new Error('60MB 이하의 ZIP만 사용할 수 있습니다.');
  return readRosterZip(await f.arrayBuffer(), shrinkPhoto, shrinkLogo);
}
const sample = () => newGame({ agentName: '양식', agentAge: 32, agencyName: '양식', difficulty: 'normal', slot: 1, seed: 2027 });
export const saveForm = (g: GameState = sample(), hidden = false) => download('baseball-agent-roster.zip', makeRosterZip(g, hidden) as BlobPart, 'application/zip');

export interface StartRoster { file: string; patch: RosterPatch }
/** 새 게임에 쓸 수 있는 파일인지 미리 확인한다. 저장은 하지 않는다. */
function forNew(file: string, patch: RosterPatch): StartRoster { applyRosterPatch(sample(), patch, { create: true }); return { file, patch }; }
export async function readStartRoster(f: File): Promise<StartRoster> { return forNew(f.name, dropHidden(await readPatch(f)).patch); }

export function TitleRoster({ saves, onNew }: { saves: db.SaveMeta[]; onNew: (r: StartRoster) => void }) {
  const [got, setGot] = useState<StartRoster | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const pick = async (f: File) => { try { setGot({ file: f.name, patch: dropHidden(await readPatch(f)).patch }); } catch (e) { toast(msg(e), 'bad'); } };
  const toNew = () => { try { onNew(forNew(got!.file, got!.patch)); } catch (e) { toast(msg(e), 'bad'); } };
  const toSave = async (m: db.SaveMeta) => {
    try {
      const r = applyRosterPatch(await db.load(m.key), got!.patch);
      setAsk({
        title: `${m.agency}에 적용할까요?`, yes: '적용하고 시작',
        body: <><p>{clubText(r) && `${clubText(r)}을 바꾸고 `}선수 {r.updated}명을 수정하고 {r.added}명을 추가한 뒤 게임을 엽니다.</p><p className="sub">날짜, 재정, 기록은 유지됩니다. {autosaveOn() ? `슬롯 ${m.slot}의 자동 저장이 패치한 게임으로 바뀌고 수동 저장은 그대로 남습니다.` : '자동 저장이 꺼져 있어 직접 저장해야 남습니다.'}</p></>,
        run: () => { openGame(r.state); replaceGame(r.state); go('home'); toast(`로스터 패치를 적용했습니다. ${clubText(r) ? `${clubText(r)}, ` : ''}수정 ${r.updated}명, 추가 ${r.added}명`, 'ok'); },
      });
    } catch (e) { toast(msg(e), 'bad'); }
  };
  return <div className="stack" style={{ gap: 8 }}>
    <p className="sub small">ZIP 파일로 구단 이름과 로고, 선수 이름, 소속, 능력치, 연봉, 사진을 바꿉니다.</p>
    <div className="row"><FileButton pri label={got ? '다른 ZIP 고르기' : '패치 ZIP 넣기'} accept=".zip,application/zip" onFile={(f) => void pick(f)} /><button className="btn" onClick={() => saveForm()}>양식 ZIP 내려받기</button></div>
    {got && <><p><b>{got.file}</b>, {got.patch.teams?.length ? `구단 ${got.patch.teams.length}곳, ` : ''}선수 {got.patch.players.length}명. 어디에 적용할까요?</p>
      <ul className="items"><li className="row"><span className="grow">새 게임</span><button className="btn sm pri" onClick={toNew}>새 게임 만들기</button></li>
        {saves.map((m) => <li key={m.key} className="row"><div className="grow">{m.agency}<div className="sub small">슬롯 {m.slot} {m.kind === 'manual' ? '수동' : '자동'} 저장, {fmtDate(m.date)}</div></div><button className="btn sm" onClick={() => void toSave(m)}>적용</button></li>)}</ul></>}
    <Confirm ask={ask} onClose={() => setAsk(null)} />
  </div>;
}
