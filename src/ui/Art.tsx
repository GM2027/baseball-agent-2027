/** 성장 단계 엠블럼, 업적 아이콘, 뉴스 썸네일, 시상식 트로피. 화면에 보일 때만 불러오고, 파일을 못 읽으면 대신할 그림을 쓴다 */
import { useState, type ReactNode } from 'react';
import type { NewsItem } from '../engine/types';
import { OVERSEAS_CLUBS } from '../engine/data/overseas';

function Art({ src, w, h, cls, at, alt = '', instead = null, now }: { src: string; w: number; h: number; cls?: string; at?: string; alt?: string; instead?: ReactNode; now?: boolean }) {
  const [broken, setBroken] = useState('');
  if (broken === src) return instead;
  return <img className={cls} src={`${import.meta.env.BASE_URL}${src}.webp`} width={w} height={h} style={at ? { objectPosition: at } : undefined} alt={alt} loading={now ? 'eager' : 'lazy'} decoding="async" onError={() => setBroken(src)} />;
}

/** 성장 단계(0~7)에 맞는 엠블럼 */
export const Emblem = ({ grade, size, now }: { grade: number; size: number; now?: boolean }) => <Art src={`emblem/g${grade}`} w={size} h={size} cls="emblem" now={now} />;

const Medal = () => <svg className="lg-medal on" viewBox="0 0 40 40" width="40" height="40" aria-hidden="true"><path d="M12 3h6l4 11h-6zM28 3h-6l-4 11h6z" /><circle cx="20" cy="25" r="11" /></svg>;
/** 업적 아이콘. 파일 이름은 업적 id와 같다 */
export const FeatIcon = ({ id, on, size = 60, now }: { id: string; on: boolean; size?: number; now?: boolean }) => <span className="feat" data-on={on} style={{ width: size, height: size }}><Art src={`feat/${id}`} w={size} h={size} now={now} instead={<Medal />} /></span>;

export const NEWS_ART = ['sign', 'nego', 'draft', 'league', 'interview', 'injury', 'abroad', 'gala'] as const;
const ABROAD = new RegExp(`해외 (진출|구단|리그)|포스팅|현지 적응|${OVERSEAS_CLUBS.map((c) => c.name).join('|')}`);
/** 소식의 분류와 제목으로 고른 썸네일 */
export function newsArt(x: Pick<NewsItem, 'category' | 'title'>): (typeof NEWS_ART)[number] {
  if (x.category === '부상') return 'injury';
  if (x.category === '드래프트') return 'draft';
  if (/시상식|올해의 에이전트| 수상$/.test(x.title)) return 'gala';
  if (ABROAD.test(x.title)) return 'abroad';
  if (x.category === '계약') return /(계약| 잔류|행)$/.test(x.title) ? 'sign' : 'nego';
  if (x.category === '선수') return 'interview';
  if (x.category === '에이전시' || x.category === '업계') return /영입|재계약|계약$|선택$|개업|설립/.test(x.title) ? 'sign' : 'nego';
  return 'league';
}
/** 좁은 화면에서 좌우를 잘라 보여 줄 때 가운데에 둘 곳 */
const FOCUS: Partial<Record<(typeof NEWS_ART)[number], string>> = { sign: '46%', nego: '16%', league: '46%', injury: '58%', gala: '40%' };
export const NewsThumb = ({ x, lead }: { x: Pick<NewsItem, 'category' | 'title'>; lead?: boolean }) => <Art src={`news/${newsArt(x)}`} w={760} h={210} at={FOCUS[newsArt(x)]} cls={lead ? 'nthumb lead' : 'nthumb'} />;

/** MVP와 베스트9(골든글러브) 트로피 */
export const Cup = ({ kind, h, now }: { kind: 'mvp' | 'glove'; h: number; now?: boolean }) => <Art src={`trophy/${kind}`} w={Math.round(h * (kind === 'mvp' ? 340 / 710 : 470 / 720))} h={h} cls="cup" now={now} />;
export const cupOf = (award: string): 'mvp' | 'glove' | null => (/MVP$/.test(award) ? 'mvp' : /베스트9/.test(award) ? 'glove' : null);
