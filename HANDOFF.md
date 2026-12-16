# 네온 바운스 작업 인계

## 위치와 범위

- 로비 이미지 후보: `I:\Projects\neon-bounce-lobby-20261206`, 브랜치 `candidate/20261206-pulse-lobby-art`. 이 후보에는 첫 곡 플레이 개선도 포함된다.
- 플레이 개선 후보: `I:\Projects\neon-bounce-playfeel-20261206`, 브랜치 `candidate/20261206-pulse-playfeel-android`.
- 수정 전 비교본: `I:\Projects\neon-bounce-pulse-20261206`, 기준 커밋 `e490a82`.
- 사용자는 위 범위의 로컬 수정·빌드·가상 검증을 승인했다. Git 원격, 배포, 스토어, 결제, 다른 작업 폴더와 사용자 PC의 화면·입력 조작은 제외한다. 실기 설치는 동일 APK의 필수 PC·가상 검증과 기존 서명·데이터 보존 조건이 충족되기 전 금지한다.
- 실행 전 `I:\Projects\_shared\ai\RESOURCE_COORDINATION.md`를 따르고, 빌드·무거운 테스트·가상 기기 작업은 공통 FIFO에서 하나씩 실행한다. 실행 중인 다른 작업이나 기기 잠금을 중지·삭제하지 않는다.

## 저장된 작업

- 첫 곡 첫 여섯 노트의 단일 입력 입문, 중반 이후 강세 기반 오프비트, 44.1/48kHz 분석 일관성, 화면 안쪽 조작 칸 표시를 구현했다. 판정 시간 경계는 변경하지 않았다.
- 로비 후보에 문자 없는 3레인 무대 이미지를 적용했다. 에셋은 `public\art\pulse-stage-lobby-v1.png`이며 기존 버튼 구조는 유지한다.
- 로컬 브랜치 커밋과 확인된 검사, 이미지 제작 명세는 `F:\ChatGPT_Work\2026-10-28\neon-bounce-playfeel-android-20261206\검증-기록.md`에 기록했다.

## 검증 상태와 다음 단계

- 기준 Android QA 빌드만 완료됐다. 이 APK는 `com.haman.neonbounce.qa`, `2.1.0-qa`, 버전 코드 210이며 수정본 APK가 아니다.
- 첫 대기표의 기준 완주·수정본 빌드·화면·Android 검사는 선행 작업 때문에 60분 대기 만료로 미실행됐다. 14:47부터 FIFO가 진행되어 재등록했다. 재실행된 기준 완주는 15:18에 진행률 10% 대기 시간 초과로 종료되어 원인 확인이 필요하다.
- 사용자 요청으로 미시작 종속 대기 6건을 취소했고 소유 프로세스가 종료된 것을 확인했다. 이미 시작한 플레이 후보 빌드 `675cbd22d2874801a38f90c5bb3ea335`는 계속 진행 중이다. 대기표는 실행기의 자동 정리를 확인한다. 후속 검사는 선행 결과를 확인한 뒤 한 건씩만 등록한다. 작업 이름과 ID는 외부 검증 기록에 있다.
- 전체 곡과 후반 가독성, 실제 기기의 소리·터치 지연, 사람의 재미 평가는 아직 검증되지 않았다. 재시도 결과를 확인한 뒤 동일 크기·구간 화면을 눈으로 확인하고, 근거가 없는 9점 달성을 주장하지 않는다.
- 첫 곡 채보 변경으로 기존 점수·랭킹의 직접 비교가 어려워졌다. 기록을 삭제하거나 서버를 수정하지 말고 배포 전에 버전별 기록 구분을 별도로 검토한다.

## 2026-12-14 PulseLane 시즌 랭킹 및 사용자 음원

- 작업 소유자 GPT-PulseLane. 소스 I:\neon-bounce-overdrive, main 73f62931814c9968d5c609c962297fe3a6a8859d 기준 로컬 수정. 원격 푸시, 배포, APK·실기기 설치 없음.
- F:\ChatGPT_Work\2026-10-28\pulselane-20261213\검증기록.md 및 시즌-운영-기준.md에 검증과 보류 사항 기록. 최신 산출물은 같은 폴더의 final\build, final\PulseLane.html, final\PulseLane-Hardcore.html이다. 이전 release 시안은 사용하지 않는다. PulseLane-Local.ps1은 127.0.0.1:8790에만 서비스한다. 로컬 데이터 local-data\league.sqlite와 기존 사용자 저장을 보존한다.
- public\music\sets 및 src\audio에 바탕화면 24곡과 실측 채보 적용. 4단계는 원본 부재로 SEOUL NEON PULSE 유지. 72~222 BPM, 투어 1~20, 하드코어 21~25. 같은 제목 11·17은 별도 음원이다. 레일마다 굵은 EQ 한 개, 총 세 막대 끝에서 박스 생성. src\render, src\ui, src\main.ts와 게임 판정·꾸미기 변경.
- server\league.mjs, score-check.mjs, preview.mjs, pulselane-rank-server.mjs와 src\gameplay\LeagueRules.ts에서 서버 코인, 순위, 부활, 우편, 28일 시즌, 검증된 과금 권한 처리. 시즌 시작은 2026-12-14 KST. 98초 고정값 대신 곡별 재생 시간과 단계 보상 기준을 쓴다. 코인 판매·강등 방어권 제외.
- FIFO check-final.ps1 종료 코드 0. 웹 빌드, 화면 18조건, 1단계 합성 터치 129개와 112코인 정산, 25단계 자동 연주 627콤보, 실패 후 재도전, 서버 캘린더·차감 중복 방지 통과. 신규 게스트 랭킹 제외 회귀 통과. 24곡 도착 8271/8326, 출발 8217/8326이 각 ±53ms 이내. final\beat-review.csv에서 20단계부터 재청취 가능.
- 미완료 영역은 신규 상품 등록·실결제와 광고 증명, 운영 계정·기기 검증, 배포와 실기기 지연, 3D 캐릭터·모션이다. 시험 권한을 실제 구매로 간주하지 않는다. 실기기 설치 전 공통 FIFO와 사전검사 지침을 유지한다.

## 2026-12-14 PulseLane 3D 공연 팩 및 메뉴·경제

- 소스 위치는 I:\neon-bounce-overdrive, main의 c22fca9 뒤 로컬 변경이다. 현재 작업은 GPT가 수행했고 이후 변경은 원격에 올리지 않았다. 실결제·기기 설치·배포는 진행하지 않았다.
- src/render/PerformanceRig.ts, PerformanceMaterials.ts, PerformancePreview.ts와 ConcertDeck, GlassTrack, NoteRack, SekaiStageRenderer에 실시간 3D 조명을 적용했다. 레일 3개에 막대 하나씩 유지한다. src/config/gameConfig.ts, src/services/OfflineStorage.ts, src/main.ts, src/ui/EffectStudio.ts 및 MobileHudOverlay에 솔라 오빗 780젬과 폴라 크라운 880젬을 연결했다. 금액은 조정 가능한 초기값이다. 기존 개별 장비와 점수·판정은 유지한다.
- src/ui 메뉴·버튼과 랭킹, 연습, 부활 선택을 정리했다. server/league.mjs, server/score-check.mjs, src/gameplay/LeagueRules.ts 등에 정확도와 반복 보상 제한, 부활 비용 및 결제 검증 후 수수료 할인을 적용했다. 기존 계정 잔액은 강제로 줄이지 않는다.
- 증거 폴더 F:\ChatGPT_Work\2026-10-28\pulselane-20261213\3d-final 의 check.ps1은 공통 빌드 대기열에서 종료 코드 0. 웹 빌드와 tests/performance-ui.cjs, league-ui.cjs 통과. WebGL 2로 양쪽 팩의 25단계 자동 연주 일부, 320·390 화면, 구매 취소·재장착·재시작 및 지원하지 않는 기기 구매 차단을 확인했다. 펄스레인-3D-팩.html은 오프라인 무음 시연이다. tests/performance-packs.cjs에서 25곡 출발 좌표, 세 화면, 400회 동시 타격, 저장 실패, 텍스처 크기 변경과 점수 표시 합산을 검증했다. 서버 규칙·밸런스·서버 통합 테스트도 통과했다.
- 초기 빌드에서 미리보기와 게임 사이 WebGL 텍스처 크기 오류, 소프트웨어 렌더링 중 화면 합성 누락과 점수 겹침이 있었다. 수정 후 두 팩의 실제 전체 화면 캡처를 확인했다. Vite 단일 JS 번들 크기 경고가 남아 있다. PC 소프트웨어 WebGL 결과로 휴대폰 FPS나 터치 지연을 판단하지 않는다. 팩 소유권은 기존 로컬 젬 저장 방식이다. 운영 결제 검증, 복원 및 실기기 측정은 별개다.

## 2026-12-14 중앙 구체와 프리즘 피날레

- GPT-PulseLane, I:\neon-bounce-overdrive, main c22fca9 이후 로컬 변경. 구체에 부착한 별빛 날개는 src/render/StellarWings.ts의 42개 입체 깃털로 표시한다. OrbFire.ts는 음원 그리드 16·32·64박에서 단계적으로 불꽃을 키우며 콤보와 저음에 반응한다. FrontRow.ts의 응원봉 관객 16명은 기존 관객 장식에 연결했다. ConcertDeck, PerformancePreview, SekaiStageRenderer, NoteRack, StageCelebration, EffectStudio를 함께 변경했다. 박스 하단 중복 반사와 타격 점수의 검은 외곽선을 제거했다.
- src/render/PerformanceMaterials.ts, PerformanceRig.ts의 두 번째 공연 팩은 880젬 프리즘 피날레로 표시한다. 기존 보유·장착 정보를 보존하기 위해 내부 저장 ID polar_crown을 그대로 쓴다. 중앙 얼음 기둥을 없애고 타격 시 빛기둥과 부채꼴 조명을 연출한다. 노트의 생성 및 판정 좌표, 경제와 결제는 바꾸지 않았다.
- F:\ChatGPT_Work\2026-10-28\pulselane-20261213\wings-final\check.ps1 공통 대기열 종료 코드 0. 웹 빌드와 tests/performance-ui.cjs, league-ui.cjs 통과. 테스트 계정에서 두 팩의 25단계 구간 자동 연주, 320·390 화면, 재장착, 웹GL 미지원 구매 차단과 부활·연습 회귀를 확인했다. packs 폴더의 solar_orbit-combo.png, polar_crown-combo.png는 실제 웹 연주 183콤보 화면이다. tests/performance-packs.cjs에서 깃털·관객 궤적과 동작 줄이기, 발화 시점, 음원 25곡의 이퀄라이저·노트 출발 좌표를 검증했다. TypeScript 진단 0건. 번들 크기 경고가 남았다. 앱 설치, 휴대폰 실측, 배포와 푸시는 하지 않았다.
- 같은 증거 폴더의 상위 경로에 있는 stage25-duo\wings.cjs는 검증한 빌드만 127.0.0.1에서 제공한다. 시연용 인벤토리는 메모리 전용이고 순위에 반영되지 않는다. 이 스크립트의 라이브 연주에는 음악이 포함되고 wings-final\펄스레인-3D-팩.html은 무음 비교용이다.

## 2026-12-14 MADHAND · 미친손

- 앱 이름과 웹 제목은 한국어 미친손, 그 외 MADHAND다. 게임 내 로그인과 로비에는 모든 언어에서 MADHAND 로고를 사용한다. I:\neon-bounce-overdrive 의 src/i18n/i18n.ts와 src/ui/ConsoleControls.ts, src/main.ts, index.html 및 Android 앱 이름 리소스에 반영했다. 기존 설치·보유 기록 호환을 위해 Android applicationId, API 경로, 저장 키, 서명 정보는 그대로 유지한다. GitHub 원격은 JCB-80/pulselane이다.
- 루미나 베일 980젬을 추가해 유료 빛기둥 단품 4종과 3D 팩 3종을 제공한다. 구체 불길은 16박 이후 곡 진행률에 따라 양쪽으로 퍼진다. 초기 확장판의 정점 셰이더 닫는 괄호 오류를 고치고 회귀 검사를 추가했다.
- node tests/game-name.cjs에서 한국어·영어·일본어 앱 제목, Android 리소스 및 공통 MADHAND 로고 확인. TypeScript 진단 0건. F:\ChatGPT_Work\2026-10-28\pulselane-20261213\crescendo-verified의 빌드 시작은 이름 변경 전이다. 단말 설치나 스토어 배포는 하지 않았다.


## 2026-12-14 iPhone 포팅 및 플랫폼 분리

- 저장소는 `I:\neon-bounce-overdrive`다. GitHub main의 다국어 로고와 네온 UI 변경 6233600을 포함했다. Android는 `android/`, Swift·WKWebView는 `ios/`, 원본 음원과 채보 및 게임 엔진은 `public/`, `src/`를 공유한다. 영문명 MADHAND, 한국어명 미친손, 일본어 게임 안 로고 マッドハンド다.
- `ios/MADHAND.xcodeproj`에 iOS 15 이상 MADHAND 및 Xcode 15.4용 iOS 12 MADHAND-Legacy를 구성했다. Mac에서 번들 ID와 서명 팀 확인이 필요하다. `ios/README.md`와 `ios/Scripts/check-xcode.sh`를 참조한다. 폴더를 단독으로 복사하지 말고 저장소 루트에서 `npm ci`와 `npm run build:ios`로 앱 내 Web 폴더를 생성한다.
- 공통 FIFO로 `F:\ChatGPT_Work\2026-10-28\pulselane-20261213\ios`에 25곡 MP3 빌드와 화면 검사를 실행했다. build.log와 smoke.log가 최종 결과다. Chromium에서 1단계 캔버스·자동 연주 없는 세 레일 터치·음원 재시도, 25단계 WebGL 2 루미나 베일과 날개·연주 중 접기/회전·일시정지 및 복귀를 확인했다. Windows WebKit 메뉴와 오디오 미지원 안내를 확인했으며, 이 WebKit에는 AudioContext가 없어 음악 재생 검사는 건너뛰었다.
- TypeScript 진단, 정적 Xcode 참조 및 리소스 검사, 25곡 채보·판정·원근과 랭킹 로컬 회귀 검사 통과. Windows에서 Xcode 컴파일, 서명, iOS 시뮬레이터·실기기, 네이티브 실서버 연결, 결제와 광고 검증은 수행하지 않았다. Apple 로그인, App Store 결제, 보상형 광고는 미연동이다.

## 2026-12-15 · MADHAND 날개 및 공연장 미리보기

- GPT, `C:\Users\seo44\.codex\worktrees\madhand-cm-1215\pulselane`, `codex/madhand-ios-simulator-20261215`. 원격 기준은 `cc8c686`, 브랜치의 기존 원격 커밋은 `e0dbad6`이다. `ee2ba2d`에 승인된 마지막 계단에서 시작 폭을 30% 좁힌 레일 3개와 320젬 레이저가 있다. `ae0ebef`는 수동 iOS 검사 설정, `d3a216b`는 날개와 공연장 동작 구현이다. main에는 변경을 적용하지 않았다.
- `public/art/*-wings.glb` 4종은 서울의 전용 서버에서 만든 관절 10개, 좌우 스킨 메시 2개와 고유 4박자 애니메이션으로 구성된다. `src/render/WingFlight.ts`, `StellarWings.ts`, `CanvasConcert.ts`에서 음원 위치에 맞춘다. `FlameCrown.ts`, `OrbFire.ts`, `ConcertLasers.ts`에서 첫 박부터 화염과 좌우 스캔을 반영한다. 기기의 동작 줄이기 설정은 유지한다.
- `src/config/gameConfig.ts`, `src/services/OfflineStorage.ts`, `src/ui/EffectStudio.ts`와 미리보기에서 판정 효과 중 하나를 장착한다. 별빛 520젬은 유지했다. 불사조 620, 프리즘 680, 일식 760젬은 검토용 가격이다. 실제 결제, 서버 구매 발급, 실계정 무료 지급은 하지 않았다. `ios/Scripts/build.mjs`는 오프라인 GLB 포함 설정만 변경했다.
- 증거는 `F:\ChatGPT_Work\2026-10-28\madhand-codemagic-20261215`에 있다. `wardrobe-proof-185643`에서 네 가지 날개 전부 장식 9개와 함께 25단계 초반 음원 실행, WebGL2, 관절·레이저·불길의 다른 두 좌표와 상점 전환을 확인했다. `wing-proof-184910`에서 별빛 1·25단계와 25단계 Canvas 대체 경로를 확인했다. `wing-price-320.png`, `wing-confirm-320.png`, `wing-bought-320.png`에서 320×568 취소·확정 확인. 인메모리 900젬 → 취소 900 → 확정 280. 공통 대기열에서만 무거운 검사를 진행했다. TypeScript noEmit, 판정·무대·가격·날개·복원·세 레일 및 iOS 호환·프로젝트 정적 검사와 Python 10개 테스트 통과.
- `seoul-assets/MADHAND-4-Wings.zip`에 모션 포함 원본이 있다. 별도 `seoul-assets/aligned/MADHAND-3D-19.zip`은 PC에서 정면과 재질 방향을 보정한 캐릭터 14, 몬스터 2, 소품 3종 검토본이다. 이 19종은 관절 이동·복귀까지만 검사했고 게임 미장착이며 모션은 미포함이다.
- APK·AAB·IPA 생성이나 예약, 설치, 서명, 배포와 CI 실행은 보류했다. Codemagic의 무료 잔여 시간 및 해당 저장소만의 권한을 확인하기 전에는 수동 실행도 하지 않는다. iOS 시뮬레이터, 실기기, 실제 Duo 접힘 전환, 결제는 미검증이다. 사용자 확인 전 main 반영과 상용 가격 확정은 보류한다.

## 2026-12-15 · 두 번째 날개 4종과 모델 19종 확인

- GPT 작업 경로는 C:/Users/seo44/.codex/worktrees/madhand-cm-1215/pulselane, 브랜치는 codex/madhand-ios-simulator-20261215다. 796eb2f에서 public/art/*-wings.glb 4종을 서울 전용 서버에서 다시 생성한 관절 18개, 4박자 동작 1개씩의 모델로 교체했다. 앞선 관절 10개 모델은 이전 버전이다. src/render/의 WingFlight.ts, WingSparks.ts, ConcertDeck.ts, CanvasConcert.ts와 tests/wing-asset.cjs를 변경했다. 승인받은 계단 레일과 레이저, 검토용 가격을 유지했다.
- F:/ChatGPT_Work/2026-10-28/madhand-codemagic-20261215/regalia-proof-193356/test.log 및 four-wings.png, phoenix.png, eclipse.png에서 검증 결과를 확인할 수 있다. 공통 FIFO의 PC 웹 검사 종료 코드 0. 데스크톱과 모바일 크기 비교, 25단계 일부 구간의 WebGL2 음원·모션·장식 9개, 상점 재장착을 확인했다. 새 날개 파일은 같은 결과 폴더의 상위 경로 아래 seoul-assets/MADHAND-Wings-Edition2.zip에 있다.
- seoul-assets/MADHAND-3D-Viewer.html은 오프라인 열기와 모델 전환을 확인한 별도 전시실이다. aligned/MADHAND-3D-19.zip의 14개 캐릭터, 2개 몬스터, 3개 소품은 관절 변형과 복귀만 확인했다. 전시용 회전과 별개로 GLB 19개 모두 애니메이션 0개다. 캐릭터 14종 × 20개 동작은 0/280이며 게임 이벤트에 연결되지 않았다. 사용자에게 상태를 알렸다.
- 추가 푸시, main 반영, APK·AAB·IPA 생성 및 예약은 보류 중이다. Codemagic 저장소 권한과 무료 잔여 시간 확인 전 무서명 iOS 실행 금지. 실제 시뮬레이터, 실기기, Duo 및 서명은 미검증이다.

## 2026-12-15 · 출연진 미리보기, 서울 3D 동작 및 연속 PERFECT 음성

- GPT 작업본은 C:/Users/seo44/.codex/worktrees/madhand-cm-1215/pulselane의 codex/madhand-ios-simulator-20261215다. 기존 796eb2f의 날개 및 승인된 계단·레일·레이저를 유지했다. 19개 모델에 동작이 없다는 앞 기록은 이번 변경 전 상태다.
- src/ui/CastStudio.ts, MobileHudOverlay.ts, ConsoleControls.ts, menus.css에서 무대 꾸미기 → 출연진을 추가했다. 캐릭터나 동작을 선택하면 잠긴 항목도 첫 프레임부터 반복하며 재생, 일시정지, 다시 보기, 진행률을 제공한다. 접근성 동작 줄이기 환경에서는 처음 정지된 상태로 열리고 명시적인 선택만 재생한다. 3D는 WebGL 2가 필요하다. src/config/cast.ts와 src/services/OfflineStorage.ts에서 기본 곰 1종, 최고 계급 보상 5종, 기존 패스 수령 보상 8종을 연결했다. 서버 결제 연동과 실계정 지급은 수행하지 않았다.
- src/gameplay/CastCues.ts, src/render/{CastActor,CastLayout,StageCast,ConcertDeck,SekaiStageRenderer}.ts, src/main.ts에서 비트, 피버, 부활, 판정과 결과에 맞춰 동작을 교체한다. 어깨·팔꿈치·귀·꼬리의 지연, 서 있는 발 접지, 점프 착지, 연속된 춤의 박자 유지를 적용했다. 기존 리그 점수 및 코인 공식을 유지한다.
- 자료 폴더는 F:/ChatGPT_Work/2026-10-28/madhand-codemagic-20261215다. tools/animate-cast.cjs로 seoul-assets/aligned의 원본을 seoul-assets/motion-source로 변환한 후, 기존 서울 전용 서버의 madhand-worker에서 tools/refine-cast.py --cuda로 관절 궤적을 보정했다. seoul-assets/motion-report-5808d1c066c8.json에 A10G 결과가 있다. 서버, public/art/cast, HTTP 미리보기의 19개 SHA-256 일치. 14종 × 20개, 몬스터 2종 × 20개와 무대 장비 3종 × 4개로 합계 332개 클립이다. seoul-assets/MADHAND-Motion-Viewer.html과 MADHAND-Cast-Wings-23.zip(날개 4종 포함 총 336클립)도 동일 모델로 갱신했다. tiger-seoul.gif와 drake-seoul.gif는 GLB를 직접 렌더링한 동작 검토본이다. 자동 중지 타이머와 API의 1,800초 유휴 기준을 확인했다.
- src/gameplay/PerfectStreak.ts, src/audio/HandVoices.ts, src/core/AudioMasterClock.ts와 public/sfx/의 두 MP3를 추가했다. 별도 횟수 지정이 없어 PERFECT 첫 입력 연속 10회와 30회에 각 1회로 설정했다. GREAT 이하에서 초기화하고 성공한 홀드 종료와 홀드 틱은 더하지 않는다. 두 음성은 로컬 Kokoro-82M의 af_heart와 am_michael로 합성했다. https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/tree/1939ad2a8e416c0acfeecc08a694d14ef25f2231 및 자료 폴더 voice/MADHAND-Voice.wav 참조.
- ios/Scripts/build.mjs 및 check-xcode.sh와 ios/Tests/smoke.cjs에 모델별 스크립트와 보조 음성 포함 및 음악 25곡 구분 검사를 추가했다. TypeScript noEmit, tests/의 cast-assets, cast-motion, cast-cues, cast-ownership, hand-voices, stage-perspective, laser-rig, wing-asset, effect-purchase-contract, league-rules와 ios/Tests/compat.cjs, project.py 통과. 접지 동작 192개와 스텝의 표본을 검사했다. 변경 전 PC 웹 검사는 cast-finish-proof-202104에 있다.
- APK·AAB·IPA 생성 및 예약, 서명, 실기기, iOS 시뮬레이터, 실제 Duo, 추가 푸시 및 main 반영은 수행하지 않았다. Codemagic은 이 저장소의 권한과 무료 잔여 분을 확인하기 전 실행하지 않는다.
- 구현 커밋 cfda0ce의 공통 FIFO PC 웹 검사 종료 코드 0. F:/ChatGPT_Work/2026-10-28/madhand-codemagic-20261215/voice-cast-proof-211510/test.log에 기록했다. 25단계 초반 자동 연주로 호랑이·엠버 드레이크·불사조와 곰·베이스 임프·프리즘 두 조합 모두 WebGL 2의 캐릭터와 무대 장비 움직임, 보조 음성 2회 재생을 확인했다. 실제 웹 오디오 MADHAND-stage25-live.mp3에서 두 문구를 청취했다. 19종 선택, 숨기기, 잠깐 멈춘 뒤 재생, 처음부터 재생, 빠른 모델 변경, 동작 줄이기, 오프라인 전시실, 부활 포기와 수면 전환을 확인했다. tiger-preview.gif는 꾸미기 화면에서 응원 요청과 콤보 댄스를 한 주기씩 캡처했다. 320px 화면, 출연진 목록과 플레이 화면을 육안으로 확인했다. MADHAND-stage25.mp4와 결과 화면은 시점을 지정한 별도 연출 검사로 한 곡 완주 기록이 아니다.

## 2026-12-16 · MADHAND 메뉴와 iOS 복귀 처리

- 작업 위치는 `C:/Users/seo44/.codex/worktrees/madhand-cm-1215/pulselane`, 브랜치는 `codex/madhand-ios-simulator-20261215`다. `android/`와 기존 `ios/MADHAND.xcodeproj`의 단일 게임 타깃을 유지했다. GitHub의 공통 화면 백업은 `49a1e46`이다. 원 아래 계단에서 시작하는 세 레일, 승인된 폭과 레이저, 날개, 유료 아이템 가격과 판정 시점은 그대로다.
- Antigravity에 기존 로비·출연진·25단계 화면을 보여 주고 제안받은 판정선 밝기, 중복 표시, 버튼 구분, 터치 영역, 부활 안내를 수정했다. 세 언어 문구, 젬 구매 확인·저장 실패 처리, 연습 및 시즌 표시도 점검했다. 게임 메뉴와 Apple 생명주기, 재개 접근성에 대한 코드 재검토에서 추가 수정 요청은 없었다.
- iOS는 앱 비활성, 오디오 중단과 이어폰 분리 시 연주를 멈춘다. 사용자가 탭한 뒤 AudioContext가 실행될 때만 재개한다. 뒤늦은 응답과 중복 탭은 무시한다. 일반 iPhone의 1단계 홈 복귀와 버튼 크기 검사를 XCUITest에 추가했다. Duo는 1·25단계 연주 도중 힌지를 바꾸고 완주를 확인하는 기존 흐름을 유지한다.
- 로컬 Node 검사 19개, TypeScript, iOS 프로젝트 참조, Python 검증기 10개 사례와 Node 재개·생명주기 검사를 통과했다. 시뮬레이터의 실제 연주 결과는 포함하지 않는다. 화면 캡처와 기기별 실행 상태, 최종 커밋은 `F:/ChatGPT_Work/2026-10-28/madhand-antigravity-20261216/QA.md`에 기록한다.
- Codemagic의 해당 저장소 연결과 사용 가능한 무료 25분은 미확인이다. 두 조건을 확인한 경우에만 수동 무서명 검사를 실행한다. 실기기 통화·음성 출력과 구형 iOS, 서명은 별도 확인이 필요하다. 개발 중 APK·AAB 생성, main 반영과 배포는 계속 보류한다.

## 2026-12-16 · Codemagic 첫 실행과 로그인·로비·로딩

- 같은 작업본 `C:/Users/seo44/.codex/worktrees/madhand-cm-1215/pulselane`의 `codex/madhand-ios-simulator-20261215`에서 이어갔다. [첫 검사](https://codemagic.io/app/6b218bb1acc8af0de815c5cb/build/6b218c3850f74aa395779155)는 `4487625`로 10분 59초 실행했다. Xcode 27.2 무서명 시뮬레이터 빌드와 25곡 검사는 성공했고 자동 플레이 검사는 실패했다. 이 실행은 이후 변경을 포함하지 않는다.
- iPhone 17의 녹화와 접근성 정보에서 게스트 진입 후 로비 도달을 확인했다. 투어와 하드코어는 Switch였다. 두 시나리오 모두 기존 검사에서 Button만 찾으면서 중단됐다. Duo는 초기 데이터 이전 실패 후 힌지 요청이 시간 초과됐다. 연주, 개폐, 홈 복귀 성공으로 처리하지 않는다.
- `ffbc1e9`에서 모드 탐색, 첫 화면 촬영, 오류 보고, 첫 부팅 실패 처리, 랭킹 리디렉션 콜백을 수정했다. 임시 Mac에서 검사 시작 전 꺼져 있었던 해당 Duo만 부팅 실패 시 한 번 재시도한다. 로컬 기기와 원래 실행 중인 시뮬레이터는 건드리지 않는다.
- Antigravity 작성 스타일을 `src/ui/frontstage.css`로 통합했다. 기존 로그인 방식과 브랜드, 버튼 동작을 유지하고 실제 곡명과 BPM을 보여 주는 `src/ui/TrackLoading.ts`를 연결했다. 초기 로딩, 게스트, 투어·하드코어 로비, 곡 로딩과 플레이 화면은 수정본으로 다시 확인해야 한다.
- 정적 검사, TypeScript, 공통 계약 19개, iOS Python 사례 12개, 로딩 3개 언어 × 25곡과 Antigravity 코드 재검토를 통과했다. 실행별 증거와 최신 상태는 `F:/ChatGPT_Work/2026-10-28/madhand-antigravity-20261216/Codemagic-run-1.md`에 구분했다. 미통과 상태에서 main 병합이나 배포 금지. 새 APK·AAB 작업은 등록하지 않는다.

## 2026-12-16 계정 인증과 닉네임

- 작업 경로는 `C:/Users/seo44/.codex/worktrees/madhand-cm-1215/pulselane`, 브랜치는 `codex/madhand-ios-simulator-20261215`입니다. 로그인·로비·상점 아트와 연주 무대는 유지합니다. 과거 게스트 입장 안내는 폐기했습니다.
- `src/services/SocialAuthAdapter.ts`, `src/ui/SignIn.ts`, Android MainActivity, iOS LeagueBridge, `server/accounts.mjs`와 `server/social-oauth.mjs`에서 계정 인증과 닉네임 저장을 요구합니다. 미인증·닉네임 미설정·서버 확인 실패 시 입장을 차단합니다. 기존 랭킹 지갑 연결 및 지역별 공급자 설정은 [서버 문서](server/SIGN_IN.md)에 있습니다.
- PC에서 모의 공급자 6종과 서명 거부, 로컬 SQLite API, 닉네임·로그아웃, 계정별 저장과 복구, 25단계 보상·부활, 3개 언어 메뉴, iOS 호스트 이벤트, TypeScript와 iOS 프로젝트 및 Python 12개 사례를 확인했습니다. Android는 Java 소스 문법과 매니페스트만 확인했습니다.
- 수동 확인 자료는 `F:/ChatGPT_Work/2026-10-28/madhand-antigravity-20261216/identity`에 있습니다. 소형 화면 글꼴과 여백 수정 후 Antigravity의 PNG 재검토에 추가 지적이 없었습니다.
- 공급자 운영 키, 반환 주소와 서버 배포는 미확인입니다. 이번 변경으로 실계정 인증·Xcode·Codemagic·실기기·Duo 전환은 실행하지 않았습니다. Debug 시뮬레이터 계정 모의 검사는 실제 소셜 인증과 구분합니다. APK·AAB 빌드, main 병합과 배포는 보류합니다.

## 2026-12-16 호환성 작업 중간 저장 및 Antigravity 인계

- 원본 작업 경로는 `C:/Users/seo44/.codex/worktrees/madhand-cm-1215/pulselane`이고 GitHub 원격은 `JCB-80/pulselane`입니다. 이전 로그인 커밋은 `707ade4`이며 이 인계서가 포함된 커밋은 검증 중간본입니다. 현재 브랜치는 `codex/madhand-ios-simulator-20261215`입니다.
- 사용자 요청에 따라 다음 편집 담당자는 Antigravity입니다. E 드라이브 새 프로젝트 `E:/antigravity_work/MADHAND-20261216-compat/pulselane`에서 별도 브랜치 `antigravity/madhand-compat-20261216`로 이어갑니다. 작업·산출물·임시 캐시를 E 드라이브에 둡니다. 다른 체크아웃과 같은 파일을 동시에 수정하지 않습니다.
- Android API 37, AGP 9.1.1, Gradle 9.3.1 설정과 인셋, 접기·회전, 뒤로 가기, 앱 복귀, WebView 복구를 반영 중입니다. 기존 Android 앱 ID와 서명 경로를 유지합니다. `src/platform/NativeHost.ts`와 `resume.ts`가 두 플랫폼 공통 처리입니다. Android에서는 상점이 계속 표시되어야 합니다.
- `src/ui/AccessNotice.ts`, `SignIn.ts`, `entrance.css`에 실제 접근 항목 첫 안내와 재시도·설정 이동을 추가했습니다. 번들 음원만 사용하므로 알림, 마이크, 미디어 읽기, 위치 등 사용하지 않는 위험 권한을 추가하지 않습니다. 최종 병합 매니페스트와 SDK 요구 사항은 재검사해야 합니다. Apple 로그인과 국가별 계정, 닉네임 필수 조건은 유지합니다.
- iPad 대상과 방향, 메모리 경고, 음원·3D 로드 제한, StoreKit 시뮬레이터용 `ios/Tests/MADHAND.storekit` 및 Debug 전용 로컬 검증을 작성했습니다. 실제 구매·운영 영수증 검증을 완료한 상태가 아닙니다.
- 저장 직전 통과한 검사는 TypeScript 무출력, `ios/Tests/{compat,lifecycle,resume}.cjs`, `tests/{profile-choice,menu-copy}.cjs`, `tests/{accounts,oauth-providers}.mjs`, `ios/Tests/project.py`, Git 공백 검사입니다. PC 웹에서 10개 크기의 안내와 로그인 화면을 캡처했습니다. 캡처 후 계속 버튼을 가운데 정렬했습니다. 테스트용 onStopCalibrate 대역이 없어 뒤로 가기 테스트 중 예외가 발생했습니다. 버튼 수정과 함께 대역을 보완해 재검증해야 하며 기존 캡처를 최종 통과로 사용하지 않습니다.
- Android Lint는 원본과 분리된 `F:/ChatGPT_Work/2026-10-28/madhand-antigravity-20261216/compat/android-lint`의 소스 검사입니다. 첫 공용 대기열 시도는 시간 만료, 재요청 결과 확인 전에는 통과로 표시하지 마세요. APK, AAB, IPA 생성과 기기 설치는 보류합니다. 공용 대기열의 다른 작업 및 잠금은 손대지 않습니다.
- 다음 우선순위는 Android 소스 검사와 UI 회귀 확인, iPad 아이콘·Safe Area 및 StoreKit의 실제 Xcode 컴파일 검증, 메모리 1.5GB 실측과 실패 판정, 네트워크·DB·광고·결제 예외 검사, 제조사 제약 검토, GPT와 독립 교차검사입니다. 현재 수동 Codemagic 설정은 iPhone·Duo 중심입니다. iPad·소형 기기 보강 및 Xcode Cloud 서명·Archive 확인 절차는 미완료입니다. 이전 Codemagic 실행은 이 커밋의 증거가 아닙니다. 무료 사용량과 권한, 서명, 실제 OAuth는 검증하지 못했습니다. 무오류·전 기종 호환을 단정하지 않습니다.
- 로비·상점·게임 무대·계단에서 시작하는 3레일 등 승인한 디자인, 사용자 저장 기록, Android·iOS 분리 구조를 유지합니다. 실기기, APK·AAB 생성, 유료 실행, 인증 정보 추가, 권한 확대, main 병합, 외부 배포·스토어 업로드는 하지 않습니다. 공유 실행 지침은 `I:/Projects/AGENTS.md` 및 `I:/Projects/_shared/ai/RESOURCE_COORDINATION.md`입니다.
