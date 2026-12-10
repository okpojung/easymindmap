import { useEffect, useId, useRef, useState } from 'react';

export type PcQrResult<T> = { state: string; code?: string; session?: T };
export interface PcQrClient<T> {
  start(phone: string): Promise<{desktop:string;scanUrl:string;seconds:number}>;
  status(desktop:string, signal:AbortSignal): Promise<PcQrResult<T>>;
  cancel(desktop:string): Promise<unknown>;
  validScanUrl(value:string): boolean;
}
export const pcQrCopy = {
  ko: { title:'휴대폰 번호 로그인', phone:'휴대폰 번호', country:'국가번호', countryOption:'+82 한국', prefix:'휴대폰 앞자리', tail:'휴대폰 번호 나머지', tailHint:'나머지 7~8자리', tailHelp:'010 번호는 나머지 8자리를 입력해 주세요.', generate:'QR 만들기', regenerate:'QR 다시 만들기', wait:'QR을 만드는 중입니다.', scan:'휴대폰 카메라 또는 지원 앱으로 QR을 스캔해 주세요.', left:'남은 시간', expired:'QR이 만료되었습니다. 새 QR을 만들어 주세요.', error:'진행하지 못했습니다. 새 QR을 만들어 다시 시도해 주세요.', setup:'처음 이용할 때는 기존 방식으로 로그인한 뒤 계정 프로필에서 ‘휴대폰 QR 로그인 허용’을 켜 주세요.', setupError:'통화 인증은 확인했지만 이 번호로 로그인할 수 없습니다. 계정 프로필에서 인증한 휴대폰 번호와 ‘휴대폰 QR 로그인 허용’ 설정을 확인해 주세요.', code:'인증번호', enterCode:'전화가 연결되면 PC에 표시된 인증번호를 전화 키패드로 입력하세요.', back:'아이디·비밀번호로 로그인', qr:'휴대폰 로그인 QR', seconds:'초', verified:'인증을 확인했습니다.' },
  en: { title:'Sign in with phone number', phone:'Mobile number', country:'Country code', countryOption:'+82 South Korea', prefix:'Mobile prefix', tail:'Remaining phone digits', tailHint:'Remaining 7–8 digits', tailHelp:'Enter the remaining 8 digits for a 010 number.', generate:'Create QR code', regenerate:'Create a new QR code', wait:'Creating a QR code…', scan:'Scan the QR code with your camera or a supported app.', left:'Time left', expired:'The QR code expired. Create a new code.', error:'Could not continue. Create a new QR code and try again.', setup:'First, sign in as usual and turn on “Allow phone QR sign-in” in your account profile.', setupError:'The call was verified, but this number could not sign in. Check your verified mobile number and “Allow phone QR sign-in” in your account profile.', code:'Verification code', enterCode:'Once connected, enter the code shown here on the phone keypad.', back:'Back to email and password', qr:'Phone sign-in QR code', seconds:'s', verified:'Verification completed.' },
};
export const normalizePcPhone = (input:string) => {
  const value = input.replace(/[\s-]/g,'').replace(/^\+82/, '0');
  return /^010\d{8}$/.test(value) ? value : null;
};
export const pcPhoneTail = (input:string) => {
  const digits=input.normalize('NFKC').replace(/[^0-9]/g,'');
  if (/^820?10[0-9]{7,8}$/.test(digits)) return digits.replace(/^820?10/,'');
  if (/^010[0-9]{7,8}$/.test(digits)) return digits.slice(3);
  return digits;
};
const delay = (ms:number) => new Promise(resolve => setTimeout(resolve,ms));
type Run = { cancel:AbortController; desktop?:string };
// Reusable UI: signup/account rules and auth storage stay in the site's adapter, not in the widget.
export function QrPcLoginWidget<T>({client, lang, onBack, onLogin}: {
  client:PcQrClient<T>; lang:'ko'|'en'; onBack:()=>void; onLogin:(session:T)=>void;
}) {
  const t=pcQrCopy[lang], id=useId();
  const [phone,setPhone]=useState(''), [image,setImage]=useState(''), [remaining,setRemaining]=useState(0), [code,setCode]=useState('');
  const [state,setState]=useState<'idle'|'loading'|'waiting'|'expired'|'error'|'account-setup'|'complete'>('idle');
  const current=useRef<Run|null>(null), title=useRef<HTMLHeadingElement>(null);
  function revoke(run:Run) { if(run.desktop) void client.cancel(run.desktop).catch(()=>{}); }
  function stop() { const r=current.current;current.current=null;if(r){r.cancel.abort();revoke(r);} }
  useEffect(()=>{ title.current?.focus(); return stop; },[client]);
  async function start(ev:React.FormEvent) {
    ev.preventDefault(); const number=normalizePcPhone('010'+phone); if (!number || state==='loading') return;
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
          if (result.state==='account-setup-required') {
            stop();setState('account-setup');setImage('');setCode('');return;
          }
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
  const inputLocked=state==='loading'||state==='waiting';
  const fieldStyle={height:40,border:'1px solid var(--emm-input-border, #d9d9d9)',borderRadius:8,background:'transparent',color:'inherit',font:'inherit',padding:'0 10px',width:'100%',boxSizing:'border-box' as const,minWidth:0};
  return <section aria-labelledby={`${id}-title`} data-testid="qr-pc-login-widget" style={{maxWidth:420,margin:'0 auto',textAlign:'center'}}>
    <h2 ref={title} tabIndex={-1} id={`${id}-title`}>{t.title}</h2>
    <form onSubmit={start}>
      <div role="group" aria-labelledby={`${id}-phone-title`} style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap',margin:'12px 0'}}>
        <span id={`${id}-phone-title`} style={{fontSize:14,textAlign:'left',whiteSpace:'nowrap'}}>{t.phone}</span>
        <div style={{display:'grid',gridTemplateColumns:'minmax(0,1.1fr) minmax(0,.75fr) minmax(0,1.5fr)',gap:6,flex:'1 1 265px',width:'100%',minWidth:0}}>
          <select aria-label={t.country} defaultValue="+82" disabled={inputLocked} style={fieldStyle}>
            <option value="+82">{t.countryOption}</option>
          </select>
          <select aria-label={t.prefix} defaultValue="010" disabled={inputLocked} style={fieldStyle}>
            <option value="010">010</option>
          </select>
          <input id={`${id}-phone`} aria-label={t.tail} type="tel" inputMode="numeric" autoComplete="tel-local" maxLength={24} placeholder={t.tailHint} value={phone}
            disabled={inputLocked} onChange={e=>setPhone(pcPhoneTail(e.target.value))} style={fieldStyle} />
        </div>
      </div>
      {!inputLocked && phone.length>0 && phone.length!==8 && <p role="status" style={{fontSize:12}}>{t.tailHelp}</p>}
      {state==='idle'||state==='error'||state==='expired' ? <button type="submit" disabled={!normalizePcPhone('010'+phone)}>{state==='idle'?t.generate:t.regenerate}</button> : null}
    </form>
    {state==='idle' && <p style={{fontSize:13,lineHeight:1.5,opacity:.8}}>{t.setup}</p>}
    {state==='account-setup' && <p role="alert">{t.setupError}</p>}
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
