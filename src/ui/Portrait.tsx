/**
 * 선수 프로필 이미지: 배경 → 얼굴 → 유니폼.
 * 유니폼은 선수마다 하나씩 있는 마스크(원본 사진의 언더셔츠 영역) 안에만 그린다.
 * 이적하면 마스크는 그대로 두고 원단(kit)만 바뀐다.
 */
import { useState } from 'react';
import type { Look, Player } from '../engine/types';
import { TEAM } from '../engine/data/teams';
import { leagueOf } from '../engine/data/overseas';
import { LOOK, LOOK_RANGE } from '../engine/faces';
import { hash01 } from '../engine/util';
import { act } from './store';
import { KIT_NECK, MASK_NECK } from './fits';

/** 원단은 어깨가 넓은 선수도 채울 수 있게 사방 48px 여유를 둔 480×480 이미지다 */
const S = 384, CLOTH = 480, PAD = 48;
/** 원단의 목둘레가 선수 마스크의 목둘레에 겹치도록 놓을 자리 */
export function clothBox(face: string, kit: string) {
  const [l, r, t, b] = MASK_NECK[face] ?? MASK_NECK.none, [kl, kr, kt, kb] = KIT_NECK[kit] ?? KIT_NECK.FREE;
  const sx = (r - l) / (kr - kl), sy = (b - t) / (kb - kt), pc = (v: number) => `${(v / S) * 100}%`;
  // 목둘레가 넓은 원단이 왼쪽 끝에 못 미치면 그만큼만 늘린다
  const x = l - (kl + PAD) * sx, gap = Math.max(0, x);
  return { left: pc(x - gap), top: pc(b - (kb + PAD) * sy), width: pc(CLOTH * sx + gap), height: pc(CLOTH * sy), maxWidth: 'none' };
}

const asset = (path: string) => `${import.meta.env.BASE_URL}${path}.webp`;

/** 학교 유니폼 가짓수 (public/kit/HS1~) */
export const SCHOOL_KITS = 12;
/** 현재 소속에 맞는 유니폼 파일. 학교와 독립리그 팀은 저마다 정해진 유니폼을, 드래프트에서 지명되면 그날부터 구단 유니폼을, 소속이 없으면 무소속 유니폼을 쓴다. */
export function kitOf(p: Pick<Player, 'teamId' | 'overseas' | 'status' | 'school' | 'draft' | 'indie'>, kit: Look['kit']): string {
  if (p.status === '아마추어' && p.draft && TEAM[p.draft.teamId]) return `${p.draft.teamId}-${kit}`;
  // 고교, 대학, 독립리그는 팀마다 정해진 유니폼을 입고, 프로에 가면 그 구단 유니폼으로 바뀐다
  const own = p.status === '아마추어' ? p.school?.name : p.status === '무소속' ? p.indie : undefined;
  if (own) return `HS${1 + Math.floor(hash01(own + 'kit768') * SCHOOL_KITS)}`;
  // 미국, 일본, 대만 구단은 저마다 유니폼이 한 벌씩 있다. 그 밖의 해외 리그는 리그 공용 유니폼을 입는다
  if (!(p.teamId && TEAM[p.teamId]) && p.overseas && KIT_NECK[p.overseas]) return p.overseas;
  const id = p.teamId && TEAM[p.teamId] ? p.teamId : leagueOf(p.overseas)?.id;
  return id ? `${id}-${kit}` : 'FREE';
}

/** wear는 화면에서만 입히는 유니폼. 국가대표 화면과 입단 발표에 쓰고 선수 자료에는 남기지 않는다 */
export function Portrait({ p, size, look, wear }: { p: Player; size: number; look?: Look; wear?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  const l = { ...LOOK, ...p.look, ...look };
  const box = { width: size, height: size };
  if (p.photo && broken !== p.photo) return <img className="portrait" style={box} src={p.photo} alt="" onError={() => setBroken(p.photo!)} />;
  const kit = wear && KIT_NECK[wear] ? wear : kitOf(p, l.kit);
  const face = p.faceId && broken !== p.faceId ? p.faceId : 'none';
  const img = (path: string, style?: React.CSSProperties, onError?: () => void) => <img key={path} src={asset(path)} alt="" loading="lazy" decoding="async" style={style} onError={onError} />;
  const mask = `url("${asset(`mask/${face}`)}")`;
  // 얼굴과 유니폼은 항상 함께 움직인다. 확대한 만큼만 옮길 수 있어 빈 곳이 생기지 않는다
  const s = Math.max(1, l.s), room = (s - 1) * 50, x = Math.min(room, Math.max(-room, l.x)), y = Math.min(room, Math.max(-room, l.y));
  return (
    <span className="portrait" style={box} aria-hidden="true">
      {img('face/bg')}
      <span className="figure" style={s > 1 ? { transform: `translate(${x}%, ${y}%) scale(${s})` } : undefined}>
        {img(`face/${face}`, undefined, () => setBroken(p.faceId ?? null))}
        <span className="cloth" style={{ maskImage: mask, WebkitMaskImage: mask }}>{img(`kit/${kit}`, clothBox(face, kit))}</span>
      </span>
    </span>
  );
}

/** 큰 프로필 이미지와 유니폼 선택, 사진 확대·이동 */
export function Wardrobe({ p }: { p: Player }) {
  const saved = { ...LOOK, ...p.look };
  const [draft, setDraft] = useState<Look | null>(null);
  const l = draft ?? saved;
  const save = (x: Look) => { act((s) => { s.players[p.id].look = x; }); };
  // 유니폼 선택은 보정 중인 값과 섞이지 않게 바로 저장한다
  const pick = (x: Partial<Look>) => { save({ ...saved, ...x }); if (draft) setDraft({ ...draft, ...x }); };
  return (
    <div className="wardrobe">
      <Portrait p={p} size={176} look={l} />
      {p.photo ? <p className="sub small">등록한 사진을 표시하고 있습니다. 사진을 삭제하면 구단 유니폼 이미지로 돌아갑니다.</p> : (
        <div className="stack grow" style={{ gap: 9 }}>
          {/* 국내, 미국, 일본, 대만 구단은 유니폼이 한 가지라 홈과 원정을 고르지 않는다 */}
          {kitOf(p, 'home') !== kitOf(p, 'away') && !TEAM[kitOf(p, 'home').split('-')[0]] && <div className="row" role="group" aria-label="유니폼">
            {(['home', 'away'] as const).map((k) => <button key={k} className={`btn sm ${l.kit === k ? 'pri' : ''}`} aria-pressed={l.kit === k} onClick={() => pick({ kit: k })}>{k === 'home' ? '홈' : '원정'}</button>)}
          </div>}
          {draft ? <>
            {(Object.keys(LOOK_RANGE) as (keyof typeof LOOK_RANGE)[]).map((k) => { const [min, max, step, label] = LOOK_RANGE[k]; return (
              <label key={k} className="slide"><span className="sub small">{label}</span><input type="range" min={min} max={max} step={step} value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: Number(e.target.value) })} /><span className="num small r">{k === 's' ? `${Math.round(draft[k] * 100)}%` : draft[k]}</span></label>); })}
            <div className="row"><button className="btn sm pri" onClick={() => { save(draft); setDraft(null); }}>저장</button><button className="btn sm" onClick={() => setDraft({ ...LOOK, kit: draft.kit })}>기본값</button><button className="btn sm" onClick={() => setDraft(null)}>취소</button></div>
          </> : <div><button className="btn sm" onClick={() => setDraft(saved)}>사진 확대·이동</button></div>}
        </div>
      )}
    </div>
  );
}
