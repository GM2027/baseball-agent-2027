# BASEBALL AGENT 2027

무명 에이전트에서 최고의 야구 에이전시로 성장하는 텍스트 기반 시뮬레이션. 서버와 외부 API 없이 브라우저에서 실행되며, 구단과 선수는 모두 가상이다.

## 실행

```powershell
npm install
npm run dev      # http://localhost:5207
npm test         # 엔진·저장·ZIP 테스트
npm run build    # 타입 검사 후 dist/ 생성
```

`main`에 푸시하면 `.github/workflows/deploy.yml`이 테스트와 빌드를 거쳐 GitHub Pages에 배포한다. 저장소 설정의 Pages > Source를 "GitHub Actions"로 지정해야 한다.

## 구조

| 위치 | 역할 |
| --- | --- |
| `src/engine/types.ts` | 전체 데이터 모델. 금액은 만원 정수, 날짜는 `YYYY-MM-DD` |
| `src/engine/data/` | 구단, 이름, 밸런스 상수 |
| `src/engine/advance.ts` | 하루 진행과 결재함 처리. 모든 시간 흐름의 시작점 |
| `src/engine/sim.ts`, `season.ts`, `offseason.ts` | 타석 단위 경기, 시즌 운영, 시상·드래프트·FA·연도 전환 |
| `src/engine/negotiation.ts`, `recruiting.ts`, `management.ts`, `rivals.ts` | 구단 협상, 영입, 선수·직원 관리, 경쟁 에이전시 50곳 |
| `src/engine/finance.ts` | 장부. 현금은 `post()`로만 변동하며 고유 키로 중복 정산을 막는다 |
| `src/save/` | IndexedDB, 버전 변환, JSON, 로스터 ZIP |
| `src/ui/` | React 화면. 엔진은 UI를 참조하지 않는다 |

## 지켜야 할 규칙

- 계약과 지출은 사용자의 클릭으로만 확정된다. 새 지출은 결재함 항목이나 버튼을 거쳐 `post()`를 호출한다.
- 저장 구조를 바꾸면 `SAVE_VERSION`을 올리고 `src/save/migrate.ts`의 `STEPS`에 변환 단계를 추가한다.
- 난수는 `rnd(state)`만 사용한다. 같은 저장은 항상 같은 결과를 낸다.

## 로스터 패치

설정 > 로스터 패치에서 양식 ZIP을 내려받아 `roster.json`을 고치고 다시 넣는다. 사진은 ZIP 안 `photos/` 폴더에 넣고 선수에 `"photo": "photos/파일.png"`를 적는다. 잘못된 항목이 하나라도 있으면 아무것도 적용되지 않는다.
