/** 선수 프로필 이미지: 배경 → 얼굴 → 유니폼 → 모자 레이어를 CSS로 겹친다. 모든 레이어는 384×384 기준. */
import { useState } from 'react';
import type { Look, Player } from '../engine/types';
import { TEAM } from '../engine/data/teams';
import { leagueOf } from '../engine/data/overseas';
import { LOOK, LOOK_RANGE } from '../engine/faces';
import { act } from './store';

const asset = (path: string) => `${import.meta.env.BASE_URL}${path}.webp`;

/** 현재 소속에 맞는 유니폼·모자 파일. 소속 구단이 없으면 무소속 유니폼을 쓴다. */
export function kitOf(p: Pick<Player, 'teamId' | 'overseas'>, kit: Look['kit']): string {
  const id = p.teamId && TEAM[p.teamId] ? p.teamId : leagueOf(p.overseas)?.id;
  return id ? `${id}-${kit}` : 'FREE';
}

export function Portrait({ p, size, look }: { p: Player; size: number; look?: Look }) {
  const [broken, setBroken] = useState<string | null>(null);
  const l = { ...LOOK, ...p.look, ...look };
  const box = { width: size, height: size };
  if (p.photo && broken !== p.photo) return <img className="portrait" style={box} src={p.photo} alt="" onError={() => setBroken(p.photo!)} />;
  const kit = kitOf(p, l.kit);
  const face = p.faceId && broken !== p.faceId ? p.faceId : 'none';
  const from = 24 + l.capY;
  const img = (path: string, style?: React.CSSProperties, onError?: () => void) => <img key={path} src={asset(path)} alt="" loading="lazy" decoding="async" style={style} onError={onError} />;
  return (
    <span className="portrait" style={box} aria-hidden="true">
      {img('face/bg')}
      {/* 모자를 쓰면 모자 위로 솟는 머리카락을 가린다 */}
      <span style={l.cap ? { maskImage: `linear-gradient(transparent ${from}%, #000 ${from + 0.8}%)` } : undefined}>
        {img(`face/${face}`, { transform: `translate(${l.x}%, ${l.y}%) scale(${l.s})`, transformOrigin: '50% 70%' }, () => setBroken(p.faceId ?? null))}
      </span>
      {img(`kit/${kit}`)}
      {l.cap && img(`cap/${kit}`, { transform: `translate(${l.capX}%, ${l.capY}%) scale(${l.capS})`, transformOrigin: '50% 25%' })}
    </span>
  );
}

/** 큰 프로필 이미지와 유니폼·모자 선택, 위치 보정 */
export function Wardrobe({ p }: { p: Player }) {
  const saved = { ...LOOK, ...p.look };
  const [draft, setDraft] = useState<Look | null>(null);
  const l = draft ?? saved;
  const save = (x: Look) => { act((s) => { s.players[p.id].look = x; }); };
  // 유니폼·모자 선택은 보정 중인 값과 섞이지 않게 바로 저장한다
  const pick = (x: Partial<Look>) => { save({ ...saved, ...x }); if (draft) setDraft({ ...draft, ...x }); };
  return (
    <div className="wardrobe">
      <Portrait p={p} size={176} look={l} />
      {p.photo ? <p className="sub small">등록한 사진을 표시하고 있습니다. 사진을 삭제하면 구단 유니폼 이미지로 돌아갑니다.</p> : (
        <div className="stack grow" style={{ gap: 9 }}>
          <div className="row" role="group" aria-label="유니폼">
            {(['home', 'away'] as const).map((k) => <button key={k} className={`btn sm ${l.kit === k ? 'pri' : ''}`} aria-pressed={l.kit === k} onClick={() => pick({ kit: k })}>{k === 'home' ? '홈' : '원정'}</button>)}
            <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={l.cap} onChange={(e) => pick({ cap: e.target.checked })} />모자 착용</label>
          </div>
          {draft ? <>
            {(Object.keys(LOOK_RANGE) as (keyof typeof LOOK_RANGE)[]).map((k) => { const [min, max, step, label] = LOOK_RANGE[k]; return (
              <label key={k} className="slide"><span className="sub small">{label}</span><input type="range" min={min} max={max} step={step} value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: Number(e.target.value) })} /><span className="num small r">{k === 's' || k === 'capS' ? `${Math.round(draft[k] * 100)}%` : draft[k]}</span></label>); })}
            <div className="row"><button className="btn sm pri" onClick={() => { save(draft); setDraft(null); }}>보정 저장</button><button className="btn sm" onClick={() => setDraft({ ...LOOK, kit: draft.kit, cap: draft.cap })}>기본값</button><button className="btn sm" onClick={() => setDraft(null)}>취소</button></div>
          </> : <div><button className="btn sm" onClick={() => setDraft(saved)}>위치 보정</button></div>}
        </div>
      )}
    </div>
  );
}
