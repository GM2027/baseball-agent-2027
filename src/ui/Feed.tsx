/** 야구 뉴스의 소식 탭: 주요 소식, 분류, 날짜별 목록, 전문 보기 */
import { useState } from 'react';
import type { NewsCategory, NewsItem } from '../engine/types';
import { diffDays, fmtDate, fmtShort, weekday } from '../engine/util';
import { isEvent } from '../engine/data/visuals';
import { hasPhoto, mixArt, newsArt, NewsThumb, SceneBanner } from './Art';
import { Empty, Modal, Photo, Team } from './parts';
import { Portrait } from './Portrait';
import { openPlayer, useGame } from './store';
import { natKit } from './nation';

type Cat = 'all' | 'mine' | NewsCategory;
const CATS: [Cat, string][] = [['all', '전체'], ['mine', '우리 소식'], ...(['리그', '드래프트', '계약', '선수', '부상', '업계', '에이전시'] as NewsCategory[]).map((c): [Cat, string] => [c, c])];
const DAYS = '일월화수목금토';
const Tags = ({ x, date }: { x: NewsItem; date?: boolean }) => <span className="nmeta"><span className="tag" data-cat={x.category}>{x.category}</span>{x.mine && <span className="tag gold">우리 소식</span>}{date && <span className="num">{fmtShort(x.date)}</span>}</span>;

/** 최근 한 달에서 주요 소식 4개를 고른다. 최근 일주일의 우리 소식과 사진이 있는 소식이 먼저이고, 같은 종류는 다른 소식이 모자랄 때만 겹친다 */
function headlines(list: NewsItem[]) {
  const last = list[0]?.date, seen = new Set<string>();
  const w = (x: NewsItem) => (diffDays(x.date, last) <= 7 ? 4 : 0) + (x.mine ? 2 : 0) + (hasPhoto(x) ? 1 : 0);
  const all = list.filter((x) => diffDays(x.date, last) <= 30).map((x, i) => ({ x, i })).sort((a, b) => w(b.x) - w(a.x) || a.i - b.i).map((v) => v.x);
  const first = all.filter((x) => { const k = x.ev ?? newsArt(x); if (seen.has(k)) return false; seen.add(k); return true; });
  return [...first, ...all.filter((x) => !first.includes(x))].slice(0, 4);
}
/** 소식 사진. 선수 소식이면 그 선수 얼굴을 함께 붙인다 */
function Pic({ x, now, ev }: { x: NewsItem; now?: boolean; ev: boolean }) {
  const p = useGame().players[x.playerId ?? ''];
  return <i className="npic"><NewsThumb x={x} cls="nart" now={now} ev={ev} />{p && <Portrait p={p} size={38} wear={natKit(x.nt)} />}</i>;
}

export function Feed() {
  const g = useGame();
  const [cat, setCat] = useState<Cat>('all');
  const [n, setN] = useState(40);
  const [open, setOpen] = useState<NewsItem | null>(null);
  const list = g.news.filter((x) => (cat === 'all' ? true : cat === 'mine' ? x.mine : x.category === cat));
  // 소식이 몇 개 없을 때는 목록만 보여 준다
  const top = list.length >= 5 ? headlines(list) : [], used = new Set(top.map((x) => x.id)), rest = list.filter((x) => !used.has(x.id)), shown = rest.slice(0, n);
  const days = [...new Set(shown.map((x) => x.date))], [lead, ...side] = top, mixSide = mixArt(side), mixList = mixArt(shown);
  const p = open?.playerId ? g.players[open.playerId] : undefined, face = open?.image;
  return <>
    <div className="ncats" role="group" aria-label="뉴스 분류">{CATS.map(([k, label]) => <button key={k} aria-pressed={cat === k} onClick={() => { setCat(k); setN(40); }}>{label}</button>)}</div>
    {lead && <section className="ntop" aria-label="주요 소식">
      <button className="nlead" onClick={() => setOpen(lead)}><NewsThumb x={lead} cls="nart" now /><span className="ncap"><Tags x={lead} date /><b>{lead.title}</b><span className="nbody">{lead.body}</span></span></button>
      {!!side.length && <div className="nside">{side.map((x) => <button key={x.id} onClick={() => setOpen(x)}><Pic x={x} now ev={mixSide.has(x.id)} /><span><Tags x={x} date /><b>{x.title}</b></span></button>)}</div>}
    </section>}
    {shown.length ? <section className="panel nlist" aria-label="소식 목록">{days.map((d) => <div key={d}><h3>{fmtShort(d)} <span>({DAYS[weekday(d)]})</span></h3><ul>{shown.filter((x) => x.date === d).map((x) => <li key={x.id}><button data-mine={x.mine} onClick={() => setOpen(x)}><Pic x={x} ev={mixList.has(x.id)} /><span><Tags x={x} /><b>{x.title}</b><span className="nbody">{x.body}</span></span></button></li>)}</ul></div>)}
      {rest.length > n && <div className="body"><button className="btn" style={{ width: '100%' }} onClick={() => setN(n + 40)}>지난 소식 더 보기</button></div>}</section> : !lead && <section className="panel"><Empty>이 분류의 소식이 아직 없습니다.</Empty></section>}
    {open && <Modal label={open.title} onClose={() => setOpen(null)} narrow><article className="nread">{isEvent(open.ev) ? <SceneBanner pic={`event/${open.ev}`} cls="wide" now /> : <NewsThumb x={open} cls="nart" now />}
      <div className="nfull"><Tags x={open} /><h2>{open.title}</h2><p className="sub small num">{fmtDate(open.date)} ({DAYS[weekday(open.date)]}){open.teamId && <> <Team id={open.teamId} /></>}</p>
        <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>{face ? <Photo small p={{ name: p?.name ?? open.title, photo: face }} /> : p && <Portrait p={p} size={64} wear={natKit(open.nt)} />}<p className="grow">{open.body}</p></div></div></article>
      <div className="dfoot">{p && <button className="btn pri" onClick={() => { setOpen(null); openPlayer(p.id); }}>{p.name} 보기</button>}<button className="btn" onClick={() => setOpen(null)}>닫기</button></div></Modal>}
  </>;
}
