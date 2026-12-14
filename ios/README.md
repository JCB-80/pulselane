# MADHAND for iPhone

Swift와 UIKit으로 구성한 앱에 WKWebView를 넣어 공통 게임 엔진을 실행합니다. 20곡 투어와 5곡 하드코어, 채보와 무대는 앱에 들어갑니다. 첫 실행 때 별도 음원 서버에 연결할 필요가 없습니다.

## 빌드 선택

| 실행 구성 | 대상 | 개발 환경 |
| --- | --- | --- |
| `MADHAND` | iOS 15 이상. iPhone Duo의 접힘과 펼침에 맞춰 크기를 변경합니다. | Duo 전 화면 대응에는 iOS 27.1 이상 SDK를 사용합니다. |
| `MADHAND-Legacy` | iOS 12부터. iPhone 6와 6 Plus는 최신 iOS 12 업데이트에서 확인합니다. | macOS Sonoma와 Xcode 15.4의 개발용 별도 빌드입니다. |

기준은 [Apple Xcode 지원 범위](https://developer.apple.com/xcode/system-requirements/), [iPhone Duo 화면 전환](https://developer.apple.com/iphone-duo/prepare/), [Apple의 iOS 12 지원 기기](https://support.apple.com/en-us/100100)입니다. 현재 SDK용 배포 파일 하나로 iOS 12까지 지원할 수 없습니다. 구형 구성은 별도 서명이 필요하고, 최신 App Store 제출용 빌드와 구분합니다.

## 준비와 실행

저장소 전체를 체크아웃합니다. Node.js 22.18 이상과 libmp3lame을 사용할 수 있는 FFmpeg가 필요합니다. FFmpeg 실행 경로는 `FFMPEG` 환경 변수로 지정할 수 있습니다.

저장소 루트에서 아래 명령을 실행합니다.

```sh
npm ci
npm run test:ios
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
- 게스트 프로필, 보유 젬으로 꾸미기, 기존 시즌 서버의 HTTPS 요청 경로를 포함합니다. 서버 응답이 없으면 로컬 연주로 진행합니다. Apple 계정 로그인, App Store 결제와 보상형 광고는 연동 전이며, 활성화된 상품이나 혜택을 가장하지 않습니다.

## 검증

`npm run test:ios`는 멀티터치와 프레임 크기, 순위 응답 처리를 검사합니다. `python3 ios/Tests/project.py`는 프로젝트 참조와 리소스를 정적으로 확인합니다. 웹 화면 검사는 별도 설치된 Playwright와 헤드리스 Chromium 및 WebKit을 사용합니다. 테스트는 임시 브라우저와 루프백 서버에서 실행하며 실제 계정과 랭킹 서버에 접속하지 않습니다. Windows용 WebKit에 Web Audio가 없으면 화면 및 오류 안내만 검증하고 음악 재생은 로그에 `SKIP`으로 표시합니다.

```sh
MADHAND_WEB="$PWD/ios/Web" node ios/Tests/smoke.cjs
```

Playwright가 외부에 설치되어 있으면 `NEON_PLAYWRIGHT_MODULE`로 모듈 경로를 지정합니다. `NEON_CHROME_EXECUTABLE`과 `NEON_WEBKIT_EXECUTABLE`로 실행 파일을 지정할 수 있습니다. `NEON_QA_OUTPUT_ROOT`로 결과 폴더를 변경할 수 있습니다.

### 출하 전 기기 확인

1. iPhone 6에서 1단계, 3개 레일 동시 입력, 플릭, 긴 노트, 곡 전환과 재실행 후 기록 유지를 확인합니다. 최신 iPhone에서는 동일한 과정을 WebGL 2 연출과 함께 확인합니다.
2. Duo에서 25단계 연주 중 접기, 펼치기, 양방향 회전을 반복합니다. 음악과 점수의 연속성, 판정선과 화면 보호 영역, 콤보와 레일 터치 위치를 확인합니다.
3. 전화, 오디오 출력 변경, 잠금과 복귀, 네트워크 단절, 부활과 정산을 확인합니다. 로컬 브라우저 검사는 이 과정을 대신하지 않습니다.
