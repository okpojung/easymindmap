import { ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { sign } from 'jsonwebtoken';
import { adminQrEnabled } from '../common/auth/admin-qr-policy';

export const fail = () => new UnauthorizedException('QR login could not be verified');
export class QrAccountPolicyError extends UnauthorizedException {
  constructor(readonly restriction: 'administrator' | 'mfa' | 'account') { super('QR login is not available for this account'); }
}
export const unavailable = () => new ServiceUnavailableException('QR login unavailable');
export const phoneOf = (v: unknown) => typeof v === 'string' && /^(010[0-9]{8}|\+8210[0-9]{8})$/.test(v)
  ? v.replace(/^\+82/, '0') : null;
const arsId = (v: unknown): v is string => typeof v === 'string' && /^ars_[A-Za-z0-9_-]{10,80}$/.test(v);
const ARS = 'https://ars2fa.baro.me';
export type MobilePlatform = 'ANDROID' | 'IOS';
export class QrProviders {
  constructor(private readonly env = process.env, private readonly request = fetch) {}
  private async json(url: string, init: RequestInit) {
    try {
      const r = await this.request(url, { ...init, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(6000) });
      if (!r.ok) throw Error();
      const v = await r.json();
      if (typeof v !== 'object' || v === null) throw Error();
      return v;
    } catch { throw unavailable(); }
  }
  get origin() {
    try { const v = this.env.QR_LOGIN_ORIGIN ?? ''; return new URL(v).origin === v && v.startsWith('https://') ? v : ''; }
    catch { return ''; }
  }
  private arsClient(platform: MobilePlatform) {
    const appId = platform === 'ANDROID' ? this.env.QR_LOGIN_BARO_PACKAGE : this.env.QR_LOGIN_BARO_BUNDLE;
    return { apiKey: this.env.QR_LOGIN_BARO_ARS_KEY, fields: { client_platform: platform, mobile_app_name: this.env.QR_LOGIN_BARO_NAME,
      ...(platform === 'ANDROID' ? { package_name: appId } : { bundle_id: appId }) } };
  }
  get cameraReady() { return Boolean(this.env.ARS2FA_API_KEY && /^pk_[A-Za-z0-9_-]{16,64}$/.test(this.env.ARS2FA_SITE_KEY ?? '')); }
  get baroReady() { return Boolean(this.env.QR_LOGIN_BARO_ARS_KEY && this.env.QR_LOGIN_BARO_NAME && (this.env.QR_LOGIN_BARO_PACKAGE || this.env.QR_LOGIN_BARO_BUNDLE)); }
  private async ars(endpoint: string, fields: object, platform: MobilePlatform) {
    const conf = this.arsClient(platform);
    if (!conf.apiKey || Object.values(conf.fields).some(v => !v)) throw unavailable();
    return this.json(ARS + '/v1/ars/sessions' + endpoint, { method: 'POST', headers: { Authorization: 'Bearer ' + conf.apiKey,
      'Content-Type': 'application/json' }, body: JSON.stringify({ ...conf.fields, ...fields }) });
  }
  /**
   * Page the phone comes back to after the ARS2FA call page reports a verified call (2026-12-14).
   * ARS2FA rejects unknown fields, so this is sent only where the provider build accepts `return_url`
   * (QR_LOGIN_PC_RETURN=on). The approval page shows the done screen for `#done=pc` and moves on.
   */
  get pcReturnUrl() { return this.env.QR_LOGIN_PC_RETURN === 'on' && this.origin ? this.origin + '/auth/qr/approve#done=pc' : ''; }
  async beginPc(phone: string) {
    if (!this.cameraReady || !this.origin) throw unavailable();
    const back = this.pcReturnUrl;
    const r = await this.json(ARS + '/v1/widget/sessions', { method: 'POST', headers: { Origin: this.origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ site_key: this.env.ARS2FA_SITE_KEY, country_code: '82', phone, purpose: 'EasyMindMap QR login', ...(back ? { return_url: back } : {}) }) });
    const widget = typeof r.popup_url === 'string' && /^https:\/\/ars2fa\.baro\.me\/w\/pc\/([A-Za-z0-9_-]{20,40})$/.exec(r.popup_url);
    if (!arsId(r.session_id) || !widget) throw unavailable();
    return r.session_id + '.' + widget[1];
  }
  async pcDial(binding: string) {
    const state = await this.widgetState(binding);
    const dial = typeof state.r.dial_page_url === 'string' ? state.r.dial_page_url : '';
    const token = /^https:\/\/ars2fa\.baro\.me\/m\/ars\/([A-Za-z0-9_-]{12,180})$/.exec(dial)?.[1];
    if (state.r.state !== 'PENDING') throw fail();
    if (!token) throw unavailable();
    // Resolve only the official one-time mobile route. Never accept a URL or number from the caller.
    // Keep the provider page as a fallback if the direct link is unavailable.
    const call = await this.json(ARS + '/api/public/ars/dial/' + token, {}).catch(() => null);
    const left = Date.parse(call?.expires_at) - Date.parse(call?.server_time);
    const dialUri = call?.state === 'READY' && typeof call.tel === 'string' && /^tel:0507(?:[0-9]{8}|-[0-9]{4}-[0-9]{4})$/.test(call.tel)
      && Number.isFinite(left) && left > 0 ? call.tel.replace(/-/g,'') as string : null;
    return { dial, dialUri, seconds: dialUri ? Math.min(120, Math.floor(left / 1000)) : 0 };
  }
  private async widgetState(binding: string) {
    const [id, widget, extra] = binding.split('.');
    if (!arsId(id) || !/^[A-Za-z0-9_-]{20,40}$/.test(widget ?? '') || extra !== undefined) throw fail();
    const r = await this.json(ARS + '/api/public/ars/widget/' + widget, {});
    if (r.session_id !== id || r.origin !== this.origin) throw fail();
    return {id,r};
  }
  async pcStatus(binding: string) {
    if (!this.cameraReady) throw unavailable();
    const {id,r} = await this.widgetState(binding);
    if (r.state === 'CALL_CONFIRMED' && typeof r.pc_code === 'string' && /^\d{3,8}$/.test(r.pc_code)) {
      if (Date.parse(r.code_expires_at) <= Date.now()) return {state:'failed' as const};
      return {state:'code' as const,code:r.pc_code};
    }
    if (r.state !== 'VERIFIED') return {state: ['FAILED','EXPIRED','CANCELED'].includes(r.state) ? 'failed' as const : 'waiting' as const};
    // Public widget state is display-only. Only authenticated, single-use verification can mint an EMM session.
    const proof = await this.json(ARS + '/v1/widget/verify', { method: 'POST', headers:{'Content-Type':'application/json',Authorization:'Bearer ' + this.env.ARS2FA_API_KEY},
      body:JSON.stringify({session_id:id,consume:true}) });
    const age = Date.now() - Date.parse(proof.verified_at), phone = phoneOf(proof.phone);
    if (proof.session_id !== id || proof.verified !== true || proof.status !== 'VERIFIED' || proof.origin !== this.origin ||
        proof.purpose !== 'EasyMindMap QR login' || !phone || !Number.isFinite(age) || age < -5000 || age > 180000) return {state:'failed' as const};
    return {state:'verified' as const,phone};
  }
  async beginDevice(platform: MobilePlatform) {
    // APP and PC are deliberately distinct credentials/contexts. Confirm-key is enabled for enrollment.
    const r = await this.ars('', { mode: 'APP', type: 1, purpose: 'EasyMindMap QR 기기 등록' }, platform);
    if (!arsId(r.session_id) || r.mode !== 'APP' || typeof r.dial_uri !== 'string' || !/^tel:(?:\+82[\d-]{9,14}|0507-?\d{4}-?\d{4})$/.test(r.dial_uri)) throw unavailable();
    return { id: r.session_id, dial: r.dial_uri as string };
  }
  async status(id: string, platform: MobilePlatform) {
    if (!arsId(id)) throw fail();
    const r = await this.ars('/status', { session_id: id }, platform);
    if (r.session_id !== id || !['PENDING','CALL_CONFIRMED','VERIFIED','FAILED','EXPIRED','CANCELED'].includes(r.status)) throw unavailable();
    if (r.status === 'VERIFIED') {
      const phone = phoneOf(r.phone);
      if (!phone) throw unavailable();
      return { state: 'verified' as const, phone };
    }
    return { state: ['FAILED','EXPIRED','CANCELED'].includes(r.status) ? 'failed' as const : 'waiting' as const };
  }
  async allowedUser(id: string) {
    const base = this.env.GOTRUE_URL?.trim().replace(/\/+$/, '');
    const secret = this.env.SUPABASE_JWT_SECRET;
    if (!base || !/^https?:\/\//.test(base) || !secret) throw unavailable();
    const key = sign({ role: 'service_role', aud: 'authenticated' }, secret, { algorithm: 'HS256', expiresIn: 30 });
    const root = `${base}/admin/users/${encodeURIComponent(id)}`;
    const headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key };
    const user = await this.json(root, { headers });
    const admins = (this.env.ADMIN_EMAILS ?? '').split(',').map(e => e.trim().toLowerCase());
    if (user.id !== id || user.role !== 'authenticated' || user.is_anonymous !== false || !Array.isArray(user.identities) || user.identities.length === 0 ||
        user.identities.some((i: {provider?:string}) => !['email','google','kakao','azure','custom:naver'].includes(i.provider ?? '')) ||
        typeof user.email !== 'string' || !user.email || !Number.isFinite(Date.parse(user.email_confirmed_at)) || user.deleted_at ||
        user.banned_until) throw new QrAccountPolicyError('account');
    if (admins.includes(user.email.toLowerCase()) && !adminQrEnabled(this.env)) throw new QrAccountPolicyError('administrator');
    const factors = await this.json(root + '/factors', { headers });
    if (!Array.isArray(factors)) throw unavailable();
    if (factors.length !== 0) throw new QrAccountPolicyError('mfa');
    return { base, headers, email: user.email as string };
  }
  async issue(id: string) {
    const { base, headers, email } = await this.allowedUser(id);
    const created = await this.json(base + '/admin/generate_link', { method: 'POST', headers,
      body: JSON.stringify({ type: 'magiclink', email }) });
    if (created.id !== id || created.verification_type !== 'magiclink' || typeof created.hashed_token !== 'string') throw fail();
    const s = await this.json(base + '/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'magiclink', token_hash: created.hashed_token }) });
    if (s.user?.id !== id || typeof s.access_token !== 'string' || typeof s.refresh_token !== 'string' ||
        !Number.isFinite(s.expires_in) || s.expires_in <= 0) throw fail();
    return { userId: id, email, accessToken: s.access_token as string, refreshToken: s.refresh_token as string, expiresIn: s.expires_in as number };
  }
}
