/** 가상의 독립리그 구단. 선수에는 이름을 저장하므로, 이름을 바꿀 때는 rosterPatch가 선수 쪽도 함께 바꾼다 */
export const INDIE_IDS = ['IND-PJ', 'IND-YC', 'IND-GP', 'IND-SN'];
export const INDIE_BASE: readonly string[] = ['파주 호크스', '연천 피닉스', '가평 블루웨이브', '성남 팔콘스'];
/** 지금 여는 게임에서 쓰는 이름. 순서는 INDIE_IDS와 같다 */
export const INDIE = [...INDIE_BASE];
export const indieId = (name: string | undefined): string | undefined => (name ? INDIE_IDS[INDIE.indexOf(name)] : undefined);
