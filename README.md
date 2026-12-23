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

## 화면

메뉴는 다섯 개다. 에이전시(처리할 일, 재정, 일정, 사무실), 소속 선수, 선수 발굴(유망주·프로·FA·관심 선수, 스카우팅), 계약 협상, 야구 뉴스(소식, 리그 기록, 경쟁 에이전시). 계약은 조건 확인 → 협상 한 번 → 최종 승인의 세 단계로 끝난다. 시간은 하루·일주일·한 달·주요 일정까지 진행하며, 결정할 일이 생기면 그날 멈춘다.

## 구조

| 위치 | 역할 |
| --- | --- |
| `src/engine/types.ts` | 전체 데이터 모델. 금액은 만원 정수, 날짜는 `YYYY-MM-DD` |
| `src/engine/data/` | 구단, 이름, 밸런스 상수 |
| `src/engine/advance.ts` | 하루 진행과 결재함 처리. 모든 시간 흐름의 시작점 |
| `src/engine/sim.ts`, `season.ts`, `offseason.ts` | 타석 단위 경기, 시즌 운영, 시상·드래프트·FA·연도 전환 |
| `src/engine/negotiation.ts`, `recruiting.ts`, `management.ts`, `rivals.ts` | 구단 협상, 영입, 전담팀의 자동 선수 관리와 사무실, 경쟁 에이전시 50곳 |
| `src/engine/finance.ts` | 장부. 현금은 `post()`로만 변동하며 고유 키로 중복 정산을 막는다 |
| `src/engine/founding.ts` | 창립 설정(경력, 지역), 회사 등급, 에이전트 능력치의 효과·성장. 능력치 30이 효과 0인 기준점 |
| `src/ui/Career.tsx`, `Intro.tsx`, `Brand.tsx` | 한 화면짜리 새 게임, 15초 프롤로그(`public/prologue`, 배경음은 `prologueBgm.ts`가 직접 연주), 회사 로고와 사무실 사진. `게임 시작`을 누르기 전에는 저장하지 않는다 |
| `src/save/` | IndexedDB, 버전 변환, JSON, 로스터 ZIP |
| `src/ui/` | React 화면. 엔진은 UI를 참조하지 않는다 |

## 지켜야 할 규칙

- 계약과 지출은 사용자의 클릭으로만 확정된다. 새 지출은 처리할 일 항목이나 버튼을 거쳐 `post()`를 호출한다. 예외는 사용자가 수입·지출 화면에서 직접 켠 월 정산 자동 승인뿐이다.
- 저장 구조를 바꾸면 `SAVE_VERSION`을 올리고 `src/save/migrate.ts`의 `STEPS`에 변환 단계를 추가한다.
- 난수는 `rnd(state)`만 사용한다. 같은 저장은 항상 같은 결과를 낸다.

## 로스터 패치

설정 > 로스터 패치에서 양식 ZIP을 내려받아 `roster.json`을 고치고 다시 넣는다. 사진은 ZIP 안 `photos/` 폴더에 넣고 선수에 `"photo": "photos/파일.png"`를 적는다. 잘못된 항목이 하나라도 있으면 아무것도 적용되지 않는다.

## 선수 프로필 이미지

배경 → 얼굴 → 유니폼 순서로 WebP 레이어를 겹칩니다. 유니폼은 선수별 마스크 안에만 그리므로, 이적하면 마스크는 그대로 두고 원단만 바뀝니다. 얼굴·마스크·원단을 바꾸면 `src/ui/fits.ts`의 목둘레 기준점도 함께 고쳐야 합니다.

| 파일 | 내용 |
| --- | --- |
| `public/face/y001~y097`, `v001~v072` | 젊은 선수·베테랑 얼굴(`y025`, `y038~y049`는 뺌). 추가하면 `src/engine/faces.ts`의 `FACE_COUNT`를 늘립니다. |
| `public/face/none`, `bg` | 기본 실루엣, 배경 |
| `public/mask/<얼굴 id>` | 선수별 유니폼 마스크. 원본 사진의 언더셔츠 영역 |
| `public/kit/{구단}-home·away` | 구단별 유니폼 원단(480×480). `AMB`·`JPL`은 해외 리그 공용, `FREE`는 무소속 |
| `public/kit/HS1~HS12` | 고교·대학 선수 유니폼. 학교마다 하나로 정해진다 |
| `public/agency/<id>` | 에이전시 로고 48종(a1~d12). 투명 배경이며 대표 색상은 테두리에 쓴다 |
| `public/office/0~3` | 사무실 규모별 건물 사진(소형·중형·대형·프리미엄), 960×540 |
| `public/logo/{구단}` | 구단 로고 160×160 |

## 해외 구단 계약

`src/engine/overseas.ts`, `data/overseas.ts`. 1군 7시즌을 채운 선수의 포스팅(11월 10일~12월 15일)과 FA의 해외 제안, 해외 시즌 기록, 계약 만료 후 FA 복귀를 다룹니다.
