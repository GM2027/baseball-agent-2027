/** 국제대회: 대회 고르기, 한눈에 보는 결과, 대진과 경기, 조 순위, 대표팀, 역대 대회 */
import { useState, type CSSProperties } from 'react';
import type { CupKey, Intl, IntlGame } from '../engine/types';
import { type CupDef, cupDays, cupPlan, CUPS, fallCup, intlLines, intlTable, isGroup, KR, krResult, nationals, nextCup, served, squadOf, STAGE, stageOf } from '../engine/intl';
import { ageOf, fmtShort } from '../engine/util';
import { Flag, Nation } from './Flag';
import { Empty, PLink, Tabs } from './parts';
import { Portrait } from './Portrait';
import { useGame } from './store';
import { gameKit, natColor, natKit } from './nation';

type View = 'games' | 'table' | 'team' | 'past';
const won = (g: IntlGame) => (g.as > g.bs ? g.a : g.b);
const GOOD = ['우승', '금메달', '은메달', '동메달'];

/** 경기 한 줄. 대한민국 경기에는 가장 잘한 선수를 함께 적는다 */
function Match({ x }: { x: IntlGame }) {
  const g = useGame(), p = x.pid ? g.players[x.pid] : undefined, side = (n: string, v: number, up: boolean) => <div className={up ? 'b' : 'sub'}><Nation n={n} /><b className="num">{v}</b></div>;
  return <div className="ic-game" data-kr={x.a === KR || x.b === KR}>{side(x.a, x.as, x.as > x.bs)}{side(x.b, x.bs, x.bs > x.as)}{x.name && <p className="small sub ic-star">{p && <Portrait p={p} size={30} wear={gameKit(KR, x.a === KR)} />}<span>{p ? <PLink p={p} /> : x.name} {x.t}</span></p>}</div>;
}

export function IntlCup() {
  const g = useGame(), all = g.intl ?? [], live = all.find((x) => !x.win);
  const [key, setKey] = useState<CupKey | ''>(live?.k ?? (live || !all[0] ? '' : all[0].k ?? '')), [year, setYear] = useState(0), [tab, setTab] = useState<View | null>(null), [nat, setNat] = useState(KR);
  const d: CupDef = CUPS.find((c) => (c.k ?? '') === key)!, runs = all.filter((x) => (x.k ?? '') === key), t: Intl | undefined = runs.find((x) => x.y === year) ?? runs[0];
  const at = nextCup(g, d), called = t && !t.win && t.squad ? nationals(g, t) : d === fallCup(g.year) && g.date.slice(5) >= '11-01' && !g.intl?.some((x) => x.y === g.year && x.k === d.k) ? nationals(g) : [];
  const view = tab ?? (t?.games.length ? 'games' : called.length ? 'team' : 'games'), mine = (id?: string) => !!id && g.players[id]?.agencyId === 'me';
  const round = (r: number) => t?.games.filter((x) => x.r === r) ?? [], third = round(5)[0], res = t?.win ? krResult(t) : '';
  const medals: [string, string][] = t?.win ? [[d.medal ? '금메달' : '우승', t.win], [d.medal ? '은메달' : '준우승', t.lose!], ...(third ? [[d.medal ? '동메달' : '3위', won(third)] as [string, string]] : [])] : [];
  const lines = t ? intlLines(g, t) : [], pre = t?.pre?.flatMap((id) => g.players[id] ?? []) ?? [], plan = t ? cupPlan(t) : [], n0 = d.pots.flat().length, big = d.pots[0].length > 2;
  const lands = t ? t.groups.flat() : d.pots.flat(), land = lands.includes(nat) ? nat : KR, [c1, c2] = natColor(land), foes = land === KR ? [] : squadOf(g, land, d), wear = natKit(land);
  const kr = <T extends { a: string; b: string }>(l: T[]) => [...l].sort((a, b) => Number(b.a === KR || b.b === KR) - Number(a.a === KR || a.b === KR));

  return <>
    <div className="ic-cups" role="group" aria-label="대회 선택">{[...CUPS].sort((a, b) => (nextCup(g, a) < nextCup(g, b) ? -1 : 1)).map((c) => {
      const on = all.find((x) => x.k === c.k && !x.win), when = nextCup(g, c), last = all.find((x) => x.k === c.k && x.win);
      return <button key={c.name} aria-pressed={c === d} onClick={() => { setKey(c.k ?? ''); setYear(0); setTab(null); setNat(KR); }}>
        <b>{c.name}</b>{c.free && <span className="tag gold">병역 특례</span>}
        <span className="small sub">{on?.games.length ? '대회 진행 중' : on ? `${fmtShort(on.next!)} 개막` : `${when.slice(0, 4)}년 ${fmtShort(when)}`}</span>
        <span className="small sub">{last ? <>지난 대회 <b className={GOOD.includes(krResult(last)) ? 'gold' : ''}>{krResult(last)}</b></> : c.cycle}</span></button>;
    })}</div>

    <section className="panel ic-top" style={{ '--n1': natColor(KR)[0], '--n2': natColor(KR)[1] } as CSSProperties}><header><h2>{t ? `${t.y} ${d.name}` : d.name}</h2>{runs.length > 1 && <select aria-label="연도 선택" value={t!.y} onChange={(e) => { setYear(Number(e.target.value)); setTab(null); }}>{runs.map((x) => <option key={x.y} value={x.y}>{x.y}년</option>)}</select>}</header>
      <div className="ic-sum">
        {medals.length ? <><div className="ic-kr"><Flag n={KR} w={54} /><div><span className="sub small">대한민국</span><b className={GOOD.includes(res) ? 'gold' : ''}>{res}</b></div></div>
          <dl className="ic-medal">{medals.map(([k, n]) => <div key={k}><dt>{k}</dt><dd><Nation n={n} /></dd></div>)}</dl></>
          : <div className="ic-kr"><Flag n={KR} w={54} /><div><span className="sub small">{t?.games.length ? '다음 경기' : '개막'}</span><b>{t?.next ? fmtShort(t.next) : `${at.slice(0, 4)}년 ${fmtShort(at)}`}</b><span className="small">{t?.games.length ? STAGE[stageOf(t, t.day)] : t?.squad ? '대표 명단이 나왔습니다' : t?.pre ? '예비 엔트리가 나왔습니다' : d.cycle}</span></div></div>}
        <p className="sub small ic-rule" data-done={!!t?.win}>{d.who}이 실제 능력치로 경기합니다. {d.top12 ? '세계 랭킹 상위 ' : ''}{n0}개 나라가 {d.pots[0].length}개 조로 나뉘어 겨루고 조 2위까지 {big ? '8강' : '4강'}에 오릅니다.{d.free && <> <b className="gold">{d.free === 1 ? '금메달을' : '동메달 이상을'} 따면 병역 특례</b>를 받습니다.</>}{d.reg && <> 국내 구단 선수는 참가 {cupDays(g, d, '조별리그')}일, 성적에 따라 최대 <b className="gold">{cupDays(g, d, '우승')}일</b>의 FA 등록일을 받습니다.{d.free && ' 이 대회로 병역 특례를 받은 선수는 빠집니다.'}</>}</p>
      </div>
      {!!t?.free?.length && <p className="ic-free"><b>병역 특례 {t.free.length}명</b> {t.free.flatMap((id) => g.players[id] ?? []).map((p) => <span key={p.id}><PLink p={p} />{mine(p.id) && <span className="tag gold">우리 선수</span>}</span>)}</p>}
    </section>

    <section className="panel"><Tabs label="대회 내용" value={view} onChange={setTab} tabs={[['games', '대진·결과'], ['table', '조 순위'], ['team', '대표팀'], ['past', '역대 대회']]} />
      <div className="ic-body">
        {view === 'games' && !!plan.length && <div><h3>남은 일정</h3><ul className="ic-plan">{plan.map((x) => { const m = x.pairs.find((v) => v.includes(KR)); return <li key={x.d}><b className="num">{fmtShort(x.d)}</b><span className="sub">{STAGE[x.r]}</span><span>{m ? <><Nation n={m[0]} /> <span className="sub">대</span> <Nation n={m[1]} /></> : x.pairs.length ? '대한민국은 쉬는 날' : ''}</span></li>; })}</ul></div>}
        {view === 'games' && (!t?.games.length ? !plan.length && <Empty>아직 치른 경기가 없습니다.</Empty> : <>
          {!!round(3).length && <div className="ic-tree"><div><h3>4강</h3>{kr(round(3)).map((x) => <Match key={x.a} x={x} />)}</div><div><h3>결승</h3>{round(4).length ? round(4).map((x) => <Match key={x.a} x={x} />) : <p className="sub small">{t.next && fmtShort(t.next)}에 열립니다.</p>}</div>{third && <div><h3>{d.medal ? '동메달 결정전' : '3위 결정전'}</h3><Match x={third} /></div>}</div>}
          {[6, 11, 10, 2, 1, 0].map((r) => !!round(r).length && <div key={r}><h3>{STAGE[r]}</h3><div className="ic-row">{kr(round(r)).map((x) => <Match key={x.a} x={x} />)}</div></div>)}</>)}
        {view === 'table' && (!t ? <Empty>대표 명단이 나오면 조가 정해집니다.</Empty> : t.win && t.games.filter((x) => isGroup(x.r)).length < t.groups.reduce((n, x) => n + (x.length * (x.length - 1)) / 2, 0) ? <Empty>오래된 대회는 대한민국 경기와 토너먼트만 남아 있습니다.</Empty> : <div className="ic-groups">{t.groups.map((_, k) => <div key={k}><h3>{'ABCDE'[k]}조</h3><table><thead><tr><th className="r">순위</th><th>나라</th><th className="r">승</th><th className="r">패</th><th className="r">득점</th><th className="r">실점</th></tr></thead>
          <tbody>{intlTable(t, k).map((x, i) => <tr key={x.n} className={x.n === KR ? 'me' : ''}><td className="r">{i + 1}</td><td className={i < 2 && t.games.length ? 'b' : ''}><Nation n={x.n} /></td><td className="r">{x.w}</td><td className="r">{x.l}</td><td className="r">{x.rs}</td><td className="r">{x.ra}</td></tr>)}</tbody></table></div>)}</div>)}
        {view === 'team' && <div className="ic-land" style={{ '--n1': c1, '--n2': c2 } as CSSProperties}><Flag n={land} w={42} /><b>{land}</b><select aria-label="대표팀 선택" value={land} onChange={(e) => setNat(e.target.value)}>{lands.map((x) => <option key={x}>{x}</option>)}</select></div>}
        {view === 'team' && land !== KR && (foes.length ? <><ul className="ic-men">{foes.map((p) => <li key={p.id} data-mine={mine(p.id)}><Portrait p={p} size={40} wear={wear} /><div><b><PLink p={p} /></b> <span className="sub small">{p.pos}</span> {mine(p.id) && <span className="tag gold">우리 선수</span>}<div className="small sub">{ageOf(g, p)}세, OVR {p.ovr}</div></div></li>)}</ul><p className="sub small">게임에 등록된 {land} 선수 가운데 OVR이 높은 순서입니다. 이 나라의 경기는 나라별 전력으로 계산합니다.</p></> : <Empty>게임에 등록된 {land} 선수가 없습니다. 이 나라의 경기는 나라별 전력으로 계산합니다.</Empty>)}
        {view === 'team' && land === KR && !!pre.length && <><h3>예비 엔트리 {pre.length}명{d.pick && `, 최종 발표 ${fmtShort(`${t!.y}-${d.pick}`)}`}</h3><ul className="ic-men">{[...pre].sort((a, b) => b.ovr - a.ovr).map((p) => <li key={p.id} data-mine={mine(p.id)}><Portrait p={p} size={40} wear={wear} /><div><b><PLink p={p} /></b> <span className="sub small">{p.pos}</span> {mine(p.id) && <span className="tag gold">우리 선수</span>}<div className="small sub">{ageOf(g, p)}세, OVR {p.ovr}</div></div></li>)}</ul></>}
        {view === 'team' && land === KR && !pre.length && (lines.length ? <ul className="ic-men">{lines.map((x, i) => { const p = g.players[x.pid]; return <li key={x.pid} data-mine={mine(x.pid)}>{p && <Portrait p={p} size={i < 3 ? 52 : 40} wear={wear} />}<div><b>{p ? <PLink p={p} /> : x.name}</b> <span className="sub small">{x.pos}</span> {t!.mvp === x.pid && <span className="tag gold">MVP</span>}{mine(x.pid) && <span className="tag gold">우리 선수</span>}<div className="small">{x.t}</div></div></li>; })}</ul>
          : called.length ? <ul className="ic-men">{[...called].sort((a, b) => b.ovr - a.ovr).map((p) => <li key={p.id} data-mine={mine(p.id)}><Portrait p={p} size={40} wear={wear} /><div><b><PLink p={p} /></b> <span className="sub small">{p.pos}</span> {mine(p.id) && <span className="tag gold">우리 선수</span>}<div className="small sub">{ageOf(g, p)}세, OVR {p.ovr}{d.free ? (served(g, p) ? ', 군필' : ', 병역 전') : ''}</div></div></li>)}</ul>
            : <Empty>{d.pick ? `${at.slice(0, 4)}년 ${fmtShort(`${at.slice(0, 4)}-${d.pick}`)}에 대표를 발표합니다.` : '11월 1일에 국가대표를 발표합니다.'}</Empty>)}
        {view === 'past' && (runs.some((x) => x.win) ? <div className="scroll"><table><thead><tr><th>연도</th><th>{d.medal ? '금메달' : '우승'}</th><th>{d.medal ? '은메달' : '준우승'}</th><th>대한민국</th></tr></thead><tbody>{runs.filter((x) => x.win).map((x) => <tr key={x.y}><td className="num sub">{x.y}</td><td className="b"><Nation n={x.win!} /></td><td><Nation n={x.lose!} /></td><td className={GOOD.includes(krResult(x)) ? 'gold b' : ''}>{krResult(x)}</td></tr>)}</tbody></table></div> : <Empty>첫 대회가 끝나면 결과가 기록됩니다.</Empty>)}
      </div></section>
  </>;
}
