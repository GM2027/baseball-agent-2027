/** 사무실의 트로피 진열장. 실제로 받은 상만 선반에 놓는다 */
import { useEffect, useState, type CSSProperties } from 'react';
import { countCups, newCups, seeCups, setSkin, SKINS, skinOf, SLOTS, winsOf, type CupId } from '../engine/cabinet';
import { Art, Cup, cupRatio } from './Art';
import { AgencyLogo } from './Brand';
import { Empty, Modal, PLink, Team } from './parts';
import { Portrait } from './Portrait';
import { act, useGame } from './store';

export function Cabinet() {
  const g = useGame(), S = skinOf(g), all = winsOf(g), [y, setY] = useState(0), [open, setOpen] = useState<CupId | null>(null), [fresh] = useState(() => newCups(g));
  useEffect(() => { if (fresh.size) act((s) => { seeCups(s); }, { silent: true }); }, [fresh]);
  const list = y ? all.filter((w) => w.year === y) : all, n = countCups(list), years = [...new Set(all.map((w) => w.year))].sort((a, b) => b - a);
  return <section className="panel cab-box">
    <div className="cab-top"><AgencyLogo a={g.agency} size={52} /><div className="grow"><h2>{g.agency.name}</h2><p className="sub small">트로피 진열장</p></div>
      <dl><div><dt>누적 수상</dt><dd className="num">{all.length}회</dd></div><div><dt>획득 트로피</dt><dd className="num">{Object.keys(countCups(all)).length}종</dd></div></dl>
      {years.length > 0 && <select aria-label="연도" value={y} onChange={(e) => setY(Number(e.target.value))}><option value={0}>모든 연도</option>{years.map((v) => <option key={v} value={v}>{v}년</option>)}</select>}
      {SKINS.length > 1 && <select aria-label="진열장 디자인" value={S.id} onChange={(e) => { const id = e.target.value; act((s) => { setSkin(s, id); }, { silent: true }); }}>{SKINS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}</div>
    {fresh.size > 0 && <p className="cab-new" role="status">새 트로피가 들어왔습니다: {SLOTS.filter(([k]) => fresh.has(k)).slice(0, 3).map(([, t]) => t).join(', ')}{fresh.size > 3 && ` 외 ${fresh.size - 3}종`}</p>}
    <div className="cab" style={{ aspectRatio: `${S.w} / ${S.h}` }}><Art src={S.img} w={S.w} h={S.h} cls="cab-bg" now />
      {SLOTS.map(([k, name], i) => { const c = n[k] ?? 0, col = i % 4, row = Math.floor(i / 4), wide = S.tall * cupRatio(k) * (S.h / S.w); if (!c) return null; return <button key={k} className="cab-cup" data-new={fresh.has(k)} style={{ left: `${S.cols[col]}%`, bottom: `${100 - S.base[row]}%`, height: `${S.tall}%`, width: `${wide}%`, '--d': `${i * 90}ms` } as CSSProperties} aria-label={`${name} ${c}회`} title={`${name} ${c}회`} onClick={() => setOpen(k)}><i className="cab-lamp" /><Cup kind={k} h={350} now />{c > 1 && <b className="num">{c}</b>}</button>; })}</div>
    {!all.length ? <Empty>아직 받은 상이 없습니다. 소속 선수와 회사가 상을 받으면 이곳에 하나씩 놓입니다.</Empty> : !list.length && <Empty>{y}년에 받은 상이 없습니다.</Empty>}
    {open && <Detail k={open} onClose={() => setOpen(null)} />}
  </section>;
}
function Detail({ k, onClose }: { k: CupId; onClose: () => void }) {
  const g = useGame(), list = winsOf(g).filter((w) => w.cup === k), name = SLOTS.find(([x]) => x === k)![1], what = [...new Set(list.map((w) => w.what))];
  return <Modal label={name} onClose={onClose} narrow><div className="dbody cab-d"><div className="cab-big"><Cup kind={k} h={250} now /></div>
    <h2>{name}</h2><p className="sub small">{what.join(', ')}</p>
    <dl className="wk-kv"><div><dt>누적 수상</dt><dd>{list.length}회</dd></div><div><dt>처음 받은 해</dt><dd>{list[0].year}년</dd></div><div><dt>최근 받은 해</dt><dd>{list.at(-1)!.year}년</dd></div></dl>
    <ul className="cab-wins">{[...list].reverse().map((w, i) => { const p = w.pid ? g.players[w.pid] : undefined; return <li key={i}><b className="num gold">{w.year}</b>{p ? <Portrait p={p} size={40} /> : w.pid ? null : <AgencyLogo a={g.agency} size={36} />}<div className="grow">{p ? <PLink p={p} /> : <b>{w.who}</b>} <span className="sub small">{w.what}</span><div className="small">{w.team && <Team id={w.team} />} {w.line}</div></div></li>; })}</ul></div>
    <div className="dfoot"><button className="btn pri" onClick={onClose}>닫기</button></div></Modal>;
}
