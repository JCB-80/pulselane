# MADHAND · 미친손

같은 25곡과 채보를 사용하는 Android 및 iPhone 리듬 게임입니다. 한국어 앱 이름은 **미친손**, 영문 로고는 **MADHAND**입니다.

| 경로 | 내용 |
| --- | --- |
| [android/](android/) | Android Studio 프로젝트, Gradle, Android 기기 연동 |
| [ios/](ios/) | iPhone용 Xcode 프로젝트, 구형 기기용 실행 구성, 화면 전환 및 오디오 처리 |
| [src/](src/) | 3개 레일, 판정, 연주 시계, HUD, 꾸미기, 3D 및 Canvas 렌더러 |
| [public/](public/) | 공통 원본 음원과 무대 그래픽 |
| [server/](server/) | 시즌 순위 및 코인 정산 서버 |

두 플랫폼은 저장소 전체를 기준으로 빌드합니다. 공통 게임 소스와 대용량 음원을 한 곳에서 관리합니다. 플랫폼별 실행 파일, 생성한 음원 사본, 개인 서명 파일은 Git에 포함하지 않습니다.

## Android

저장소 루트에서 `npm ci`와 `npm run build`를 실행합니다. [Android 프로젝트](android/)에서 빌드하면 `syncWebAssets`가 `dist/`의 내용을 앱에 포함합니다. 기존 Android 패키지 ID와 저장 키를 유지합니다.

## iPhone

[수동 Codemagic 검사](codemagic.yaml)와 [실행 조건 및 기기별 확인 범위](ios/README.md)를 참고하세요. `npm run build:ios`가 iOS 전용 음원과 화면을 `ios/Web/`에 준비합니다. Xcode에서 `MADHAND` 또는 `MADHAND-Legacy` 구성을 선택합니다.
