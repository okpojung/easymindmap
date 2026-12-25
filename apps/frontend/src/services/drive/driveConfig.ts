// Google Drive 연동 설정 (Cloud 판).
//  - 클라이언트 ID·Picker 키는 **브라우저에 공개되는 값**이다(비밀번호 아님). OAuth 클라이언트는 승인된 자바스크립트 원본,
//    API 키는 HTTP 리퍼러로 제한해 이 앱 주소에서만 쓰이게 한다.
//  - 빌드 때 VITE_GOOGLE_DRIVE_* 로 덮어쓸 수 있다. 비어 있으면 Drive 메뉴가 "설정 없음"으로 보인다.
//  - 권한은 drive.file 하나 — 이 앱이 만들었거나 사용자가 선택 창에서 고른 파일·폴더만 다룬다.
const env = ((import.meta as unknown as { env?: Record<string, string | undefined> }).env) ?? {};

export const DRIVE_CLIENT_ID: string = env.VITE_GOOGLE_DRIVE_CLIENT_ID || '909969135102-h89b269bdb482qiebrpoi5tc416irko8.apps.googleusercontent.com';
export const DRIVE_PICKER_KEY: string = env.VITE_GOOGLE_DRIVE_PICKER_KEY || 'AIzaSyB6YVwWBnofMC39jOuSYNix5pu9p5Dzm64';
/** Google Cloud 프로젝트 번호 (Picker 의 appId) */
export const DRIVE_APP_ID: string = env.VITE_GOOGLE_DRIVE_APP_ID || '909969135102';

export function driveConfigured(): boolean {
  return ![DRIVE_CLIENT_ID, DRIVE_PICKER_KEY, DRIVE_APP_ID].some(v => !v || v.startsWith('__'));
}