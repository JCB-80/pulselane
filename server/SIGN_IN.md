# MADHAND 계정 로그인

## 입장 규칙

신규 계정은 로그인 서비스 인증과 서버의 닉네임 저장을 모두 마쳐야 로비가 열립니다. 닉네임은 1~16자입니다. 첫 글자를 문자나 숫자로 정하고 공백과 마침표, 밑줄, 붙임표를 함께 쓸 수 있습니다. 기존 계정은 저장한 닉네임으로 입장합니다. 프로필 메뉴에서 이름을 바꾸거나 로그아웃할 수 있습니다.

이전 기기 프로필의 로그인 표시와 예전 랭킹 토큰만으로는 입장할 수 없습니다. 처음 이름을 등록할 때 같은 기기에 남은 유효한 랭킹 토큰으로 아직 연결되지 않은 지갑만 한 번 이어받습니다. 기기 내 기존 저장 슬롯은 첫 로그인 계정에 연결하고 이후 계정마다 별도 슬롯을 사용합니다. 공급자가 다르면 별도 계정입니다. 이메일이나 닉네임으로 자동 합치지 않습니다. 로컬 스테이지 기록과 젬의 기기 간 동기화는 제공하지 않습니다.

## 운영 환경

서버 프로세스에만 아래 환경 변수를 주입합니다. 저장소, 웹 번들, 앱, 로그에 값이 들어가면 안 됩니다. 등록된 ID나 비밀값이 없는 방식으로 로그인하면 오류를 표시하고 입장을 차단합니다.

| 서비스 | 표시 지역 | 서버 변수 | 사용 정보 |
|---|---|---|---|
| [Apple](https://developer.apple.com/help/account/capabilities/configure-sign-in-with-apple-for-the-web/) | 전체 | `MADHAND_APPLE_ID`, `MADHAND_APPLE_SECRET` | Services ID와 유효한 서명된 client secret JWT. 만료 전 교체 |
| [Google](https://developers.google.com/identity/openid-connect/openid-connect) | 전체 | `MADHAND_GOOGLE_ID`, `MADHAND_GOOGLE_SECRET` | 웹 클라이언트, openid |
| [카카오](https://developers.kakao.com/docs/latest/ko/kakaologin/rest-api) | KR | `MADHAND_KAKAO_ID`, `MADHAND_KAKAO_SECRET` | REST API 키와 클라이언트 시크릿. 회원번호만 사용 |
| [LINE](https://developers.line.biz/en/docs/line-login/integrate-line-login/) | JP, TW, TH, ID | `MADHAND_LINE_ID`, `MADHAND_LINE_SECRET` | 채널 ID와 시크릿, profile |
| [Telegram](https://core.telegram.org/bots/telegram-login) | ID, RU, UA, KZ, UZ, 기타 지역 | `MADHAND_TELEGRAM_ID`, `MADHAND_TELEGRAM_SECRET` | Login 클라이언트, openid |
| [Discord](https://docs.discord.com/developers/topics/oauth2) | 기타 지역 | `MADHAND_DISCORD_ID`, `MADHAND_DISCORD_SECRET` | OAuth2 애플리케이션, identify |

표시 지역은 기기의 지역 설정 또는 브라우저 언어 태그를 따릅니다. 기타 지역은 표에 국가 코드가 없는 경우에 적용하는 기본 조합입니다. 국가별 이용률 순위나 접속 가능 여부를 판별하지 않습니다.

각 서비스에 등록할 반환 주소는 다음과 같습니다.

```text
https://programs.hamankorea.me/pulselane/api/league/auth/callback/apple
https://programs.hamankorea.me/pulselane/api/league/auth/callback/google
https://programs.hamankorea.me/pulselane/api/league/auth/callback/kakao
https://programs.hamankorea.me/pulselane/api/league/auth/callback/line
https://programs.hamankorea.me/pulselane/api/league/auth/callback/telegram
https://programs.hamankorea.me/pulselane/api/league/auth/callback/discord
```

- 웹 게임의 반환 경로는 `https://programs.hamankorea.me/pulselane/`입니다. 역방향 프록시는 `/pulselane/api/league`의 JSON POST와 `/pulselane/api/league/auth/` 하위의 GET을 같은 프로세스에 전달하고 앞의 `/pulselane`만 제거합니다. 쿠키와 리디렉션을 유지하고 쿼리, 인증 헤더, 요청 본문을 로그에 남기지 않습니다.
- [iOS 시스템 인증 창](https://developer.apple.com/documentation/authenticationservices/aswebauthenticationsession)과 Android의 외부 브라우저에는 1회용 시작 주소만 전달합니다. 앱은 `com.haman.neonbounce.login://callback/`으로 돌려받은 일회용 교환권과 앱에 남은 별도 확인값을 함께 제시합니다. 앱용 세션 토큰은 반환 주소에 넣지 않습니다.
- 인증 요청은 5분, 교환권은 60초 안에 사용합니다. 진행 중인 요청은 서버 메모리에만 보관하므로 프로세스가 재시작되면 로그인을 다시 시도합니다. 세션은 30일 동안 유효하고 같은 계정으로 다시 로그인하면 이전 세션은 무효가 됩니다. SQLite에는 공급자별 회원 식별자와 세션 토큰의 해시만 저장하며 외부 액세스 토큰은 보관하지 않습니다.
- 기존 클라이언트의 익명 가입은 차단됩니다. 실제 적용 전 대상 서비스의 반환 주소, HTTPS 경로, 로그인 키, 업데이트 순서와 기존 DB 백업을 확인합니다.

## 검사

`node tests/accounts.mjs`는 로컬 HTTP와 SQLite를 사용하며 외부 서비스의 응답만 모의합니다. `node tests/oauth-providers.mjs`는 여섯 공급자의 형식과 임시 서명 검증을 검사합니다. `node tests/profile-choice.cjs`는 계정 전환과 기기 저장 기록을 확인합니다. 이 검사에는 실제 계정 로그인, 서명된 앱, 실기기 인증 복귀가 포함되지 않습니다.
