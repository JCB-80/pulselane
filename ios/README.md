# MADHAND for iPhone

Swift와 UIKit으로 구성한 앱에 WKWebView를 넣어 공통 게임 엔진을 실행합니다. 20곡 투어와 5곡 하드코어, 채보와 무대는 앱에 들어갑니다. 첫 실행 때 별도 음원 서버에 연결할 필요가 없습니다.

## 빌드 선택

| 실행 구성 | 대상 | 개발 환경 |
| --- | --- | --- |
| `MADHAND` | iOS 15 이상. 창 크기에 맞춰 조정합니다. Duo의 실제 접기·펼치기 검증은 별도입니다. | Duo 전 화면 대응에는 iOS 27.1 이상 SDK를 사용합니다. |
| `MADHAND-Legacy` | iOS 12부터. iPhone 6와 6 Plus는 최신 iOS 12 업데이트에서 확인합니다. | macOS Sonoma와 Xcode 15.4의 개발용 별도 빌드입니다. |

기준은 [Apple Xcode 지원 범위](https://developer.apple.com/xcode/system-requirements/), [iPhone Duo 화면 전환](https://developer.apple.com/iphone-duo/prepare/), [Apple의 iOS 12 지원 기기](https://support.apple.com/en-us/100100)입니다. 현재 SDK용 배포 파일 하나로 iOS 12까지 지원할 수 없습니다. 구형 구성은 별도 서명이 필요하고, 최신 App Store 제출용 빌드와 구분합니다.

## Codemagic에서 iPhone 없이 확인하기

저장소 루트의 [codemagic.yaml](../codemagic.yaml)에 수동 워크플로 `madhand-simulator`가 있습니다. 기존 `MADHAND.xcodeproj`의 `MADHAND` 스킴과 `MADHANDUITests` 테스트 타깃을 사용합니다. 앱 타깃은 하나입니다. Apple 팀, 인증서 및 App Store Connect 계정은 사용하지 않습니다.

### 실행 전

- [개인 계정 무료 M2 사용량](https://docs.codemagic.io/billing/pricing/)과 계정의 이번 달 실제 잔여 시간을 확인합니다. 최대 25분이 무료 범위에 들어가고, 다른 진행 중인 실행을 고려해도 과금되지 않는 경우에만 시작합니다. 시간 상한은 무료 잔액을 보장하지 않습니다.
- GitHub 권한은 `JCB-80/pulselane` 하나로 한정합니다. 소스 브랜치와 SHA를 확인한 다음 해당 브랜치의 `madhand-simulator`를 수동으로 선택합니다. 자동 빌드, 결제, 서명, 배포 연동은 사용하지 않습니다.
- [Codemagic의 Xcode 27.2 이미지](https://docs.codemagic.io/specs-macos/xcode-27-2/)에서 Mac mini M2를 사용합니다. 공통 게임과 음원을 준비한 다음 [무서명 Simulator 빌드](https://docs.codemagic.io/yaml-code-signing/ios-simulator-builds/)와 XCUITest를 실행합니다.

### 확인 범위

1. `build-for-testing`으로 Debug 앱을 만들고 플랫폼, 번들 ID, 게임 리소스와 25개 음원 해시를 검사합니다.
2. 일반 iPhone과 iPhone Duo의 시뮬레이터를 별도로 선택합니다. Duo가 없으면 다른 모델로 대체하지 않습니다. 한 모델이 없어도 다른 모델의 결과를 수집하고 전체 검사는 실패로 끝냅니다.
3. 시뮬레이터 전용 모의 Apple 인증, 닉네임 설정과 로비, 설정, 로컬 기록, 상점과 스튜디오, 1단계와 25단계 자동 연주를 검사합니다. 일반 iPhone에서는 1단계 연주 중 홈 화면을 거쳐 앱으로 돌아옵니다. 콤보가 2.5초간 멈추고 ‘이어서 연주’를 누른 뒤 증가하는지 확인합니다. 25단계에서는 회전과 로비 복귀를 검사합니다. 로그인, 연주, 닫기, 나가기와 재개 버튼의 화면상 크기도 확인합니다. Duo에서는 두 곡 모두 화면 전환과 완주 결과까지 확인합니다.
4. Debug 시뮬레이터에만 적용되는 실행 변수를 사용합니다. XCUITest는 임시 저장소를 사용하며 운영 랭킹에 연결하지 않습니다. 마지막 곡은 테스트 진행 기록으로 엽니다.
5. 빌드 산출물에서 `run.json`, 모델별 테스트 요약 및 화면 캡처를 확인합니다. 실행 ID, 소스 SHA, 모델과 런타임, 빌드와 각 기기의 결과를 따로 기록합니다. 두 모델의 UI 검사와 Android 회귀 결과를 확인하기 전에는 main에 병합하지 않습니다.

### iPhone Duo에서 연주 중 화면 전환 검사

- Codemagic의 일회성 Mac에서 [Meta idb 1.7.8](https://github.com/meta/idb/releases/tag/v1.7.8)의 CLI와 companion을 내려받고 SHA-256을 대조합니다. 워크플로는 두 도구를 임시 폴더에만 준비합니다. 설치 실패나 [hinge 명령](https://fbidb.io/idb/commands/) 미지원은 검사 실패로 기록합니다.
- XCUITest가 연주를 시작하면 같은 시뮬레이터의 힌지를 0도 → 180도 → 0도로 바꿉니다. 각도 측정값이 목표에서 5도를 초과해 벗어나거나 실제 웹 화면 넓이가 충분히 늘지 않거나 원래 크기로 복귀하지 않으면 통과하지 않습니다. 힌지 검사는 화면 회전과 별개입니다.
- 자동 연주가 이어지는 동안 오디오 시계와 진행률, 점수와 콤보가 증가하고 세 레일 중앙의 판정 영역이 가려지지 않아야 합니다. 중단, 곡 재시작, 페이지 재생성, 점수·콤보 감소를 확인합니다. XCUITest에서 두 곡 모두 ALL PERFECT 결과까지 기다립니다.
- `duo-stage-1.json`, `duo-stage-25.json`에 각도와 단계별 측정값을 저장합니다. 기기별 화면 캡처, XCTest 결과와 함께 확인합니다. `fold_unfold`는 양쪽 연주와 힌지 검증이 모두 성공해야 `passed`가 됩니다. 테스트 계측은 Debug 시뮬레이터용 실행 변수와 CI 전용 스크립트가 함께 있을 때만 작동합니다.
- `python3 -B ios/Tests/test_duo.py`는 판별 로직만 검사합니다. `MADHAND_WEB="$PWD/ios/Web" node ios/Tests/smoke.cjs --duo-viewport`는 헤드리스 브라우저에서 화면 크기를 바꿔 두 곡을 재생합니다. 이 검사에는 힌지 측정값이 없어서 실제 Duo 통과로 기록할 수 없습니다.

실제 스피커 출력과 손 입력 지연, 반쯤 접은 상태, Duo 회전, iOS 12, 실기기, Apple 개발자 팀 갱신, 서명·배포·결제는 이 워크플로의 확인 범위 밖입니다. 필요하면 [Apple Device Hub](https://developer.apple.com/documentation/xcode/interacting-with-your-app-in-device-hub)에서 추가 자세와 멀티태스킹을 재현합니다.

## 준비와 실행

저장소 전체를 체크아웃합니다. Node.js 22.18 이상과 libmp3lame을 사용할 수 있는 FFmpeg가 필요합니다. FFmpeg 실행 경로는 `FFMPEG` 환경 변수로 지정할 수 있습니다.

저장소 루트에서 아래 명령을 실행합니다.

```sh
npm ci
npm run test:ios
node ios/Tests/resume.cjs
node ios/Tests/lifecycle.cjs
node tests/menu-copy.cjs
npm run build:ios
```

빌드가 끝나면 [MADHAND.xcodeproj](MADHAND.xcodeproj)를 열고 기기에 맞는 실행 구성을 선택합니다. 실기기에는 서명이 필요합니다. 기본 번들 ID는 `com.haman.madhand`이며, 정식 배포 전에 소유한 App ID와 서명 팀을 확인하세요. 개인 인증서와 키는 저장소에 올리지 않습니다.

게임 소스나 음원이 바뀌면 `npm run build:ios`를 다시 실행합니다. Xcode가 `Web` 폴더를 앱 리소스에 복사합니다. 변경되지 않은 음원은 원본과 출력의 SHA-256을 대조해 재사용합니다. 출력이 없거나 해시가 바뀌면 다시 변환합니다. 재생 길이가 원본 설정과 0.1초 이상 다르면 패키지 준비를 중단합니다.

Mac의 서명 없는 컴파일 검사도 루트에서 실행할 수 있습니다. 레거시 검사는 Xcode 15.4가 선택된 환경에서 실행합니다.

```sh
sh ios/Scripts/check-xcode.sh
sh ios/Scripts/check-xcode.sh legacy
```

## 플레이 방식

- 창의 실제 안전 영역을 기준으로 레일과 터치 영역을 함께 조정합니다. 펼친 가로 화면에서는 양쪽에 곡 정보와 점수·콤보가 표시됩니다. 회전과 화면 크기 변경만으로 게임을 다시 로드하지 않습니다.
- iOS 12의 Touch Events는 최신 기기의 Pointer Events와 같은 판정 코드를 사용합니다. WebGL 2가 없으면 Canvas로 전환합니다. 이 경우 고급 3D 연출은 제한됩니다.
- 오디오 중단이나 백그라운드 전환 뒤에는 화면을 눌러 재개합니다. 이어지는 노트를 준비할 수 있도록 최대 0.75초 전부터 다시 들려주며 이미 판정한 노트에는 중복 점수를 지급하지 않습니다.
- 모든 곡을 MP3로 준비합니다. 곡을 열 수 없으면 재시도할 수 있고, 다른 음악을 대신 재생하지 않습니다. 게임 기록은 앱의 웹 데이터 저장소에 남습니다. Android 기기와 프로필을 자동으로 합치지 않습니다.
- 실사용 앱은 서버 인증과 닉네임 저장을 모두 마친 계정만 입장할 수 있습니다. 로그인과 연주 시작에는 네트워크가 필요합니다. 결제와 보상형 광고의 iOS 실서비스 연동은 아직 검증되지 않았습니다.
- [계정 로그인 설정](../server/SIGN_IN.md)을 확인하세요. Debug 시뮬레이터의 테스트 계정은 실제 공급자 로그인이나 실기기 검증을 대신하지 않습니다.

## 검증

`npm run test:ios`는 멀티터치와 프레임 크기, 순위 응답 처리를 검사합니다. `resume.cjs`와 `lifecycle.cjs`는 통화나 화면 전환을 가정해 지연된 재개 응답, 중복 탭, 곡 로드 실패와 재시도를 검사합니다. `menu-copy.cjs`는 한국어·영어·일본어로 생성된 안내문과 보상표를 확인합니다. `python3 ios/Tests/project.py`는 프로젝트 참조와 리소스를 정적으로 확인합니다. 웹 화면 검사는 별도 설치된 Playwright와 헤드리스 Chromium 및 WebKit을 사용합니다. 테스트는 임시 브라우저와 루프백 서버에서 실행하며 실제 계정과 랭킹 서버에 접속하지 않습니다. Windows용 WebKit에 Web Audio가 없으면 화면 및 오류 안내만 검증하고 음악 재생은 로그에 `SKIP`으로 표시합니다.

```sh
MADHAND_WEB="$PWD/ios/Web" node ios/Tests/smoke.cjs
```

Playwright가 외부에 설치되어 있으면 `NEON_PLAYWRIGHT_MODULE`로 모듈 경로를 지정합니다. `NEON_CHROME_EXECUTABLE`과 `NEON_WEBKIT_EXECUTABLE`로 실행 파일을 지정할 수 있습니다. `NEON_QA_OUTPUT_ROOT`로 결과 폴더를 변경할 수 있습니다.

### 출하 전 기기 확인

1. iPhone 6에서 1단계, 3개 레일 동시 입력, 플릭, 긴 노트, 곡 전환과 재실행 후 기록 유지를 확인합니다. 최신 iPhone에서는 동일한 과정을 WebGL 2 연출과 함께 확인합니다.
2. Duo에서 25단계 연주 중 접기, 펼치기, 양방향 회전을 반복합니다. 음악과 점수의 연속성, 판정선과 화면 보호 영역, 콤보와 레일 터치 위치를 확인합니다.
3. 전화, 오디오 출력 변경, 잠금과 복귀, 네트워크 단절, 부활과 정산을 확인합니다. 로컬 브라우저 검사는 이 과정을 대신하지 않습니다.
