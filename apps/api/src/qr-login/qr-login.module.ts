import { Body, Controller, Get, Header, HttpCode, HttpException, Module, Post, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import type { Request } from 'express';
import { AuthGuard } from '../common/auth/auth.guard';
import { CurrentUser, type AuthUser } from '../common/auth/current-user.decorator';
import { columnReady, tableReady } from '../common/table-ready';
import { DatabaseService } from '../database/database.service';
import { fail, unavailable, phoneOf, QrAccountPolicyError, QrProviders, type MobilePlatform } from './qr-providers';

const tables = ['qr_login_opt_in','qr_login_challenge','qr_login_device','qr_login_quota'];
const token = () => randomBytes(32).toString('base64url');
const requireToken = (s: unknown) => { if (typeof s !== 'string' || !/^[\w-]{43}$/.test(s)) throw fail(); return s; };
const requirePhone = (s: unknown) => { const p = phoneOf(s); if (!p) throw fail(); return p; };
const QR_SECONDS = 120;
const challenges = 'public.qr_login_challenge';
const waiting = { state: 'waiting' };
const failed = { state: 'failed' };
const pcBindingPrefix = 'pc:';
// Baro app auto sign-in (2026-12-26): one-time codes the app hands to its own EMM WebView.
const appCodes = 'public.qr_login_app_code';
const APP_CODE_SECONDS = 60;
const MAX_APP_ACCOUNTS = 10;

@Controller('auth/qr')
export class QrLoginController {
  private readonly provider = new QrProviders();
  constructor(private readonly db: DatabaseService) {}
  private async ready() {
    if (process.env.QR_LOGIN_ENABLED !== 'true' || process.env.AUTH_MODE !== 'supabase' || !this.provider.origin ||
        !process.env.GOTRUE_URL || !process.env.SUPABASE_JWT_SECRET || (process.env.QR_LOGIN_SECRET?.length ?? 0) < 32) return false;
    return (await Promise.all(tables.map(t => tableReady(this.db, `public.${t}`)))).every(Boolean);
  }
  private hash(purpose: string, value: string) { return createHmac('sha256', process.env.QR_LOGIN_SECRET!).update(`${purpose}:${value}`).digest('hex'); }
  private pcPhoneReady() { return columnReady(this.db, challenges, 'expected_phone_box'); }
  private phoneKey() { return createHmac('sha256', process.env.QR_LOGIN_SECRET!).update('qr-pc-phone-aes-v1').digest(); }
  private sealPhone(phone: string, scan: string) {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', this.phoneKey(), iv);
    c.setAAD(Buffer.from(scan));
    const ciphertext = Buffer.concat([c.update(phone, 'utf8'), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), ciphertext]).toString('base64url');
  }
  private openPhone(box: string, scan: string) {
    try {
      const b = Buffer.from(box, 'base64url');
      if (b.length !== 39) throw fail();
      const d = createDecipheriv('aes-256-gcm', this.phoneKey(), b.subarray(0,12));
      d.setAAD(Buffer.from(scan)); d.setAuthTag(b.subarray(12,28));
      return requirePhone(Buffer.concat([d.update(b.subarray(28)),d.final()]).toString('utf8'));
    } catch { throw fail(); }
  }
  private code(scanHash: string) { return String(parseInt(this.hash('code', scanHash).slice(0, 8), 16) % 1000).padStart(3, '0'); }
  private async check(req: Request, native = false) {
    if (!await this.ready()) throw unavailable();
    const origin = req.header('origin');
    if ((!native && origin !== this.provider.origin) || (native && origin && origin !== this.provider.origin) ||
        req.header('x-emm-qr') !== 'v1' || !req.is('application/json')) throw fail();
  }
  private async quota(key: string, max: number) {
    const q = await this.db.query<{hits: number}>(`INSERT INTO public.qr_login_quota VALUES ($1,1,now()+interval '5 minutes')
      ON CONFLICT(bucket) DO UPDATE SET hits=CASE WHEN qr_login_quota.expires_at<=now() THEN 1 ELSE qr_login_quota.hits+1 END,
      expires_at=CASE WHEN qr_login_quota.expires_at<=now() THEN EXCLUDED.expires_at ELSE qr_login_quota.expires_at END RETURNING hits`, [this.hash('quota',key)]);
    if (q.rows[0].hits > max) throw new HttpException('Please wait before trying again',429);
  }
  private appLoginReady() { return tableReady(this.db, appCodes); }
  /** A device enrolled by a server-verified ARS call (device/start + device/status) for exactly this phone. */
  private async enrolledDevice(data: {device?:unknown;phone?:unknown}) {
    const device = this.hash('device',requireToken(data?.device)), phone = requirePhone(data?.phone), tag = this.hash('phone',phone);
    const d = await this.db.query(`SELECT 1 FROM public.qr_login_device WHERE device_key=$1 AND phase='verified' AND phone_tag=$2 AND expires_at>now()`, [device,tag]);
    if (!d.rowCount) throw fail();
    return { device, phone, tag };
  }
  /**
   * Accounts that opted in to phone sign-in for this verified number, oldest first.
   * Unlike `eligible`, several accounts may share one number here; each one still passes the
   * same account policy (no administrators unless allowed, no MFA accounts, confirmed email).
   */
  private async appAccounts(phone: string) {
    const q = await this.db.query<{id:string}>(`SELECT u.id FROM public.users u JOIN public.qr_login_opt_in o ON o.user_id=u.id AND o.verified_at=u.phone_verified_at
      WHERE u.phone_country='+82' AND u.phone_number=$1 AND u.phone_verified_at IS NOT NULL ORDER BY u.created_at, u.id LIMIT ${MAX_APP_ACCOUNTS}`, [phone]);
    const accounts: {id:string; email:string}[] = [];
    for (const {id} of q.rows) {
      try { const {email} = await this.provider.allowedUser(id); accounts.push({id, email}); }
      catch (err) { if (!(err instanceof QrAccountPolicyError)) throw err; }
    }
    return accounts;
  }
  private async eligible(phone: string) {
    const q = await this.db.query<{id:string; eligible:boolean}>(`SELECT u.id, coalesce(o.verified_at=u.phone_verified_at,false) eligible
      FROM public.users u LEFT JOIN public.qr_login_opt_in o ON o.user_id=u.id
      WHERE u.phone_country='+82' AND u.phone_number=$1 AND u.phone_verified_at IS NOT NULL LIMIT 2`, [phone]);
    if (q.rows.length !== 1 || !q.rows[0].eligible) throw fail();
    return q.rows[0].id;
  }
  @Header('Cache-Control','no-store')
  @Get('options')
  async options() { const ready = await this.ready(); return { enabled: ready && (this.provider.cameraReady || this.provider.baroReady),
    camera: ready && this.provider.cameraReady, baro: ready && this.provider.baroReady,
    pcPhone: ready && this.provider.cameraReady && await this.pcPhoneReady(),
    appLogin: ready && this.provider.baroReady && await this.appLoginReady() }; }
  @Header('Cache-Control','no-store')
  @Post('opt-in') @HttpCode(200) @UseGuards(AuthGuard)
  async optIn(@Req() req: Request, @CurrentUser() user: AuthUser, @Body() data: { enabled?: unknown }) {
    await this.check(req);
    if (!req.header('authorization')?.startsWith('Bearer ') || typeof data?.enabled !== 'boolean') throw fail();
    if (!data.enabled) { await this.db.query('DELETE FROM public.qr_login_opt_in WHERE user_id=$1',[user.id]); return {enabled:false}; }
    await this.provider.allowedUser(user.id);
    const r = await this.db.query(`INSERT INTO public.qr_login_opt_in SELECT id,phone_verified_at FROM public.users
      WHERE id=$1 AND phone_verified_at IS NOT NULL AND phone_country='+82' AND phone_number ~ '^010[0-9]{8}$'
      ON CONFLICT(user_id) DO UPDATE SET verified_at=EXCLUDED.verified_at RETURNING user_id`,[user.id]);
    if (!r.rowCount) throw fail(); return {enabled:true};
  }
  @Header('Cache-Control','no-store')
  @Get('opt-in') @UseGuards(AuthGuard)
  async optInStatus(@Req() req: Request, @CurrentUser() user: AuthUser) {
    if (!await this.ready()) throw unavailable();
    if (!req.header('authorization')?.startsWith('Bearer ')) throw fail();
    const r = await this.db.query(`SELECT 1 FROM public.qr_login_opt_in o JOIN public.users u ON u.id=o.user_id
      WHERE o.user_id=$1 AND u.phone_verified_at=o.verified_at`, [user.id]);
    const enabled = Boolean(r.rowCount);
    try { await this.provider.allowedUser(user.id); }
    catch (err) {
      if (err instanceof QrAccountPolicyError) return {enabled, restriction:err.restriction};
      throw err;
    }
    return {enabled, restriction:null};
  }
  @Header('Cache-Control','no-store')
  @Post('start') @HttpCode(200)
  async start(@Req() req: Request, @Body() data?: {phone?:unknown}) {
    await this.check(req); await this.quota('create:' + req.ip, 12);
    const phone = data?.phone === undefined ? null : requirePhone(data.phone);
    if (phone && (!this.provider.cameraReady || !await this.pcPhoneReady())) throw unavailable();
    await this.db.query(`DELETE FROM public.qr_login_challenge WHERE desktop_key IN
      (SELECT desktop_key FROM public.qr_login_challenge WHERE expires_at<=now() LIMIT 50)`);
    await this.db.query(`DELETE FROM public.qr_login_quota WHERE bucket IN
      (SELECT bucket FROM public.qr_login_quota WHERE expires_at<=now() LIMIT 50)`);
    const desktop = token(), scan = token(), desktopKey = this.hash('desktop',desktop), scanKey = this.hash('scan',scan);
    if (phone) {
      await this.db.query(`INSERT INTO public.qr_login_challenge(desktop_key,scan_key,expires_at,phone_tag,expected_phone_box)
        VALUES($1,$2,now()+interval '120 seconds',$3,$4)`, [desktopKey,scanKey,this.hash('phone',phone),this.sealPhone(phone,scanKey)]);
    } else {
      await this.db.query(`INSERT INTO public.qr_login_challenge(desktop_key,scan_key,expires_at)
        VALUES($1,$2,now()+interval '120 seconds')`, [desktopKey,scanKey]);
    }
    const fragment = phone ? 'pc' : 'scan';
    return { desktop, scanUrl: `${this.provider.origin}/auth/qr/approve#${fragment}=${scan}`, seconds: QR_SECONDS };
  }
  @Header('Cache-Control','no-store')
  @Post('cancel') @HttpCode(200)
  async cancel(@Req() req: Request, @Body() data: {desktop?:unknown}) {
    await this.check(req);
    const key = this.hash('desktop', requireToken(data?.desktop));
    // The caller can invalidate only its own unredeemed challenge. Missing/repeated requests give the same result.
    await this.db.query(`DELETE FROM public.qr_login_challenge WHERE desktop_key=$1 AND phase<>'used'`, [key]);
    return {state:'cancelled'};
  }
  @Header('Cache-Control','no-store')
  @Post('camera') @HttpCode(200)
  async camera(@Req() req: Request, @Body() data: {scan?:unknown;phone?:unknown}) {
    await this.check(req);
    if (!this.provider.cameraReady) throw unavailable();
    const scan = this.hash('scan',requireToken(data?.scan)), pc = await this.pcPhoneReady();
    await this.quota('camera:' + req.ip, 8);
    let phone: string;
    if (data?.phone === undefined) {
      if (!pc) throw unavailable();
      const r = await this.db.query<{ box:string }>(`WITH picked AS (
          SELECT scan_key,expected_phone_box AS box FROM public.qr_login_challenge
          WHERE scan_key=$1 AND phase='new' AND expires_at>now() AND expected_phone_box IS NOT NULL FOR UPDATE
        ) UPDATE public.qr_login_challenge c SET phase='dial',expected_phone_box=NULL
          FROM picked WHERE c.scan_key=picked.scan_key RETURNING picked.box`, [scan]);
      if (!r.rows[0]) {
        // Once bound, reopening the same scan only reads the same provider session.
        // A second request never allocates a number or changes the expected caller.
        const existing = await this.db.query<{ars_id:string}>(`SELECT ars_id FROM public.qr_login_challenge
          WHERE scan_key=$1 AND phase='ars' AND expires_at>now() AND ars_id LIKE 'pc:%'`,[scan]);
        if (!existing.rows[0]) throw fail();
        return this.cameraDial(scan,existing.rows[0].ars_id);
      }
      phone = this.openPhone(r.rows[0].box,scan);
      await this.quota('call:' + phone, 5);
    } else {
      phone = requirePhone(data.phone);
      await this.quota('call:' + phone, 5);
      // Legacy links still accept input, but cannot overwrite a number entered on the PC.
      const r = await this.db.query(`UPDATE public.qr_login_challenge SET phase='dial',phone_tag=$2
        WHERE scan_key=$1 AND phase='new' AND expires_at>now()${pc ? ' AND expected_phone_box IS NULL' : ''} RETURNING scan_key`,
        [scan,this.hash('phone',phone)]);
      if (!r.rowCount) throw fail();
    }
    // No account lookup before proof; a known number is not distinguishable from an unknown one.
    await this.quota('provider:pc', 90);
    const id = await this.provider.beginPc(phone);
    const binding = data?.phone === undefined ? pcBindingPrefix + id : id;
    const bound = await this.db.query(`UPDATE public.qr_login_challenge SET phase='ars',ars_id=$2
      WHERE scan_key=$1 AND phase='dial' AND expires_at>now() RETURNING scan_key`,[scan,binding]);
    if (!bound.rowCount) throw fail();
    return this.cameraDial(scan,binding);
  }
  private async cameraDial(scan:string,binding:string) {
    const session = await this.provider.pcDial(binding.replace(/^pc:/,''));
    const active = await this.db.query<{seconds:number}>(`SELECT ceil(extract(epoch from expires_at-now()))::int AS seconds
      FROM public.qr_login_challenge WHERE scan_key=$1 AND ars_id=$2 AND phase='ars' AND expires_at>now()`,[scan,binding]);
    if (!active.rows[0]) throw fail();
    return {dialUrl:session.dial,dialUri:session.dialUri,seconds:Math.min(session.seconds,active.rows[0].seconds)};
  }
  @Header('Cache-Control','no-store')
  @Post('device/start') @HttpCode(200)
  async deviceStart(@Req() req: Request, @Body() data: {platform?:unknown}) {
    await this.check(req,true); if (!this.provider.baroReady) throw unavailable();
    if (data?.platform !== 'ANDROID' && data?.platform !== 'IOS') throw fail();
    await this.quota('device:' + req.ip, 6);
    await this.db.query(`DELETE FROM public.qr_login_device WHERE device_key IN
      (SELECT device_key FROM public.qr_login_device WHERE expires_at<=now() LIMIT 50)`);
    await this.quota('provider:app', 90);
    const device = token(), ars = await this.provider.beginDevice(data.platform);
    await this.db.query(`INSERT INTO public.qr_login_device(device_key,phase,ars_id,platform,expires_at)
      VALUES($1,'pending',$2,$3,now()+interval '2 minutes')`, [this.hash('device',device),ars.id,data.platform]);
    return {device, dialUri:ars.dial};
  }
  @Header('Cache-Control','no-store')
  @Post('device/status') @HttpCode(200)
  async deviceStatus(@Req() req: Request, @Body() data: {device?:unknown;phone?:unknown}) {
    await this.check(req,true);
    const device = this.hash('device',requireToken(data?.device)), tag = this.hash('phone',requirePhone(data?.phone));
    const row = (await this.db.query<{phase:string;ars_id:string;phone_tag:string;platform:MobilePlatform}>(`SELECT phase,ars_id,phone_tag,platform
      FROM public.qr_login_device WHERE device_key=$1 AND expires_at>now()`,[device])).rows[0];
    if (!row) return failed;
    if (row.phase==='verified') return row.phone_tag===tag ? {state:'verified'} : failed;
    await this.quota('device-poll:' + device, 60);
    const s = await this.provider.status(row.ars_id,row.platform);
    if (s.state!=='verified') return s.state==='failed' ? failed : waiting;
    if (this.hash('phone',s.phone)!==tag) return failed;
    const r = await this.db.query(`UPDATE public.qr_login_device SET phase='verified',phone_tag=$2,expires_at=now()+interval '30 days'
       WHERE device_key=$1 AND phase='pending' AND expires_at>now() RETURNING device_key`, [device,tag]);
    return r.rowCount ? {state:'verified'} : failed;
  }
  @Header('Cache-Control','no-store')
  @Post('app') @HttpCode(200)
  async app(@Req() req: Request, @Body() data: {scan?:unknown;device?:unknown;phone?:unknown}) {
    await this.check(req,true);
    const scan = this.hash('scan',requireToken(data?.scan)), device = this.hash('device',requireToken(data?.device));
    const phone = requirePhone(data?.phone), tag = this.hash('phone',phone);
    const d = await this.db.query(`SELECT 1 FROM public.qr_login_device WHERE device_key=$1 AND phase='verified' AND phone_tag=$2 AND expires_at>now()`, [device,tag]);
    if (!d.rowCount) throw fail();
    await this.quota('app:' + device, 10);
    const user = await this.eligible(phone), mobile = token();
    const b = await this.db.query(`UPDATE public.qr_login_challenge SET phase='app',mobile_key=$2,phone_tag=$3,user_id=$4
       WHERE scan_key=$1 AND phase='new' AND expires_at>now() AND phone_tag IS NULL RETURNING scan_key`, [scan,this.hash('mobile',mobile),tag,user]);
    if (!b.rowCount) throw fail();
    return {approvalUrl:`${this.provider.origin}/auth/qr/approve#app=${scan}.${mobile}`};
  }
  /** Baro app: accounts it may sign its EMM WebView in to (device enrolled for this phone). */
  @Header('Cache-Control','no-store')
  @Post('device/accounts') @HttpCode(200)
  async deviceAccounts(@Req() req: Request, @Body() data: {device?:unknown;phone?:unknown}) {
    await this.check(req,true); if (!this.provider.baroReady || !await this.appLoginReady()) throw unavailable();
    const {device, phone} = await this.enrolledDevice(data);
    await this.quota('app-accounts:' + device, 30);
    return {accounts: await this.appAccounts(phone)};
  }
  /**
   * Baro app: one-time code for one account (the oldest by default). The session itself is never
   * returned to the app; the EMM page redeems the code on its own origin (device/redeem).
   */
  @Header('Cache-Control','no-store')
  @Post('device/login') @HttpCode(200)
  async deviceLogin(@Req() req: Request, @Body() data: {device?:unknown;phone?:unknown;user?:unknown}) {
    await this.check(req,true); if (!this.provider.baroReady || !await this.appLoginReady()) throw unavailable();
    const {device, phone, tag} = await this.enrolledDevice(data);
    if (data?.user !== undefined && (typeof data.user !== 'string' || !/^[0-9a-f-]{36}$/i.test(data.user))) throw fail();
    await this.quota('app-login:' + device, 10);
    const accounts = await this.appAccounts(phone);
    if (!accounts.length) return {state:'account-setup-required' as const};
    const chosen = data?.user === undefined ? accounts[0] : accounts.find(a => a.id === data.user);
    if (!chosen) throw fail();
    await this.db.query(`DELETE FROM ${appCodes} WHERE code_key IN (SELECT code_key FROM ${appCodes} WHERE expires_at<=now() LIMIT 50)`);
    const code = token();
    await this.db.query(`INSERT INTO ${appCodes}(code_key,user_id,phone_tag,expires_at) VALUES($1,$2,$3,now()+interval '${APP_CODE_SECONDS} seconds')`,
      [this.hash('app-code',code),chosen.id,tag]);
    return {state:'ready' as const, loginUrl:`${this.provider.origin}/auth/qr/approve#login=${code}`, accounts:accounts.length, userId:chosen.id};
  }
  /** EMM page (same origin): redeem a Baro app code once and receive the session. */
  @Header('Cache-Control','no-store')
  @Post('device/redeem') @HttpCode(200)
  async deviceRedeem(@Req() req: Request, @Body() data: {code?:unknown}) {
    await this.check(req); if (!await this.appLoginReady()) throw unavailable();
    const key = this.hash('app-code',requireToken(data?.code));
    await this.quota('app-redeem:' + req.ip, 30);
    const row = (await this.db.query<{user_id:string;phone_tag:string}>(`DELETE FROM ${appCodes} WHERE code_key=$1 AND expires_at>now() RETURNING user_id,phone_tag`,[key])).rows[0];
    if (!row) throw fail();
    const r = await this.db.query<{phone_number:string}>(`SELECT u.phone_number FROM public.users u JOIN public.qr_login_opt_in o ON o.user_id=u.id AND o.verified_at=u.phone_verified_at
      WHERE u.id=$1 AND u.phone_country='+82' AND u.phone_verified_at IS NOT NULL`,[row.user_id]);
    const phone = phoneOf(r.rows[0]?.phone_number);
    if (!phone || this.hash('phone',phone)!==row.phone_tag) throw fail();
    return {state:'signed-in' as const, session: await this.provider.issue(row.user_id)};
  }
  @Header('Cache-Control','no-store')
  @Post('approve') @HttpCode(200)
  async approve(@Req() req: Request, @Body() data: {scan?:unknown;mobile?:unknown;code?:unknown}) {
    await this.check(req);
    const scan = typeof data?.scan==='string' && /^[a-f0-9]{64}$/.test(data.scan) ? data.scan : '';
    if (!scan || typeof data?.code!=='string' || !/^\d{3}$/.test(data.code)) throw fail();
    const success = data.code===this.code(scan);
    const r = await this.db.query(`UPDATE public.qr_login_challenge SET attempts=attempts+1,phase=CASE WHEN $3 THEN 'approved' ELSE phase END
      WHERE scan_key=$1 AND mobile_key=$2 AND phase='app' AND attempts<3 AND expires_at>now() RETURNING phase`,
      [scan,this.hash('mobile',requireToken(data.mobile)),success]);
    if (!r.rowCount || !success) throw fail(); return {state:'approved'};
  }
  @Header('Cache-Control','no-store')
  @Post('status') @HttpCode(200)
  async status(@Req() req: Request, @Body() data: {desktop?:unknown}) {
    await this.check(req);
    const key = this.hash('desktop',requireToken(data?.desktop));
    const row = (await this.db.query<{scan_key:string;phase:string;ars_id:string;phone_tag:string;user_id:string;attempts:number}>(`SELECT scan_key,phase,ars_id,phone_tag,user_id,attempts
      FROM public.qr_login_challenge WHERE desktop_key=$1 AND expires_at>now()`,[key])).rows[0];
    if (!row || row.phase==='used' || row.attempts>=3 && row.phase!=='approved') return failed;
    await this.quota('desktop-poll:' + key, 100);
    if (row.phase==='app') return {state:'app-code',code:this.code(row.scan_key)};
    if (row.phase!=='ars' && row.phase!=='approved') return waiting;
    let user: string;
    if (row.phase==='ars') {
      const s = await this.provider.pcStatus(row.ars_id.replace(/^pc:/,''));
      if (s.state!=='verified') return s;
      if (this.hash('phone',s.phone)!==row.phone_tag) throw fail();
      try { user = await this.eligible(s.phone); }
      catch (err) {
        // Only after server-verified ARS proof for this exact request. Do not distinguish
        // an unknown or ambiguous number from a missing/stale account preference.
        if (err instanceof UnauthorizedException) return {state:'account-setup-required' as const};
        throw err;
      }
    } else {
      const r = await this.db.query<{phone_number:string}>('SELECT phone_number FROM public.users WHERE id=$1',[row.user_id]);
      const phone = phoneOf(r.rows[0]?.phone_number);
      if (!phone || this.hash('phone',phone)!==row.phone_tag) throw fail();
      user = await this.eligible(phone);
      if (user!==row.user_id) throw fail();
    }
    const taken = await this.db.query(`UPDATE public.qr_login_challenge SET phase='used',phone_tag=NULL,ars_id=NULL,mobile_key=NULL
      WHERE desktop_key=$1 AND phase=$2 AND expires_at>now() RETURNING desktop_key`,[key,row.phase]);
    if (!taken.rowCount) return failed;
    return {state:'signed-in',session:await this.provider.issue(user)};
  }
}
@Module({controllers:[QrLoginController],providers:[AuthGuard]})
export class QrLoginModule {}
