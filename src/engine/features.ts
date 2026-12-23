/**
 * DLC로 열리는 기능의 켜짐 여부. 저장 데이터에는 들어가지 않는다.
 * 화면 쪽 구매 권한(src/dlc/rights.ts)이 값을 정하고, 엔진은 읽기만 한다.
 */
export const features = {
  /** GLOBAL BASEBALL: 미국·일본 구단과의 협상과 포스팅 */
  global: false,
  /** LIVE EDITOR: 선수와 회사 편집 */
  editor: false,
};
