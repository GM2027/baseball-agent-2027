/** 에이전시 로고 240종. public/agency/<id>.webp, 256×256 흰 바탕 */
export const LOGOS = [
  'union-nine', 'noble-house', 'atlas-north', 'blue-harbor', 'true-line', 'white-oak', 'first-field', 'field-co', 'stonebridge', 'westward', 'maple-crown', 'new-found',
  'fox-finch', 'oak-alder', 'lumen-bay', 'prime-circle', 'copper-lane', 'pinecrest', 'grand-axis', 'silver-coast', 'highpoint', 'willow-gate', 'clearwater', 'east-ridge',
  'northgate', 'vireo', 'sable', 'morrow', 'atria', 'caldera', 'bravon', 'oriel', 'tessera', 'lynxwell', 'lucent', 'wexley',
  'kestrel', 'nexora', 'boreal', 'fable', 'hartwell', 'cairn', 'arden', 'pelago', 'meridian', 'verve', 'rook', 'oaken',
  'auro', 'fenix', 'vale', 'vesta', 'kairo', 'radian', 'helio', 'ravel', 'zaffre', 'asteron', 'opal', 'vanta',
  'veloce', 'tandem', 'solis', 'talon', 'nolix', 'dorado', 'fjord', 'keystone', 'evolet', 'monarch', 'makro', 'sora',
  'kora', 'juno', 'voss', 'nami', 'onda', 'sumi', 'elio', 'ruma', 'nilo', 'aven', 'lio', 'eris',
  'runa', 'zeno', 'mika', 'vela', 'dune', 'nero', 'seno', 'iona', 'ami', 'evo', 'mira', 'tova',
  'cobalt', 'alto', 'sempra', 'drift', 'quill', 'nacre', 'bellmont', 'novara', 'coda', 'sierra', 'palisade', 'forma',
  'kinwell', 'everon', 'arcadia', 'thorne', 'avent', 'yarrow', 'claremont', 'eider', 'lattice', 'orvyn', 'maris', 'creston',
  'avn', 'brs', 'cen', 'dax', 'erx', 'frm', 'gem', 'hex', 'irn', 'jas', 'klv', 'lnx',
  'mtrx', 'nex', 'opl', 'piv', 'qst', 'rvr', 'sov', 'tiv', 'urb', 'vly', 'wst', 'yon',
  'syn', 'riv', 'cst', 'veo', 'atn', 'grv', 'flc', 'opx', 'nob', 'lvr', 'crn', 'ulx',
  'knt', 'brk', 'ora', 'tal', 'vym', 'via', 'rdnx', 'rme', 'mav', 'spl', 'ent', 'gra',
  'alp', 'bex', 'cir', 'dyn', 'evo-x', 'fyn', 'glo', 'hmx', 'ivy', 'jvl', 'kno', 'lio-x',
  'mra', 'nblx', 'ovl', 'pax', 'qor', 'rue', 'sax', 'tro', 'uni', 'vor', 'wav', 'xyn',
  'aer', 'bnd', 'clv', 'drx', 'evr', 'flx', 'gnt', 'hrt', 'ion', 'jnx', 'kyn', 'lrk',
  'mex', 'nim', 'oxn', 'prx', 'qnt', 'ryz', 'srx', 'tnc', 'umi', 'vra', 'wyn', 'xel',
  'ast', 'vnt', 'kor', 'apex', 'rse', 'nxt', 'vlr', 'orb', 'mtr', 'cnd', 'lux', 'axi',
  'vtx', 'prm', 'hzn', 'elv', 'spt', 'nva', 'rdn', 'mrg', 'zen', 'arc', 'glb', 'vsn',
];
/** 이름과 어울리는 로고가 정해진 회사. 나머지는 여기 없는 로고에서 고른다 */
export const LOGO_OF: Record<string, string> = {
  '아르케 스포츠': 'arc', '벨로체 매니지먼트': 'veloce', '오르빗 스포츠그룹': 'orb', '루멘 에이전시': 'lumen-bay', '세라프 스포츠': 'srx', '노블레인 파트너스': 'noble-house',
  '카이로스 매니지먼트': 'kairo', '스텔라리움': 'spl', '에테르 스포츠': 'ent', '블랑누아 에이전시': 'brs', '하이페리온 스포츠': 'highpoint', '베리타스 파트너스': 'vor',
  '모노리스 그룹': 'monarch', '솔라리스 스포츠': 'solis', '아스트라 매니지먼트': 'asteron', '퀀텀리프 스포츠': 'qnt', '엘리시온 에이전시': 'elio', '루나 앤 코': 'runa',
  '시그너스 스포츠': 'syn', '아우라 파트너스': 'auro', '레조넌스': 'rse', '벨라트릭스 스포츠': 'vela', '프리즘 웍스': 'prm', '그라비타스 스포츠': 'grv',
  '오로라 매니지먼트': 'ora', '네오클래식 스포츠': 'nero', '인피니아 그룹': 'tandem', '에버렛 파트너스': 'evr', '카덴차 스포츠': 'coda', '미라주 에이전시': 'mira',
  '포르티스 스포츠': 'forma', '클라리온 매니지먼트': 'claremont', '아틀리에 나인': 'union-nine', '제니스 포인트': 'zeno', '윤슬 스포츠': 'clearwater', '서온 매니지먼트': 'sov',
  '여명 파트너스': 'morrow', '온새미로 스포츠': 'onda', '도담 에이전시': 'dorado', '하람 스포츠': 'hartwell', '라온제나': 'ravel', '단비 매니지먼트': 'pelago',
  '가람 앤 파트너스': 'field-co', '미리내 스포츠': 'eris', '시나브로 에이전시': 'silver-coast', '별하 스포츠': 'juno', '아라 매니지먼트': 'aven', '모아 스포츠랩': 'makro',
  '새별 에이전시': 'atria', '다솜 스포츠': 'iona', '애쉬포드 & 그레이': 'ast', '몬타그 스포츠그룹': 'mtrx', '브라이튼 하우스': 'bravon', '스털링 베이 스포츠': 'maris',
  '웨스트헤이븐 파트너스': 'westward', '카펠라 매니지먼트': 'caldera', '블랙손 에이전시': 'thorne', '레이크쇼어 컬렉티브': 'lrk', '킹슬리 로우': 'kinwell', '메리디안 식스': 'meridian',
  '실버패스 매니지먼트': 'sable', '윈저 애비뉴': 'wexley', '콜드웰 파트너스': 'cobalt', '노스게이트 스포츠': 'northgate', '페어윈드 에이전시': 'fenix', '허드슨 베일 스포츠': 'vale',
  '오닉스 하우스': 'opx', '매버릭 로우': 'mav', '선더베이 스포츠그룹': 'tnc', '델라크루즈 & 선즈': 'drx', '포트리스 원': 'rook', '에메리 파트너스': 'everon',
  '카스카디아 스포츠': 'cairn', '블루오크 매니지먼트': 'white-oak', '랭커스터 그룹': 'lnx', '문스톤 에이전시': 'nacre', '하이랜드 나인': 'pinecrest', '트라이베카 스포츠': 'tro',
  '그레이윅 파트너스': 'gra', '로열 하버 스포츠': 'blue-harbor', '이타카 매니지먼트': 'ion', '팰리세이드 그룹': 'palisade', '소라노 스포츠': 'sora', '쿠레나이 파트너스': 'kora',
  '긴가 매니지먼트': 'glo', '하쿠레이 에이전시': 'hzn', '아사나기 그룹': 'nami', '시라카와 스포츠': 'sumi', '카제노 스포츠': 'kno', '미야비 매니지먼트': 'mika',
  '츠키카게 에이전시': 'tiv', '호시조라 파트너스': 'cst', '세이류 스포츠': 'seno', '코하쿠 그룹': 'knt', '유구레 스포츠': 'yon', '하루카제 매니지먼트': 'vireo',
  '텐류 파트너스': 'tal', '시오사이 에이전시': 'umi', '카가리 스포츠': 'radian', '니지이로 웍스': 'nilo',
  '스톤브리지 스포츠': 'stonebridge', '메이플 크라운 매니지먼트': 'maple-crown', '폭스 & 핀치': 'fox-finch', '오크 앤 올더': 'oak-alder', '코퍼 레인 파트너스': 'copper-lane', '그랜드 액시스': 'grand-axis', '이스트리지 스포츠': 'east-ridge', '링스웰 에이전시': 'lynxwell', '오리엘 하우스': 'oriel', '테세라 매니지먼트': 'tessera', '보리얼 스포츠': 'boreal', '피오르 파트너스': 'fjord', '키스톤 매니지먼트': 'keystone', '벨몬트 스포츠그룹': 'bellmont', '노바라 스포츠': 'novara', '시에라 컬렉티브': 'sierra', '아카디아 파트너스': 'arcadia', '아벤트 스포츠': 'avent', '야로우 & 선즈': 'yarrow', '아이더 에이전시': 'eider', '래티스 그룹': 'lattice', '크레스턴 매니지먼트': 'creston', '에이펙스 원': 'apex', '탤론 스포츠': 'talon', '베스타 에이전시': 'vesta', '재프르 하우스': 'zaffre', '드리프트 스포츠랩': 'drift', '아덴 파트너스': 'arden', '히노데 스포츠': 'helio', '아오조라 파트너스': 'zen', '코모레비 매니지먼트': 'evolet', '야마비코 에이전시': 'ryz', '미나토 그룹': 'nolix', '츠바사 스포츠': 'wyn', '시라나미 매니지먼트': 'fyn', '포모사 스포츠': 'flc', '위산 매니지먼트': 'alp', '마할리카 스포츠': 'rdn', '반데이라 스포츠': 'bnd', '센본 파트너스': 'qor',
};
const TAKEN = new Set(Object.values(LOGO_OF));
export const SPARE_LOGOS = LOGOS.filter((x) => !TAKEN.has(x));
/** 이전 저장에서 고른 로고(a1~d12, m1~m8)를 새 로고로 옮긴다. 글자 로고(m5)와 올린 로고는 그대로 둔다 */
export function newLogo(old: string): string {
  const m = /^([a-dm])(\d+)$/.exec(old);
  return !m || old === 'm5' ? old : SPARE_LOGOS[('abcdm'.indexOf(m[1]) * 12 + Number(m[2]) - 1) % SPARE_LOGOS.length];
}
