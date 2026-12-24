/** 광고 기업. 모두 가상 기업이다. 로고 그림은 public/brand/<logo>.webp이고, 그림이 없는 기업은 업종 도형을 쓴다 */
export type AdField = '스포츠용품' | '의류' | '자동차' | '전자제품' | '금융 서비스' | '통신' | '식품 및 음료' | '생활용품' | '의료 및 건강관리' | '방송 및 미디어' | '공익 캠페인' | '게임' | 'IT 서비스' | '항공 및 여행' | '건설 및 에너지' | '물류';
export type Scale = 1 | 2 | 3 | 4;
export const SCALE: Record<Scale, string> = { 1: '지역 기업', 2: '중견기업', 3: '대기업', 4: '글로벌 기업' };
/** fame은 브랜드 인지도(0~100). past는 지난 버전의 계약에만 남아 있고 새 제안을 하지 않는 기업 */
export interface Company { name: string; field: AdField; detail: string; scale: Scale; fame: number; color: string; logo?: string; past?: true }

const c = (logo: string, name: string, field: AdField, detail: string, scale: Scale, fame: number, color: string): Company => ({ logo, name, field, detail, scale, fame, color });
const d = (name: string, field: AdField, detail: string, scale: Scale, fame: number, color: string): Company => ({ name, field, detail, scale, fame, color });
const old = (name: string, field: AdField, color: string): Company => ({ name, field, detail: field, scale: 2, fame: 45, color, past: true });

export const COMPANIES: Company[] = [
  c('diamond-forge', '다이아몬드 포지', '스포츠용품', '야구 배트와 장비', 3, 72, '#24303f'), c('kinetic-gear', '키네틱 기어', '스포츠용품', '훈련 장비', 1, 41, '#3c4757'),
  c('velora', '벨로라', '의류', '스포츠 의류', 4, 92, '#c4161c'), c('motiv-run', '모티브런', '의류', '러닝화', 2, 63, '#e85a0c'), c('fieldcraft', '필드크래프트', '의류', '아웃도어 의류', 2, 55, '#1f5a2b'),
  c('arden', '아덴 모터스', '자동차', '자동차 제조', 4, 88, '#7c1226'), c('haneul-tech', '하늘테크', '전자제품', '가전과 모바일', 4, 90, '#0d4fb5'),
  c('novalink', '노바링크', '통신', '이동통신', 4, 84, '#5a2fb0'), c('onwave', '온웨이브', '통신', '인터넷과 영상 서비스', 3, 66, '#0b4a92'),
  c('miraon', '미라온 푸드', '식품 및 음료', '종합 식품', 3, 76, '#3c7d14'), c('pulse', '펄스 하이드레이션', '식품 및 음료', '스포츠음료', 3, 79, '#0c5fd0'), c('purespring', '퓨어스프링', '식품 및 음료', '생수', 2, 60, '#0b90b5'), c('harvest-table', '하베스트 테이블', '식품 및 음료', '외식 프랜차이즈', 1, 44, '#a01318'), c('bread-field', '브레드 앤 필드', '식품 및 음료', '베이커리', 1, 38, '#6b3a18'),
  c('everbloom', '에버블룸', '생활용품', '화장품과 생활용품', 2, 58, '#b5525f'), c('lumen-life', '루멘 라이프', '의료 및 건강관리', '건강기능식품', 2, 52, '#5c7d61'),
  c('nexora-play', '넥소라 플레이', '게임', '게임 개발과 서비스', 3, 74, '#2a1f8a'), c('cloudwell', '클라우드웰', 'IT 서비스', '클라우드 서비스', 3, 61, '#0f56d6'),
  c('sora-air', '소라 항공', '항공 및 여행', '항공사', 4, 86, '#13275c'), c('aerovant', '에어로반트', '항공 및 여행', '항공기 제작', 4, 71, '#0d4c94'), c('orbis-hotel', '오르비스 호텔', '항공 및 여행', '호텔', 3, 70, '#1b2a5c'),
  c('daeon', '대온건설', '건설 및 에너지', '종합 건설', 3, 57, '#12305e'), c('seorin', '서린에너지', '건설 및 에너지', '태양광 발전', 2, 46, '#0b6470'), c('bluecrest', '블루크레스트 물류', '물류', '택배와 물류', 2, 48, '#143f9a'),
  d('한결 은행', '금융 서비스', '은행', 3, 70, '#1f6b4a'), d('모아 카드', '금융 서비스', '신용카드', 3, 64, '#a3203f'), d('든든 보험', '금융 서비스', '보험', 2, 50, '#2e5f9e'),
  d('튼튼 정형외과', '의료 및 건강관리', '정형외과 병원', 1, 25, '#25736b'), d('하루 건강검진센터', '의료 및 건강관리', '건강검진', 1, 22, '#3c6f94'),
  d('채널 온누리', '방송 및 미디어', '방송사', 3, 68, '#6b2f86'), d('스튜디오 구장', '방송 및 미디어', '영상 제작', 2, 45, '#334a7d'), d('푸른나무 재단', '공익 캠페인', '환경 재단', 1, 30, '#2f7a4d'), d('안전한 길 재단', '공익 캠페인', '교통안전 재단', 1, 30, '#b06a14'),
  old('비상 스포츠', '스포츠용품', '#b3352f'), old('라온 글러브', '스포츠용품', '#8a5a22'), old('굿핏 의류', '의류', '#2b3a55'), old('모드온', '의류', '#7a3f8f'), old('달리자 슈즈', '의류', '#c24a2c'),
  old('가온 모터스', '자동차', '#1c4f86'), old('바로 렌터카', '자동차', '#c25a1b'), old('새론 전자', '전자제품', '#17686f'), old('빛날 가전', '전자제품', '#3f51a3'), old('온누리 통신', '통신', '#5a3fa0'), old('이음 텔레콤', '통신', '#0f7a8a'),
  old('새참 식품', '식품 및 음료', '#9a4a12'), old('푸른 음료', '식품 및 음료', '#1c7bb0'), old('정성 치킨', '식품 및 음료', '#b8791a'), old('산들 생활건강', '생활용품', '#4d7d2b'), old('포근 홈', '생활용품', '#8c5b6e'),
];
const BY = new Map(COMPANIES.map((x) => [x.name, x]));
export const companyOf = (name: string) => BY.get(name);
/** 새 제안을 하는 기업 */
export const SPONSORS = COMPANIES.filter((x) => !x.past);
/** 기업이 바라는 선수의 인기. 기업이 크고 브랜드가 유명할수록 높다 */
export const needOf = (x: Company) => [0, 0, 14, 33, 48][x.scale] + Math.max(0, Math.round((x.fame - 60) / 5));
/** 밸런스 설정값: 기업 규모와 브랜드 인지도가 광고 금액에 곱하는 값 */
export const payOf = (x: Company) => [1, 0.95, 1.03, 1.14, 1.28][x.scale] * (0.88 + x.fame / 400);
