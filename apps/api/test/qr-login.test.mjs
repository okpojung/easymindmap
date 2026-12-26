import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { QrLoginController } from '../dist/qr-login/qr-login.module.js';
import { resetTableReadyCache } from '../dist/common/table-ready.js';
import { QrAccountPolicyError, QrProviders } from '../dist/qr-login/qr-providers.js';
import { AdminController } from '../dist/admin/admin.controller.js';
import { hasPasswordAmr } from '../dist/common/auth/admin-qr-policy.js';

const origin = 'https://sample.invalid';
const pcId = 'ars_PC_test_12345';
const deviceId = 'ars_DEV_test_12345';
const phone = '01000000001';
const uid = randomUUID();
const env = { AUTH_MODE:'supabase', QR_LOGIN_ENABLED:'true', QR_LOGIN_ORIGIN:origin,
  QR_LOGIN_SECRET:'x'.repeat(48), GOTRUE_URL:'http://gotrue.integration.invalid', SUPABASE_JWT_SECRET:'s'.repeat(32),
  ARS2FA_API_KEY:'fake-web', ARS2FA_SITE_KEY:'pk_test_widget_token_12345', QR_LOGIN_BARO_ARS_KEY:'fake-app',
  QR_LOGIN_BARO_NAME:'Baro test', QR_LOGIN_BARO_PACKAGE:'org.example.baro' };
const pcLink = 'https://ars2fa.baro.me/m/ars/test_pconly_token';
const widget = 'synthetic_widget_token_01';
const binding = pcId + '.' + widget;
const tel = 'tel:0507-0000-0000';
const json = (body) => Response.json(body);
const appReq = () => ({ip:'127.0.0.1', is:()=>true, header: name => name==='x-emm-qr' ? 'v1' : undefined});
const req = (o=origin) => ({ip:'127.0.0.1', is:()=>true, header: name => name==='origin' ? o : name==='x-emm-qr' ? 'v1' : name==='authorization' ? 'Bearer example' : undefined});

test('provider adapter checks trusted origins, exact session, eligibility, and does not return administration artifacts', async () => {
  let status = {session_id:pcId,state:'PENDING',origin,dial_page_url:pcLink};
  let verify = {session_id:pcId,status:'VERIFIED',verified:true,origin,purpose:'EasyMindMap QR login',verified_at:new Date().toISOString(),phone};
  let user = {id:uid, role:'authenticated',is_anonymous:false,email:'test@example.invalid',email_confirmed_at:'2026-01-01T00:00:00Z',identities:[{provider:'email'}]};
  let factors = [];
  const now = new Date();
  let dialInfo = {state:'READY',tel,server_time:now.toISOString(),expires_at:new Date(now.getTime()+30_000).toISOString()};
  let expectReturn;
  const fetchMock = async (url, opts) => {
    assert.equal(opts.redirect,'error');
    const body = opts.body ? JSON.parse(opts.body) : null;
    if (url.endsWith('/widget/sessions')) {
      assert.equal(body.phone,phone); assert.equal(opts.headers.Origin,origin); assert.equal(body.site_key,env.ARS2FA_SITE_KEY);
      assert.equal(body.return_url, expectReturn);
      return json({session_id:pcId,popup_url:'https://ars2fa.baro.me/w/pc/'+widget});
    }
    if (url.endsWith('/widget/'+widget)) return json(status);
    if (url.endsWith('/dial/test_pconly_token')) return json(dialInfo);
    if (url.endsWith('/widget/verify')) { assert.equal(body.session_id,pcId); assert.equal(body.consume,true); assert.match(opts.headers.Authorization,/^Bearer /); return json(verify); }
    if (url.endsWith('/factors')) return json(factors);
    if (url.endsWith('/admin/users/'+uid)) return json(user);
    if (url.endsWith('/generate_link')) return json({id:uid,verification_type:'magiclink',hashed_token:'only-server'});
    if (url.endsWith('/verify')) { assert.deepEqual(body,{type:'magiclink',token_hash:'only-server'}); return json({user:{id:uid},access_token:'access',refresh_token:'refresh',expires_in:3600}); }
    throw Error('unexpected URL');
  };
  const p = new QrProviders(env, fetchMock);
  assert.equal(await p.beginPc(phone),binding);
  // return_url goes out only where the provider build accepts it (QR_LOGIN_PC_RETURN=on), pinned to our origin
  expectReturn=origin+'/auth/qr/approve#done=pc';
  assert.equal(await new QrProviders({...env,QR_LOGIN_PC_RETURN:'on'},fetchMock).beginPc(phone),binding);
  expectReturn=undefined;
  assert.deepEqual(await p.pcDial(binding),{dial:pcLink,dialUri:'tel:050700000000',seconds:30});
  dialInfo={...dialInfo,tel:'tel:01000000001'};
  assert.deepEqual(await p.pcDial(binding),{dial:pcLink,dialUri:null,seconds:0});
  dialInfo={...dialInfo,tel,expires_at:now.toISOString()};
  assert.deepEqual(await p.pcDial(binding),{dial:pcLink,dialUri:null,seconds:0});
  status={...status,state:'CALL_CONFIRMED',pc_code:'0421',code_expires_at:new Date(Date.now()+30_000).toISOString()};
  assert.deepEqual(await p.pcStatus(binding),{state:'code',code:'0421'});
  await assert.rejects(p.pcDial(binding),{status:401});
  status={...status,session_id:deviceId,state:'VERIFIED'};
  await assert.rejects(p.pcStatus(binding),{status:401});
  status={...status,session_id:pcId};
  assert.deepEqual(await p.pcStatus(binding),{state:'verified',phone});
  verify={...verify,purpose:'signup'};
  assert.deepEqual(await p.pcStatus(binding),{state:'failed'});
  verify={...verify,purpose:'EasyMindMap QR login',verified:false};
  assert.deepEqual(await p.pcStatus(binding),{state:'failed'});
  const reply = await p.issue(uid);
  assert.deepEqual(reply,{userId:uid,email:'test@example.invalid',accessToken:'access',refreshToken:'refresh',expiresIn:3600});
  factors=[{status:'verified'}]; await assert.rejects(p.issue(uid),{status:401});
  factors=[]; user={...user,identities:[{provider:'sso:blocked'}]}; await assert.rejects(p.issue(uid),{status:401});
  user={...user,identities:[{provider:'email'}],banned_until:'2028-01-01'}; await assert.rejects(p.issue(uid),{status:401});
});

test('development administrator can sign in to the app only, without loosening MFA or console password checks', async () => {
  const conf={...env,ADMIN_EMAILS:'admin@example.invalid',QR_LOGIN_ORIGIN:'https://pro-dev.mindmap.ai.kr'};
  let factors=0;
  const p=new QrProviders(conf,async(u)=>{
    if(u.endsWith('/factors')) return json(Array.from({length:factors},()=>({status:'verified'})));
    if(u.endsWith('/admin/users/'+uid)) return json({id:uid,role:'authenticated',is_anonymous:false,email:'admin@example.invalid',email_confirmed_at:'2026-01-01T00:00:00Z',identities:[{provider:'email'}]});
    throw Error('unexpected URL');
  });
  await assert.rejects(p.allowedUser(uid),{restriction:'administrator'});
  conf.QR_LOGIN_ALLOW_ADMINS='false';
  await assert.rejects(p.allowedUser(uid),{restriction:'administrator'});
  conf.QR_LOGIN_ALLOW_ADMINS='true';conf.QR_LOGIN_ORIGIN='https://web.easymindmap.org';
  assert.equal((await p.allowedUser(uid)).email,'admin@example.invalid');
  factors=1;await assert.rejects(p.allowedUser(uid),{restriction:'mfa'});
  const oldFlag=process.env.QR_LOGIN_ALLOW_ADMINS, oldOrigin=process.env.QR_LOGIN_ORIGIN;
  process.env.QR_LOGIN_ALLOW_ADMINS='true';process.env.QR_LOGIN_ORIGIN=conf.QR_LOGIN_ORIGIN;
  try {
    const c=new AdminController({loginStart:()=>true,loginVerify:()=>true},null,{get:()=> 'supabase'});
    const identity={id:uid,passwordAuthenticated:hasPasswordAmr([{method:'otp'}])};
    assert.throws(()=>c.loginStart(identity,{}),{status:401});
    assert.throws(()=>c.loginVerify(identity,{code:'000000'}),{status:401});
    assert.equal(c.loginVerify({...identity,passwordAuthenticated:hasPasswordAmr([{method:'password'}])},{code:'000000'}),true);
  } finally {
    if(oldFlag===undefined)delete process.env.QR_LOGIN_ALLOW_ADMINS;else process.env.QR_LOGIN_ALLOW_ADMINS=oldFlag;
    if(oldOrigin===undefined)delete process.env.QR_LOGIN_ORIGIN;else process.env.QR_LOGIN_ORIGIN=oldOrigin;
  }
});

test('camera and Baro device QR use independent secrets, fail closed and redeem once', {skip:!process.env.EMM_TEST_PGLITE}, async () => {
  const {PGlite}=await import(pathToFileURL(process.env.EMM_TEST_PGLITE).href);
  Object.assign(process.env,env);
  const db=new PGlite();
  try {
    await db.exec(`CREATE ROLE emm_api; CREATE ROLE anon; CREATE ROLE authenticated;
      CREATE TABLE public.users(id uuid PRIMARY KEY,phone_country text,phone_number text,phone_verified_at timestamptz);
      GRANT SELECT ON public.users TO emm_api;`);
    const ddl=await readFile(new URL('../database/deltas/2026-12-07-qr-login.sql',import.meta.url),'utf8');
    await db.exec(ddl); await db.exec(ddl);
    await db.query(`INSERT INTO public.users VALUES($1,'+82',$2,now())`,[uid,phone]);
    await db.exec('SET ROLE emm_api');
    const server=new QrLoginController({query:async (sql, params)=>{
      const r=await db.query(sql,params); return {...r,rowCount:r.rows.length || r.affectedRows};
    }});
    const mock=server.provider;
    let pcStatus={state:'waiting'};
    let deviceStatus={state:'waiting'};
    let issued=0;
    let pcSeq=0;
    mock.beginPc=async p=>{assert.equal(p,phone);return pcId+pcSeq++;};
    let failDial=false;
    mock.pcDial=async id=>{assert.ok(id.startsWith(pcId));if(failDial)throw new Error('temporary read failure');return {dial:pcLink,dialUri:'tel:050700000000',seconds:30};};
    mock.beginDevice=async p=>{assert.equal(p,'ANDROID');return {id:deviceId,dial:'tel:0507-0000-0000'};};
    mock.pcStatus=async id=>{assert.equal(id.startsWith(pcId),true);return pcStatus;};
    mock.status=async (id,platform)=>{assert.equal(id,deviceId);assert.equal(platform,'ANDROID');return deviceStatus;};
    mock.allowedUser=async id=>assert.equal(id,uid);
    mock.issue=async id=>{assert.equal(id,uid);issued++;return {userId:id};};
    assert.deepEqual(await server.options(),{enabled:true,camera:true,baro:true,pcPhone:false,appLogin:false});
    await assert.rejects(server.start(req(),{phone}),{status:503});
    await db.exec('RESET ROLE');
    const phoneDdl=await readFile(new URL('../database/deltas/2026-12-10-qr-pc-phone.sql',import.meta.url),'utf8');
    await db.exec(phoneDdl);await db.exec(phoneDdl);await db.exec('SET ROLE emm_api');
    resetTableReadyCache('public.qr_login_challenge::expected_phone_box');
    assert.deepEqual(await server.options(),{enabled:true,camera:true,baro:true,pcPhone:true,appLogin:false});
    mock.allowedUser=async()=>{throw new QrAccountPolicyError('administrator');};
    assert.deepEqual(await server.optInStatus(req(),{id:uid}),{enabled:false,restriction:'administrator'});
    await assert.rejects(server.optIn(req(),{id:uid},{enabled:true}),{status:401});
    mock.allowedUser=async id=>assert.equal(id,uid);
    assert.equal((await server.optIn(req(),{id:uid},{enabled:true})).enabled,true);
    assert.deepEqual(await server.optInStatus(req(),{id:uid}),{enabled:true,restriction:null});
    await assert.rejects(server.start(req('https://untrusted.invalid')),{status:401});
    const fresh=async()=>{const r=await server.start(req());return {desktop:r.desktop,scan:new URL(r.scanUrl).hash.slice(6)};};
    const a=await fresh();
    await assert.rejects(server.app(req(),{scan:a.scan,phone,device:a.desktop}),{status:401});
    assert.deepEqual(await server.status(req(),{desktop:a.scan}),{state:'failed'});
    assert.deepEqual(await server.camera(req(),{scan:a.scan,phone}),{dialUrl:pcLink,dialUri:'tel:050700000000',seconds:30});
    pcStatus={state:'code',code:'0421'};
    assert.deepEqual(await server.status(req(),{desktop:a.desktop}),pcStatus);
    pcStatus={state:'verified',phone:'01000000002'};
    await assert.rejects(server.status(req(),{desktop:a.desktop}),{status:401});
    pcStatus={state:'verified',phone};
    const results=await Promise.all([server.status(req(),{desktop:a.desktop}),server.status(req(),{desktop:a.desktop})]);
    assert.equal(results.filter(r=>r.state==='signed-in').length,1); assert.equal(issued,1);
    const device=(await server.deviceStart(req(),{platform:'ANDROID'})).device;
    assert.deepEqual(await server.deviceStatus(req(),{device,phone}),{state:'waiting'});
    deviceStatus={state:'verified',phone};
    assert.deepEqual(await server.deviceStatus(req(),{device,phone:'01000000002'}),{state:'failed'});
    assert.deepEqual(await server.deviceStatus(req(),{device,phone}),{state:'verified'});
    const b=await fresh();
    const app=await server.app(req(),{scan:b.scan,phone,device});
    const [scan,mobile]=new URL(app.approvalUrl).hash.slice(5).split('.');
    assert.deepEqual(await server.status(req(),{desktop:b.scan}),{state:'failed'});
    const r=await server.status(req(),{desktop:b.desktop}); assert.equal(r.state,'app-code'); assert.match(r.code,/^[0-9]{3}$/);
    await assert.rejects(server.approve(req(),{scan,mobile:b.desktop,code:r.code}),{status:401});
    await assert.rejects(server.approve(req(),{scan,mobile,code:r.code==='000'?'001':'000'}),{status:401});
    assert.deepEqual(await server.approve(req(),{scan,mobile,code:r.code}),{state:'approved'});
    await assert.rejects(server.approve(req(),{scan,mobile,code:r.code}),{status:401});
    assert.equal((await server.status(req(),{desktop:b.desktop})).state,'signed-in');
    assert.equal(issued,2);
    assert.equal((await server.optIn(req(),{id:uid},{enabled:false})).enabled,false);
    const c=await fresh(); await assert.rejects(server.app(req(),{scan:c.scan,phone,device}),{status:401});
    const freshPc=async()=>{const r=await server.start(req(),{phone});assert.equal(r.seconds,120);
      const u=new URL(r.scanUrl);assert.match(u.hash,/^#pc=[a-zA-Z0-9_-]{43}$/);assert.ok(!r.scanUrl.includes(phone));
      return {...r,scan:u.hash.slice(4)};};
    await db.query('DELETE FROM public.qr_login_quota');
    const pc=await freshPc();
    const storage=(await db.query("SELECT expected_phone_box box,ceil(extract(epoch from expires_at-now()))::int time FROM public.qr_login_challenge WHERE expected_phone_box IS NOT NULL")).rows[0];
    assert.equal(storage.time,120);assert.ok(storage.box.length>25&&!storage.box.includes(phone));
    await assert.rejects(server.camera(req(),{scan:pc.scan,phone:'01000000002'}),{status:401});
    const allocatedBefore=pcSeq;
    failDial=true;
    await assert.rejects(server.camera(req(),{scan:pc.scan}),/temporary read failure/);
    failDial=false;
    const expectedDial={dialUrl:pcLink,dialUri:'tel:050700000000',seconds:30};
    assert.deepEqual(await server.camera(req(),{scan:pc.scan}),expectedDial);
    assert.deepEqual(await server.camera(req(),{scan:pc.scan}),expectedDial);
    assert.equal(pcSeq,allocatedBefore+1);
    await assert.rejects(server.camera(req(),{scan:pc.scan,phone}),{status:401});
    assert.equal((await db.query('SELECT expected_phone_box FROM public.qr_login_challenge WHERE expected_phone_box IS NOT NULL')).rows.length,0);
    pcStatus={state:'verified',phone};
    assert.deepEqual(await server.status(req(),{desktop:pc.desktop}),{state:'account-setup-required'});
    assert.equal(issued,2);
    await server.cancel(req(),{desktop:pc.desktop});
    await assert.rejects(server.camera(req(),{scan:pc.scan}),{status:401});
    assert.equal((await server.optIn(req(),{id:uid},{enabled:true})).enabled,true);
    const optedIn=await freshPc();await server.camera(req(),{scan:optedIn.scan});
    const loggedIn=await server.status(req(),{desktop:optedIn.desktop});
    assert.equal(loggedIn.state,'signed-in');assert.equal(issued,3);
    assert.deepEqual(await server.status(req(),{desktop:optedIn.desktop}),{state:'failed'});
    await assert.rejects(server.camera(req(),{scan:optedIn.scan}),{status:401});
    await db.query('DELETE FROM public.qr_login_quota'); // isolate expiry/cancel assertions from the retry quota
    const cancelled=await freshPc();
    assert.deepEqual(await server.cancel(req(),{desktop:cancelled.desktop}),{state:'cancelled'});
    await assert.rejects(server.camera(req(),{scan:cancelled.scan}),{status:401});
    assert.deepEqual(await server.status(req(),{desktop:cancelled.desktop}),{state:'failed'});
    const expired=await freshPc();
    await db.query("UPDATE public.qr_login_challenge SET expires_at=now()-interval '1 second' WHERE expected_phone_box IS NOT NULL");
    await assert.rejects(server.camera(req(),{scan:expired.scan}),{status:401});
    assert.deepEqual(await server.status(req(),{desktop:expired.desktop}),{state:'failed'});
    await db.exec('RESET ROLE; SET ROLE authenticated');
    await assert.rejects(db.query('SELECT * FROM public.qr_login_challenge'), {code:'42501'});
  } finally { await db.close(); }
});

test('Baro app auto sign-in: enrolled device lists opted-in accounts oldest first and codes redeem once on the EMM origin', {skip:!process.env.EMM_TEST_PGLITE}, async () => {
  const {PGlite}=await import(pathToFileURL(process.env.EMM_TEST_PGLITE).href);
  Object.assign(process.env,env);
  resetTableReadyCache();
  const db=new PGlite();
  const first=randomUUID(), second=randomUUID(), admin=randomUUID(), noOptIn=randomUUID(), other=randomUUID();
  try {
    await db.exec(`CREATE ROLE emm_api; CREATE ROLE anon; CREATE ROLE authenticated;
      CREATE TABLE public.users(id uuid PRIMARY KEY,phone_country text,phone_number text,phone_verified_at timestamptz,created_at timestamptz NOT NULL DEFAULT now());
      GRANT SELECT ON public.users TO emm_api;`);
    await db.exec(await readFile(new URL('../database/deltas/2026-12-07-qr-login.sql',import.meta.url),'utf8'));
    await db.exec(await readFile(new URL('../database/deltas/2026-12-10-qr-pc-phone.sql',import.meta.url),'utf8'));
    const add=(id,p,age)=>db.query(`INSERT INTO public.users VALUES($1,'+82',$2,'2026-01-01T00:00:00Z',now()-$3::interval)`,[id,p,age]);
    await add(second,phone,'1 day'); await add(first,phone,'3 days'); await add(admin,phone,'5 days'); await add(noOptIn,phone,'7 days'); await add(other,'01000000002','9 days');
    for (const id of [first,second,admin,other]) await db.query(`INSERT INTO public.qr_login_opt_in VALUES($1,'2026-01-01T00:00:00Z')`,[id]);
    await db.exec('SET ROLE emm_api');
    const server=new QrLoginController({query:async (sql, params)=>{
      const r=await db.query(sql,params); return {...r,rowCount:r.rows.length || r.affectedRows};
    }});
    const mock=server.provider;
    let deviceStatus={state:'waiting'};
    const issued=[];
    mock.beginDevice=async()=>({id:deviceId,dial:'tel:0507-0000-0000'});
    mock.status=async()=>deviceStatus;
    mock.allowedUser=async id=>{ if(id===admin) throw new QrAccountPolicyError('administrator'); return {email:id===first?'first@example.invalid':'second@example.invalid'}; };
    mock.issue=async id=>{issued.push(id);return {userId:id};};
    assert.equal((await server.options()).appLogin,false);
    const device=(await server.deviceStart(req(),{platform:'ANDROID'})).device;
    // the new endpoints stay closed until the delta is applied
    await assert.rejects(server.deviceAccounts(req(),{device,phone}),{status:503});
    await db.exec('RESET ROLE');
    const ddl=await readFile(new URL('../database/deltas/2026-12-26-qr-app-login.sql',import.meta.url),'utf8');
    await db.exec(ddl); await db.exec(ddl); await db.exec('SET ROLE emm_api');
    resetTableReadyCache('public.qr_login_app_code');
    assert.equal((await server.options()).appLogin,true);
    // not enrolled yet (ARS pending) -> nothing
    await assert.rejects(server.deviceAccounts(req(),{device,phone}),{status:401});
    deviceStatus={state:'verified',phone};
    assert.deepEqual(await server.deviceStatus(req(),{device,phone}),{state:'verified'});
    // another number on the same device, a forged device token, or a browser origin cannot list accounts
    await assert.rejects(server.deviceAccounts(req(),{device,phone:'01000000002'}),{status:401});
    await assert.rejects(server.deviceAccounts(req(),{device:'A'.repeat(43),phone}),{status:401});
    await assert.rejects(server.deviceAccounts(req('https://untrusted.invalid'),{device,phone}),{status:401});
    assert.deepEqual(await server.deviceAccounts(appReq(),{device,phone}),{accounts:[
      {id:first,email:'first@example.invalid'},{id:second,email:'second@example.invalid'}]});
    // default = oldest account; the app never receives a session, only a one-time code URL
    const a=await server.deviceLogin(appReq(),{device,phone});
    assert.equal(a.state,'ready'); assert.equal(a.accounts,2); assert.equal(a.userId,first); assert.equal(a.session,undefined);
    const code=new URL(a.loginUrl).hash.replace(/^#login=/,'');
    assert.match(code,/^[\w-]{43}$/); assert.ok(a.loginUrl.startsWith(origin+'/auth/qr/approve#login='));
    const stored=(await db.query('SELECT code_key,ceil(extract(epoch from expires_at-now()))::int t FROM public.qr_login_app_code')).rows;
    assert.equal(stored.length,1); assert.notEqual(stored[0].code_key,code); assert.ok(stored[0].t<=60);
    // redeem is for the EMM origin only, and only once
    await assert.rejects(server.deviceRedeem(appReq(),{code}),{status:401});
    await assert.rejects(server.deviceRedeem(req('https://untrusted.invalid'),{code}),{status:401});
    const results=await Promise.all([server.deviceRedeem(req(),{code}),server.deviceRedeem(req(),{code}).catch(e=>e)]);
    assert.equal(results.filter(r=>r.state==='signed-in').length,1); assert.deepEqual(issued,[first]);
    // choosing another listed account works; an unlisted (admin / not opted-in / other number) one does not
    const b=await server.deviceLogin(appReq(),{device,phone,user:second});
    assert.equal(b.userId,second);
    for (const user of [admin,noOptIn,other]) await assert.rejects(server.deviceLogin(appReq(),{device,phone,user}),{status:401});
    // the account changes number before the code is used -> refused
    await db.exec('RESET ROLE');
    await db.query(`UPDATE public.users SET phone_number='01000000009' WHERE id=$1`,[second]);
    await db.exec('SET ROLE emm_api');
    await assert.rejects(server.deviceRedeem(req(),{code:new URL(b.loginUrl).hash.slice(7)}),{status:401});
    // expired codes are refused
    const c=await server.deviceLogin(appReq(),{device,phone});
    await db.exec('RESET ROLE');
    await db.query(`UPDATE public.qr_login_app_code SET expires_at=now()-interval '1 second'`);
    await db.exec('SET ROLE emm_api');
    await assert.rejects(server.deviceRedeem(req(),{code:new URL(c.loginUrl).hash.slice(7)}),{status:401});
    assert.deepEqual(issued,[first]);
    // no opted-in account for the number -> setup required, no code
    await db.exec('RESET ROLE'); await db.query('DELETE FROM public.qr_login_opt_in'); await db.exec('SET ROLE emm_api');
    assert.deepEqual(await server.deviceLogin(appReq(),{device,phone}),{state:'account-setup-required'});
    await db.exec('RESET ROLE; SET ROLE authenticated');
    await assert.rejects(db.query('SELECT * FROM public.qr_login_app_code'), {code:'42501'});
  } finally { await db.close(); }
});
