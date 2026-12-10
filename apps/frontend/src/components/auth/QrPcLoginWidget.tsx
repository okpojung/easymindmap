import { useEffect, useId, useRef, useState } from 'react';

export type PcQrResult<T> = { state: string; code?: string; session?: T };
export interface PcQrClient<T> {
  start(phone: string): Promise<{desktop:string;scanUrl:string;seconds:number}>;
  status(desktop:string, signal:AbortSignal): Promise<PcQrResult<T>>;
  cancel(desktop:string): Promise<unknown>;
  validScanUrl(value:string): boolean;
}
export const pcQrCopy = {
  ko: { title:'휴대폰 번호 로그인', phone:'계정에 인증한 휴대폰 번호', generate:'QR 만들기', regenerate:'QR 다시 만들기', wait:'QR을 만드는 중입니다.', scan:'휴대폰 카메라 또는 지원 앱으로 QR을 스캔해 주세요.', left:'남은 시간', expired:'QR이 만료되었습니다. 새 QR을 만들어 주세요.', error:'진행하지 못했습니다. 새 QR을 만들어 다시 시도해 주세요.', code:'인증번호', enterCode:'전화가 연결되면 PC에 표시된 인증번호를 전화 키패드로 입력하세요.', back:'아이디·비밀번호로 로그인', qr:'휴대폰 로그인 QR', seconds:'초', verified:'인증을 확인했습니다.' },
  en: { title:'Sign in with phone number', phone:'Phone number verified for this account', generate:'Create QR code', regenerate:'Create a new QR code', wait:'Creating a QR code…', scan:'Scan the QR code with your camera or a supported app.', left:'Time left', expired:'The QR code expired. Create a new code.', error:'Could not continue. Create a new QR code and try again.', code:'Verification code', enterCode:'Once connected, enter the code shown here on the phone keypad.', back:'Back to email and password', qr:'Phone sign-in QR code', seconds:'s', verified:'Verification completed.' },
};
export const normalizePcPhone = (input:string) => {
  const value = input.replace(/[\s-]/g,'').replace(/^\+82/, '0');
  return /^010\d{8}$/.test(value) ? value : null;
};
const delay = (ms:number) => new Promise(resolve => setTimeout(resolve,ms));
type Run = { cancel:AbortController; desktop?:string };
// Reusable UI: signup/account rules and auth storage stay in the site's adapter, not in the widget.
export function QrPcLoginWidget<T>({client, lang, onBack, onLogin}: {
  client:PcQrClient<T>; lang:'ko'|'en'; onBack:()=>void; onLogin:(session:T)=>void;
}) {
  const t=pcQrCopy[lang], id=useId();
  const [phone,setPhone]=useState(''), [image,setImage]=useState(''), [remaining,setRemaining]=useState(0), [code,setCode]=useState('');
  const [state,setState]=useState<'idle'|'loading'|'waiting'|'expired'|'error'|'complete'>('idle');
  const current=useRef<Run|null>(null), title=useRef<HTMLHeadingElement>(null);
  function revoke(run:Run) { if(run.desktop) void client.cancel(run.desktop).catch(()=>{}); }
  function stop() { const r=current.current;current.current=null;if(r){r.cancel.abort();revoke(r);} }
  useEffect(()=>{ title.current?.focus(); return stop; },[client]);
  async function start(ev:React.FormEvent) {
    ev.preventDefault(); const number=normalizePcPhone(phone); if (!number || state==='loading') return;
    stop();
    const run:Run={cancel:new AbortController()};current.current=run;
    const alive=()=>current.current===run&&!run.cancel.signal.aborted;
    setState('loading');setImage('');setCode('');setRemaining(0);
    let end=0;
    try {
      // Keep awaiting creation even if the user leaves, so a late response can be revoked.
      const init=await client.start(number);run.desktop=init.desktop;
      if (!alive()) { revoke(run);return; }
      if (!client.validScanUrl(init.scanUrl) || !Number.isFinite(init.seconds) || init.seconds<=0) throw Error('invalid QR');
      end=performance.now()+Math.min(120,init.seconds)*1000;
      const {toDataURL}=await import('qrcode');const png=await toDataURL(init.scanUrl,{width:232,margin:3,errorCorrectionLevel:'M'});
      if (!alive()) return;
      setImage(png);setState('waiting');
      const tick=()=>setRemaining(Math.max(0,Math.ceil((end-performance.now())/1000)));
      tick();const timer=setInterval(tick,250);
      const expiry=setTimeout(()=>{if (alive()) {stop();setState('expired');setImage('');setCode('');}}, Math.max(0,end-performance.now()));
      try {
        while (alive() && performance.now()<end) {
          const result=await client.status(init.desktop,run.cancel.signal);
          if (!alive() || performance.now()>=end) break;
          if (result.state==='failed') throw Error('failed');
          if (result.state==='signed-in' && result.session) {
            current.current=null;run.cancel.abort();setState('complete');setImage('');setCode('');setPhone('');
            onLogin(result.session);return;
          }
          setCode(result.state==='code' && /^\d{3,8}$/.test(result.code??'') ? result.code! : '');
          await delay(2200);
        }
      } finally {clearInterval(timer);clearTimeout(expiry);}
      if (alive()) {stop();setState('expired');setImage('');setCode('');}
    } catch { if (alive()) {stop();setState(end && performance.now()>=end?'expired':'error');setImage('');setCode('');} }
  }
  return <section aria-labelledby={`${id}-title`} data-testid="qr-pc-login-widget" style={{maxWidth:420,margin:'0 auto',textAlign:'center'}}>
    <h2 ref={title} tabIndex={-1} id={`${id}-title`}>{t.title}</h2>
    <form onSubmit={start}>
      <label htmlFor={`${id}-phone`} style={{display:'block',textAlign:'left',fontSize:13,fontWeight:600}}>{t.phone}</label>
      <input id={`${id}-phone`} type="tel" inputMode="tel" autoComplete="tel" maxLength={20} value={phone}
        disabled={state==='loading'||state==='waiting'} onChange={e=>setPhone(e.target.value)}
        style={{width:'100%',boxSizing:'border-box',margin:'8px 0',padding:'8px'}} />
      {state==='idle'||state==='error'||state==='expired' ? <button type="submit" disabled={!normalizePcPhone(phone)}>{state==='idle'?t.generate:t.regenerate}</button> : null}
    </form>
    {state==='loading' && <p role="status">{t.wait}</p>}
    {state==='waiting' && <><p role="timer" aria-live="off">{t.left} <strong>{remaining}{t.seconds}</strong></p>
      {code ? <div role="status"><p>{t.enterCode}</p><strong aria-label={t.code} style={{fontSize:32,letterSpacing:7}}>{code}</strong></div> : <>
        <p>{t.scan}</p>{image&&<img src={image} alt={t.qr} width={232} height={232} style={{maxWidth:'100%',height:'auto'}} />}
      </>}
    </>}
    {state==='expired' && <p role="status">{t.expired}</p>}
    {state==='error' && <p role="alert">{t.error}</p>}
    {state==='complete' && <p role="status">{t.verified}</p>}
    <button type="button" onClick={()=>{stop();onBack();}} style={{marginTop:14}}>{t.back}</button>
  </section>;
}
