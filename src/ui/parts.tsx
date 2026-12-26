import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Player } from '../engine/types';
import { clubLogo, TEAM, teamShort } from '../engine/data/teams';
import { abroadClub } from '../engine/data/farm';
import { Crest, hasCrest, hasLogoArt } from './Crest';
import { indieId } from '../engine/data/indie';
import { faMark } from '../engine/hold';
import { serving } from '../engine/duty';
import { clubAt } from '../engine/data/farm';
import { fmtDate } from '../engine/util';
import { dismiss, openPlayer, useApp, useGame } from './store';

export function Panel({ title, extra, children, flush, tour }: { title: string; extra?: ReactNode; children: ReactNode; flush?: boolean; tour?: string }) {
  return (
    <section className="panel" data-tour={tour}>
      <header><h2>{title}</h2>{extra}</header>
      {flush ? children : <div className="body">{children}</div>}
    </section>
  );
}
export const Empty = ({ children }: { children: ReactNode }) => <p className="empty">{children}</p>;
export function Team({ id }: { id: string | null | undefined }) {
  return <span className="team">{id && (TEAM[id] || clubLogo(id) || hasCrest(id)) ? <Logo id={id} size={22} /> : <i style={{ background: abroadClub(id)?.color ?? '#5b6b82' }} />}{teamShort(id)}</span>;
}
export const Logo = ({ id, size }: { id: string; size: number }) => !clubLogo(id) && hasCrest(id) && !hasLogoArt(id) ? <Crest id={id} size={size} /> : <img className="logo" src={clubLogo(id) ?? `${import.meta.env.BASE_URL}logo/${id}.webp`} width={size} height={size} alt="" loading="lazy" decoding="async" />;
/** FA 신분 표시. 시장에 나왔거나 올해 신청할 수 있으면 금색 */
export function FaTag({ p }: { p: Player }) { const m = faMark(useGame(), p); return m ? <span className={`tag nw ${m.hot ? 'gold' : ''}`} title={m.note}>{m.text}</span> : null; }
/** 군 복무 표시와 전역하는 달. 상무 선수는 구단 자리에 상무 로고가 나오므로 여기서는 그 팀 이름을 적는다 */
export function DutyTag({ p }: { p: Player }) { const d = p.duty; return serving(p) ? <span className="tag nw duty" title={`${d!.sm ? teamShort('SM') : '현역'} 복무 중, ${fmtDate(d!.until!)} 전역`}>{d!.sm ? teamShort('SM') : '군 복무'} ~{d!.until!.slice(2, 7).replace('-', '.')}</span> : null; }
/** 지금 뛰는 곳. 상무에 있으면 상무 로고, 현역 복무 중이면 흐린 구단 로고를 보여 준다 */
export function NowAt({ p }: { p: Player }) {
  if (serving(p) && p.duty!.sm) return <span className="team-now" title={`원소속 구단 ${teamShort(p.teamId)}`}><Team id="SM" /></span>;
  return serving(p) ? <span className="team-now" data-army="true" title="현역 복무 중"><Team id={clubAt(p)} /></span> : <Team id={clubAt(p)} />;
}
/** 1군, 2군 자리에 적는 말 */
export const squadOf = (p: Player) => (serving(p) ? '복무 중' : p.squad);
/** 학교나 독립리그 팀 이름. 독립리그 구단은 로고도 보여 준다 */
export const Indie = ({ name }: { name: string }) => { const id = indieId(name); return id && (clubLogo(id) || hasCrest(id)) ? <span className="team"><Logo id={id} size={20} />{name}</span> : <>{name}</>; };
export const PLink = ({ p, label }: { p: Player; label?: string }) => <button className="link" onClick={() => openPlayer(p.id)}>{label ?? p.name}</button>;
/** 지난해 말과 비교한 OVR 변화 */
export const Delta = ({ p }: { p: Player }) => { const d = p.lastOvr === undefined ? null : p.ovr - p.lastOvr; return <span className={`num ${d ? (d > 0 ? 'good' : 'bad') : 'sub'}`}>{d === null ? '-' : d > 0 ? `+${d}` : d}</span>; };
export const Trust = ({ v }: { v: number }) => <span className={`num ${v >= 65 ? 'good' : v < 35 ? 'bad' : ''}`}>{Math.round(v)}</span>;
export const Signed = ({ v, text }: { v: number; text: string }) => <span className={`num ${v > 0 ? 'good' : v < 0 ? 'bad' : ''}`}>{v > 0 ? '+' : ''}{text}</span>;

export function Photo({ p, small }: { p: Pick<Player, 'name' | 'photo'>; small?: boolean }) {
  const [broken, setBroken] = useState(false);
  const c = `photo${small ? ' s' : ''}`;
  return p.photo && !broken ? <img className={c} src={p.photo} alt="" onError={() => setBroken(true)} /> : <span className={c} aria-hidden="true">{p.name[0]}</span>;
}

export function Tabs<T extends string>({ tabs, value, onChange, label }: { tabs: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  // 옆으로 넘치는 좁은 화면에서는 고른 탭이 가운데 오게 한다
  useEffect(() => { const el = box.current, b = el?.querySelector<HTMLElement>('[aria-selected=true]'); if (el && b) el.scrollLeft += b.getBoundingClientRect().left - el.getBoundingClientRect().left - (el.clientWidth - b.clientWidth) / 2; }, [value]);
  return (
    <div className="tabs" role="tablist" aria-label={label} ref={box}>
      {tabs.map(([k, t]) => <button key={k} role="tab" aria-selected={k === value} onClick={() => onChange(k)}>{t}</button>)}
    </div>
  );
}

/** sheet는 휴대폰에서 전체 화면 대신 아래에서 올라오는 판으로 보인다. PC에서는 차이가 없다 */
export function Modal({ label, onClose, children, narrow, sheet }: { label: string; onClose: () => void; children: ReactNode; narrow?: boolean; sheet?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); return () => d?.close(); }, []);
  return (
    <dialog ref={ref} className={narrow ? 'narrow' : sheet ? 'sheet' : ''} aria-label={label}
      onCancel={(e) => { e.preventDefault(); e.stopPropagation(); onClose(); }}
      onMouseDown={(e) => { if (e.target === ref.current) onClose(); }}>
      {children}
    </dialog>
  );
}

export interface Ask { title: string; body: ReactNode; yes: string; danger?: boolean; run: () => void }
export function Confirm({ ask, onClose }: { ask: Ask | null; onClose: () => void }) {
  if (!ask) return null;
  return (
    <Modal label={ask.title} onClose={onClose} narrow>
      <div className="dbody"><h2>{ask.title}</h2><div>{ask.body}</div></div>
      <div className="dfoot">
        <button className="btn" onClick={onClose}>취소</button>
        <button className={`btn ${ask.danger ? 'danger' : 'pri'}`} onClick={() => { onClose(); ask.run(); }}>{ask.yes}</button>
      </div>
    </Modal>
  );
}

/** 알림. popover를 써서 열려 있는 창 위에도 보이게 한다. */
export function Toasts() {
  const { toasts } = useApp();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el?.showPopover) return;
    try { el.hidePopover(); if (toasts.length) el.showPopover(); } catch { /* 이미 닫힌 상태 */ }
  }, [toasts]);
  return (
    <div className="toasts" ref={ref} popover="manual" role="status">
      {toasts.map((t) => <button key={t.id} className={`toast ${t.tone}`} onClick={() => dismiss(t.id)}>{t.text}</button>)}
    </div>
  );
}

export function useSort<K extends string>(init: K, desc = true) {
  const [s, set] = useState<{ key: K; desc: boolean }>({ key: init, desc });
  const Th = ({ k, children, cls = '' }: { k: K; children: ReactNode; cls?: string }) => (
    <th className={cls} aria-sort={s.key === k ? (s.desc ? 'descending' : 'ascending') : undefined}>
      <button data-on={s.key === k} onClick={() => set({ key: k, desc: s.key === k ? !s.desc : true })}>{children}{s.key === k ? (s.desc ? ' ↓' : ' ↑') : ''}</button>
    </th>
  );
  return { ...s, Th, set };
}

export function FileButton({ label, accept, onFile, pri }: { label: string; accept: string; onFile: (f: File) => void; pri?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  return <><button type="button" className={`btn ${pri ? 'pri' : ''}`} onClick={() => ref.current?.click()}>{label}</button><input ref={ref} hidden type="file" accept={accept} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} /></>;
}
