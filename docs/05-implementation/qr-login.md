# EMM Cloud QR 로그인 개발 후보

기본 비활성. 기존 로그인, 프로필의 ARS 인증, 게스트/Solo는 그대로다. 테스트 전용 설정 없이 개발·운영 환경에 자동 반영하지 않는다.

1. 기존 방식으로 로그인해서 프로필에 한국 휴대폰 번호를 ARS 인증하고, **휴대폰 QR 로그인 허용**을 켠다. 같은 번호가 인증된 계정이 둘 이상이라면 로그인하지 않는다. 번호를 변경·재인증하면 다시 허용해야 한다.
2. 로그아웃한 PC에서 **QR로 로그인**을 누른다. PC에만 있는 만료·일회용 승인 요청은 QR에 들어가지 않는다. QR을 읽은 휴대폰만 승인할 수 있고 세션은 처음 요청한 PC에만 반환된다.
3. Baro 스캐너는 최초 사용 때 ARS2FA APP 인증과 기존 Baro 로그인 번호가 같은지 확인한 후에만 저장한 기기 자격증명을 사용할 수 있다. 앱은 해당 자격증명과 번호를 고정된 EMM API로 HTTPS 전송한다. 번호 또는 QR만으로 인증하지 않는다. PC의 3자리 코드를 앱 내 EMM 페이지에 입력한다. 3회 실패 또는 3분 만료 시 새 QR이 필요하다.
4. 기본 카메라로 스캔한 휴대폰은 동일 QR 링크를 연 뒤 EMM에서 인증한 번호를 입력하고 **ARS 인증**을 누른다. ARS2FA의 정상·미만료 0507 발신 링크가 돌아오면 번호를 채워 전화 앱을 연다. 브라우저가 자동 열기를 제한하면 **전화 앱 열기** 버튼을 누른다. 실제 발신은 시스템 전화 앱에서 확인한다. ARS2FA는 PC 세션 생성에 `expected_phone`을 요구하며 통화 연결 후 공급자가 `pc_code`를 반환한다. 공급자 예시는 4자리다. 공급자가 3자리 출력을 제공한다는 확인 전에는 자릿수를 변환하지 말고 받은 그대로 표시한다. 번호 입력 없는 PC 모드는 공개 계약에서 지원되지 않는다.

참조: [ARS2FA 개발자 가이드](https://ars2fa.baro.me/docs)의 `/v1/ars/sessions`, `/v1/ars/sessions/status`와 [ARS2FA 공개 저장소](https://github.com/okpojung/ars2fa). 브라우저 팝업, 휴대폰 페이지, 앱의 자체 성공 플래그를 서버 인증 결과로 인정하지 않는다. 공급자 상태를 서버에서 확인하고 인증된 국내 전화번호를 비교한다. 이메일 확인 여부·관리자·SSO/미지원 계정·GoTrue MFA 요소를 서버에서 확인한다. QR 테이블에는 전화번호 원문이나 GoTrue 세션을 저장하지 않는다. 기기 자격증명은 30일 전에 만료된다.

## 개발 활성화 체크리스트 (운영 적용 전 별도 검토)

- 앱 DB 백업 후 `apps/api/database/deltas/2026-12-07-qr-login.sql` 적용. 모든 QR 테이블의 브라우저 역할 권한 거부 확인.
- `AUTH_MODE=supabase`, 정상 `GOTRUE_URL`, `SUPABASE_JWT_SECRET`, `QR_LOGIN_ORIGIN`(등록된 고정 HTTPS Origin), 독립적으로 생성한 `QR_LOGIN_SECRET`(32바이트 이상), `QR_LOGIN_ENABLED=true`. 원래 비밀값을 QR 공유 코드로 재활용하지 않는다.
- 카메라: 승인된 Web 앱과 Origin에 연결된 `ARS2FA_API_KEY`, `ARS2FA_SITE_KEY` 필요. WEB 키는 `/v1/ars/sessions` 인증에서 지원되지 않는다. `/v1/widget/sessions`와 일회용 위젯 세션 상태를 이용해 통화를 연결하고, 로그인 직전 `/v1/widget/verify`를 `consume:true`로 서버에서 호출한다. 세션·Origin·QR 로그인 목적·완료 시각·번호를 대조하며, 위젯 표시 상태만으로 로그인시키지 않는다.
- Baro: `QR_LOGIN_BARO_ARS_KEY`, `QR_LOGIN_BARO_NAME`, `QR_LOGIN_BARO_PACKAGE` 및/또는 `QR_LOGIN_BARO_BUNDLE`에 해당 앱의 승인된 개발 정보가 필요하다. 키는 EMM 서버에만 둔다. 이 EMM 연동은 ARS2FA APP 세션을 새로 만들며, 1차 ARS 인증 데이터를 로컬에서 가져오는 레거시 증빙을 신뢰하지 않는다.
- 개발 단말에서 Android/iOS 빌드, 카메라와 보안 저장소, 가입·프로필 검증의 회귀, 실제 PC/APP ARS API 및 GoTrue 세션 교환, MFA와 계정 변경 경합을 확인한다. GoTrue 개발 후보는 공식 관리자 magic-link 발급 및 즉시 서버 교환을 사용한다. 같은 이메일의 동시 변경 및 기존 OTP와의 상호작용까지 검토하기 전 운영에서는 켜지 않는다.
- 모의 API와 격리 DB: API 빌드 후 `EMM_TEST_PGLITE`를 설치한 PGlite 모듈 파일 경로로 설정하고 `node --test test/qr-login.test.mjs` 실행. 테스트는 외부 공급자에게 요청하거나 전화를 걸지 않는다.

- 관리자 계정의 일반 문서함 QR 로그인은 배포가 `QR_LOGIN_ALLOW_ADMINS=true` 로 명시할 때만 허용(2026-12-13 운영 반영). 계정별 명시적 동의, MFA 제한, ARS 검증은 유지하며 QR 세션은 관리자 콘솔의 비밀번호 단계로 쓰지 못한다.
- 통화 뒤 휴대폰 복귀(2026-12-14): 카메라 경로의 휴대폰은 ARS2FA 발신 페이지(`/m/ars/…`)에서 전화를 걸고, 인증이 끝나면 그 페이지가 `return_url`(`<QR_LOGIN_ORIGIN>/auth/qr/approve#done=pc`)로 돌아온다. EMM 승인 페이지는 완료 안내만 보이고 4초 뒤 EMM 홈으로 이동한다. 복귀 주소에서 아무것도 신뢰하지 않는다(PC 세션은 서버의 `/v1/widget/verify` 로만 발급). ARS2FA 는 등록 Origin 과 같은 https 주소만 받고, 이전 ARS2FA 빌드는 알 수 없는 필드를 거부하므로 EMM 은 `QR_LOGIN_PC_RETURN=on` 일 때만 보낸다(ARS2FA 배포 뒤 켠다).
