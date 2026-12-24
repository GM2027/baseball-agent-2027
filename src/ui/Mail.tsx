/** 처리할 일과 수신함. 첫 화면에는 급한 순서로 몇 건만, 수신함에는 모두와 처리한 기록을 보인다 */
import { useEffect, useState } from 'react';
import type { AdCond, GameState, InboxItem, Mail } from '../engine/types';
import { adTerms, COND, payPlan } from '../engine/ads';
import { openAd } from './Ads';
import { inboxPic } from '../engine/data/visuals';
import { SceneBanner } from './Art';
import { byRank, Due, openWork, RowBody, rowsOf, urgent, type Row } from './Desk';
import { resolveInbox } from '../engine/advance';
import { BOXES, boxOf, confirmNotices, isPlain, markSeen, unread, type Box } from '../engine/mail';
import { diffDays, fmtDate, fmtShort } from '../engine/util';
import { AgencyLogo, CompanyLogo } from './Brand';
import { Confirm, Empty, Panel, PLink, type Ask } from './parts';
import { Portrait } from './Portrait';
import { useMobile } from './Mobile';
import { act, go, goTab, openPlayer, safeCopy, setTab, useGame } from './store';

type Go = (t: 'report') => void;
type Item = InboxItem | Mail;
const isMail = (it: Item): it is Mail => 'how' in it;
const rank = (i: InboxItem) => (i.blocking ? 0 : i.data?.hi ? 0.5 : i.type === 'request' ? 1 : i.type === 'event' ? 2.5 : i.type === 'sponsor' ? 3 : 2);
const brandOf = (it: Item) => (isMail(it) ? it.brand : it.type === 'sponsor' && it.data?.brand ? String(it.data.brand) : undefined);

/** 항목의 단추. 되돌릴 수 없는 미루기와 거절은 한 번 더 묻는다 */
function Actions({ it, open, scout, ask }: { it: InboxItem; open: Go; scout: () => void; ask: (a: Ask) => void }) {
  const run = (opt: string) => {
    const done = (o = 'ok') => { act((s) => resolveInbox(s, it.id, o), { silent: true }); };
    if (opt === 'report') { done(opt); scout(); return; }
    if (opt === 'annual') { done(); open('report'); return; }
    if (opt === 'nego') { go('nego'); return; }
    if (opt === 'draft') { done(); goTab('news', 'draft'); return; }
    if (opt === 'open') { if (it.type === 'notice') done(); openPlayer(it.playerId!, 'deal'); return; }
    act((s) => resolveInbox(s, it.id, opt));
  };
  const click = (o: InboxItem['options'][number]) => {
    if (o.id === 'defer' || o.id === 'refuse') ask({ title: `${it.title}: ${o.label}`, body: o.hint, yes: o.label, danger: true, run: () => run(o.id) });
    else run(o.id);
  };
  if (it.type === 'sponsor' && it.data?.pays) return <div className="row"><button className="btn sm pri" onClick={() => openAd(it.id)}>제안 검토</button><button className="btn sm" onClick={() => run('decline')}>거절</button></div>;
  if (it.type === 'request' || it.type === 'path' || it.type === 'event' || it.type === 'crisis') return <div className="asks">{it.options.map((o) => <button key={o.id} onClick={() => (o.id === 'close' && it.type === 'crisis' ? ask({ title: '폐업을 확정할까요?', body: '커리어가 끝나고 되돌릴 수 없습니다. 직전 상태는 설정의 자동 백업에 남깁니다.', yes: '폐업 확정', danger: true, run: () => void safeCopy('폐업하기 전').then(() => run(o.id)) }) : run(o.id))}><b>{o.label}</b><span className="sub small">{o.hint}</span></button>)}</div>;
  return <div className="row">{it.options.map((o) => <button key={o.id} title={o.hint} className={`btn sm ${o.primary ? 'pri' : ''}`} onClick={() => click(o)}>{o.label}{o.hint && o.id !== 'defer' && o.id !== 'refuse' ? <span style={{ fontWeight: 400 }}>{o.hint}</span> : null}</button>)}
    {it.type === 'negDeadline' && <button className="btn sm" onClick={() => go('nego')}>협상 화면</button>}</div>;
}
const State = ({ g, it }: { g: GameState; it: InboxItem }) => (it.blocking ? <span className="tag gold">승인 필요</span> : it.type === 'request' ? <span className="tag">{diffDays(it.date, g.date) > 30 ? '답을 기다리다 지쳐 있음' : '선수 요청'}</span> : it.data?.hi ? <span className="tag gold">중요</span> : it.expires ? <span className="sub small nw">{fmtShort(it.expires)}까지</span> : null);
const AdNote = ({ it }: { it: InboxItem }) => (it.type === 'sponsor' && it.data?.pays ? <p className="sub small">지급은 {payPlan(Number(it.data.pays))}. {COND[it.data.cond as AdCond]} {adTerms(it.data)}</p> : null);
/** 광고 제안을 한꺼번에 승인한다 */
function AllAds() {
  const ads = useGame().inbox.filter((i) => i.type === 'sponsor');
  if (ads.length < 2) return null;
  return <button className="btn sm" onClick={() => act((s) => { let n = 0; for (const a of ads) if (resolveInbox(s, a.id, 'accept').ok) n++; return { ok: n > 0, msg: `광고 계약 ${n}건을 승인했습니다.${n < ads.length ? ' 한 선수가 맡을 수 있는 광고 수를 넘은 제안은 남겨 두었습니다.' : ''}` }; })}>광고 {ads.length}건 모두 승인</button>;
}

const FIRST = 7;
const KIND: Partial<Record<InboxItem['type'], string>> = { request: '선수 요청', event: '상담·초청', sponsor: '광고 제안', option: '옵션', convert: '정식 전환', faDeclare: 'FA 신청', agentExpiry: '재계약', path: '진로', notice: '새 소식' };
/** 수신함의 할 일도 업무와 같은 줄로 보여 준다 */
const rowOf = (g: GameState, i: InboxItem): Row & { it: InboxItem } => ({ it: i, id: i.id, pic: inboxPic(i), who: i.playerId ? g.players[i.playerId] : undefined, brand: brandOf(i), team: !brandOf(i) && i.playerId ? g.players[i.playerId]?.teamId ?? g.players[i.playerId]?.overseas : null, title: i.title, st: i.blocking ? '승인 필요' : KIND[i.type] ?? '확인 필요', due: i.blocking ? g.date : i.expires ?? null, hi: i.blocking || i.data?.hi ? 3 : i.type === 'event' ? 1 : 2, note: i.body, cat: '회사 운영', mine: true });
/** 확인만 하면 되는 알림을 뺀, 우리가 답할 일 전부 */
export function Todo({ open, scout }: { open: Go; scout: () => void }) {
  const g = useGame(), [ask, setAsk] = useState<Ask | null>(null), [n, setN] = useState(FIRST), [at, setAt] = useState<string | null | undefined>();
  const plain = g.inbox.filter(isPlain), desk = rowsOf(g).filter((r) => !r.end && r.mine && (!r.n || urgent(g, r)));
  const list: (Row & { it?: InboxItem })[] = [...g.inbox.filter((i) => !isPlain(i)).sort((a, b) => rank(a) - rank(b)).map((i) => rowOf(g, i)), ...desk];
  list.sort((a, b) => Number(!!b.it?.blocking) - Number(!!a.it?.blocking) || byRank(g)(a, b));
  // 승인하지 않으면 날짜가 멈추는 일은 처음부터 펼쳐 둔다
  const on = at === undefined ? list.find((r) => r.it?.blocking)?.id : at;
  const click = (r: Row & { it?: InboxItem }) => { if (!r.it) { if (r.n) go('nego'); else openWork(r.id); } else if (r.it.type === 'sponsor' && r.it.data?.pays) openAd(r.id); else setAt(on === r.id ? null : r.id); };
  return (
    <Panel title="처리할 일" tour="inbox" extra={<div className="row"><AllAds />{list.length > 0 && <span className="count">{list.length}</span>}<button className="btn sm" onClick={() => openWork(null)}>업무 센터</button></div>} flush>
      {list.length ? <ul className="wlist">{list.slice(0, n).map((r) => <li key={r.id} data-open={on === r.id}>
        <button className="mrow wrow" aria-expanded={r.it ? on === r.id : undefined} data-new={!!r.fresh || (!!r.it && !r.it.seen)} onClick={() => click(r)}><RowBody g={g} r={r} /></button>
        {r.it && on === r.id && <div className="wopen"><p>{r.it.body}</p><AdNote it={r.it} /><Actions it={r.it} open={open} scout={scout} ask={setAsk} /></div>}
      </li>)}{list.length > n && <li><button className="link pad" onClick={() => setN(n + 10)}>{list.length - n}건 더 보기</button></li>}</ul> : <Empty>지금 처리할 일이 없습니다. 날짜를 진행하면 선수 요청, 계약 제안, 업무 의뢰가 이곳에 도착합니다.</Empty>}
      {plain.length > 0 && <div className="wnote"><span className="grow"><b>알림 {plain.length}건</b> <span className="sub small">{plain[0].title}{plain.length > 1 && ' 외'}</span></span><button className="btn sm" onClick={() => setTab('home', 'mail')}>읽기</button><button className="btn sm" onClick={() => act((s) => ({ ok: true, msg: `알림 ${confirmNotices(s)}건을 확인했습니다.` }))}>모두 확인</button></div>}
      <Confirm ask={ask} onClose={() => setAsk(null)} />
    </Panel>
  );
}

function Face({ g, it, size }: { g: GameState; it: Item; size: number }) {
  const brand = brandOf(it), p = it.playerId ? g.players[it.playerId] : undefined;
  return brand ? <CompanyLogo name={brand} size={size} /> : p ? <Portrait p={p} size={size} /> : <AgencyLogo a={g.agency} size={size} />;
}
const fromOf = (g: GameState, it: Item) => brandOf(it) ?? (it.playerId && g.players[it.playerId]?.name) ?? (it.type === 'bill' ? '재무 담당' : it.type === 'event' && !isMail(it) ? g.players[String(it.data?.pid)]?.name ?? '운영 매니저' : '운영 매니저');

export function MailBox({ open, scout }: { open: Go; scout: () => void }) {
  const g = useGame(), mob = useMobile(), [box, setBox] = useState<Box>('all'), [id, setId] = useState<string | null>(null), [ask, setAsk] = useState<Ask | null>(null);
  const now = [...g.inbox].sort((a, b) => Number(b.blocking) - Number(a.blocking) || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const inBox = (k: Box): Item[] => (k === 'done' ? g.mail ?? [] : k === 'all' ? now : now.filter((i) => boxOf(i) === k));
  const list = inBox(box), it = list.find((x) => x.id === id) ?? (mob ? undefined : list[0]);
  const plain = now.filter(isPlain).length, fresh = it && !isMail(it) && !it.seen ? it.id : null;
  // 펼쳐 본 항목은 읽음으로 바꾼다. 읽는 것만으로는 아무것도 처리하지 않는다
  useEffect(() => { if (fresh) act((s) => { markSeen(s, fresh); }, { silent: true }); }, [fresh]);
  const pick = (k: Box) => { setBox(k); setId(null); };
  const row = (x: Item) => <li key={x.id}><button className="mrow" aria-current={it?.id === x.id} data-new={!isMail(x) && !x.seen} onClick={() => setId(x.id)}><Face g={g} it={x} size={38} /><span className="mtxt"><small><b>{fromOf(g, x)}</b><i>{fmtShort(x.date)}</i></small><span>{x.title}</span><em>{isMail(x) ? x.how : x.body}</em></span>{!isMail(x) && x.blocking && <span className="tag gold">승인 필요</span>}</button></li>;
  return <Panel title="수신함" extra={<div className="row"><AllAds />{plain > 1 && <button className="btn sm" onClick={() => act((s) => ({ ok: true, msg: `알림 ${confirmNotices(s)}건을 확인했습니다.` }))}>알림 {plain}건 모두 확인</button>}<span className="sub small">안 읽음 {unread(g)}건</span></div>} flush>
    <div className="mail" data-open={mob && !!it}>
      <div className="mlist"><div className="mbox" role="group" aria-label="분류">{BOXES.map(([k, t]) => { const n = k === 'done' ? 0 : inBox(k).length; return <button key={k} aria-pressed={box === k} onClick={() => pick(k)}>{t}{n > 0 && <span className="num">{n}</span>}</button>; })}</div>
        {list.length ? <ul>{list.map(row)}</ul> : <Empty>{box === 'done' ? '처리한 일이 아직 없습니다.' : '이 분류에 온 소식이 없습니다.'}</Empty>}</div>
      <div className="mread">{it ? <article className="stack">
        {mob && <button className="btn sm" style={{ justifySelf: 'start' }} onClick={() => setId(null)}>목록으로</button>}
        {(isMail(it) ? it.type !== 'notice' && it.type !== 'bill' : !isPlain(it)) && <SceneBanner pic={inboxPic(it)}><span className="nmeta"><span className="tag">{isMail(it) ? '처리한 기록' : KIND[it.type] ?? '승인 필요'}</span>{!isMail(it) && <Due g={g} to={it.expires} />}</span></SceneBanner>}
        <header><Face g={g} it={it} size={54} /><div className="grow"><h3>{it.title}</h3><div className="sub small">{it.playerId && g.players[it.playerId] ? <PLink p={g.players[it.playerId]} /> : fromOf(g, it)}, {fmtDate(it.date)}</div></div>{!isMail(it) && <State g={g} it={it} />}</header>
        <p>{it.body}</p>
        {isMail(it) ? <p className="mdone"><b>{it.how}</b><span className="sub small">{fmtDate(it.done)} 처리</span>{it.msg && <span>{it.msg}</span>}</p> : <><AdNote it={it} />{it.expires && !it.blocking && <p className="sub small">{fmtDate(it.expires)}까지 답하지 않으면 처리한 기록으로 옮겨집니다.</p>}<Actions it={it} open={open} scout={scout} ask={setAsk} /></>}
      </article> : <Empty>읽을 항목을 골라 주세요.</Empty>}</div>
    </div>
    <Confirm ask={ask} onClose={() => setAsk(null)} />
  </Panel>;
}
