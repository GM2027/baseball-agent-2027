/**
 * 에디터. 시작 화면에서는 새 게임이 쓰는 초기 데이터베이스를, 게임 안에서는 현재 커리어를 같은 화면으로 고친다.
 * 수정은 사본에만 쌓이고, 저장을 승인해야 실제 데이터가 바뀐다. 모든 선수의 잠재력이 보이는 유일한 화면이다.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { GameState, LeagueRules, Player, Position } from '../engine/types';
import {
  agencyOf, applyEdit, compare, dropEdits, dutyOf, finish, FREE, leagueList, placeName, placeOf, problems, replay,
  type AgencySet, type Change, type ClubSet, type Duty, type Edit, type PlayerSet, type RivalSet, type Shift, type Step,
} from '../engine/editor';
import { FEE_MAX, FEE_MIN, OFFICES } from '../engine/data/config';
import { INDIE, INDIE_IDS } from '../engine/data/indie';
import { MAJORS, OVERSEAS, OVERSEAS_CLUBS, LEAGUES } from '../engine/data/overseas';
import { abroadClub, FARM, FARM_CLUB, FARM_CLUBS, FARMS, farmTitle, type FarmId } from '../engine/data/farm';
import { hasCrest } from './Crest';
import { koreanName } from '../engine/data/names';
import { clubLogo, FUT_CLUB, FUT_CLUBS, HOME, RULES, setClubs, TEAM, teamName, TEAMS } from '../engine/data/teams';
import { REGIONS } from '../engine/founding';
import { GRADES, numberOf } from '../engine/legacy';
import { baseData } from '../engine/newGame';
import { patchText, type RosterPatch } from '../engine/rosterPatch';
import { GAME_COUNTS } from '../engine/season';
import { ageOf, clients, diffDays, fmtDate, won } from '../engine/util';
import { faLeft, faNeed, marketValue, ratingKeys } from '../engine/value';
import * as db from '../save/db';
import { AgencyLogo, LOGOS, RivalLogo } from './Brand';
import { Confirm, FileButton, Logo, Modal, Panel, Tabs, Team, type Ask } from './parts';
import { Portrait } from './Portrait';
import { readPatch, saveForm, TitleRoster } from './RosterZip';
import { closeEditor, download, replaceGame, shrinkLogo, shrinkPhoto, toast, useApp, type EditorAt } from './store';

type Tab = 'player' | 'club' | 'league' | 'agency' | 'deal' | 'roster';
const TABS: [Tab, string][] = [['player', '선수'], ['club', '구단'], ['league', '리그'], ['agency', '에이전시'], ['deal', '계약·이적'], ['roster', '로스터 관리']];
const POS: Position[] = ['SP', 'RP', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
const DEFAULT = '기본 로스터';
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const uid = (k: string) => `${k}${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
type Push = (...list: [Edit, string][]) => boolean;
interface Ctx { s: GameState; live: boolean; push: Push; reset: (id: string) => void; touched: Set<string>; open: (tab: Tab, id: string) => void }

/* ---------- 입력 칸 ---------- */
const Txt = ({ label, value, onChange, max = 30, hint }: { label: string; value: string; onChange: (v: string) => void; max?: number; hint?: string }) => <label className="field"><span>{label}{hint && ` (${hint})`}</span><input value={value} maxLength={max} onChange={(e) => onChange(e.target.value)} /></label>;
/** 비어 있으면 NaN으로 두고, 바꾼 값만 보낸다 */
const Int = ({ label, value, onChange, min, max, step, money }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; money?: boolean }) =>
  <label className="field"><span>{label}{money && ` ${Number.isFinite(value) ? won(value) : ''}`}</span><input type="number" inputMode="numeric" min={min} max={max} step={step} value={Number.isFinite(value) ? value : ''} onChange={(e) => onChange(e.target.value === '' ? NaN : Number(e.target.value))} /></label>;
const Pick = <T extends string | number>({ label, value, opts, onChange }: { label: string; value: T; opts: readonly (readonly [T, string])[]; onChange: (v: T) => void }) =>
  <label className="field"><span>{label}</span><select value={value} onChange={(e) => onChange(opts.find(([k]) => String(k) === e.target.value)![0])}>{opts.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>;
const Slide = ({ label, value, onChange, min = 20, max = 99 }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number }) =>
  <label className="slide ed-slide"><span>{label}</span><input type="range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} /><input type="number" aria-label={`${label} 값`} min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} /></label>;
/** 소속을 고르는 목록 */
const Places = ({ none, extra }: { none?: string; extra?: ReactNode }) => <>
  {none !== undefined && <option value="">{none}</option>}{extra}
  <optgroup label={HOME.KPB}>{TEAMS.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>
  {MAJORS.map((k) => <optgroup key={k} label={LEAGUES[k].name}>{OVERSEAS_CLUBS.filter((c) => c.league === k).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>)}
  <optgroup label="독립리그">{INDIE_IDS.map((id, i) => <option key={id} value={id}>{INDIE[i]}</option>)}</optgroup></>;
/** 달라진 값만 고른다. 비운 숫자는 바꾸지 않은 것으로 본다 */
function diff<T extends object>(now: T, was: T): Partial<T> { return Object.fromEntries(Object.entries(now).filter(([k, v]) => v !== (was as Record<string, unknown>)[k] && !(typeof v === 'number' && Number.isNaN(v)))) as Partial<T>; }
const Pic = ({ label, onPick, onClear, has, small }: { label: string; onPick: (v: string) => void; onClear: () => void; has: boolean; small?: boolean }) => <div className="row"><FileButton label={label} accept="image/png,image/jpeg,image/webp" onFile={(f) => { (small ? shrinkPhoto(f) : shrinkLogo(f)).then(onPick, (e) => toast(msg(e), 'bad')); }} />{has && <button type="button" className="btn" onClick={onClear}>원래 이미지로</button>}</div>;

/* ---------- 선수 ---------- */
const factsOf = (s: GameState, p: Player) => ({
  name: p.name, age: ageOf(s, p), nationality: p.nationality, no: numberOf(p), pos: p.pos, hand: p.hand, photo: p.photo ?? '', ovr: p.ovr, pot: p.pot, fame: p.fame, value: marketValue(s, p), service: p.service, faLeft: faLeft(p),
  salary: p.contract?.salary ?? NaN, startYear: p.contract?.startYear ?? NaN, endYear: p.contract?.endYear ?? NaN, bonus: p.contract?.bonus ?? NaN, incentive: p.contract?.incentive ?? NaN, squad: p.squad, fee: p.agent?.fee ?? NaN, duty: dutyOf(s, p),
});
function PlayerForm({ c, p, first, onClose }: { c: Ctx; p: Player; first: 'base' | 'deal'; onClose: () => void }) {
  const s = c.s, was = useMemo(() => factsOf(s, p), [s, p]), raw = p.ratings as unknown as Record<string, number>;
  const [tab, setTab] = useState<'base' | 'skill' | 'deal' | 'state'>(first);
  const [x, setX] = useState(was), [r, setR] = useState(() => Object.fromEntries(ratingKeys(p).map(([k]) => [k, Math.round(raw[k])])));
  const [to, setTo] = useState(placeOf(p)), [ag, setAg] = useState(p.agencyId ?? 'none'), [hurt, setHurt] = useState({ name: p.injury?.name ?? '', days: p.injury ? diffDays(s.date, p.injury.until) : 0 });
  const [ask, setAsk] = useState<Ask | null>(null);
  const set = (v: Partial<typeof was>) => setX({ ...x, ...v });
  const live = p.status !== '은퇴';
  const pending = (): [Edit, string][] => {
    const d: PlayerSet = diff(x, was), rate = Object.fromEntries(Object.entries(r).filter(([k, v]) => v !== Math.round(raw[k])));
    if (Object.keys(rate).length) d.ratings = rate;
    const days = p.injury ? diffDays(s.date, p.injury.until) : 0;
    if (hurt.days !== days || (hurt.days && hurt.name !== p.injury?.name)) d.injury = hurt.days > 0 ? { name: hurt.name.trim() || '부상', days: hurt.days } : null;
    const out: [Edit, string][] = [];
    if (to !== placeOf(p) && to) out.push([{ t: 'move', ids: [p.id], to }, `${p.name}: ${placeName(to)} 이동`]);
    if (ag !== (p.agencyId ?? 'none')) out.push([{ t: 'agent', ids: [p.id], to: ag }, `${p.name}: 에이전시 ${ag === 'none' ? '없음' : agencyOf(s, ag)}`]);
    if (Object.keys(d).length) out.push([{ t: 'player', ids: [p.id], set: d }, `${p.name}: ${Object.keys(d).map((k) => NAME[k as keyof PlayerSet]).join(', ')}`]);
    return out;
  };
  const apply = () => { const l = pending(); if (!l.length || c.push(...l)) onClose(); };
  const run = (e: Edit, label: string) => { if (c.push([e, label])) onClose(); };
  const ids = [p.id], cur = p.contract;
  return <Modal label={`${p.name} 수정`} onClose={onClose}>
    <div className="dhead"><Portrait p={{ ...p, photo: x.photo || undefined }} size={56} /><div className="grow"><h2>{p.name}</h2><div className="sub small">{p.school?.name ?? placeName(placeOf(p) || FREE)} · {p.pos} · OVR {p.ovr} · POT {p.pot}</div></div>{c.touched.has(p.id) && <button className="btn sm" onClick={() => { c.reset(p.id); onClose(); }}>이 선수 초기화</button>}</div>
    <Tabs label="선수 수정" value={tab} onChange={setTab} tabs={[['base', '기본'], ['skill', '능력치'], ['deal', '계약·소속'], ['state', '상태']]} />
    <div className="dbody">
      {!live && <p className="warn">은퇴한 선수는 수정할 수 없습니다.</p>}
      {tab === 'base' && <><div className="ed-grid"><Txt label="이름" value={x.name} onChange={(name) => set({ name })} /><Int label="나이" min={15} max={50} value={x.age} onChange={(age) => set({ age })} /><Txt label="국적" max={20} value={x.nationality} onChange={(nationality) => set({ nationality })} /><Int label="등번호" min={0} max={99} value={x.no} onChange={(no) => set({ no })} /><Pick label="포지션" value={x.pos} opts={POS.map((k) => [k, k] as const)} onChange={(pos) => set({ pos })} /><Txt label="투타" max={20} value={x.hand} onChange={(hand) => set({ hand })} /><Int label="인지도" min={0} max={100} value={x.fame} onChange={(fame) => set({ fame })} />{p.status !== '아마추어' && <Int label="시장 가치(만원)" money value={x.value} onChange={(value) => set({ value })} />}</div>
        <Pic small label="프로필 사진 올리기" has={!!x.photo} onPick={(photo) => set({ photo })} onClear={() => set({ photo: '' })} />
        <p className="sub small">투수와 야수를 서로 바꾸면 능력치가 지금 OVR로 새로 정해집니다. 시장 가치는 다음 정기 평가 때 성적에 맞춰 다시 움직입니다.</p></>}
      {tab === 'skill' && <><div className="stack" style={{ gap: 8 }}><Slide label="OVR" value={x.ovr} onChange={(ovr) => set({ ovr })} /><Slide label="POT" value={x.pot} onChange={(pot) => set({ pot })} />{ratingKeys(p).map(([k, l]) => <Slide key={k} label={l} value={r[k]} onChange={(v) => setR({ ...r, [k]: v })} />)}</div>
        <p className="sub small">OVR을 바꾸면 세부 능력치가 같은 만큼 움직입니다. 세부 능력치를 바꾸면 OVR이 다시 계산됩니다. POT는 OVR보다 낮아질 수 없습니다.</p></>}
      {tab === 'deal' && <><div className="ed-grid"><label className="field"><span>소속</span><select value={to} onChange={(e) => setTo(e.target.value)}>{!placeOf(p) && <option value="">{p.school?.name ?? '아마추어'}</option>}<option value={FREE}>무소속 (방출)</option><Places /></select></label>
        {p.status === '프로' && <Pick label="1군·2군" value={x.squad} opts={[['1군', '1군'], ['2군', '2군']] as const} onChange={(squad) => set({ squad })} />}
        {p.nationality === '대한민국' && <label className="field"><span>에이전시</span><select value={ag} onChange={(e) => setAg(e.target.value)}><option value="none">없음</option>{c.live && <option value="me">{s.agency.name}</option>}{s.rivals.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</select></label>}
        {p.agent && <Int label="에이전트 수수료율(%)" step={0.5} min={FEE_MIN} max={FEE_MAX} value={x.fee} onChange={(fee) => set({ fee })} />}</div>
        {cur && <div className="ed-grid"><Int label="연봉(만원)" money step={500} value={x.salary} onChange={(salary) => set({ salary })} /><Int label="계약금(만원)" money step={500} value={x.bonus} onChange={(bonus) => set({ bonus })} /><Int label="연간 인센티브(만원)" money step={500} value={x.incentive} onChange={(incentive) => set({ incentive })} /><Int label="계약 시작 연도" value={x.startYear} onChange={(startYear) => set({ startYear })} /><Int label="계약 종료 연도" min={s.year} max={s.year + 10} value={x.endYear} onChange={(endYear) => set({ endYear })} /></div>}
        <p className="sub small">소속을 옮기면 국내 구단끼리는 지금 계약이 이어지고, 다른 곳으로 가면 올해까지의 새 계약이 만들어집니다. 1군과 2군은 구단이 다음 엔트리 조정에서 다시 정할 수 있습니다. 계약금을 바꿔도 우리 수수료는 새로 들어오지 않습니다.</p></>}
      {tab === 'state' && <><div className="ed-grid"><Int label="1군 시즌" min={0} max={25} value={x.service} onChange={(service) => set({ service, faLeft: was.faLeft })} /><Int label={`FA까지 남은 시즌 (최대 ${faNeed(p)})`} min={0} max={faNeed(p)} value={x.faLeft} onChange={(v) => set({ faLeft: v })} /><Pick label="군 복무" value={x.duty} opts={(['없음', '복무 중', '군필'] as Duty[]).map((k) => [k, k] as const)} onChange={(duty) => set({ duty })} />
        <Txt label="부상 이름" max={20} value={hurt.name} onChange={(name) => setHurt({ ...hurt, name })} /><Int label="남은 결장 일수 (0이면 부상 없음)" min={0} max={500} value={hurt.days} onChange={(v) => setHurt({ ...hurt, days: v || 0 })} /></div>
        <p className="sub small">복무 중으로 바꾸면 18개월 동안 경기에 나서지 않고 연봉과 수수료도 나오지 않습니다.</p>
        <div className="row">{p.status === '프로' && p.nationality === '대한민국' && <button className="btn" onClick={() => run({ t: 'fa', ids }, `${p.name}: FA 전환`)}>FA로 전환</button>}{p.status !== '아마추어' && live && <button className="btn" onClick={() => run({ t: 'retire', ids }, `${p.name}: 은퇴`)}>은퇴 처리</button>}
          <button className="btn danger" onClick={() => setAsk({ title: `${p.name}, 로스터에서 뺄까요?`, body: '에디터를 저장하기 전에는 실행 취소로 되돌릴 수 있습니다.', yes: '제거', danger: true, run: () => run({ t: 'del', ids }, `${p.name}: 제거`) })}>선수 제거</button></div></>}
    </div>
    <div className="dfoot"><button className="btn" onClick={onClose}>취소</button><button className="btn pri" disabled={!live} onClick={apply}>적용</button></div><Confirm ask={ask} onClose={() => setAsk(null)} />
  </Modal>;
}
const NAME: Record<keyof PlayerSet, string> = { name: '이름', age: '나이', nationality: '국적', no: '등번호', pos: '포지션', hand: '투타', photo: '사진', ovr: 'OVR', pot: 'POT', ratings: '능력치', fame: '인지도', value: '시장 가치', service: '1군 시즌', faLeft: 'FA 자격', salary: '연봉', startYear: '계약 시작', endYear: '계약 종료', bonus: '계약금', incentive: '인센티브', squad: '엔트리', fee: '수수료율', injury: '부상', duty: '군 복무' };

function NewPlayer({ c, onClose }: { c: Ctx; onClose: () => void }) {
  const [x, setX] = useState({ name: '', age: 24, pos: 'SP' as Position, to: 'SD', ovr: 60, pot: 70 }), set = (v: Partial<typeof x>) => setX({ ...x, ...v });
  return <Modal label="새 선수" narrow onClose={onClose}><div className="dhead"><h2 className="grow">새 선수</h2></div><div className="dbody">
    <div className="field"><label htmlFor="ed-new">이름</label><div className="withbtn"><input id="ed-new" maxLength={30} value={x.name} onChange={(e) => set({ name: e.target.value })} /><button type="button" className="btn" onClick={() => set({ name: koreanName({ rng: Math.floor(Math.random() * 2 ** 31) }, new Set()) })}>랜덤 이름</button></div></div>
    <div className="ed-grid"><Int label="나이" min={15} max={50} value={x.age} onChange={(age) => set({ age })} /><Pick label="포지션" value={x.pos} opts={POS.map((k) => [k, k] as const)} onChange={(pos) => set({ pos })} /></div>
    <label className="field"><span>소속</span><select value={x.to} onChange={(e) => set({ to: e.target.value })}><option value={FREE}>무소속</option><Places /></select></label>
    <div className="stack" style={{ gap: 8 }}><Slide label="OVR" min={28} max={92} value={x.ovr} onChange={(ovr) => set({ ovr })} /><Slide label="POT" value={x.pot} onChange={(pot) => set({ pot })} /></div></div>
    <div className="dfoot"><button className="btn" onClick={onClose}>취소</button><button className="btn pri" disabled={!x.name.trim()} onClick={() => { if (c.push([{ t: 'new', id: uid('px'), ...x }, `새 선수 ${x.name.trim()}`])) onClose(); }}>추가</button></div></Modal>;
}

function Bulk({ c, ids, done }: { c: Ctx; ids: string[]; done: () => void }) {
  const [open, setOpen] = useState(false), [x, setX] = useState<Required<Shift>>({ ovr: 0, pot: 0, fame: 0, salaryPct: 0, endYear: NaN }), [to, setTo] = useState(''), [ag, setAg] = useState('');
  const n = `선수 ${ids.length}명`;
  const apply = () => {
    const l: [Edit, string][] = [], by = Object.fromEntries(Object.entries(x).filter(([, v]) => v && !Number.isNaN(v))) as Shift;
    if (to) l.push([{ t: 'move', ids, to }, `${n}: ${placeName(to)} 이동`]);
    if (ag) l.push([{ t: 'agent', ids, to: ag }, `${n}: 에이전시 ${ag === 'none' ? '없음' : agencyOf(c.s, ag)}`]);
    if (Object.keys(by).length) l.push([{ t: 'shift', ids, by }, `${n}: ${Object.keys(by).map((k) => (k === 'salaryPct' ? '연봉' : NAME[k as keyof PlayerSet])).join(', ')} 일괄 수정`]);
    if (l.length && c.push(...l)) { setOpen(false); done(); }
  };
  return <><div className="ed-bulk"><b className="grow">{ids.length}명 선택</b><button className="btn sm" onClick={done}>선택 해제</button>{ids.some((id) => c.touched.has(id)) && <button className="btn sm" onClick={() => { c.reset(ids.join(' ')); done(); }}>선택 초기화</button>}<button className="btn sm pri" onClick={() => setOpen(true)}>일괄 수정</button></div>
    {open && <Modal label="일괄 수정" narrow onClose={() => setOpen(false)}><div className="dhead"><h2 className="grow">{n} 일괄 수정</h2></div><div className="dbody"><p className="sub small">지금 값에 더할 숫자를 적습니다. 0이나 빈칸은 바꾸지 않습니다.</p>
      <div className="ed-grid"><Int label="OVR" value={x.ovr} onChange={(ovr) => setX({ ...x, ovr })} /><Int label="POT" value={x.pot} onChange={(pot) => setX({ ...x, pot })} /><Int label="인지도" value={x.fame} onChange={(fame) => setX({ ...x, fame })} /><Int label="연봉(%)" value={x.salaryPct} onChange={(salaryPct) => setX({ ...x, salaryPct })} /><Int label="계약 종료 연도" min={c.s.year} max={c.s.year + 10} value={x.endYear} onChange={(endYear) => setX({ ...x, endYear })} /></div>
      <label className="field"><span>소속 이동</span><select value={to} onChange={(e) => setTo(e.target.value)}><Places none="바꾸지 않음" extra={<option value={FREE}>무소속 (방출)</option>} /></select></label>
      <label className="field"><span>에이전시</span><select value={ag} onChange={(e) => setAg(e.target.value)}><option value="">바꾸지 않음</option><option value="none">없음</option>{c.live && <option value="me">{c.s.agency.name}</option>}{c.s.rivals.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</select></label></div>
      <div className="dfoot" style={{ flexWrap: 'wrap' }}><button className="btn danger" onClick={() => { if (c.push([{ t: 'del', ids }, `${n} 제거`])) { setOpen(false); done(); } }}>모두 제거</button><button className="btn" onClick={() => setOpen(false)}>취소</button><button className="btn pri" onClick={apply}>적용</button></div></Modal>}</>;
}

type SortKey = 'ovr' | 'pot' | 'age' | 'fame' | 'value' | 'salary' | 'end' | 'name';
const SORTS: [SortKey, string][] = [['ovr', 'OVR'], ['pot', 'POT'], ['age', '나이'], ['fame', '인지도'], ['value', '시장 가치'], ['salary', '연봉'], ['end', '계약 종료'], ['name', '이름']];
interface Filter { q: string; at: string; pos: string; sort: SortKey; desc: boolean }
function Players({ c, deal, f, setF }: { c: Ctx; deal: boolean; f: Filter; setF: (f: Filter) => void }) {
  const s = c.s, [n, setN] = useState(40), [sel, setSel] = useState<Set<string>>(new Set()), [adding, setAdding] = useState(false);
  const list = useMemo(() => {
    const q = f.q.trim(), key = (p: Player): number => (f.sort === 'age' ? ageOf(s, p) : f.sort === 'value' ? marketValue(s, p) : f.sort === 'salary' ? p.contract?.salary ?? -1 : f.sort === 'end' ? p.contract?.endYear ?? 0 : f.sort === 'name' ? 0 : p[f.sort]);
    const at = (p: Player) => (!f.at || (f.at === 'amateur' ? p.status === '아마추어' : f.at === 'custom' ? !!p.custom : f.at === 'touched' ? c.touched.has(p.id) : f.at === 'retired' ? p.status === '은퇴' : f.at === 'me' ? p.agencyId === 'me' : f.at === 'home' ? p.status === '프로' : f.at === 'AMB' || f.at === 'JPL' ? OVERSEAS[p.overseas ?? '']?.league === f.at : placeOf(p) === f.at)) && (f.at === 'retired' || p.status !== '은퇴');
    const rows = Object.values(s.players).filter((p) => at(p) && (!f.pos || p.pos === f.pos) && (!q || p.name.includes(q))).map((p) => ({ p, v: key(p) }));
    return rows.sort((a, b) => (f.sort === 'name' ? a.p.name.localeCompare(b.p.name) : b.v - a.v) * (f.desc ? 1 : -1)).map((r) => r.p);
  }, [s, f, c.touched]);
  const shown = list.slice(0, n), flip = (id: string) => { const next = new Set(sel); if (!next.delete(id)) next.add(id); setSel(next); };
  const ids = [...sel].filter((id) => s.players[id]);
  return <><div className="ed-filter"><input aria-label="선수 이름 검색" placeholder="이름 검색" value={f.q} onChange={(e) => { setF({ ...f, q: e.target.value }); setN(40); }} />
    <select aria-label="소속" value={f.at} onChange={(e) => { setF({ ...f, at: e.target.value }); setN(40); }}><Places none="모든 소속" extra={<><option value="touched">이번에 수정한 선수</option><option value="custom">직접 넣은 선수</option>{c.live && <option value="me">우리 소속 선수</option>}<option value="home">{HOME.KPB} 전체</option>{MAJORS.map((k) => <option key={k} value={k}>{LEAGUES[k].name} 전체</option>)}<option value="amateur">고교·대학 선수</option><option value={FREE}>무소속</option><option value="retired">은퇴 선수</option></>} /></select>
    <select aria-label="포지션" value={f.pos} onChange={(e) => setF({ ...f, pos: e.target.value })}><option value="">모든 포지션</option>{POS.map((k) => <option key={k}>{k}</option>)}</select>
    <select aria-label="정렬" value={f.sort} onChange={(e) => setF({ ...f, sort: e.target.value as SortKey })}>{SORTS.map(([k, t]) => <option key={k} value={k}>{t} 순서</option>)}</select><button className="btn" onClick={() => setF({ ...f, desc: !f.desc })}>{f.desc ? '높은 순 ↓' : '낮은 순 ↑'}</button><button className="btn pri" onClick={() => setAdding(true)}>새 선수</button></div>
    {!!ids.length && <Bulk c={c} ids={ids} done={() => setSel(new Set())} />}
    <Panel title={deal ? '계약과 소속' : '선수'} extra={<span className="sub small">{list.length.toLocaleString()}명</span>} flush><div className="scroll"><table className="ed-table"><thead><tr><th><input type="checkbox" aria-label="보이는 선수 모두 선택" checked={!!shown.length && shown.every((p) => sel.has(p.id))} onChange={(e) => setSel(e.target.checked ? new Set([...sel, ...shown.map((p) => p.id)]) : new Set())} /></th><th>선수</th><th>소속</th>{deal ? <><th className="r">연봉</th><th className="r">계약</th><th className="hm">FA 자격</th><th className="hm">에이전시</th></> : <><th className="r hm">나이</th><th className="r">OVR</th><th className="r">POT</th><th className="r hm">인지도</th><th className="r hm">시장 가치</th></>}</tr></thead>
      <tbody>{shown.map((p) => <tr key={p.id} className={c.touched.has(p.id) ? 'me' : ''}><td><input type="checkbox" aria-label={`${p.name} 선택`} checked={sel.has(p.id)} onChange={() => flip(p.id)} /></td><td><button className="link" onClick={() => c.open(deal ? 'deal' : 'player', p.id)}>{p.name}</button> <span className="sub small">{p.pos}</span></td><td>{p.school ? <span className="small">{p.school.name}</span> : placeOf(p) && !INDIE_IDS.includes(placeOf(p)) && placeOf(p) !== FREE ? <><Team id={placeOf(p)} />{deal && p.status === '프로' && <span className="sub small"> {p.squad}</span>}</> : <span className="small">{p.status === '은퇴' ? '은퇴' : p.faMarket ? 'FA' : placeName(placeOf(p) || FREE)}</span>}</td>
        {deal ? <><td className="r num nw">{p.contract ? won(p.contract.salary) : '-'}</td><td className="r num">{p.contract ? `~${p.contract.endYear}` : '-'}</td><td className="hm small">{p.nationality !== '대한민국' ? '-' : faLeft(p) ? `${faLeft(p)}시즌 남음` : '취득'}</td><td className="hm small">{agencyOf(s, p.agencyId)}</td></> : <><td className="r hm num">{ageOf(s, p)}</td><td className="r num">{p.ovr}</td><td className="r num">{p.pot}</td><td className="r hm num">{p.fame}</td><td className="r hm num nw">{won(marketValue(s, p))}</td></>}</tr>)}</tbody></table></div>
      {!list.length && <p className="empty">조건에 맞는 선수가 없습니다.</p>}{list.length > n && <div className="ed-more"><button className="btn" onClick={() => setN(n + 60)}>더 보기</button></div>}</Panel>
    {adding && <NewPlayer c={c} onClose={() => setAdding(false)} />}</>;
}

/* ---------- 구단 ---------- */
const clubsIn = (k: string): [string, string][] => (k === 'KPB' ? TEAMS.map((t): [string, string] => [t.id, t.name]) : k === 'FUT' ? FUT_CLUBS.map((t): [string, string] => [t.id, t.name]) : k === 'IND' ? INDIE_IDS.map((id, i): [string, string] => [id, INDIE[i]]) : k === 'APDL' ? FARM_CLUBS.filter((c) => c.level !== 'JDL').map((c): [string, string] => [c.id, c.name]) : FARM[k as FarmId] ? FARM_CLUBS.filter((c) => c.level === k).map((c): [string, string] => [c.id, c.name]) : OVERSEAS_CLUBS.filter((c) => c.league === k).map((c): [string, string] => [c.id, c.name]));
const Mark = ({ id, size }: { id: string; size: number }) => (TEAM[id] || clubLogo(id) || hasCrest(id) ? <Logo id={id} size={size} /> : <i className="ed-dot" style={{ background: (FUT_CLUB[id] ?? abroadClub(id))?.color ?? '#5b6b82', width: size * 0.7, height: size * 0.7 }} />);
function ClubForm({ c, id, onClose, roster }: { c: Ctx; id: string; onClose: () => void; roster: () => void }) {
  const s = c.s, h = TEAM[id], o = FUT_CLUB[id] ?? abroadClub(id), t = s.teams[id], i = INDIE_IDS.indexOf(id);
  const was = useMemo(() => ({ name: h?.name ?? o?.name ?? INDIE[i], short: h?.short ?? o?.short ?? '', city: h?.city ?? '', stadium: h?.stadium ?? '', color: h?.color ?? o?.color ?? '', logo: s.clubLogos?.[id] ?? '', cap: t?.cap ?? NaN, fame: t?.fame ?? 50, grow: t?.grow ?? 50 }), [s, id, h, o, t, i]);
  const [x, setX] = useState(was), set = (v: Partial<typeof was>) => setX({ ...x, ...v }), men = Object.values(s.players).filter((p) => placeOf(p) === id && p.status !== '은퇴');
  const apply = () => { const d = diff(x, was) as ClubSet; if (!Object.keys(d).length || c.push([{ t: 'club', id, set: d }, `${was.name}: 구단 정보`])) onClose(); };
  return <Modal label={`${was.name} 수정`} onClose={onClose}><div className="dhead">{x.logo ? <img className="logo" src={x.logo} width={48} height={48} alt="" /> : <Mark id={id} size={48} />}<div className="grow"><h2>{was.name}</h2><div className="sub small">구단 코드 {id}</div></div>{c.touched.has(id) && <button className="btn sm" onClick={() => { c.reset(id); onClose(); }}>이 구단 초기화</button>}</div>
    <div className="dbody"><div className="ed-grid"><Txt label="구단명" max={20} value={x.name} onChange={(name) => set({ name })} />{i < 0 && <Txt label="짧은 이름" max={10} value={x.short} onChange={(short) => set({ short })} />}{h && <><Txt label="연고지" max={10} value={x.city} onChange={(city) => set({ city })} /><Txt label="홈구장" max={20} value={x.stadium} onChange={(stadium) => set({ stadium })} /></>}{i < 0 && <label className="field"><span>상징 색상</span><input type="color" value={x.color} onChange={(e) => set({ color: e.target.value })} /></label>}</div>
      <Pic label="로고 올리기" has={!!x.logo} onPick={(logo) => set({ logo })} onClear={() => set({ logo: '' })} />
      {t && <><Int label="구단 예산: 총연봉 한도(만원)" money step={1000} value={x.cap} onChange={(cap) => set({ cap })} /><div className="stack" style={{ gap: 8 }}><Slide label="명성" min={0} max={100} value={x.fame} onChange={(fame) => set({ fame })} /><Slide label="육성" min={0} max={100} value={x.grow} onChange={(grow) => set({ grow })} /></div><p className="sub small">50이 보통입니다. 명성이 높으면 FA와 무소속 선수가 이 구단을 더 좋아하고, 육성 능력이 높으면 30세까지의 선수가 빨리 자랍니다.</p></>}
      {FUT_CLUB[id] ? <p className="sub small">1군과 선수단이 없는 {HOME.FUT} 전용 구단입니다.</p> : FARM_CLUB[id] ? <p className="sub small">{farmTitle(FARM_CLUB[id].level)} 소속, {FARM_CLUB[id].parent ? `${teamName(FARM_CLUB[id].parent)} 산하` : '모구단이 없는 독립 참가 구단'}입니다.</p> : <div className="row"><span className="grow">선수단 {men.length}명{h && `, 1군 ${men.filter((p) => p.squad === '1군').length}명, 산하 2군(${HOME.FUT}) ${men.filter((p) => p.squad === '2군').length}명`}</span><button className="btn" onClick={roster}>선수단 관리</button></div>}</div>
    <div className="dfoot"><button className="btn" onClick={onClose}>취소</button><button className="btn pri" onClick={apply}>적용</button></div></Modal>;
}
function Clubs({ c }: { c: Ctx }) {
  const [k, setK] = useState('KPB'), men = useMemo(() => { const m: Record<string, number> = {}; for (const p of Object.values(c.s.players)) if (p.status !== '은퇴') { const id = placeOf(p); m[id] = (m[id] ?? 0) + 1; } return m; }, [c.s]);
  return <><div className="row" role="group" aria-label="리그">{[['KPB', HOME.KPB], ['FUT', HOME.FUT], ...MAJORS.map((x) => [x, LEAGUES[x].name]), ...FARMS.map((x) => [x, farmTitle(x)]), ['IND', '독립리그']].map(([x, t]) => <button key={x} className={`btn ${k === x ? 'pri' : ''}`} aria-pressed={k === x} onClick={() => setK(x)}>{t}</button>)}</div>
    <div className="ed-cards">{clubsIn(k).map(([id, name]) => <button key={id} className="ed-card" data-on={c.touched.has(id)} onClick={() => c.open('club', id)}><Mark id={id} size={40} /><span><b>{name}</b><small>{FUT_CLUB[id] ? `${HOME.FUT} 전용` : FARM_CLUB[id] ? FARM_CLUB[id].parent ? `${teamName(FARM_CLUB[id].parent)} 산하` : '독립 참가' : `${TEAM[id]?.stadium ?? id} · 선수 ${men[id] ?? 0}명`}</small></span></button>)}</div></>;
}

/* ---------- 리그 ---------- */
function League({ c, id, name }: { c: Ctx; id: string; name: string }) {
  const logo = c.s.clubLogos?.[id] ?? '', [now, setNow] = useState(name), [r, setR] = useState<LeagueRules>({ ...RULES }), [pct, setPct] = useState(0);
  const clubs = id === 'FUT' ? null : clubsIn(id), push = (e: Edit, t: string) => c.push([e, `${name}: ${t}`]);
  const caps = Object.values(c.s.teams).map((t) => t.cap), d = diff(r, { ...RULES });
  return <Panel title={name} extra={c.touched.has(id) ? <button className="btn sm" onClick={() => c.reset(id)}>초기화</button> : undefined}><div className="stack">
    <div className="row"><div className="grow" style={{ minWidth: 180 }}><Txt label="리그명" max={20} value={now} onChange={setNow} /></div><button className="btn" style={{ alignSelf: 'end' }} disabled={now === name} onClick={() => push({ t: 'league', id, set: { name: now } }, '리그명')}>이름 적용</button></div>
    <div className="row">{logo && <img className="logo" src={logo} width={44} height={44} alt={`${name} 로고`} />}<Pic label="리그 로고 올리기" has={!!logo} onPick={(v) => push({ t: 'league', id, set: { logo: v } }, '로고')} onClear={() => push({ t: 'league', id, set: { logo: '' } }, '원래 로고')} /></div>
    {clubs && <div><h3>참가 구단 {clubs.length}곳</h3><p className="sub small">{clubs.map(([, n]) => n).join(', ')}</p></div>}
    {id === 'KPB' && <><h3>운영 규정</h3><div className="ed-grid"><Pick label="팀당 경기 수" value={r.games} opts={GAME_COUNTS.map((n) => [n, `${n}경기`] as const)} onChange={(games) => setR({ ...r, games })} /><Int label="구단별 외국인 선수" min={0} max={6} value={r.foreign} onChange={(foreign) => setR({ ...r, foreign })} /><Int label="드래프트 라운드" min={5} max={11} value={r.rounds} onChange={(rounds) => setR({ ...r, rounds })} /><Int label="FA 자격: 고졸 1군 시즌" min={1} max={12} value={r.faHigh} onChange={(faHigh) => setR({ ...r, faHigh })} /><Int label="FA 자격: 대졸 1군 시즌" min={1} max={12} value={r.faCollege} onChange={(faCollege) => setR({ ...r, faCollege })} /><Int label="FA 재자격 시즌" min={1} max={8} value={r.faAgain} onChange={(faAgain) => setR({ ...r, faAgain })} /></div>
      <div className="row"><button className="btn pri" disabled={!Object.keys(d).length} onClick={() => push({ t: 'rules', set: d }, '운영 규정')}>규정 적용</button><span className="sub small">경기 수는 개막 전이면 올해부터, 개막 뒤에는 내년부터 바뀝니다. 외국인 선수 수는 다음 새해 영입부터 적용됩니다.</span></div>
      <h3>샐러리캡</h3><p className="sub small">구단 평균 {won(Math.round(caps.reduce((a, b) => a + b, 0) / caps.length))}. 구단별 한도는 구단 탭에서 바꿉니다.</p><div className="row"><div style={{ width: 150 }}><Int label="모든 구단 한도 변화(%)" value={pct} onChange={setPct} /></div><button className="btn" style={{ alignSelf: 'end' }} disabled={!pct} onClick={() => { if (push({ t: 'cap', pct }, `샐러리캡 ${pct}%`)) setPct(0); }}>적용</button></div></>}
  </div></Panel>;
}

/* ---------- 에이전시 ---------- */
function AgencyForm({ c, id, onClose }: { c: Ctx; id: string; onClose: () => void }) {
  const s = c.s, me = id === 'me', r = s.rivals.find((x) => x.id === id), w = s.world.agencies.find((x) => x.id === id), fresh = !me && !r && !w;
  const was = useMemo(() => ({ name: me ? s.agency.name : r?.name ?? w?.name ?? '', logo: me ? s.agency.logo ?? 'm1' : r?.logo ?? '', cash: me ? s.agency.cash : r?.cash ?? 10000, reputation: me ? s.agency.reputation : r?.reputation ?? w?.reputation ?? 25, agent: s.agent.name, office: s.agency.office, grade: s.legacy.grade, region: r?.region ?? '서울', negotiation: r?.negotiation ?? 45, scouting: r?.scouting ?? 45, specialty: r?.specialty ?? '종합' as const, style: r?.style ?? '안정적' as const }), [s, me, r, w]);
  const [x, setX] = useState(was), set = (v: Partial<typeof was>) => setX({ ...x, ...v }), [pick, setPick] = useState(false);
  const apply = () => {
    const d = diff(x, was);
    if (fresh) { const { agent: _a, office: _o, grade: _g, logo, ...v } = x; if (c.push([{ t: 'rivalNew', id: uid('rx'), set: { ...v, ...(logo ? { logo } : {}) } }, `새 에이전시 ${x.name}`])) onClose(); return; }
    if (!Object.keys(d).length || c.push([me ? { t: 'agency', set: d as AgencySet } : { t: 'rival', id, set: d as RivalSet }, `${was.name}: 에이전시 정보`])) onClose();
  };
  const men = Object.values(s.players).filter((p) => p.agencyId === id).length;
  return <Modal label="에이전시 수정" onClose={onClose}><div className="dhead">{me ? <AgencyLogo a={{ ...s.agency, logo: x.logo }} size={48} /> : !w && <RivalLogo r={{ id, name: x.name || '새', logo: x.logo || undefined }} size={48} />}<div className="grow"><h2>{was.name || '새 경쟁 에이전시'}</h2>{!fresh && !w && <div className="sub small">소속 선수 {men}명</div>}</div>{c.touched.has(id) && <button className="btn sm" onClick={() => { c.reset(id); onClose(); }}>초기화</button>}</div>
    <div className="dbody"><div className="ed-grid"><Txt label="에이전시명" max={20} value={x.name} onChange={(name) => set({ name })} /><Int label="명성 (0~100)" min={0} max={100} step={0.1} value={x.reputation} onChange={(reputation) => set({ reputation })} />
      {!w && <Int label="보유 자금(만원)" money step={500} value={x.cash} onChange={(cash) => set({ cash })} />}
      {me && <><Txt label="에이전트 이름" max={12} value={x.agent} onChange={(agent) => set({ agent })} /><Pick label="사무실과 전담팀" value={x.office} opts={OFFICES.map((o, i) => [i, `${o.name} (전담팀 ${o.crew}명, 정원 ${o.clients}명)`] as const)} onChange={(office) => set({ office })} /><Pick label="성장 단계" value={x.grade} opts={GRADES.map((g, i) => [i, g.name] as const)} onChange={(grade) => set({ grade })} /></>}
      {!me && !w && <><Pick label="본사" value={x.region} opts={REGIONS.map((y) => [y.id, y.id] as const)} onChange={(region) => set({ region })} /><Int label="협상력 (0~100)" value={x.negotiation} onChange={(negotiation) => set({ negotiation })} /><Int label="발굴 능력 (0~100)" value={x.scouting} onChange={(scouting) => set({ scouting })} /><Pick label="전문 분야" value={x.specialty} opts={(['종합', '투수', '야수', '유망주', '베테랑', '스타'] as const).map((k) => [k, k] as const)} onChange={(specialty) => set({ specialty: specialty as typeof x.specialty })} /><Pick label="성향" value={x.style} opts={(['공격적', '안정적', '관계 중시', '실리형'] as const).map((k) => [k, k] as const)} onChange={(style) => set({ style: style as typeof x.style })} /></>}</div>
      {!w && <><div className="row"><Pic label="로고 올리기" has={x.logo.startsWith('data:')} onPick={(logo) => set({ logo })} onClear={() => set({ logo: was.logo.startsWith('data:') ? '' : was.logo })} /><button className="btn" onClick={() => setPick(!pick)}>{pick ? '로고 목록 닫기' : '기본 로고에서 고르기'}</button></div>
        {pick && <div className="choices logos">{LOGOS.map((l) => <button key={l} type="button" className="choice pic" aria-label={`로고 ${l}`} onClick={() => set({ logo: l })}><AgencyLogo a={{ name: x.name, logo: l }} size={44} /></button>)}</div>}</>}
      {me && <p className="sub small">자금을 바꾸면 장부에 &apos;에디터 조정&apos;으로 남습니다. 성장 단계는 종합 점수가 기준을 넘으면 다시 오르고, 새해 평가에서 내려갈 수 있습니다. 선수별 수수료율과 소속은 계약·이적 탭에서 바꿉니다.</p>}
      {w && <p className="sub small">해외 에이전시는 이름과 명성을 바꿀 수 있습니다.</p>}</div>
    <div className="dfoot"><button className="btn" onClick={onClose}>취소</button><button className="btn pri" disabled={!x.name.trim()} onClick={apply}>{fresh ? '만들기' : '적용'}</button></div></Modal>;
}
function Agencies({ c }: { c: Ctx }) {
  const s = c.s, [q, setQ] = useState(''), hit = (n: string) => n.includes(q.trim());
  const card = (id: string, name: string, sub: string, logo: ReactNode) => <button key={id} className="ed-card" data-on={c.touched.has(id)} onClick={() => c.open('agency', id)}>{logo}<span><b>{name}</b><small>{sub}</small></span></button>;
  return <><div className="ed-filter"><input aria-label="에이전시 검색" placeholder="에이전시 검색" value={q} onChange={(e) => setQ(e.target.value)} /><button className="btn pri" onClick={() => c.open('agency', 'new')}>새 경쟁 에이전시</button></div>
    {c.live ? hit(s.agency.name) && <><h3>내 에이전시</h3><div className="ed-cards">{card('me', s.agency.name, `명성 ${s.agency.reputation.toFixed(1)} · ${won(s.agency.cash)} · 선수 ${clients(s).length}명`, <AgencyLogo a={s.agency} size={40} />)}</div></> : <p className="sub small">내 에이전시는 새 게임을 시작할 때 만들어지므로 여기에는 없습니다.</p>}
    <h3>국내 경쟁 에이전시</h3><div className="ed-cards">{s.rivals.filter((r) => hit(r.name)).map((r) => card(r.id, r.name, `명성 ${r.reputation.toFixed(1)} · ${r.region} · ${r.specialty}`, <RivalLogo r={r} size={40} />))}</div>
    <h3>해외 에이전시</h3><div className="ed-cards">{s.world.agencies.filter((r) => hit(r.name)).map((r) => card(r.id, r.name, `명성 ${r.reputation.toFixed(1)} · ${LEAGUES[r.league].country}`, null))}</div></>;
}

/* ---------- 로스터 관리 ---------- */
function Roster({ c, start, saved, reload, restore, open }: { c: Ctx; /** 저장하거나 되돌릴 때마다 바뀌는 원본 */ saved: GameState; start: { list: db.SaveMeta[]; name: string } | null; reload: () => void; restore: (g: GameState) => void; open: (m: db.SaveMeta | null) => void }) {
  const s = c.s, [got, setGot] = useState<{ file: string; patch: RosterPatch } | null>(null), [ask, setAsk] = useState<Ask | null>(null), [backs, setBacks] = useState<db.SaveMeta[]>([]), [saves, setSaves] = useState<db.SaveMeta[]>([]);
  useEffect(() => { db.listOf('backup').then((l) => setBacks(l.filter((m) => (start ? m.slot === 0 : m.slot === s.slot))), () => undefined); if (start) db.list().then(setSaves, () => undefined); }, [start?.list, s.slot, saved]); // eslint-disable-line
  const custom = Object.values(s.players).filter((p) => p.custom);
  const zip = async (f: File) => { try { setGot({ file: f.name, patch: await readPatch(f) }); } catch (e) { toast(msg(e), 'bad'); } };
  const put = (fresh: boolean) => {
    if (!got) return;
    const e: Edit = { t: 'patch', patch: got.patch, file: got.file, create: !!start, ...(fresh && !start ? { fresh: true } : {}) }, label = `ZIP ${got.file} ${fresh ? '새로 적용' : '누적 적용'}`;
    if (fresh && start ? c.push([{ t: 'restore', state: baseData() }, '기본 로스터로 되돌리기'], [e, label]) : c.push([e, label])) { setGot(null); toast('적용했습니다. 오른쪽 위의 저장을 눌러야 실제로 반영됩니다.', 'ok'); }
  };
  const importDb = async (f: File) => { try { const g = db.fromJson(await f.text(), 0); if (c.push([{ t: 'restore', state: g }, `JSON ${f.name} 불러오기`])) toast('불러왔습니다. 저장하면 커스텀 로스터로 남습니다.', 'ok'); } catch (e) { toast(msg(e), 'bad'); } };
  return <div className="two"><div className="stack">
    <Panel title="ZIP 로스터"><div className="stack" style={{ gap: 10 }}><p className="sub">선수, 구단, 리그, 에이전시의 이름과 이미지를 ZIP 하나로 바꿉니다. 선수 한 명만 넣어도 됩니다.</p><div className="row"><FileButton pri label="ZIP 가져오기" accept=".zip,application/zip" onFile={(f) => void zip(f)} /><button className="btn" onClick={() => saveForm(s, true)}>ZIP 내보내기</button></div></div></Panel>
    <Panel title="직접 넣은 선수" extra={<span className="sub small">{custom.length}명</span>} flush>{custom.length ? <ul className="items">{custom.map((p) => <li key={p.id} className="row"><div className="grow"><button className="link" onClick={() => c.open('player', p.id)}>{p.name}</button> <span className="sub small">{placeName(placeOf(p) || FREE)} {p.pos} OVR {p.ovr}</span></div><button className="btn sm danger" onClick={() => c.push([{ t: 'del', ids: [p.id] }, `${p.name}: 제거`])}>제거</button></li>)}</ul> : <p className="empty">ZIP이나 새 선수 버튼으로 넣은 선수가 여기에 나옵니다.</p>}</Panel>
    {start && <Panel title="저장된 게임에 ZIP 적용"><TitleRoster saves={saves} /></Panel>}
  </div><div className="stack">
    {start && <Panel title="커스텀 로스터" flush><ul className="items"><li className="row"><div className="grow"><b>{DEFAULT}</b><div className="sub small">게임에 들어 있는 원래 데이터</div></div>{start.name === DEFAULT ? <span className="tag gold">편집 중</span> : <button className="btn sm" onClick={() => open(null)}>열기</button>}</li>
      {start.list.map((m) => <li key={m.key} className="row"><div className="grow"><b>{m.agency}</b><div className="sub small">{new Date(m.savedAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} 저장</div></div>{start.name === m.agency ? <span className="tag gold">편집 중</span> : <button className="btn sm" onClick={() => open(m)}>열기</button>}<button className="btn sm danger" onClick={() => setAsk({ title: `${m.agency} 로스터를 삭제할까요?`, body: '이 로스터로 이미 시작한 게임에는 영향이 없습니다.', yes: '삭제', danger: true, run: () => { db.remove(m.key).then(() => { reload(); if (start.name === m.agency) open(null); }, (e) => toast(msg(e), 'bad')); } })}>삭제</button></li>)}</ul></Panel>}
    <Panel title="전체 데이터베이스"><div className="stack" style={{ gap: 10 }}><p className="sub small">{start ? '사진과 능력치까지 모두 든 파일입니다. 다른 기기로 옮길 때 씁니다.' : '지금 편집 중인 커리어를 통째로 내보냅니다.'}</p><div className="row"><button className="btn" onClick={() => download(`${(start?.name ?? s.agency.name).replace(/[\\/:*?"<>|\s]+/g, '_')}_데이터베이스.json`, db.toJson(s), 'application/json')}>JSON 내보내기</button>{start && <FileButton label="JSON 가져오기" accept=".json,application/json" onFile={(f) => void importDb(f)} />}{start && <button className="btn" onClick={() => c.push([{ t: 'restore', state: baseData() }, '기본 로스터 복원'])}>기본 로스터 복원</button>}</div></div></Panel>
    <Panel title="자동 백업" flush>{backs.length ? <ul className="items">{backs.map((m) => <li key={m.key} className="row"><div className="grow">{m.agency}, {fmtDate(m.date)}<div className="sub small">{m.note}. {new Date(m.savedAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</div></div><button className="btn sm" onClick={() => setAsk({ title: '이 백업으로 되돌릴까요?', body: start ? '편집 화면에만 불러옵니다. 저장해야 로스터가 바뀝니다.' : '현재 커리어가 백업한 때로 돌아갑니다. 지금 상태도 자동 백업에 남습니다.', yes: '되돌리기', run: () => { db.load(m.key).then(restore, (e) => toast(msg(e), 'bad')); } })}>되돌리기</button></li>)}</ul> : <p className="empty">에디터를 저장하면 고치기 전의 데이터가 여기에 남습니다.</p>}</Panel>
    {!!s.edits?.length && <Panel title="저장한 수정 내역" flush><ul className="items">{s.edits.map((x) => <li key={x.at}><b className="small">{new Date(x.at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</b> <span className="sub small">게임 날짜 {fmtDate(x.d)}</span><div className="small">{x.list.join(' / ')}</div></li>)}</ul></Panel>}
  </div>
    {got && <Modal label="ZIP 적용 방법" narrow onClose={() => setGot(null)}><div className="dbody"><h2>어떻게 적용할까요?</h2><p><b>{got.file}</b>, {patchText(got.patch)}</p>
      <button className="ed-way" onClick={() => put(false)}><b>누적</b><span>지금까지 바꾼 내용은 그대로 두고 이 ZIP의 내용만 더합니다.</span></button>
      <button className="ed-way" onClick={() => put(true)}><b>완전히 새로</b><span>{start ? '기본 로스터로 되돌린 뒤 이 ZIP만 적용합니다.' : '전에 넣은 선수와 바꾼 이름, 사진, 로고를 모두 걷어 내고 이 ZIP만 적용합니다. 진행하며 자란 능력치와 계약은 그대로입니다.'}</span></button></div>
      <div className="dfoot"><button className="btn" onClick={() => setGot(null)}>취소</button></div></Modal>}
    <Confirm ask={ask} onClose={() => setAsk(null)} /></div>;
}

/* ---------- 변경 확인과 저장 ---------- */
function Changes({ list }: { list: Change[] }) {
  return <ul className="items ed-diff">{list.slice(0, 120).map((x) => <li key={x.kind + x.id}><div className="row"><span className="tag">{x.kind}</span><b>{x.name}</b>{x.note && <span className="sub small">{x.note}</span>}</div>{!!x.rows.length && <dl>{x.rows.map(([k, a, b]) => <div key={k}><dt>{k}</dt><dd><s>{a}</s> → <b>{b}</b></dd></div>)}</dl>}</li>)}{list.length > 120 && <li className="sub small">그 밖에 {list.length - 120}건</li>}</ul>;
}

export function Editor({ at }: { at: EditorAt }) {
  const { game } = useApp(), live = !!game;
  const [base, setBase] = useState<GameState | null>(() => game), [draft, setDraft] = useState<GameState | null>(() => game), [steps, setSteps] = useState<Step[]>([]);
  const [tab, setTab] = useState<Tab>(at.tab ?? 'player'), [form, setForm] = useState<{ tab: Tab; id: string } | null>(at.id ? { tab: 'player', id: at.id } : null);
  const [starts, setStarts] = useState<db.SaveMeta[]>([]), [name, setName] = useState(DEFAULT);
  const [f, setF] = useState<Filter>({ q: '', at: '', pos: '', sort: 'ovr', desc: true }), [find, setFind] = useState(''), [view, setView] = useState<'diff' | 'save' | null>(null), [ask, setAsk] = useState<Ask | null>(null), [busy, setBusy] = useState(false), [title, setTitle] = useState('');
  const reload = useCallback(() => db.listOf('start').then((l) => { setStarts(l); return l; }), []);
  const load = useCallback(async (m: db.SaveMeta | null) => { try { const g = m ? await db.load(m.key) : baseData(); setClubs(g); setBase(g); setDraft(g); setSteps([]); setName(m?.agency ?? DEFAULT); } catch (e) { toast(msg(e), 'bad'); } }, []);
  const once = useRef(false);
  useEffect(() => { if (live || once.current) return; once.current = true; reload().then((l) => load(l[0] ?? null), () => load(null)); }, [live, reload, load]);
  // 화면의 구단과 리그 이름은 편집 중인 사본을 따른다
  if (draft) setClubs(draft);
  const touched = useMemo(() => new Set(steps.flatMap(({ e }) => ('ids' in e ? e.ids : e.t === 'agency' ? ['me'] : e.t === 'rules' || e.t === 'cap' ? ['KPB'] : 'id' in e ? [e.id] : e.t === 'patch' ? (e.patch.players ?? []).flatMap((p) => p.id ?? []) : []))), [steps]);
  const changes = useMemo(() => { if (!view || !base || !draft) return []; const l = compare(base, draft); setClubs(draft); return l; }, [view, base, draft]);
  if (!draft || !base) return <main className="career ed"><p className="empty">데이터를 준비하고 있습니다.</p></main>;

  const push: Push = (...list) => {
    const next = structuredClone(draft);
    try { for (const [e] of list) applyEdit(next, e); } catch (e) { setClubs(draft); toast(msg(e).replace(/^1번째 [^:]*: /, ''), 'bad'); return false; }
    setDraft(next); setSteps([...steps, ...list.map(([e, label]) => ({ e, label }))]); return true;
  };
  const back = (list: Step[], bad: string) => { try { setDraft(replay(base, list)); setSteps(list); } catch { setClubs(draft); toast(bad, 'bad'); } };
  const c: Ctx = { s: draft, live, push, touched, reset: (ids) => { let l = steps; for (const id of ids.split(' ')) l = id === 'KPB' ? dropEdits(l, id).filter((x) => x.e.t !== 'rules' && x.e.t !== 'cap') : dropEdits(l, id); back(l, '뒤에 한 수정과 이어져 있어 따로 초기화할 수 없습니다. 실행 취소를 써 주세요.'); }, open: (t, id) => { setTab(t); setForm({ tab: t, id }); } };
  const leave = () => { if (steps.length) setAsk({ title: '저장하지 않고 닫을까요?', body: `수정한 ${steps.length}건이 사라집니다. 실제 데이터는 바뀌지 않았습니다.`, yes: '저장하지 않고 닫기', danger: true, run: closeEditor }); else closeEditor(); };
  const jump = (m: db.SaveMeta | null) => { if (steps.length) setAsk({ title: '다른 로스터를 열까요?', body: `저장하지 않은 수정 ${steps.length}건이 사라집니다.`, yes: '열기', run: () => void load(m) }); else void load(m); };
  const restore = async (g: GameState) => { if (live) { try { await db.backup(game!, '백업으로 되돌리기 전'); } catch (e) { toast(`백업하지 못해 되돌리지 않았습니다: ${msg(e)}`, 'bad'); return; } const b = { ...g, slot: game!.slot }; replaceGame(b); setBase(b); setDraft(b); setSteps([]); toast('백업한 데이터로 되돌렸습니다.', 'ok'); } else push([{ t: 'restore', state: g }, '백업 불러오기']); };
  const wrong = view === 'save' ? problems(draft) : [];
  const save = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const at = new Date().toISOString(), next = finish(draft, steps, at);
      if (live) { await db.backup(base, '에디터로 고치기 전'); replaceGame(next); setBase(next); setDraft(next); } else {
        const key = title.trim(), old = starts.find((m) => m.agency === key);
        if (!key || key === DEFAULT || key.length > 20) throw new Error('커스텀 로스터 이름을 1~20자로 적어 주세요. 기본 로스터는 덮어쓸 수 없습니다.');
        if (!old && starts.length >= db.START_MAX) throw new Error(`커스텀 로스터는 ${db.START_MAX}개까지 저장할 수 있습니다.`);
        if (old) await db.backup(await db.load(old.key), '에디터로 고치기 전', undefined, { slot: 0, agency: key });
        await db.saveStart({ ...next, slot: 0 }, key); await reload(); setBase(next); setDraft(next); setName(key);
      }
      setSteps([]); setView(null); toast(live ? '현재 커리어에 저장했습니다. 고치기 전 데이터는 자동 백업에 있습니다.' : '초기 데이터베이스를 저장했습니다. 새 게임에서 고를 수 있습니다.', 'ok');
    } catch (e) { toast(`저장하지 못했습니다: ${msg(e)}`, 'bad'); }
    setBusy(false);
  };
  const q = find.trim(), hits: [Tab, string, string, string][] = !q ? [] : [
    ...Object.values(draft.players).filter((p) => p.name.includes(q)).sort((a, b) => b.ovr - a.ovr).slice(0, 8).map((p): [Tab, string, string, string] => ['player', p.id, p.name, `${p.school?.name ?? (p.status === '은퇴' ? '은퇴' : placeName(placeOf(p) || FREE))} ${p.pos} OVR ${p.ovr}`]),
    ...['KPB', ...MAJORS, ...FARMS, 'IND'].flatMap(clubsIn).filter(([, n]) => n.includes(q)).slice(0, 5).map(([id, n]): [Tab, string, string, string] => ['club', id, n, '구단']),
    ...draft.rivals.filter((r) => r.name.includes(q)).slice(0, 4).map((r): [Tab, string, string, string] => ['agency', r.id, r.name, '에이전시']),
    ...leagueList().filter(([, n]) => n.includes(q)).map(([id, n]): [Tab, string, string, string] => ['league', id, n, '리그'])];
  const player = form && (form.tab === 'player' || form.tab === 'deal') ? draft.players[form.id] : undefined, shut = () => setForm(null);
  return <main className="career ed">
    <header className="chead ed-head"><h1>에디터</h1><span className="tag gold">{live ? `현재 커리어 · ${draft.agency.name}` : `초기 데이터베이스 · ${name}`}</span><div className="ed-find"><input aria-label="통합 검색" placeholder="선수, 구단, 리그, 에이전시 검색" value={find} onChange={(e) => setFind(e.target.value)} />{!!q && <ul>{hits.map(([t, id, n, sub]) => <li key={t + id}><button onClick={() => { setFind(''); if (t === 'league') setTab(t); else c.open(t, id); }}><b>{n}</b><small>{sub}</small></button></li>)}{!hits.length && <li className="empty">찾은 항목이 없습니다.</li>}</ul>}</div>
      <div className="ed-acts"><button className="btn" disabled={!steps.length} onClick={() => back(steps.slice(0, -1), '되돌리지 못했습니다.')}>실행 취소</button><button className="btn" disabled={!steps.length} onClick={() => setView('diff')}>변경 {steps.length}건</button><button className="btn" onClick={leave}>닫기</button><button className="btn pri" disabled={!steps.length} onClick={() => { setTitle(name === DEFAULT ? '내 로스터' : name); setView('save'); }}>저장</button></div></header>
    <Tabs label="에디터 메뉴" value={tab} onChange={(t) => { setTab(t); setForm(null); }} tabs={TABS} />
    <div className="ed-body"><div className="ed-in">
      {(tab === 'player' || tab === 'deal') && <Players key={tab} c={c} deal={tab === 'deal'} f={f} setF={setF} />}
      {tab === 'club' && <Clubs c={c} />}
      {tab === 'league' && <div className="ed-leagues">{leagueList().map(([id, n]) => <League key={`${id}${n}${steps.length}`} c={c} id={id} name={n} />)}</div>}
      {tab === 'agency' && <Agencies c={c} />}
      {tab === 'roster' && <Roster c={c} saved={base} start={live ? null : { list: starts, name }} reload={() => void reload()} restore={(g) => void restore(g)} open={jump} />}
    </div></div>
    {player && <PlayerForm key={player.id} c={c} p={player} first={form!.tab === 'deal' ? 'deal' : 'base'} onClose={shut} />}
    {form?.tab === 'club' && <ClubForm key={form.id} c={c} id={form.id} onClose={shut} roster={() => { setF({ ...f, q: '', pos: '', at: form.id }); setForm(null); setTab('player'); }} />}
    {form?.tab === 'agency' && <AgencyForm key={form.id} c={c} id={form.id} onClose={shut} />}
    {view === 'diff' && <Modal label="변경 내용" onClose={() => setView(null)}><div className="dhead"><h2 className="grow">변경 전후 비교</h2><button className="btn" onClick={() => setView(null)}>닫기</button></div><div className="dbody"><Changes list={changes} /><details><summary>수정한 순서 {steps.length}건</summary><ol className="small">{steps.map((x, i) => <li key={i}>{x.label}</li>)}</ol></details></div></Modal>}
    {view === 'save' && <Modal label="저장 확인" onClose={() => setView(null)}><div className="dhead"><h2 className="grow">{live ? '현재 커리어에 저장할까요?' : '초기 데이터베이스를 저장할까요?'}</h2></div><div className="dbody">
      {wrong.length ? <div className="warn"><b>이대로는 경기를 치를 수 없습니다.</b>{wrong.map((x) => <div key={x}>{x}</div>)}</div> : <p className="sub">{live ? '고치기 전의 커리어를 자동 백업한 뒤 저장합니다. 초기 데이터베이스에는 영향이 없습니다.' : '새 게임을 시작할 때 쓰는 로스터입니다. 이미 진행 중인 커리어에는 영향이 없습니다.'}</p>}
      {!live && <Txt label="커스텀 로스터 이름" max={20} value={title} onChange={setTitle} />}<Changes list={changes} /></div><div className="dfoot"><button className="btn" onClick={() => setView(null)}>취소</button><button className="btn pri" disabled={busy || !!wrong.length} onClick={() => void save()}>저장 승인</button></div></Modal>}
    <Confirm ask={ask} onClose={() => setAsk(null)} />
  </main>;
}
