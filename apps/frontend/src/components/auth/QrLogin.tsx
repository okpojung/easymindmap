import { useEffect, useRef, useState } from 'react';
import { captureAuthIdentity, getFreshAccessToken, isAuthIdentityCurrent, useAuthStore } from '@/stores/authStore';
import { authEnabled, type AuthSession } from '@/services/cloud/supabaseAuth';
import { QrPcLoginWidget, type PcQrClient, type PcQrResult } from './QrPcLoginWidget';

export const QR_APPROVAL_PATH = '/auth/qr/approve';
const API = String(import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const messages = {
  ko: { enter: 'QR로 로그인', settings: '휴대폰 QR 로그인 허용', setup: '인증된 휴대폰 번호에 QR 로그인을 허용합니다. 번호가 바뀌면 다시 설정하세요.', retry: '다시 시작', stop: '취소', scan: '본인이 연 로그인 화면의 QR만 스캔하세요. Baro 앱 또는 휴대폰 카메라를 사용할 수 있습니다.', issue: 'QR 로그인에 실패했습니다. 인증된 번호와 계정 설정을 확인한 뒤 새 QR로 다시 시도하세요.', code: '인증번호', app: 'Baro 앱의 승인 화면에 입력하세요.', call: '전화가 연결되면 전화 키패드에 입력하세요.', mobile: 'EasyMindMap QR 로그인 승인', phone: 'EasyMindMap에 인증된 휴대폰 번호', startCall: 'ARS 인증하기', pcHelp: 'PC의 남은 시간 안에 아래 버튼을 눌러 전화하세요. QR을 스캔하는 것만으로는 전화가 걸리지 않습니다.', dial: 'ARS 전화 연결 화면 열기', callNow: '전화 앱 열기', callPrompt: '전화 앱에서 통화를 눌러 주세요. 앱이 열리지 않으면 아래 버튼을 눌러 주세요.', confirm: '로그인 승인', approved: '승인했습니다. 원래 로그인 화면으로 돌아가세요.', invalid: '만료되었거나 잘못된 QR입니다.', callHelp: '전화 연결 후 PC에 표시되는 숫자를 전화 키패드로 입력하세요.', opening: 'ARS 인증 화면을 여는 중입니다…', done: 'ARS 인증이 완료되었습니다. PC 화면에서 로그인이 이어집니다.', doneGo: 'EasyMindMap 홈으로 이동', doneSoon: '잠시 후 EasyMindMap 홈으로 이동합니다.', appLogin: '로그인하는 중입니다…', appLoginFailed: '자동 로그인에 실패했습니다. 바로앱+에서 다시 시도하거나 직접 로그인해 주세요.' },
  en: { enter: 'Sign in with a QR code', settings: 'Allow phone QR sign-in', setup: 'Allow QR sign-in for your verified phone. Enable it again after changing numbers.', retry: 'Start again', stop: 'Cancel', scan: 'Only scan a QR code from a sign-in screen you opened. Use Baro or your phone camera.', issue: 'QR sign-in failed. Check your verified number and account settings, then use a new QR code.', code: 'Verification code', app: 'Enter this in the Baro approval screen.', call: 'Enter this on the phone keypad during the call.', mobile: 'Approve EasyMindMap QR sign-in', phone: 'Phone number verified in EasyMindMap', startCall: 'Start ARS verification', pcHelp: 'Tap the button before the PC timer ends. Scanning the QR code does not start a call.', dial: 'Open the ARS call page', callNow: 'Open the phone app', callPrompt: 'Tap Call in the phone app. If it did not open, use the button below.', confirm: 'Approve sign-in', approved: 'Approved. Return to the sign-in screen.', invalid: 'Invalid or expired QR code.', callHelp: 'During the call, enter the number shown on your computer on the phone keypad.', opening: 'Opening the ARS call page…', done: 'ARS verification is complete. Sign-in continues on your PC screen.', doneGo: 'Go to EasyMindMap home', doneSoon: 'Taking you to EasyMindMap home shortly.', appLogin: 'Signing you in…', appLoginFailed: 'Automatic sign-in failed. Try again from the Baro app or sign in yourself.' },
};
const mobileCallErrors = {
  ko:{ invalid:'이 QR의 전화 연결이 끝났거나 만료됐습니다. PC에서 새 QR을 만든 뒤 다시 스캔해 주세요.',
    unavailable:'ARS 전화 연결을 준비하지 못했습니다. PC 시간이 남아 있으면 다시 눌러 보고, 안 되면 새 QR로 시도해 주세요.',
    limited:'요청이 너무 많습니다. 잠시 뒤 PC에서 새 QR을 만들어 주세요.' },
  en:{ invalid:'This QR call has ended or expired. Generate a new QR code on your computer and scan it again.',
    unavailable:'Could not prepare the ARS call. Try again if the PC timer is still running, or use a new QR code.',
    limited:'Too many requests. Wait a moment, then generate a new QR code on your computer.' },
};
class QrRequestError extends Error { constructor(readonly status:number) { super('qr'); } }
const copy = () => messages[document.documentElement.lang.startsWith('ko') || navigator.language.startsWith('ko') ? 'ko' : 'en'];
async function qrRequest<T>(path: string, body?: object, signal?: AbortSignal, access?: string) {
  const r = await fetch(`${API}/v1/auth/qr/${path}`, { method: body ? 'POST' : 'GET', cache: 'no-store', signal,
    credentials: 'omit', redirect: 'error', headers: { ...(body ? { 'Content-Type': 'application/json', 'X-EMM-QR': 'v1' } : {}),
      ...(access ? { Authorization: `Bearer ${access}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new QrRequestError(r.status);
  return await r.json() as T;
}
type QrSession = Omit<AuthSession,'expiresAt'> & {expiresIn:number};
export function useQrPcAvailable(allowed:boolean) {
  const [available,setAvailable]=useState(false);
  useEffect(()=>{
    if (!authEnabled || !allowed) return;
    const c=new AbortController();
    void qrRequest<{pcPhone?:boolean}>('options',undefined,c.signal).then(r=>setAvailable(r.pcPhone===true)).catch(()=>{});
    return ()=>c.abort();
  },[allowed]);
  return allowed && available;
}
export function QrPcLogin({onBack,onDone}:{onBack:()=>void;onDone:()=>void}) {
  const [identity]=useState(captureAuthIdentity);
  const [client]=useState<PcQrClient<QrSession>>(()=>({
    start:phone=>qrRequest('start',{phone}),
    status:(desktop,signal)=>{
      if (!isAuthIdentityCurrent(identity)) return Promise.resolve({state:'failed'});
      return qrRequest<PcQrResult<QrSession>>('status',{desktop},signal);
    },
    cancel:desktop=>qrRequest('cancel',{desktop}),
    validScanUrl:value=>{
      try { const u=new URL(value);return u.origin===location.origin && u.pathname===QR_APPROVAL_PATH && !u.search && /^#pc=[a-zA-Z0-9_-]{43}$/.test(u.hash); }
      catch { return false; }
    },
  }));
  return <QrPcLoginWidget client={client} lang={copy()===messages.ko?'ko':'en'} onBack={onBack} onLogin={r=>{
    if(!isAuthIdentityCurrent(identity)) return;
    const {expiresIn,...session}=r;
    useAuthStore.getState().setSession({...session,expiresAt:Date.now()+expiresIn*1000});onDone();
  }} />;
}
function useQrAvailable() {
  const [enabled,set] = useState(false);
  useEffect(() => {
    if (!authEnabled) return;
    const abort = new AbortController();
    void qrRequest<{ enabled: boolean }>('options', undefined, abort.signal).then(r => set(r.enabled === true)).catch(() => {});
    return () => abort.abort();
  },[]);
  return enabled;
}
export function QrLoginButton({onDone}: {onDone?: () => void}) {
  const enabled = useQrAvailable(), t = copy();
  const [image,setImage] = useState(''), [code,setCode] = useState(''), [state,set] = useState('idle');
  const operation = useRef<AbortController | null>(null);
  useEffect(() => () => operation.current?.abort(), []);
  function cancel() { operation.current?.abort(); operation.current=null; set('idle'); setCode(''); setImage(''); }
  async function begin() {
    cancel();
    const abort = new AbortController(); operation.current=abort;
    const identity = captureAuthIdentity();
    set('loading');
    try {
      const start = await qrRequest<{desktop:string;scanUrl:string;seconds:number}>('start',{},abort.signal);
      const u = new URL(start.scanUrl);
      if (u.origin !== location.origin || u.pathname !== QR_APPROVAL_PATH || u.search || !/^#scan=[\w-]{43}$/.test(u.hash)) throw Error('url');
      const { toDataURL } = await import('qrcode');
      const png = await toDataURL(u.href, { width: 236, margin: 3, errorCorrectionLevel: 'M' });
      if (abort.signal.aborted) return;
      setImage(png); set('waiting');
      const expires = Date.now() + Math.min(180, start.seconds) * 1000;
      while (!abort.signal.aborted && isAuthIdentityCurrent(identity) && Date.now() < expires) {
        const r = await qrRequest<{state:string;code?:string;session?:Omit<AuthSession,'expiresAt'> & {expiresIn:number}}>('status',{desktop:start.desktop},abort.signal);
        if (abort.signal.aborted || !isAuthIdentityCurrent(identity)) return;
        if (r.state === 'failed') break;
        if (r.state === 'signed-in' && r.session) {
          const { expiresIn, ...s } = r.session;
          useAuthStore.getState().setSession({...s,expiresAt:Date.now()+expiresIn*1000});
          cancel(); onDone?.(); return;
        }
        setCode(typeof r.code==='string' ? r.code : ''); set(r.state);
        await new Promise(resolve => setTimeout(resolve, 2300));
      }
      if (!abort.signal.aborted) throw Error('expired');
    } catch { if (!abort.signal.aborted) { set('error'); setImage(''); setCode(''); } }
  }
  if (!enabled) return null;
  return <section aria-label={t.enter} style={{margin:'8px 0',textAlign:'center'}}>
    {state==='idle' || state==='error' ? <button type="button" onClick={() => void begin()}>{state==='idle' ? t.enter : t.retry}</button> :
      <button type="button" onClick={cancel}>{t.stop}</button>}
    {state==='error' && <p role="alert">{t.issue}</p>}
    {image && !code && <><p>{t.scan}</p><img src={image} alt={t.enter} width={236} height={236} /></>}
    {code && <div role="status"><p>{state==='app-code' ? t.app : t.call}</p><strong aria-label={t.code} style={{fontSize:32,letterSpacing:7}}>{code}</strong></div>}
  </section>;
}
type QrRestriction = 'administrator' | 'mfa' | 'account';
type QrPreference = {enabled:boolean; restriction?:QrRestriction|null};
const preferenceCopy = {
  ko: { administrator:'관리자 계정은 보안 정책상 휴대폰 QR 로그인을 사용할 수 없습니다. 기존 로그인 방식을 사용해 주세요.',
    mfa:'다단계 인증이 설정된 계정은 휴대폰 QR 로그인을 사용할 수 없습니다. 기존 로그인 방식을 사용해 주세요.',
    account:'이 계정은 휴대폰 QR 로그인을 사용할 수 없습니다. 기존 로그인 방식을 사용해 주세요.',
    loadError:'QR 로그인 설정을 불러오지 못했습니다.', saveError:'QR 로그인 설정을 저장하지 못했습니다. 다시 시도해 주세요.', retry:'다시 불러오기' },
  en: { administrator:'Administrator accounts cannot use phone QR sign-in. Use your existing sign-in method.',
    mfa:'Accounts with multi-factor authentication cannot use phone QR sign-in. Use your existing sign-in method.',
    account:'This account cannot use phone QR sign-in. Use your existing sign-in method.',
    loadError:'Could not load the QR sign-in setting.', saveError:'Could not save the QR sign-in setting. Try again.', retry:'Reload setting' },
};
export function QrLoginOptIn({verified}: {verified:boolean}) {
  const enabled = useQrAvailable(), t = copy(), text = preferenceCopy[t === messages.ko ? 'ko' : 'en'];
  const [value,setValue] = useState<QrPreference | null>(null), [error,setError] = useState<'load'|'save'|null>(null), [busy,setBusy] = useState(false), [reload,setReload] = useState(0);
  const user = useAuthStore(s=>s.session?.userId);
  useEffect(() => {
    if (!enabled || !verified || !user) return;
    const abort = new AbortController(); setValue(null); setError(null);
    void getFreshAccessToken().then(a=>{
      if (!a) throw Error('session');
      return qrRequest<QrPreference>('opt-in',undefined,abort.signal,a);
    }).then(r=>{ if (!abort.signal.aborted) setValue(r); })
      .catch(()=>{if(!abort.signal.aborted)setError('load');});
    return ()=>abort.abort();
  },[enabled,verified,user,reload]);
  if (!enabled || !verified || !user) return null;
  const restriction=value?.restriction;
  return <div style={{margin:'8px 0'}} data-testid="qr-login-preference"><label><input type="checkbox" checked={value?.enabled===true} disabled={busy || value===null || (!!restriction && !value.enabled)}
    onChange={async e=>{
      const checked=e.target.checked, identity=captureAuthIdentity(); setBusy(true); setError(null);
      try { const a=await getFreshAccessToken(); if (!isAuthIdentityCurrent(identity)) return; if (!a) throw Error('session');
        const p=await qrRequest<{enabled:boolean}>('opt-in',{enabled:checked},undefined,a);
        if(isAuthIdentityCurrent(identity))setValue({...p,restriction});
      } catch { if(isAuthIdentityCurrent(identity))setError('save'); } finally {setBusy(false);}
    }}/>{t.settings}</label><p>{restriction ? text[restriction] : t.setup}</p>
    {error && <p role="alert">{error==='load' ? text.loadError : text.saveError} {' '}<button type="button" onClick={()=>setReload(n=>n+1)}>{text.retry}</button></p>}
  </div>;
}
export function QrApprovalPage() {
  const t = copy();
  const [link] = useState(() => ({ app: /^#app=([a-f0-9]{64})\.([\w-]{43})$/.exec(location.hash), scan: /^#scan=([\w-]{43})$/.exec(location.hash), pc: /^#pc=([\w-]{43})$/.exec(location.hash),
    // ARS2FA sends the phone back here after a verified call (return_url). Nothing is trusted from it:
    // the PC session is minted only through the server-side verify. This screen just closes the loop.
    done: location.hash === '#done=pc',
    // Baro app auto sign-in: a one-time code from POST device/login, redeemed here on our own origin.
    login: /^#login=([\w-]{43})$/.exec(location.hash) }));
  const [appLogin,setAppLogin] = useState<'busy'|'failed'>('busy');
  const appStarted = useRef(false);
  useEffect(() => {
    if (!link.login || appStarted.current) return;
    appStarted.current = true;
    void (async () => {
      try {
        const r = await qrRequest<{state:string;session?:QrSession}>('device/redeem',{code:link.login![1]});
        if (r.state !== 'signed-in' || !r.session) throw Error('session');
        const {expiresIn,...s} = r.session;
        const auth = useAuthStore.getState();
        // switching accounts: close the previous one the same way logout does (drafts are discarded)
        if (auth.session && auth.session.userId !== s.userId) await auth.signOut();
        auth.adoptSocialSession({...s,expiresAt:Date.now()+expiresIn*1000});
        window.location.replace('/');
      } catch { setAppLogin('failed'); }
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [entry,setEntry] = useState(''), [dial,setDial] = useState(''), [state,set] = useState(() => link.pc ? 'busy' : 'idle');
  useEffect(() => {
    if (!link.done) return;
    const id = window.setTimeout(() => window.location.replace('/'), 4000);
    return () => window.clearTimeout(id);
  }, [link.done]);
  // PC-mode links have nothing to enter on the phone, so the ARS call page opens right away
  // (no intermediate "ARS 인증하기" page). The fallback links appear only if leaving is blocked.
  const [fallback,setFallback] = useState(!link.pc);
  const autoStarted = useRef(false);
  const [callError,setCallError] = useState<keyof typeof mobileCallErrors.ko | null>(null);
  const [direct,setDirect] = useState<{uri:string;until:number} | null>(null);
  useEffect(() => { if (location.hash) history.replaceState(null,'',QR_APPROVAL_PATH); },[]);
  useEffect(() => {
    if (!direct) return;
    const id = window.setTimeout(() => setDirect(null), Math.max(0, direct.until-Date.now()));
    return () => window.clearTimeout(id);
  }, [direct]);
  useEffect(() => {
    if (!link.pc || autoStarted.current) return;
    autoStarted.current = true;
    void start(true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!dial || fallback) return;
    const id = window.setTimeout(() => setFallback(true), 3000);
    return () => window.clearTimeout(id);
  }, [dial, fallback]);
  async function submit(ev: React.FormEvent) {
    ev.preventDefault(); if (state==='busy') return;
    await start(false);
  }
  async function start(auto: boolean) {
    if (!auto && state==='busy') return;
    set('busy');setCallError(null);
    try {
      if (link.app) {
        await qrRequest('approve',{scan:link.app[1],mobile:link.app[2],code:entry}); set('approved'); return;
      }
      if (!link.scan && !link.pc) return;
      const request = link.pc ? {scan:link.pc[1]} : {scan:link.scan![1],phone:entry.replace(/[\s-]/g,'')};
      const {dialUrl,dialUri,seconds} = await qrRequest<{dialUrl:string;dialUri?:string;seconds?:number}>('camera',request);
      if(!/^https:\/\/ars2fa\.baro\.me\/m\/ars\/[A-Za-z0-9_-]{12,180}$/.test(dialUrl)) throw Error('url');
      setEntry(''); setDial(dialUrl); set('dial');
      if (typeof dialUri==='string' && /^tel:0507[0-9]{8}$/.test(dialUri) && typeof seconds==='number' && Number.isFinite(seconds) && seconds>0) {
        setDirect({uri:dialUri,until:Date.now()+Math.min(seconds,120)*1000});
      }
      // Go straight to the provider's call page (its own "전화걸기" button). The links below stay
      // only as a fallback if this navigation is blocked (e.g. a WebView that refuses to leave).
      window.location.assign(dialUrl);
    } catch (err) {
      if (!link.app) setCallError(err instanceof QrRequestError && err.status===401 ? 'invalid' :
        err instanceof QrRequestError && err.status===429 ? 'limited' : 'unavailable');
      set('error');
    }
  }
  return <main style={{maxWidth:420,margin:'45px auto',padding:'0 16px'}}><h1>{t.mobile}</h1>
    {link.login ? <p role={appLogin==='failed' ? 'alert' : 'status'} data-testid="qr-app-login">{appLogin==='failed' ? t.appLoginFailed : t.appLogin}</p> :
      link.done ? <div data-testid="qr-approval-done"><p role="status">{t.done}</p><p>{t.doneSoon}</p><p><a href="/">{t.doneGo}</a></p></div> :
      !link.app && !link.scan && !link.pc ? <p role="alert">{t.invalid}</p> : state==='approved' ? <p role="status">{t.approved}</p> :
      (link.pc && state==='busy' && !dial) || (dial && !fallback) ? <p role="status">{t.opening}</p> : dial ? <>
      {direct && <><p>{t.callPrompt}</p><p><a href={direct.uri}>{t.callNow}</a></p></>}
      <p>{t.callHelp}</p><a href={dial} rel="noreferrer">{t.dial}</a>
    </> : <form onSubmit={submit}><p>{link.app ? t.scan : link.pc ? t.pcHelp : t.callHelp}</p>{!link.pc && <><label htmlFor="qr-mobile-entry">{link.app ? t.code : t.phone}</label>
      <input style={{display:'block',margin:'10px 0'}} id="qr-mobile-entry" value={entry} onChange={e=>setEntry(e.target.value)}
        autoComplete="off" type={link.app ? 'text' : 'tel'} inputMode="numeric" maxLength={link.app ? 3 : 20} required /></>}
      <button type="submit" disabled={state==='busy' || (link.app && !/^\d{3}$/.test(entry))}>{link.app ? t.confirm : t.startCall}</button>
      {state==='error' && <p role="alert">{callError ? mobileCallErrors[t===messages.ko?'ko':'en'][callError] : t.issue}</p>}
    </form>}
  </main>;
}
