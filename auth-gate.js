/* InspecteurBot — garde d'accès Supabase. Comptes existants uniquement. */
(function () {
'use strict';
function appRootUrl(){
 const authScript=Array.from(document.scripts).find(script=>/auth-gate\.js(?:\?|$)/i.test(script.src||""));
 return authScript?new URL(".",authScript.src):new URL("./",location.href);
}
if (window.__inspecteurBotAuthLoaded) return;
window.__inspecteurBotAuthLoaded = true;

const IB_APP_BUILD='20261216-fullwidth-mobile-ui-v16';
let ibUpdateCheckAt=0,ibUpdateCheckRunning=false;
async function checkInspecteurBotUpdate(force=false){
 if(ibUpdateCheckRunning||navigator.onLine===false)return false;
 if(!force&&Date.now()-ibUpdateCheckAt<60000)return false;
 ibUpdateCheckRunning=true;ibUpdateCheckAt=Date.now();
 try{
  const response=await fetch(new URL('app-version.json?check='+Date.now(),appRootUrl()),{method:'GET',cache:'no-store',credentials:'same-origin',headers:{'Cache-Control':'no-cache','Pragma':'no-cache'}});
  if(!response.ok)throw new Error('Version serveur indisponible');
  const latest=await response.json();
  if(!latest||typeof latest.build!=='string'||!latest.build)throw new Error('Version serveur invalide');
  if(latest.build!==IB_APP_BUILD){
   const guard='inspecteurbot_update_reload_'+latest.build;
   const attempts=Number(sessionStorage.getItem(guard)||0);
   if(attempts>=2)return false;
   sessionStorage.setItem(guard,String(attempts+1));
   try{
    if('serviceWorker' in navigator){
     const registrations=await navigator.serviceWorker.getRegistrations();
     await Promise.all(registrations.map(reg=>reg.update().catch(()=>{})));
    }
    // Ne pas effacer Cache Storage ici : le Service Worker migre les fichiers hors-ligne.
    // localStorage et IndexedDB ne sont jamais supprimés lors d'une mise à jour.
   }catch(cleanError){console.info('Mise à jour du cache différée',cleanError)}
   // Une mise à jour du code ne déconnecte jamais un compte actif.
   // La validité reste contrôlée par Supabase et la fonction igt-session-start.
   const refreshUrl=new URL(location.href);
   refreshUrl.searchParams.set('ibrefresh',latest.build);
   location.replace(refreshUrl.href);
   return true;
  }
  return false;
 }catch(error){console.info('Contrôle de mise à jour indisponible, poursuite avec la version locale.',error);return false}
 finally{ibUpdateCheckRunning=false}
}
function startLiveUpdateChecks(){
 // Vérifier les mises à jour après l'affichage initial, sans concurrencer l'authentification.
 window.setTimeout(()=>void checkInspecteurBotUpdate(true),2500);
 window.addEventListener('online',()=>void checkInspecteurBotUpdate(true));
 window.addEventListener('focus',()=>void checkInspecteurBotUpdate(false));
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)void checkInspecteurBotUpdate(false)});
 if('serviceWorker' in navigator){
  navigator.serviceWorker.addEventListener('message',event=>{
   const data=event.data||{};
   if(data.type==='IB_BACKGROUND_REFRESH'&&data.build&&data.build!==IB_APP_BUILD)void checkInspecteurBotUpdate(true);
  });
 }
}

const SUPABASE_URL='https://icymfsvbuandgvrhwmaw.supabase.co';
const KEY='sb_publishable_ehMQbO5ac2-9RSdiOmxKJw_yPw2ES7z';
const IB_LAST_EMAIL_KEY='inspecteurbot-last-login-email-v1';
function rememberLastEmail(value){const email=String(value||'').trim().toLowerCase();if(!email||!email.includes('@'))return;try{localStorage.setItem(IB_LAST_EMAIL_KEY,email)}catch(e){console.warn('Mémorisation de l’adresse e-mail indisponible',e)}}
function getRememberedEmail(){try{return localStorage.getItem(IB_LAST_EMAIL_KEY)||''}catch(_){return ''}}
let client=null,user=null,profile=null,busy=false,expiry=null,validation=null,recovery=false,sessionDeadline=0,presenceTimer=null,realtimePresenceChannel=null,presenceReconnectTimer=null,presenceGraceTimer=null,presenceRetryAttempt=0,presenceUpdateInFlight=false,presenceClientKey='',presenceClientUserId='',passkeyEnrollmentInProgress=false,lastPublishedPresenceSignature='';
window.__ibPresenceRealtimeHealthy=false;window.__ibOnlineUserIds=new Set();
const css=document.createElement('style');
css.textContent=`\nhtml,body{max-width:100%;overflow-x:hidden;overscroll-behavior:contain}
@media (min-width: 700px) {
 html { background:#041c5c !important; min-height:100%; }
 body {
  width:100% !important; max-width:none !important; min-height:100vh !important;
  margin:0 !important; overflow-x:hidden !important; box-shadow:none !important;
 }
 .menu-index { grid-template-columns:repeat(3,minmax(0,1fr)) !important; gap:18px !important; }
 .menu-index a { min-width:0 !important; height:105px !important; }
 .quick-grid { grid-template-columns:1fr !important; }
 .container,.main-container,.app-container,.page-container,.content-wrapper {
  max-width:none !important; width:100% !important;
 }
 img,video,canvas,iframe { max-width:100%; }
 table { max-width:100%; }
}\nbody{position:relative}\nimg,video,canvas,iframe{max-width:100%}\n
html:not(.inspecteur-auth-ready) body>*:not(#ib-auth-gate):not(#ib-startup-splash){visibility:hidden!important}\nhtml:not(.inspecteur-auth-ready) body::before{content:"InspecteurBot";position:fixed;inset:0;z-index:2147482998;display:grid;place-items:center;padding:0 20px 74px;background:radial-gradient(circle at 50% 35%,#123f70 0%,#071b34 58%,#031126 100%);color:#fff;font:800 clamp(30px,7vw,44px) Arial,sans-serif;letter-spacing:.2px;visibility:visible!important}\nhtml:not(.inspecteur-auth-ready) body::after{content:"";position:fixed;left:calc(50% - 16px);top:calc(50% + 16px);z-index:2147482998;width:28px;height:28px;border:3px solid #ffffff40;border-top-color:#ffd700;border-radius:50%;animation:ib-first-paint-spin .8s linear infinite;visibility:visible!important}\n@keyframes ib-first-paint-spin{to{transform:rotate(360deg)}}\nhtml.inspecteur-auth-ready body::before,html.inspecteur-auth-ready body::after{display:none!important}\n#ib-auth-gate[data-loading="true"]{visibility:visible!important;background:transparent!important;pointer-events:none!important}\n#ib-auth-gate[data-loading="true"] #ib-auth-card{display:none!important}\n#ib-auth-gate[data-loading="true"]::before,#ib-auth-gate[data-loading="true"]::after{display:none!important;content:none!important}\n#ib-auth-loading:not([hidden]){display:none!important}\n
#ib-auth-gate{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:20px;background-image:linear-gradient(135deg,#061a30 0%,#0b2d4d 55%,#071b34 100%);background-size:cover;background-position:center;background-repeat:no-repeat;font-family:Arial,sans-serif;visibility:visible!important}
#ib-auth-gate[hidden]{display:none!important}
#ib-auth-card{box-sizing:border-box;width:min(430px,100%);padding:30px 26px;border-radius:18px;background:rgba(255,255,255,.56);backdrop-filter:blur(5px);-webkit-backdrop-filter:blur(5px);border:1px solid rgba(255,255,255,.58);color:#18314d;box-shadow:0 20px 65px #00152f80}
#ib-auth-card h2{margin:0 0 8px;color:#073b70;text-align:center}
#ib-auth-card p{color:#586b80;line-height:1.5;text-align:center}
#ib-auth-loading{width:30px;height:30px;margin:18px auto;border:3px solid #dce8f2;border-top-color:#087eb5;border-radius:50%;animation:ib-spin .8s linear infinite}
@keyframes ib-spin{to{transform:rotate(360deg)}}
#ib-auth-card label{display:block;margin:14px 0 6px;font-weight:700;font-size:14px}
#ib-auth-card input{box-sizing:border-box;width:100%;padding:13px;border:1px solid #cbd5e1;border-radius:9px;font-size:16px}
#ib-auth-submit{width:100%;margin-top:18px;padding:13px;border:0;border-radius:9px;background:#07518a;color:white;font-size:16px;font-weight:700}#ib-auth-passkey-login{width:100%;margin-top:10px;padding:13px;border:1px solid #087eb5;border-radius:9px;background:#fff;color:#07518a;font-size:15px;font-weight:700}#ib-auth-passkey-login[hidden]{display:none!important}#ib-auth-passkey-login:disabled{opacity:.65;cursor:wait}
#ib-auth-message{min-height:22px;margin-top:12px;color:#b42318;font-size:14px}#ib-auth-loading:not([hidden]){display:flex!important;align-items:center;justify-content:center;gap:11px;margin:22px auto 8px;color:#07518a;font-size:14px;font-weight:700}#ib-auth-loading:before{content:'';width:24px;height:24px;border:3px solid #d9e8f2;border-top-color:#0786b3;border-radius:50%;animation:ibAuthSpin .75s linear infinite}@keyframes ibAuthSpin{to{transform:rotate(360deg)}}
#ib-auth-forgot{margin-top:12px;padding:0;border:0;background:transparent;color:#07518a;text-decoration:underline}#ib-auth-login-back{width:100%;margin-top:14px;padding:12px;border:1px solid #9aafc2;border-radius:9px;background:rgba(255,255,255,.82);color:#07518a;font-size:14px;font-weight:700}#ib-auth-login-back[hidden]{display:none!important}#ib-auth-register-open{width:100%;margin-top:10px;padding:12px;border:1px solid #0d4772;border-radius:9px;background:rgba(255,255,255,.8);color:#0d4772;font-weight:700;font-size:14px}#ib-auth-register-panel[hidden]{display:none!important}#ib-auth-register-panel{position:absolute;inset:0;z-index:5;overflow:auto;padding:16px;background:rgba(6,26,48,.58);-webkit-backdrop-filter:blur(4px)}#ib-auth-register-form{box-sizing:border-box;width:min(480px,100%);margin:18px auto;padding:24px;border:1px solid rgba(255,255,255,.65);border-radius:18px;background:rgba(255,255,255,.86);-webkit-color:#172334;box-shadow:0 20px 70px #0006}#ib-auth-register-form label{display:block;margin:12px 0 5px;font-weight:700;font-size:14px;color:#193b59}#ib-auth-register-form input,#ib-auth-register-form select{box-sizing:border-box;width:100%;padding:12px;border:1px solid #ccd4df;border-radius:9px;font-size:16px;background:#fff}#ib-auth-register-submit,#ib-auth-register-close{width:100%;margin-top:12px;padding:13px;border:0;border-radius:9px;font-weight:700;font-size:15px}#ib-auth-register-submit{background:#0d4772;color:#fff}#ib-auth-register-close{border:1px solid #ccd4df;background:#fff;color:#334155}#ib-auth-register-message{margin-top:12px;min-height:22px;font-size:14px}

#ib-app-header{position:relative;z-index:1200;display:flex;align-items:center;gap:14px;min-height:88px;padding:10px clamp(14px,4vw,42px);background:#fff;color:#173b5c;border-bottom:1px solid #e3ebf2;box-shadow:0 2px 12px #102e4a0a}
#ib-app-header .ib-brand{display:flex;align-items:center;gap:10px;min-width:0;flex:1;font-weight:800;color:#073b70;letter-spacing:.2px}
#ib-app-header .ib-brand-mark{display:grid;place-items:center;width:42px;height:42px;flex:0 0 42px;border-radius:50%;background:#0799bd;color:#fff;font-size:19px}
#ib-header-messages{display:grid;place-items:center;width:42px;height:46px;color:#0866ff;text-decoration:none;font-size:29px;flex:0 0 42px}#ib-header-messages:focus-visible{outline:3px solid #0b9ac0;outline-offset:2px;border-radius:10px}@media(max-width:520px){#ib-header-messages{width:38px;height:40px;flex-basis:38px;font-size:27px}}
.ib-header-action{position:relative;display:grid;place-items:center;flex:0 0 42px;height:46px;color:#0866ff;text-decoration:none;font-size:28px}
.ib-header-action:focus-visible{outline:3px solid #0b9ac0;outline-offset:2px;border-radius:10px}
.ib-header-action .ib-header-count[hidden]{display:none!important}
.ib-header-action .ib-header-count{position:absolute;top:0;right:-2px;display:grid;place-items:center;min-width:19px;height:19px;padding:0 5px;border:2px solid #fff;border-radius:30px;background:#dc2638;color:#fff;font:700 10px Arial,sans-serif}
#ib-header-presence{color:#16834b}
#ib-header-messages{color:#0866ff}
.menu-index a[href*="messagerie.html"]{position:relative;overflow:visible}.menu-index a[href*="messagerie.html"] .ib-menu-message-count{position:absolute;top:5px;right:7px;display:grid;place-items:center;min-width:20px;height:20px;padding:0 5px;border:2px solid #fff;border-radius:30px;background:#dc2638;color:#fff;font:700 10px Arial,sans-serif;line-height:1}.menu-index a[href*="messagerie.html"] .ib-menu-message-count[hidden]{display:none!important}
@media(max-width:520px){.ib-header-action{flex-basis:38px;height:40px;font-size:24px}.ib-header-action .ib-header-count{min-width:17px;height:17px;font-size:9px}}

#ib-app-header .ib-brand-copy{font-size:clamp(18px,3vw,25px);line-height:1.15;font-weight:800;letter-spacing:-.4px}#ib-app-header .ib-brand-copy small{display:block;margin-top:4px;color:#0754a0;font-size:clamp(11px,2vw,15px);font-style:italic;letter-spacing:0;font-weight:500}#ib-app-header .ib-header-actions{display:flex;align-items:center;gap:14px;order:3;margin-left:auto}#ib-auth-chip{position:relative;z-index:1201;flex:0 0 auto;max-width:76px}#ib-auth-account{width:76px;height:76px;justify-content:center;padding:0;border:0;border-radius:50%;box-shadow:none;background:#0799bd}#ib-auth-account .ib-avatar{width:68px;height:68px;flex-basis:68px;background:#0799bd;font-size:27px}#ib-auth-account .ib-account-label,#ib-auth-account>i:last-child{display:none}#ib-auth-menu{left:0;right:auto;top:calc(100% + 10px)}#ib-notification-link{position:relative;display:grid;place-items:center;width:42px;height:46px;color:#073b70;text-decoration:none;font-size:28px}#ib-notification-link .ib-notification-count[hidden]{display:none!important}#ib-notification-link .ib-notification-count{position:absolute;top:0;right:-1px;display:grid;place-items:center;min-width:20px;height:20px;padding:0 5px;border-radius:50px;background:#dc2638;color:#fff;font:700 11px Arial,sans-serif;border:2px solid #fff}#ib-header-menu{width:46px;height:46px;border:0;border-radius:0;background:transparent;color:#073b70;font-size:30px}
#ib-app-header .ib-brand-copy small{display:block;margin-top:3px;color:#71869a;font-size:9px;letter-spacing:1.1px;font-weight:700}
#ib-app-header .ib-header-actions{display:flex;align-items:center;gap:12px}
#ib-auth-chip{position:relative;z-index:1201;top:auto;right:auto;max-width:min(350px,calc(100vw - 120px));font:13px Arial,sans-serif}
#ib-auth-account{display:flex;align-items:center;gap:9px;max-width:100%;padding:7px 10px;border:1px solid #e0e8ef;border-radius:40px;background:#fff;color:#173b5c;box-shadow:0 2px 8px #00152f0d;font-weight:700;cursor:pointer}
#ib-auth-account .ib-avatar{display:grid;place-items:center;position:relative;overflow:hidden;width:38px;height:38px;flex:0 0 38px;border-radius:50%;background:#0799bd;color:#fff;font-size:17px}#ib-auth-account .ib-avatar-image{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:50%}
#ib-auth-account .ib-account-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:210px;font-size:12px}
#ib-auth-account>i:last-child{margin:0 5px;color:#36566e}
#ib-auth-menu{position:absolute;left:0;right:auto;top:calc(100% + 9px);width:min(285px,calc(100vw - 24px));padding:8px;border:1px solid #dce7f1;border-radius:14px;background:#fff;box-shadow:0 15px 40px #00152f25}
#ib-auth-menu[hidden]{display:none!important}
#ib-auth-menu a,#ib-auth-menu button{display:flex;align-items:center;gap:12px;width:100%;padding:15px;border:0;border-radius:9px;background:transparent;color:#173b5c;text-decoration:none;text-align:left;font-weight:700;font-size:15px;cursor:pointer}
#ib-auth-menu a:hover,#ib-auth-menu button:hover{background:#edf5fb}
#ib-auth-menu button{color:#b42318}
#ib-header-menu{display:grid;place-items:center;width:46px;height:46px;flex:0 0 46px;border:0;border-radius:50%;background:#f1f5f8;color:#173b5c;font-size:23px;cursor:pointer}
#ib-header-menu:focus-visible,#ib-auth-account:focus-visible{outline:3px solid #0b9ac0;outline-offset:2px}
@media(max-width:520px){#ib-app-header{min-height:78px;padding:8px 12px;gap:9px}#ib-app-header .ib-brand{gap:6px;order:0;text-align:left}#ib-app-header .ib-brand-copy{font-size:19px}#ib-app-header .ib-brand-copy small{font-size:11px}#ib-app-header .ib-header-actions{gap:8px;order:3;flex-direction:row}#ib-auth-chip{max-width:60px}#ib-auth-account{width:58px;height:58px;padding:0}#ib-auth-account .ib-avatar{width:54px;height:54px;flex-basis:54px;font-size:25px}#ib-notification-link{width:34px;height:40px;font-size:24px}#ib-notification-link .ib-notification-count{min-width:18px;height:18px;font-size:10px}#ib-header-menu{width:36px;height:40px;flex-basis:36px;font-size:27px}}

#ib-auth-gate{background-color:#071b34!important}
#ib-auth-card{width:min(440px,100%);max-height:calc(100dvh - 24px);overflow:auto}
#ib-auth-register-panel{background:rgba(6,26,48,.92)!important}
#ib-auth-register-form{background:#f7fafc!important}
#ib-auth-gate .ib-password-wrap{position:relative;display:block;width:100%;min-width:0}
#ib-auth-gate .ib-password-wrap>input{width:100%;padding-right:54px!important}
#ib-auth-gate .ib-password-toggle{position:absolute;right:7px;top:50%;transform:translateY(-50%);width:38px;height:38px;display:grid;place-items:center;border:0;border-radius:8px;background:transparent;color:#173b5c;font-size:21px;line-height:1;cursor:pointer;z-index:2}
#ib-auth-gate .ib-password-toggle:focus-visible{outline:2px solid #087eb5;outline-offset:1px}
@media(max-width:520px){#ib-auth-gate{padding:12px}#ib-auth-card{padding:20px!important;max-height:calc(100dvh - 24px)}#ib-auth-register-panel{padding:10px}#ib-auth-register-form{margin:8px auto;padding:18px}}
`;

css.textContent += `
#ib-auth-card .ib-auth-brand{display:flex!important;justify-content:center!important;align-items:center!important;width:100%!important;margin:0 auto 22px!important;gap:0!important;text-align:center!important;background:none!important;background-image:none!important;box-shadow:none!important}
#ib-auth-card .ib-auth-brand::before,#ib-auth-card .ib-auth-brand::after{content:none!important;display:none!important}
#ib-auth-card .ib-auth-logo{display:block!important;visibility:visible!important;opacity:1!important;position:static!important;inset:auto!important;float:none!important;transform:none!important;width:116px!important;height:116px!important;max-width:42vw!important;object-fit:contain!important;margin:0 auto!important}
#ib-auth-card .ib-auth-brand>*:not(img.ib-auth-logo){display:none!important}
#ib-auth-card.ib-login-mode .ib-auth-brand{display:flex!important}
#ib-auth-card:not(.ib-login-mode) .ib-auth-brand{display:flex!important}
#ib-startup-splash{display:none!important;visibility:hidden!important;pointer-events:none!important}
`;

/* Correctif définitif accueil : un seul logo visible, sans logo décoratif CSS. */
css.textContent += `#ib-auth-card:not(.ib-login-mode) .ib-auth-brand{position:relative!important;display:flex!important;justify-content:center!important;align-items:center!important;gap:0!important}
#ib-auth-card:not(.ib-login-mode) .ib-auth-brand::before,#ib-auth-card:not(.ib-login-mode) .ib-auth-brand::after{content:none!important;display:none!important}
#ib-auth-card:not(.ib-login-mode) .ib-auth-brand img.ib-auth-logo{display:block!important;visibility:visible!important;opacity:1!important;position:static!important;flex:none!important}
#ib-auth-card:not(.ib-login-mode) .ib-auth-brand img.ib-auth-logo~img{display:none!important}
#ib-auth-card:not(.ib-login-mode) .ib-auth-brand .ib-auth-brand-mark,#ib-auth-card:not(.ib-login-mode) .ib-auth-brand .ib-auth-brand-name{display:none!important}`;
/* Accueil Bienvenue : le bandeau ne doit contenir qu'une seule image-logo.
   Neutralise les anciens éléments de marque et tout doublon créé par les règles CSS. */
css.textContent += `
#ib-auth-card:not(.ib-login-mode){background-image:none!important}
#ib-auth-card:not(.ib-login-mode) .ib-auth-brand{background:none!important;background-image:none!important;box-shadow:none!important;display:flex!important;justify-content:center!important;align-items:center!important;gap:0!important}
#ib-auth-card:not(.ib-login-mode) .ib-auth-brand::before,
#ib-auth-card:not(.ib-login-mode) .ib-auth-brand::after{content:none!important;display:none!important;background:none!important;background-image:none!important}
#ib-auth-card:not(.ib-login-mode) .ib-auth-brand>*:not(img.ib-auth-logo){display:none!important;visibility:hidden!important}
#ib-auth-card:not(.ib-login-mode) .ib-auth-brand img.ib-auth-logo{display:block!important;visibility:visible!important;opacity:1!important;position:static!important;inset:auto!important;float:none!important;transform:none!important;background:none!important;box-shadow:none!important;content:normal!important;width:132px!important;height:132px!important;max-width:48vw!important;object-fit:contain!important;margin:0 auto!important}
#ib-auth-card:not(.ib-login-mode) img:not(.ib-auth-logo){display:none!important}
#ib-auth-card:not(.ib-login-mode) .ib-auth-logo~*{display:none!important}
`;

/* Deux écrans autonomes : chaque écran possède son propre logo centré.
   Un seul écran et un seul logo sont visibles à la fois. */
css.textContent += `
#ib-auth-card .ib-welcome-brand{display:flex!important}
#ib-auth-card .ib-login-brand{display:none!important}
#ib-auth-card.ib-login-mode .ib-welcome-brand{display:none!important}
#ib-auth-card.ib-login-mode .ib-login-brand{display:flex!important;justify-content:center!important;align-items:center!important;width:100%!important;margin:0 auto 20px!important}
#ib-auth-card .ib-auth-brand{width:100%!important;justify-content:center!important;align-items:center!important;gap:0!important;text-align:center!important}
#ib-auth-card .ib-auth-brand::before,#ib-auth-card .ib-auth-brand::after{content:none!important;display:none!important}
#ib-auth-card .ib-auth-logo{display:block!important;visibility:visible!important;opacity:1!important;position:static!important;transform:none!important;float:none!important;width:132px!important;height:132px!important;max-width:48vw!important;object-fit:contain!important;margin:0 auto!important}
#ib-auth-card .ib-auth-brand>*:not(img.ib-auth-logo){display:none!important}
#ib-auth-card:not(.ib-login-mode) .ib-auth-brand:not(.ib-welcome-brand){display:none!important}
#ib-auth-card.ib-login-mode .ib-auth-brand:not(.ib-login-brand){display:none!important}
#ib-startup-splash{display:none!important;visibility:hidden!important;pointer-events:none!important}
`;
/* Accueil : bouton principal centré et footer neutre, sans bandeau bleu. */
css.textContent += `
#ib-auth-card:not(.ib-login-mode) .ib-auth-choices{
 display:flex!important;justify-content:center!important;align-items:center!important;
 width:100%!important;margin:24px auto 18px!important;padding:0!important;
}
#ib-auth-card:not(.ib-login-mode) #ib-auth-login-open{
 display:inline-flex!important;align-items:center!important;justify-content:center!important;
 box-sizing:border-box!important;width:min(320px,100%)!important;min-width:0!important;
 min-height:60px!important;margin:0 auto!important;padding:17px 28px!important;
 border:0!important;border-radius:14px!important;
 background:linear-gradient(135deg,#07518a 0%,#087eae 100%)!important;
 color:#fff!important;font-size:19px!important;font-weight:800!important;
 letter-spacing:.2px!important;line-height:1.25!important;
 box-shadow:0 8px 20px rgba(7,81,138,.22)!important;
}
#ib-auth-card:not(.ib-login-mode) #ib-auth-login-open:focus-visible{
 outline:3px solid #f0c84b!important;outline-offset:3px!important;
}
#ib-auth-card .ib-auth-footer{
 display:block!important;width:100%!important;box-sizing:border-box!important;
 margin:16px auto 0!important;padding:0!important;
 background:transparent!important;background-image:none!important;
 color:#64748b!important;border:0!important;border-radius:0!important;
 box-shadow:none!important;text-align:center!important;
 font-size:11px!important;font-weight:500!important;line-height:1.5!important;
}
#ib-auth-card .ib-auth-secure-note{
 margin:12px 0 0!important;text-align:center!important;
 color:#36566e!important;font-size:12px!important;font-weight:600!important;
}
#ib-auth-card:not(.ib-login-mode) .ib-auth-welcome,
#ib-auth-card:not(.ib-login-mode) .ib-auth-secure-note,
#ib-auth-card:not(.ib-login-mode) .ib-auth-footer{text-align:center!important}
`;
/* Récupération du mot de passe : panneau opaque et contraste renforcé.
   Le fond semi-transparent laissait transparaître la carte située dessous. */
css.textContent += `
#ib-auth-recovery-panel{
 background:#ffffff!important;
 background-image:none!important;
 opacity:1!important;
 -webkit-backdrop-filter:none!important;
 backdrop-filter:none!important;
 border:2px solid #d4e2ef!important;
 box-shadow:0 12px 30px rgba(4,28,92,.16)!important;
}
#ib-auth-recovery-panel h3{
 color:#041c5c!important;
 font-size:20px!important;
 line-height:1.3!important;
 font-weight:800!important;
 opacity:1!important;
}
#ib-auth-recovery-panel p{
 color:#173653!important;
 font-size:15px!important;
 line-height:1.65!important;
 font-weight:600!important;
 opacity:1!important;
 text-align:left!important;
}
#ib-auth-recovery-panel label{
 color:#041c5c!important;
 font-size:15px!important;
 line-height:1.4!important;
 font-weight:800!important;
 opacity:1!important;
}
#ib-auth-recovery-panel input{
 display:block!important;
 width:100%!important;
 box-sizing:border-box!important;
 min-height:48px!important;
 background:#ffffff!important;
 color:#102a43!important;
 border:1.5px solid #829bb3!important;
 opacity:1!important;
}
#ib-auth-recovery-panel input::placeholder{color:#66788a!important;opacity:1!important}
`;
/* Récupération du mot de passe : textes en bleu nuit profond. */
css.textContent += `
#ib-auth-recovery-panel h3,
#ib-auth-recovery-panel p,
#ib-auth-recovery-panel label{
 color:#041c5c!important;
}
#ib-auth-recovery-panel h3{font-weight:800!important}
#ib-auth-recovery-panel p{font-weight:500!important}
#ib-auth-recovery-panel label{font-weight:700!important}
`;

/* v17 : rendre les trois libellés réellement visibles sur les écrans mobiles.
   On force aussi le remplissage WebKit, souvent utilisé par les navigateurs Android. */
css.textContent += `
#ib-auth-card #ib-auth-recovery-panel{
 display:block!important;visibility:visible!important;overflow:visible!important;
 height:auto!important;max-height:none!important;
 background:#fff!important;color:#041c5c!important;
}
#ib-auth-card #ib-auth-recovery-panel h3,
#ib-auth-card #ib-auth-recovery-panel p,
#ib-auth-card #ib-auth-recovery-panel label{
 display:block!important;visibility:visible!important;
 position:relative!important;clip:auto!important;clip-path:none!important;
 width:auto!important;height:auto!important;max-height:none!important;
 overflow:visible!important;opacity:1!important;filter:none!important;
 color:#041c5c!important;-webkit-text-fill-color:#041c5c!important;
 text-shadow:none!important;
}
#ib-auth-card #ib-auth-recovery-panel h3{
 margin:0 0 12px!important;font-size:21px!important;font-weight:900!important;
 line-height:1.35!important;
}
#ib-auth-card #ib-auth-recovery-panel p{
 margin:0 0 16px!important;font-size:16px!important;font-weight:700!important;
 line-height:1.6!important;text-align:left!important;
}
#ib-auth-card #ib-auth-recovery-panel label{
 margin:12px 0 8px!important;font-size:16px!important;font-weight:900!important;
 line-height:1.4!important;
}
#ib-auth-card #ib-auth-recovery-panel input{
 display:block!important;visibility:visible!important;opacity:1!important;
 -webkit-text-fill-color:#102a43!important;
}
#ib-auth-card #ib-auth-recovery-panel input::placeholder{
 color:#52677a!important;-webkit-text-fill-color:#52677a!important;opacity:1!important;
}
`;

/* Le formulaire de récupération reste strictement masqué tant que l'utilisateur ne le demande pas. */
css.textContent += `
#ib-auth-card #ib-auth-recovery-panel[hidden]{
 display:none!important;visibility:hidden!important;opacity:0!important;
 pointer-events:none!important;
}
#ib-auth-card #ib-auth-recovery-panel:not([hidden]){
 display:block!important;visibility:visible!important;opacity:1!important;
 pointer-events:auto!important;
}
`;
/* Contour simple et visible du champ e-mail de récupération, sans ombre. */
css.textContent += `
#ib-auth-card #ib-auth-recovery-panel input#ib-auth-recovery-email{
 border:2px solid #829bb3!important;
 border-radius:9px!important;
 outline:none!important;
 box-shadow:none!important;
}
#ib-auth-card #ib-auth-recovery-panel input#ib-auth-recovery-email:focus{
 border-color:#07518a!important;
 box-shadow:0 0 0 2px rgba(7,81,138,.12)!important;
}
`;
document.head.appendChild(css);
const registrationPhotoStyle=document.createElement('style');registrationPhotoStyle.textContent='#ib-auth-register-form label[for="ib-auth-register-photo"],#ib-auth-register-photo,#ib-auth-register-photo-help,#ib-auth-register-photo-preview,#ib-auth-register-crop{display:none!important}#ib-auth-register-photo-later{margin:10px 0 14px;padding:11px 13px;border:1px solid #d8e6f0;border-radius:9px;background:#eef5fa;color:#36566e;font-size:13px;line-height:1.45}';document.head.appendChild(registrationPhotoStyle);
function byId(id){return document.getElementById('ib-'+id)}
function hideSplash(){document.getElementById('ib-startup-splash')?.remove()}
function setupNetworkStatus(){
 if(document.getElementById('ib-network-status'))return;
 const style=document.createElement('style');style.id='ib-network-status-style';
 style.textContent='#ib-network-status{position:fixed;left:50%;top:max(8px,env(safe-area-inset-top));transform:translate(-50%,-150%);z-index:2147483646;width:min(520px,calc(100% - 24px));box-sizing:border-box;padding:10px 14px;border-radius:12px;background:#8a3414;color:#fff;text-align:center;font:700 13px/1.4 Arial,sans-serif;box-shadow:0 5px 18px #0003;transition:transform .2s ease;pointer-events:none}#ib-network-status.visible{transform:translate(-50%,0)}#ib-network-status.online{background:#176b45}';
 document.head.appendChild(style);
 const bar=document.createElement('div');bar.id='ib-network-status';bar.setAttribute('role','status');bar.setAttribute('aria-live','polite');document.body.appendChild(bar);
 const showOffline=()=>{bar.textContent='Mode hors connexion — les pages déjà mises en cache restent accessibles. Les données seront actualisées au retour d’Internet.';bar.className='visible'};
 const showOnline=()=>{bar.textContent='Connexion rétablie — actualisation des données en cours…';bar.className='visible online';window.setTimeout(()=>{if(navigator.onLine!==false)bar.className=''},3500)};
 if(navigator.onLine===false)showOffline();
 window.addEventListener('offline',showOffline);
 window.addEventListener('online',()=>{
  showOnline();
  if(!client||!user)return;
  // La reconnexion Internet ne doit jamais déconnecter un agent actif,
  // qu’il soit certifié ou en attente de certification. On restaure simplement les services.
  window.setTimeout(()=>{
   if(!client||!user||navigator.onLine===false)return;
   const communicationAllowed=!!user;
   if(communicationAllowed){void updatePresence();startRealtimePresence();startIncomingMessageNotifications();void pollIncomingMessages();}
   else{stopPresenceTracking();stopRealtimePresence();stopIncomingMessageNotifications();}
   startHeaderBadgeTracking();void refreshHeaderBadges();
  },500);
 });
}

function armSessionExpiry(payload){
 clearTimeout(expiry);expiry=null;
 // session_open est confirmé par igt-session-start : pas d’expiration locale automatique.
 if(payload?.session_open===true){sessionDeadline=0;return}
 const started=Date.parse(payload?.started_at||'');
 const serverExpiry=Date.parse(payload?.expires_at||'');
 sessionDeadline=Number.isFinite(serverExpiry)?serverExpiry:(Number.isFinite(started)?started+2*60*60*1000:Date.now()+2*60*60*1000);
 const remaining=sessionDeadline-Date.now();
 if(remaining<=0){void expireSession();return}
 expiry=setTimeout(()=>void expireSession(),Math.min(remaining,2147483647));
}
function readSessionId(token){
 try{const part=String(token||'').split('.')[1];if(!part)return null;const base64=part.replace(/-/g,'+').replace(/_/g,'/');const payload=JSON.parse(atob(base64.padEnd(Math.ceil(base64.length/4)*4,'=')));return typeof payload.session_id==='string'?payload.session_id:null}catch(_){return null}
}
async function updatePresence(){
 if(!client||!user||(sessionDeadline&&Date.now()>=sessionDeadline)||navigator.onLine===false||presenceUpdateInFlight)return;
 presenceUpdateInFlight=true;
 try{
  const now=new Date().toISOString();
  const {error}=await client.from('user_presence').upsert({user_id:user.id,last_seen:now,updated_at:now},{onConflict:'user_id'});
  if(error)console.warn('Mise à jour de présence indisponible',error);
 }catch(error){console.warn('Erreur temporaire du signal de présence:',error)}
 finally{presenceUpdateInFlight=false}
}
function startPresenceTracking(){
 clearInterval(presenceTimer);
 if(profile?.certification_status!=='certified'&&profile?.role!=='super_admin')return;
 void updatePresence();
 // Heartbeat de secours toutes les 20 secondes; l'affichage principal reste piloté par WebSocket.
 presenceTimer=setInterval(()=>{if(navigator.onLine!==false)void updatePresence()},20000);
}
function stopPresenceTracking(){clearInterval(presenceTimer);presenceTimer=null}

let menuUsageTimer=null,menuUsageKey='',menuUsageLabel='',menuUsageStartedAt=null,menuUsageBusy=false;
function menuUsageIdentity(label,key){
 const clean=String(label||'Menu').replace(/\s+/g,' ').trim().slice(0,90)||'Menu';
 const slug=String(key||clean).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,100)||'menu';
 return {label:clean,key:slug};
}
function menuUsageFromLocation(){
 const path=location.pathname||'/';
 const file=path.split('/').filter(Boolean).pop()||'Accueil';
 const title=(document.title||'').replace(/\s*[|–-]\s*InspecteurBot.*$/i,'').trim();
 const pathParts=path.split('/').filter(Boolean);
 const isRootIndex=path==='/'||(file==='index.html'&&pathParts.length<=1);
 const label=isRootIndex?'Accueil':(title&&title!=='InspecteurBot'?title:file.replace(/\.html?$/i,'').replace(/[-_]+/g,' '));
 return menuUsageIdentity(label,path==='/'?'accueil':path);
}
async function publishMenuUsage(changed=false){
 if(!client||!user||menuUsageBusy||!menuUsageKey||document.visibilityState==='hidden'||navigator.onLine===false)return;
 menuUsageBusy=true;
 try{
  const now=new Date().toISOString();
  const {error}=await client.from('user_menu_activity').upsert({user_id:user.id,menu_key:menuUsageKey,menu_label:menuUsageLabel,started_at:changed||!menuUsageStartedAt?now:menuUsageStartedAt,last_seen:now,updated_at:now},{onConflict:'user_id'});
  if(error)throw error;
  if(changed){const {error:eventError}=await client.from('menu_usage_events').insert({user_id:user.id,menu_key:menuUsageKey,menu_label:menuUsageLabel});if(eventError)console.warn('Comptage des menus indisponible',eventError);}
  if(changed||!menuUsageStartedAt)menuUsageStartedAt=now;
 }catch(error){console.warn('Suivi d’utilisation des menus indisponible:',error)}
 finally{menuUsageBusy=false}
}
function setCurrentTrackedMenu(label,key){
 const next=menuUsageIdentity(label,key);
 if(next.key===menuUsageKey)return;
 menuUsageKey=next.key;menuUsageLabel=next.label;menuUsageStartedAt=null;
 void publishMenuUsage(true);
}
function startMenuUsageTracking(){
 clearInterval(menuUsageTimer);
 if(!user||!profile||/\/(admin|admin-abonnements)\.html$/i.test(location.pathname))return;
 const initial=menuUsageFromLocation();menuUsageKey=initial.key;menuUsageLabel=initial.label;menuUsageStartedAt=null;
 void publishMenuUsage(true);
 document.addEventListener('click',event=>{
  const el=event.target.closest?.('a[href],[data-menu],[data-module],[data-view],[data-go],.menu-card,.menu-item,[role="menuitem"]');
  if(!el)return;
  if(el.matches('a[href]'))return; // Les navigations par lien sont comptées à l’arrivée sur la page cible.
  const label=el.dataset.menu||el.dataset.module||el.getAttribute('aria-label')||el.innerText||el.textContent||'';
  const compact=String(label).replace(/\s+/g,' ').trim();
  if(!compact||compact.length>100||/^(actualiser|rechercher|envoyer|fermer|retour|déconnexion|se déconnecter)$/i.test(compact))return;
  const href=el.getAttribute('href');
  const key=href&&href!=='#'?href:(el.dataset.menu||el.dataset.module||el.dataset.view||el.dataset.go||compact);
  setCurrentTrackedMenu(compact,key);
 },true);
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void publishMenuUsage(false)});
 menuUsageTimer=setInterval(()=>{if(document.visibilityState==='visible')void publishMenuUsage(false)},20000);
}
function stopMenuUsageTracking(){clearInterval(menuUsageTimer);menuUsageTimer=null;menuUsageKey='';menuUsageLabel='';menuUsageStartedAt=null;}


// Canal Supabase Presence partagé par tous les menus et toutes les pages.
function publishRealtimePresence(force=false){
 if(!realtimePresenceChannel)return;
 const state=realtimePresenceChannel.presenceState()||{};
 const ids=new Set(),profilesById=new Map();
 Object.entries(state).forEach(([key,entries])=>(Array.isArray(entries)?entries:[]).forEach(entry=>{
  const id=String(entry?.user_id||key||'');if(!id)return;
  ids.add(id);
  const displayName=String(entry?.display_name||'').trim();
  const avatarUrl=typeof entry?.avatar_url==='string'?entry.avatar_url:'';
  const current=profilesById.get(id)||{id};
  profilesById.set(id,{...current,...(displayName?{display_name:displayName}:{}),...(avatarUrl?{avatar_url:avatarUrl}:{})});
 }));
 window.__ibOnlineUserIds=ids;
 window.__ibOnlineProfiles=profilesById;
 const signature=JSON.stringify([...profilesById.values()].sort((a,b)=>a.id.localeCompare(b.id)).map(p=>[p.id,p.display_name||'',p.avatar_url||'']));
 if(signature===lastPublishedPresenceSignature&&!force)return;
 lastPublishedPresenceSignature=signature;
 const count=Math.max(0,ids.size-(user&&ids.has(user.id)?1:0));
 const badge=document.querySelector('#ib-header-presence .ib-header-count');
 if(badge){badge.textContent=String(count);badge.hidden=false;badge.parentElement.title=count+' agent(s) en ligne';badge.parentElement.setAttribute('aria-label',count+' agent(s) en ligne');}
 window.dispatchEvent(new CustomEvent('inspecteurbot:presence-updated',{detail:{userIds:[...ids],profiles:[...profilesById.values()],count,realtimeAvailable:window.__ibPresenceRealtimeHealthy===true}}));
}
function schedulePresenceReconnect(channel,status){
 if(channel!==realtimePresenceChannel)return;
 realtimePresenceChannel=null;window.__inspecteurBotPresenceChannel=null;
 // Tolérance courte aux micro-coupures; au-delà, ne pas conserver un faux statut en ligne.
 if(!presenceGraceTimer){
  presenceGraceTimer=setTimeout(()=>{
   presenceGraceTimer=null;
   if(realtimePresenceChannel&&window.__ibPresenceRealtimeHealthy===true)return;
   window.__ibPresenceRealtimeHealthy=false;
   window.__ibOnlineUserIds=new Set();window.__ibOnlineProfiles=new Map();lastPublishedPresenceSignature='';
   const badge=document.querySelector('#ib-header-presence .ib-header-count');if(badge)badge.hidden=true;
   window.dispatchEvent(new CustomEvent('inspecteurbot:presence-updated',{detail:{userIds:[],profiles:[],count:0,realtimeAvailable:false}}));
  },8000);
 }
 console.warn('Canal de présence interrompu; reconnexion automatique:',status);
 try{if(client)void client.removeChannel(channel)}catch(_){}
 clearTimeout(presenceReconnectTimer);
 const delay=Math.min(15000,2000*Math.pow(2,Math.min(presenceRetryAttempt++,3)));
 presenceReconnectTimer=setTimeout(()=>{
  presenceReconnectTimer=null;
  if(client&&user&&navigator.onLine!==false)startRealtimePresence();
 },delay);
}
function stopRealtimePresence(){
 clearTimeout(presenceReconnectTimer);presenceReconnectTimer=null;clearTimeout(presenceGraceTimer);presenceGraceTimer=null;presenceRetryAttempt=0;
 const channel=realtimePresenceChannel;realtimePresenceChannel=null;window.__inspecteurBotPresenceChannel=null;
 window.__ibPresenceRealtimeHealthy=false;window.__ibOnlineUserIds=new Set();window.__ibOnlineProfiles=new Map();lastPublishedPresenceSignature='';
 presenceClientKey='';presenceClientUserId='';
 const badge=document.querySelector('#ib-header-presence .ib-header-count');if(badge)badge.hidden=true;
 window.dispatchEvent(new CustomEvent('inspecteurbot:presence-updated',{detail:{userIds:[],profiles:[],count:0,realtimeAvailable:false}}));
 if(channel&&client){try{void channel.untrack()}catch(_){}try{void client.removeChannel(channel)}catch(_){}}
}
function startRealtimePresence(){
 if(!client||!user||navigator.onLine===false||presenceReconnectTimer)return;
 if(realtimePresenceChannel)return;
 if(presenceClientUserId!==String(user.id)){
  presenceClientUserId=String(user.id);
  const nonce=window.crypto?.randomUUID?.()||(''+Date.now()+'-'+Math.random().toString(36).slice(2));
  presenceClientKey=String(user.id)+':'+nonce;
 }
 const channel=client.channel('ib-presence-global',{config:{presence:{key:presenceClientKey}}});
 realtimePresenceChannel=channel;window.__inspecteurBotPresenceChannel=channel;
 channel.on('presence',{event:'sync'},()=>publishRealtimePresence())
  .on('presence',{event:'join'},()=>publishRealtimePresence())
  .on('presence',{event:'leave'},()=>publishRealtimePresence())
  .subscribe(async status=>{
   if(channel!==realtimePresenceChannel)return;
   if(status==='SUBSCRIBED'){
    try{
     const tracked=await channel.track({user_id:user.id,display_name:profile?.display_name||user.email||'Agent',avatar_url:profile?.avatar_url||'',online_at:new Date().toISOString()});
     if(tracked&&tracked!=='ok')throw new Error('Échec du suivi de présence : '+tracked);
     clearTimeout(presenceGraceTimer);presenceGraceTimer=null;
     window.__ibPresenceRealtimeHealthy=true;
     presenceRetryAttempt=0;publishRealtimePresence(true);
    }catch(error){schedulePresenceReconnect(channel,error)}
   }else if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'||status==='CLOSED'){schedulePresenceReconnect(channel,status)}
  });
}

// Reprise du signal de présence après suspension par Android/WebView.
 // Le navigateur peut suspendre le réseau en arrière-plan : on rétablit le heartbeat
 // et le canal dès que l'application redevient active, sans effacer l'état pendant la pause.
async function resumeRealtimePresenceAfterBackground(){
 if(!client||!user||navigator.onLine===false)return;
 void updatePresence();
 if(realtimePresenceChannel&&window.__ibPresenceRealtimeHealthy===true){
  try{
   const result=await realtimePresenceChannel.track({
    user_id:user.id,
    display_name:profile?.display_name||user.email||'Agent',
    avatar_url:profile?.avatar_url||'',
    online_at:new Date().toISOString()
   });
   if(result&&result!=='ok')throw new Error(String(result));
   publishRealtimePresence();
  }catch(error){schedulePresenceReconnect(realtimePresenceChannel,error)}
 }else startRealtimePresence();
}
window.addEventListener('offline',()=>{if(realtimePresenceChannel)schedulePresenceReconnect(realtimePresenceChannel,'offline')});
document.addEventListener('visibilitychange',()=>{
 if(!document.hidden)void resumeRealtimePresenceAfterBackground();
});
window.addEventListener('focus',()=>void resumeRealtimePresenceAfterBackground());
window.addEventListener('pageshow',()=>void resumeRealtimePresenceAfterBackground());

// Notifications globales des messages privés : actives sur tous les menus de l'application.
let incomingMessagePoll=null,incomingMessageCursor=null,incomingMessageToastTimer=null,incomingMessageBusy=false,incomingMessageChannel=null;
function incomingMessageCursorKey(){return user?.id?'inspecteurbot_incoming_message_cursor_v2_'+user.id:null}
function ignoredIncomingMessagesKey(){return user?.id?'inspecteurbot_ignored_incoming_messages_v1_'+user.id:null}
function notifiedIncomingMessagesKey(){return user?.id?'inspecteurbot_notified_incoming_messages_v1_'+user.id:null}
function getNotifiedIncomingMessages(){try{const raw=localStorage.getItem(notifiedIncomingMessagesKey());const ids=JSON.parse(raw||'[]');return new Set(Array.isArray(ids)?ids.map(String):[])}catch(_){return new Set()}}
function hasIncomingMessageBeenNotified(messageId){return getNotifiedIncomingMessages().has(String(messageId))}
function rememberIncomingMessageNotification(messageId){if(!messageId||!user)return;const ids=getNotifiedIncomingMessages();ids.add(String(messageId));try{localStorage.setItem(notifiedIncomingMessagesKey(),JSON.stringify([...ids].slice(-1000)))}catch(e){console.warn('Mémorisation de la notification déjà affichée impossible',e)}}
function getIgnoredIncomingMessages(){try{const raw=localStorage.getItem(ignoredIncomingMessagesKey());const ids=JSON.parse(raw||'[]');return new Set(Array.isArray(ids)?ids.map(String):[])}catch(_){return new Set()}}
async function ignoreIncomingMessage(messageId){if(!messageId||!user)return;const ids=getIgnoredIncomingMessages();ids.add(String(messageId));try{localStorage.setItem(ignoredIncomingMessagesKey(),JSON.stringify([...ids].slice(-500)))}catch(e){console.warn('Mémorisation locale du message ignoré impossible',e)};try{window.dispatchEvent(new CustomEvent('ib:incoming-message-ignored',{detail:{id:String(messageId)}}));if(typeof BroadcastChannel!=='undefined'){const channel=new BroadcastChannel('ib-incoming-ignored-'+user.id);channel.postMessage({id:String(messageId)});channel.close()}await markIncomingMessageRead(messageId);await refreshHeaderBadges()}catch(e){console.warn('Synchronisation du message ignoré impossible; le masquage local reste actif',e)}}
function isIncomingMessageIgnored(messageId){return getIgnoredIncomingMessages().has(String(messageId))}
function hideIncomingMessageToast(){clearTimeout(incomingMessageToastTimer);incomingMessageToastTimer=null;document.getElementById('ib-incoming-message-toast')?.remove()}
function ensureIncomingMessageToastStyle(){
 if(document.getElementById('ib-incoming-message-toast-style'))return;
 const style=document.createElement('style');style.id='ib-incoming-message-toast-style';
 style.textContent=`#ib-incoming-message-toast{position:fixed;top:max(10px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);z-index:2147483647;box-sizing:border-box;width:min(370px,calc(100% - 24px));padding:12px 14px;border:1px solid #e3eaf0;border-radius:14px;background:#fff;color:#173b5c;box-shadow:0 7px 22px #00152f25;font:13px/1.4 Arial,sans-serif;animation:ib-incoming-toast-in .16s ease-out}#ib-incoming-message-toast .ib-incoming-title{display:flex;align-items:center;gap:10px;margin:0 0 8px;font-size:13px;font-weight:800;color:#073b70}#ib-incoming-message-toast .ib-incoming-avatar{display:grid;place-items:center;overflow:hidden;width:46px;height:46px;flex:0 0 46px;border-radius:50%;background:#e6f1f8;color:#07518a;font-size:17px;font-weight:800}#ib-incoming-message-toast .ib-incoming-avatar img{display:block;width:100%;height:100%;object-fit:cover;border-radius:50%}#ib-incoming-message-toast .ib-incoming-heading{min-width:0;overflow-wrap:anywhere}#ib-incoming-message-toast .ib-incoming-title i{color:#0786b3}#ib-incoming-message-toast .ib-incoming-preview{margin:0 0 9px;color:#52677a;overflow-wrap:anywhere;font-size:13px}#ib-incoming-message-toast .ib-incoming-actions{display:flex;gap:7px}#ib-incoming-message-toast button{min-height:32px;padding:7px 11px;border:0;border-radius:8px;font-weight:700;font-size:12px;cursor:pointer}#ib-incoming-message-toast .ib-incoming-reply{background:#07518a;color:#fff;flex:1}#ib-incoming-message-toast .ib-incoming-ignore{background:#edf2f6;color:#36566e}#ib-incoming-message-toast textarea{display:block;box-sizing:border-box;width:100%;min-height:64px;margin:8px 0;padding:8px;border:1px solid #cbd8e3;border-radius:8px;resize:vertical;font:13px/1.4 Arial,sans-serif;color:#18314d}#ib-incoming-message-toast .ib-incoming-send{width:100%;background:#138a65;color:#fff}#ib-incoming-message-toast .ib-incoming-status{min-height:15px;margin-top:6px;color:#b42318;font-size:11px}#ib-incoming-message-toast button:disabled{opacity:.6;cursor:wait}@keyframes ib-incoming-toast-in{from{opacity:0;transform:translate(-50%,-6px)}to{opacity:1;transform:translate(-50%,0)}}@media(prefers-reduced-motion:reduce){#ib-incoming-message-toast{animation:none}}` ;
 document.head.appendChild(style);
}
async function markIncomingMessageRead(messageId){
 if(!client||!user||!messageId)return;
 const {error}=await client.from('messages').update({read_at:new Date().toISOString()}).eq('id',messageId).eq('recipient_id',user.id);
 if(error)throw error;
}
async function showIncomingMessageToast(message){
 if(!message||!user||message.sender_id===user.id||isIncomingMessageIgnored(message.id)||hasIncomingMessageBeenNotified(message.id))return;
 // Enregistrer avant tout affichage : un rechargement ou un événement Realtime répété ne doit pas réafficher ce message.
 rememberIncomingMessageNotification(message.id);
 ensureIncomingMessageToastStyle();hideIncomingMessageToast();
 let senderName='Un membre d’InspecteurBot',senderAvatarUrl='';
 try{
  // Le RPC sécurisé fournit le nom et la photo publique du profil actif.
  const {data,error}=await client.rpc('get_agent_directory',{search_text:'',online_only:false});
  if(error)throw error;
  const sender=(Array.isArray(data)?data:[]).find(agent=>String(agent.id)===String(message.sender_id));
  if(sender?.display_name)senderName=String(sender.display_name).trim();
  if(typeof sender?.avatar_url==='string')senderAvatarUrl=sender.avatar_url;
 }catch(e){console.warn('Profil de l’expéditeur non récupéré via l’annuaire sécurisé',e)}
 const toast=document.createElement('section');toast.dataset.messageId=String(message.id);toast.id='ib-incoming-message-toast';toast.setAttribute('role','alert');toast.setAttribute('aria-live','assertive');
 const title=document.createElement('div');title.className='ib-incoming-title';
 const avatar=document.createElement('span');avatar.className='ib-incoming-avatar';avatar.setAttribute('aria-hidden','true');
 if(senderAvatarUrl){const avatarImage=document.createElement('img');avatarImage.src=senderAvatarUrl;avatarImage.alt='';avatarImage.loading='eager';avatarImage.onerror=()=>{avatarImage.remove();avatar.textContent=(senderName.trim().charAt(0)||'A').toUpperCase()};avatar.appendChild(avatarImage)}else{avatar.textContent=(senderName.trim().charAt(0)||'A').toUpperCase()}
 const heading=document.createElement('span');heading.className='ib-incoming-heading';
 const certificationRequest=/^\\[CERTIFICATION_REQUEST:\\d+\\]/.test(String(message.content||''));
 const titleText=document.createElement('span');titleText.textContent=certificationRequest?'Nouvelle demande de certification':senderName+' vous a envoyé un message';
 const icon=document.createElement('i');icon.className='fa-solid fa-envelope';icon.setAttribute('aria-hidden','true');
 heading.append(titleText,document.createTextNode(' '),icon);title.append(avatar,heading);
 const preview=document.createElement('p');preview.className='ib-incoming-preview';preview.textContent=certificationRequest?'Une nouvelle demande est en attente. Ouvrez la messagerie administrateur pour examiner le dossier et répondre.':String(message.content||'Vous avez reçu un nouveau message.').slice(0,180);
 const actions=document.createElement('div');actions.className='ib-incoming-actions';
 const reply=document.createElement('button');reply.type='button';reply.className='ib-incoming-reply';reply.textContent='Répondre';
 const ignore=document.createElement('button');ignore.type='button';ignore.className='ib-incoming-ignore';ignore.textContent='Ignorer';
 actions.append(reply,ignore);toast.append(title,preview,actions);document.body.appendChild(toast);
 ignore.addEventListener('click',()=>{ignoreIncomingMessage(message.id);hideIncomingMessageToast();void refreshNotificationBadge();});
 reply.addEventListener('click',()=>{
  clearTimeout(incomingMessageToastTimer);incomingMessageToastTimer=null;
  preview.textContent='Votre réponse sera envoyée directement à '+senderName+'.';
  const area=document.createElement('textarea');area.maxLength=2500;area.placeholder='Écrivez votre réponse…';area.setAttribute('aria-label','Votre réponse à '+senderName);
  const send=document.createElement('button');send.type='button';send.className='ib-incoming-send';send.textContent='Envoyer la réponse';
  const status=document.createElement('div');status.className='ib-incoming-status';status.setAttribute('aria-live','polite');
  actions.replaceChildren();toast.append(area,send,status);area.focus();
  send.addEventListener('click',async()=>{
   const content=area.value.trim();if(!content){status.textContent='Écrivez votre réponse avant de l’envoyer.';return}
   send.disabled=true;status.style.color='#52677a';status.textContent='Envoi en cours…';
   try{
    const {error}=await client.from('messages').insert({sender_id:user.id,recipient_id:message.sender_id,content});
    if(error)throw error;
    await markIncomingMessageRead(message.id);status.style.color='#138a65';status.textContent='Votre réponse a été envoyée à '+senderName+'.';
    await refreshNotificationBadge();window.setTimeout(hideIncomingMessageToast,1000);
   }catch(e){status.style.color='#b42318';status.textContent='Envoi impossible : '+(e.message||'réessayez.');send.disabled=false}
  });
 });
 incomingMessageToastTimer=window.setTimeout(hideIncomingMessageToast,4000);
}
async function pollIncomingMessages(){
 if(incomingMessageBusy||!client||!user||document.visibilityState==='hidden'||navigator.onLine===false)return;
 incomingMessageBusy=true;
 try{
  const key=incomingMessageCursorKey();
  if(incomingMessageCursor===null){
   let stored=0;try{const value=localStorage.getItem(key);if(value&&/^\\d+$/.test(value))stored=Number(value)}catch(_){}
   // À CHAQUE authentification, rechercher d’abord un message non lu, sans dépendre du curseur local.
   const [latest,unread]=await Promise.all([
    client.from('messages').select('id').eq('recipient_id',user.id).order('id',{ascending:false}).limit(1),
    client.from('messages').select('id,sender_id,recipient_id,content,created_at').eq('recipient_id',user.id).neq('sender_id',user.id).is('read_at',null).order('id',{ascending:false}).limit(1)
   ]);
   if(latest.error)throw latest.error;if(unread.error)throw unread.error;
   incomingMessageCursor=Math.max(stored,Number(latest.data?.[0]?.id||0));
   if(unread.data?.[0]&&!isIncomingMessageIgnored(unread.data[0].id))await showIncomingMessageToast(unread.data[0]);
   try{localStorage.setItem(key,String(incomingMessageCursor))}catch(_){}
   return;
  }
  const {data,error}=await client.from('messages').select('id,sender_id,recipient_id,content,created_at,read_at').eq('recipient_id',user.id).neq('sender_id',user.id).is('read_at',null).gt('id',incomingMessageCursor).order('id',{ascending:true}).limit(30);
  if(error)throw error;
  for(const message of data||[]){incomingMessageCursor=Math.max(incomingMessageCursor,Number(message.id));await showIncomingMessageToast(message)}
  try{localStorage.setItem(key,String(incomingMessageCursor))}catch(_){}
 }catch(e){console.warn('Surveillance des messages entrants indisponible',e)}
 finally{incomingMessageBusy=false}
}
function startIncomingMessageNotifications(){
 if(!window.__ibIncomingIgnoreSyncBound){window.__ibIncomingIgnoreSyncBound=true;window.addEventListener('storage',event=>{if(event.key===ignoredIncomingMessagesKey()){const toast=document.getElementById('ib-incoming-message-toast');if(toast&&isIncomingMessageIgnored(toast.dataset.messageId))hideIncomingMessageToast()}});window.addEventListener('ib:incoming-message-ignored',event=>{const toast=document.getElementById('ib-incoming-message-toast');if(toast&&String(toast.dataset.messageId)===String(event.detail?.id))hideIncomingMessageToast()})}
 if(!window.__ibIncomingIgnoreChannelBound&&typeof BroadcastChannel!=='undefined'){window.__ibIncomingIgnoreChannelBound=true;try{const channel=new BroadcastChannel('ib-incoming-ignored-'+user.id);channel.onmessage=event=>{const id=String(event.data?.id||'');if(!id)return;const ids=getIgnoredIncomingMessages();ids.add(id);try{localStorage.setItem(ignoredIncomingMessagesKey(),JSON.stringify([...ids].slice(-500)))}catch(_){}const toast=document.getElementById('ib-incoming-message-toast');if(toast&&String(toast.dataset.messageId)===id)hideIncomingMessageToast()};window.addEventListener('beforeunload',()=>channel.close(),{once:true})}catch(e){console.warn('Synchronisation inter-onglets indisponible',e)}}
 clearInterval(incomingMessagePoll);incomingMessageCursor=null;
 if(incomingMessageChannel){try{client?.removeChannel(incomingMessageChannel)}catch(_){}incomingMessageChannel=null}
 void pollIncomingMessages();
 incomingMessagePoll=setInterval(()=>{if(document.visibilityState==='visible'&&navigator.onLine!==false)void pollIncomingMessages()},60000);
 try{
  incomingMessageChannel=client.channel('ib-incoming-global-'+user.id)
   .on('postgres_changes',{event:'INSERT',schema:'public',table:'messages',filter:'recipient_id=eq.'+user.id},()=>void pollIncomingMessages())
   .on('postgres_changes',{event:'UPDATE',schema:'public',table:'messages',filter:'recipient_id=eq.'+user.id},payload=>{const updated=payload?.new;if(updated?.read_at){const toast=document.getElementById('ib-incoming-message-toast');if(toast?.dataset.messageId===String(updated.id))hideIncomingMessageToast();void refreshHeaderBadges()}})
   .subscribe();
 }catch(e){console.warn('Canal de notifications des messages indisponible',e)}
}
function stopIncomingMessageNotifications(){
 clearInterval(incomingMessagePoll);incomingMessagePoll=null;incomingMessageCursor=null;
 if(incomingMessageChannel){try{client?.removeChannel(incomingMessageChannel)}catch(_){}incomingMessageChannel=null}
 hideIncomingMessageToast();
}
async function expireSession(){
 clearTimeout(expiry);expiry=null;sessionDeadline=0;stopPresenceTracking();stopRealtimePresence();stopIncomingMessageNotifications();stopHeaderBadgeTracking();
 try{if(client)await client.auth.signOut({scope:'local'})}catch(_){}
 user=null;profile=null;window.inspecteurBotAuthUser=null;window.inspecteurBotAuthProfile=null;
 gate('Votre session a été interrompue. Veuillez vous reconnecter.');
}
let headerBadgeTimer=null,headerBadgeChannel=null,headerBadgeBusy=false,headerBadgeRefreshQueued=false,headerBadgeRefreshPending=false;
async function refreshHeaderBadges(){
 if(!client||!user||navigator.onLine===false)return;
 const presence=document.querySelector('#ib-header-presence .ib-header-count');
 const messages=document.querySelector('#ib-header-messages .ib-header-count');
 const notifications=document.querySelector('#ib-notification-link .ib-notification-count');
 const menuMessages=document.querySelector('.menu-index a[href*="messagerie.html"]');
 let menuMessageCount=menuMessages?.querySelector('.ib-menu-message-count');
 if(menuMessages&&!menuMessageCount){menuMessageCount=document.createElement('span');menuMessageCount.className='ib-menu-message-count';menuMessageCount.hidden=true;menuMessageCount.setAttribute('aria-hidden','true');menuMessages.appendChild(menuMessageCount)}
 if(headerBadgeBusy)return;headerBadgeBusy=true;
 try{
  // Source unique de vérité : seules les communications reçues non lues comptent.
  // Les formations restent visibles dans leur rubrique, mais ne gonflent jamais la cloche.
  const msg=await client.from('messages').select('id',{count:'exact',head:true}).eq('recipient_id',user.id).is('read_at',null).not('content','like','[CERTIFICATION_REQUEST:%');
  if(msg.error)throw msg.error;
  const messageCount=Math.max(0,Number(msg.count||0));
  const communicationAllowed=!!user;
  const notificationCount=messageCount;
  if(presence){presence.parentElement.hidden=!communicationAllowed;const ids=window.__ibOnlineUserIds instanceof Set?window.__ibOnlineUserIds:new Set();const n=Math.max(0,ids.size-(ids.has(user.id)?1:0));presence.textContent=String(n);presence.hidden=!communicationAllowed}
  const shown=messageCount>99?'99+':String(messageCount);
  const label=messageCount+' communication(s) non lue(s)';
  if(messages){messages.parentElement.hidden=!communicationAllowed;messages.textContent=shown;messages.hidden=!communicationAllowed||messageCount===0;messages.parentElement.title=label;messages.parentElement.setAttribute('aria-label',label)}
  if(menuMessageCount){menuMessageCount.textContent=shown;menuMessageCount.hidden=!communicationAllowed||messageCount===0}
  if(notifications){notifications.textContent=notificationCount>99?'99+':String(notificationCount);notifications.hidden=notificationCount===0;notifications.parentElement.title=notificationCount+' notification(s) non lue(s)';notifications.parentElement.setAttribute('aria-label',notificationCount+' notification(s)')}

 }catch(e){console.warn('Actualisation du nombre exact de communications non lues impossible; dernier compteur conservé.',e)}
 finally{headerBadgeBusy=false;if(headerBadgeRefreshPending){headerBadgeRefreshPending=false;scheduleHeaderBadgeRefresh()}}
}
function scheduleHeaderBadgeRefresh(){
 if(headerBadgeRefreshQueued)return;headerBadgeRefreshQueued=true;
 const run=()=>{headerBadgeRefreshQueued=false;if(headerBadgeBusy){headerBadgeRefreshPending=true;return}void refreshHeaderBadges()};
 if(typeof requestIdleCallback==='function')requestIdleCallback(run,{timeout:900});else setTimeout(run,180);
}
function startHeaderBadgeTracking(){
 clearInterval(headerBadgeTimer);
 scheduleHeaderBadgeRefresh();
 headerBadgeTimer=setInterval(()=>{if(document.visibilityState==='visible'&&navigator.onLine!==false)scheduleHeaderBadgeRefresh()},120000);
 if(headerBadgeChannel){try{client.removeChannel(headerBadgeChannel)}catch(_){}}
 try{
  headerBadgeChannel=client.channel('ib-header-badges-'+user.id)
   .on('postgres_changes',{event:'*',schema:'public',table:'messages',filter:'recipient_id=eq.'+user.id},()=>scheduleHeaderBadgeRefresh())
   
      .subscribe();
 }catch(e){console.warn('Compteurs temps réel non disponibles',e)}
 if(!window.__ibHeaderReadEventBound){window.__ibHeaderReadEventBound=true;window.addEventListener('inspecteurbot:notifications-read',()=>scheduleHeaderBadgeRefresh())}
 if(!window.__ibHeaderVisibilityBound){window.__ibHeaderVisibilityBound=true;document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&navigator.onLine!==false)scheduleHeaderBadgeRefresh()})}
}
let ibSubscriptionMonitor=null;
function startSubscriptionMonitor(){
 if(ibSubscriptionMonitor)clearInterval(ibSubscriptionMonitor);
 ibSubscriptionMonitor=setInterval(async()=>{
  if(!client||!user||profile?.role==='super_admin')return;
  const onProfile=location.pathname.endsWith('/profil.html');
  const cachedSub=profile?.subscription||{};
  const localEnd=cachedSub.current_period_end?new Date(cachedSub.current_period_end).getTime():0;
  const localToday=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Kinshasa',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const locallyExpired=localToday>=(cachedSub.launch_date||'2027-03-05')&&!(cachedSub.status==='active'&&Number.isFinite(localEnd)&&localEnd>Date.now());
  if(locallyExpired){
   if(onProfile)document.body.classList.add('ib-subscription-required');
   else location.replace(new URL('profil.html?abonnement=requis',appRootUrl()).href);
   if(navigator.onLine===false)return;
  }
  if(navigator.onLine===false)return;
  try{
   const {data,error}=await client.functions.invoke('igt-subscriptions',{body:{action:'status'}});
   if(error||!data?.success)return;
   profile.subscription={...cachedSub,...data};
   window.inspecteurBotAuthProfile=profile;
   if(data.access_allowed===false){
    if(onProfile)document.body.classList.add('ib-subscription-required');
    else location.replace(new URL('profil.html?abonnement=requis',appRootUrl()).href);
   }else if(onProfile&&document.body.classList.contains('ib-subscription-required')){
    document.body.classList.remove('ib-subscription-required');
    location.replace(new URL('index.html?abonnement=actif',appRootUrl()).href);
   }
  }catch(error){console.warn('Vérification périodique de l’abonnement indisponible.',error)}
 },60000);
}
function startPostAuthServices(accountId){
 const run=()=>{
  if(!user||user.id!==accountId)return;
  const communicationAllowed=!!user;
  if(communicationAllowed){
   try{startPresenceTracking()}catch(e){console.warn('Présence différée',e)}
   try{startRealtimePresence()}catch(e){console.warn('Présence temps réel différée',e)}
   try{startIncomingMessageNotifications()}catch(e){console.warn('Notifications de messages différées',e)}
  }else{stopPresenceTracking();stopRealtimePresence();stopIncomingMessageNotifications();}
  try{startHeaderBadgeTracking()}catch(e){console.warn('Compteurs différés',e)}
 };
 if(typeof requestIdleCallback==='function')requestIdleCallback(run,{timeout:1100});
 else setTimeout(run,450);
}
async function refreshNotificationBadge(){return refreshHeaderBadges();}
function stopHeaderBadgeTracking(){
 clearInterval(headerBadgeTimer);headerBadgeTimer=null;
 if(headerBadgeChannel){try{client?.removeChannel(headerBadgeChannel)}catch(_){}headerBadgeChannel=null;}
}
function msg(t,ok){const n=byId('auth-message');if(!n)return;n.textContent=t||'';n.classList.remove('ib-message-success','ib-message-error');n.style.cssText='';if(!t)return;n.classList.add(ok?'ib-message-success':'ib-message-error');if(ok){n.style.cssText='display:block!important;visibility:visible!important;opacity:1!important;position:relative!important;color:#000!important;-webkit-text-fill-color:#000!important;background:#fff!important;border:2px solid #000!important;border-left:6px solid #000!important;border-radius:10px!important;padding:14px 16px!important;margin:14px 0!important;font-size:15px!important;font-weight:800!important;line-height:1.65!important;text-align:left!important;white-space:normal!important;overflow-wrap:anywhere!important;box-shadow:0 4px 16px rgba(0,0,0,.18)!important'}else{n.style.cssText='display:block!important;color:#b42318!important;font-weight:700!important'}}
function showDuplicateAccountToast(){const panel=byId('auth-register-panel'),message=byId('auth-register-message');if(panel)panel.hidden=false;if(message){message.style.color='#b42318';message.textContent='Cette adresse e-mail ou ce numéro matricule est déjà associé à un compte InspecteurBot. Connectez-vous avec vos identifiants habituels. Si vous avez oublié votre mot de passe, utilisez « Mot de passe oublié ? » sur l’écran de connexion pour recevoir un lien sécurisé de réinitialisation.';message.scrollIntoView?.({behavior:'smooth',block:'nearest'});}}
function gate(t,mode){
 document.documentElement.classList.remove('inspecteur-auth-ready');makeGate();
 const g=byId('auth-gate'),form=byId('auth-form'),forgot=byId('auth-forgot'),retry=byId('auth-retry'),intro=byId('auth-intro');
 g.hidden=false;g.dataset.loading=(mode==='loading'||mode==='boot')?'true':'false';if(mode!=='loading'&&mode!=='boot')hideSplash();
 const loginOpen=byId('auth-login-open'),loginChosen=loginOpen?.dataset.open==='true';
 form.hidden=!loginChosen;forgot.hidden=false;byId('auth-register-open').hidden=loginChosen;byId('auth-passkey-login').hidden=!loginChosen;byId('auth-login-back').hidden=!loginChosen;retry.hidden=mode!=='retry';byId('auth-loading').hidden=mode!=='loading';byId('auth-message').style.color=mode==='loading'?'#07518a':'#b42318';
 if(intro&&mode==='loading')intro.textContent='Préparation de votre espace sécurisé…';
 if(t&&mode!=='loading')msg(t,mode==='loading');
}
function makeGate(){
 if(byId('auth-gate'))return;
 const g=document.createElement('div');g.id='ib-auth-gate';
 g.innerHTML='<section id="ib-auth-card" role="dialog" aria-modal="true"><div class="ib-auth-brand"><img class="ib-auth-logo" src="images/inspecteurbot-logo.png" alt="Logo InspecteurBot"></div><h2>Bienvenue</h2><p class="ib-auth-welcome">Connectez-vous pour accéder à votre espace personnel</p><div class="ib-auth-choices"><button id="ib-auth-login-open" type="button">🫆&nbsp; Se connecter</button></div><div id="ib-auth-loading" hidden role="status" aria-label="Chargement"></div><form id="ib-auth-form" hidden><label for="ib-auth-email">Adresse e-mail du compte</label><input id="ib-auth-email" type="email" autocomplete="username" required placeholder="Adresse e-mail enregistrée"><label for="ib-auth-password">Mot de passe</label><input id="ib-auth-password" type="password" autocomplete="current-password" required placeholder="Votre mot de passe"><label for="ib-auth-passkey-enroll" style="display:flex;align-items:flex-start;gap:10px;margin:14px 0 8px;font-weight:600;color:#193b59"><input id="ib-auth-passkey-enroll" type="checkbox" style="width:18px;height:18px;flex:0 0 18px;margin:2px 0 0"> Activer la connexion biométrique sur cet appareil après cette connexion (facultatif)</label><div id="ib-auth-confirm-wrap" hidden><label for="ib-auth-confirm">Confirmer le nouveau mot de passe</label><input id="ib-auth-confirm" type="password" autocomplete="new-password"></div><button id="ib-auth-submit" type="submit">Se connecter</button></form><button id="ib-auth-passkey-login" type="button" hidden>🫆&nbsp; Se connecter avec mon empreinte digitale</button><button id="ib-auth-forgot" type="button" hidden>Mot de passe oublié ?</button><button id="ib-auth-register-open" type="button">Inscription</button><section id="ib-auth-recovery-panel" hidden style="margin-top:14px;padding:18px;border:1px solid rgba(255,255,255,.7);border-radius:14px;background:rgba(255,255,255,.78);text-align:left"><h3 style="margin:0 0 8px;color:#073b70;font-size:18px">Récupérer votre mot de passe</h3><p style="margin:0 0 14px;color:#43566b;font-size:14px;line-height:1.5">Saisissez l’adresse e-mail associée à votre compte. Nous vous enverrons un lien sécurisé pour définir un nouveau mot de passe.</p><label for="ib-auth-recovery-email">Adresse e-mail</label><input id="ib-auth-recovery-email" type="email" autocomplete="email" required placeholder="exemple@domaine.com"><button id="ib-auth-recovery-send" type="button" style="width:100%;margin-top:14px;padding:13px;border:0;border-radius:9px;background:#07518a;color:#fff;font-size:15px;font-weight:700">Envoyer le lien de récupération</button><button id="ib-auth-recovery-back" type="button" style="width:100%;margin-top:10px;padding:10px;border:1px solid #9aafc2;border-radius:9px;background:transparent;color:#07518a;font-weight:700">Retour à la connexion</button><div id="ib-auth-recovery-message" role="status" aria-live="polite" style="margin-top:12px;font-size:14px;line-height:1.5"></div></section><button id="ib-auth-retry" type="button" hidden style="width:100%;margin-top:16px;padding:13px;border:0;border-radius:9px;background:#07518a;color:#fff;font-weight:700">Réessayer</button><div id="ib-auth-message" role="status" aria-live="polite"></div><p style="font-size:12px">Accès réservé aux agents autorisés de l’Inspection Générale du Travail.</p><p class="ib-auth-secure-note">🔒 Connexion sécurisée</p><button id="ib-auth-login-back" type="button" hidden>Retour à la connexion</button><footer class="ib-auth-footer">© 2026 InspecteurBot — Tous droits réservés</footer></section><div id="ib-auth-register-panel" hidden><form id="ib-auth-register-form" role="dialog" aria-modal="true"><h2 style="margin:0;color:#0b3762">Créer un compte agent</h2><p style="margin:6px 0 14px">Inscription vérifiée à partir du registre officiel de l’IGT.</p><label for="ib-auth-register-name">Nom complet</label><input id="ib-auth-register-name" required maxlength="180" autocomplete="name"><label for="ib-auth-register-category">Catégorie</label><select id="ib-auth-register-category" required><option value="">Sélectionner votre catégorie</option><option value="inspecteur">Inspecteur du travail</option><option value="controleur">Contrôleur du travail</option><option value="agent_administratif">Agent administratif</option></select><label for="ib-auth-register-matricule">Numéro matricule officiel</label><input id="ib-auth-register-matricule" required maxlength="80"><p id="ib-auth-register-photo-later">Vous pourrez ajouter votre photo de profil plus tard, depuis les paramètres de votre compte.</p><label for="ib-auth-register-photo">Photo de profil (facultative)</label><input id="ib-auth-register-photo" type="file" accept="image/*" aria-describedby="ib-auth-register-photo-help"><small id="ib-auth-register-photo-help" style="display:block;color:#52677a;margin:6px 0 8px">Facultatif : choisissez une photo depuis votre téléphone. Les formats d’image lisibles par votre appareil seront automatiquement convertis et optimisés.</small><div id="ib-auth-register-photo-preview" hidden style="margin:10px 0 14px;padding:12px;border:1px solid #cbdce9;border-radius:12px;background:#eef5fa;text-align:center"><img alt="Aperçu recadré de votre photo de profil" style="width:116px;height:116px;border-radius:50%;object-fit:cover;border:3px solid #fff;box-shadow:0 2px 10px #17365322"><p style="margin:7px 0;color:#52677a;font-size:12px">Aperçu du cadrage qui sera enregistré sur votre profil.</p><button id="ib-auth-register-photo-adjust" type="button" style="padding:9px 13px;border:0;border-radius:8px;background:#075a96;color:white;font-weight:700">Ajuster / recadrer la photo</button></div><div id="ib-auth-register-crop" hidden style="position:relative;margin:12px 0;padding:14px;border:1px solid #cbdce9;border-radius:12px;background:#fff;text-align:center"><p style="margin:0 0 10px;color:#173653;font-weight:700">Ajustez votre photo</p><div id="ib-auth-register-crop-stage" style="position:relative;width:min(72vw,280px);height:min(72vw,280px);margin:auto;overflow:hidden;border-radius:50%;background:#eaf0f5;touch-action:none;cursor:grab"><img id="ib-auth-register-crop-image" alt="Photo à recadrer" style="position:absolute;max-width:none;max-height:none;user-select:none;pointer-events:none"></div><label for="ib-auth-register-crop-zoom" style="display:block;margin:12px 0 5px;color:#173653;font-weight:700">Zoom</label><input id="ib-auth-register-crop-zoom" type="range" min="1" max="3" step=".01" value="1" style="width:100%"><button id="ib-auth-register-crop-confirm" type="button" style="margin:10px 5px 0;padding:10px 14px;border:0;border-radius:8px;background:#087b55;color:white;font-weight:700">Confirmer le cadrage</button><button id="ib-auth-register-crop-cancel" type="button" style="margin:10px 5px 0;padding:10px 14px;border:0;border-radius:8px;background:#e8eef3;color:#173653;font-weight:700">Annuler</button></div><label for="ib-auth-register-phone">Numéro de téléphone</label><input id="ib-auth-register-phone" type="tel" required maxlength="30" autocomplete="tel"><label for="ib-auth-register-address">Adresse physique complète</label><input id="ib-auth-register-address" required maxlength="240" autocomplete="street-address"><label for="ib-auth-register-email">Adresse e-mail personnelle</label><input id="ib-auth-register-email" type="email" required maxlength="254" autocomplete="email"><label for="ib-auth-register-password">Mot de passe (8 caractères minimum)</label><input id="ib-auth-register-password" type="password" required minlength="8" autocomplete="new-password"><label for="ib-auth-register-password2">Confirmer le mot de passe</label><input id="ib-auth-register-password2" type="password" required minlength="8" autocomplete="new-password"><div style="position:absolute;left:-10000px" aria-hidden="true"><label for="ib-auth-register-website">Ne pas remplir</label><input id="ib-auth-register-website" tabindex="-1" autocomplete="off"></div><label for="ib-auth-register-passkey" style="display:flex;align-items:flex-start;gap:10px;margin:16px 0 10px;font-weight:600;color:#193b59"><input id="ib-auth-register-passkey" type="checkbox" style="width:18px;height:18px;flex:0 0 18px;margin:2px 0 0"> Activer la connexion biométrique sur cet appareil (facultatif)</label><div id="ib-auth-register-message" role="status" aria-live="polite"></div><button id="ib-auth-register-submit" type="submit">Créer mon compte</button><button id="ib-auth-register-close" type="button">Retour à la connexion</button></form></div>';
 document.body.appendChild(g);
  // Retrouver uniquement la dernière adresse e-mail utilisée sur cet appareil.
  const rememberedEmail=getRememberedEmail();
  if(rememberedEmail){const rememberedInput=byId('auth-email');if(rememberedInput)rememberedInput.value=rememberedEmail;}
  // Afficher immédiatement le choix de connexion, sans attendre le CDN.
  const earlyLogin=byId('auth-login-open'),earlyForm=byId('auth-form'),earlyChoice=g.querySelector('.ib-auth-choices'),earlyForgot=byId('auth-forgot');
  if(earlyLogin){earlyLogin.dataset.bound='1';earlyLogin.addEventListener('click',()=>{byId('auth-card')?.classList.add('ib-login-mode');earlyLogin.dataset.open='true';if(earlyForm)earlyForm.hidden=false;if(earlyChoice)earlyChoice.hidden=true;if(earlyForgot)earlyForgot.hidden=false;byId('auth-passkey-login')?.removeAttribute('hidden');byId('auth-register-open')?.setAttribute('hidden','');byId('auth-email')?.focus()});}
  const earlySubmit=byId('auth-submit');if(earlySubmit)earlySubmit.disabled=true;
  byId('auth-retry')?.addEventListener('click',()=>{if(!client)location.reload()});
  // Les deux écrans sont séparés : un logo dédié par écran, jamais visibles ensemble.
  g.querySelectorAll('.ib-auth-logo').forEach(logo=>{
   logo.removeAttribute('style');
   logo.alt='Logo InspecteurBot';
   logo.src=new URL('images/512.png',appRootUrl()).href;
  });

  // Garde-fou DOM : supprimer tout logo supplémentaire du bandeau d'accueil.
  const brand=g.querySelector('.ib-auth-brand');
  if(brand){
   const logos=brand.querySelectorAll('img.ib-auth-logo');
   logos.forEach((logo,index)=>{if(index>0)logo.remove()});
   brand.querySelectorAll('.ib-auth-brand-mark,.ib-auth-brand-name').forEach(node=>node.remove());
  }
}
async function loadLib(){
 if(window.supabase?.createClient)return;
 if(!document.querySelector('link[data-ib-supabase-preconnect]')){const p=document.createElement('link');p.rel='preconnect';p.href='https://cdn.jsdelivr.net';p.crossOrigin='anonymous';p.dataset.ibSupabasePreconnect='1';document.head.appendChild(p)}
 await new Promise((resolve,reject)=>{
  const script=document.createElement('script');let settled=false;
  const finish=(error)=>{if(settled)return;settled=true;clearTimeout(timer);if(error){script.remove();reject(error)}else if(window.supabase?.createClient)resolve();else reject(new Error('Le service de connexion sécurisé ne répond pas. Vérifiez Internet puis réessayez.'))};
  const timer=setTimeout(()=>finish(new Error('Le chargement du service sécurisé prend trop de temps. Vérifiez votre connexion Internet puis réessayez.')),12000);
  script.src='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.0/dist/umd/supabase.js';script.async=true;script.crossOrigin='anonymous';script.onload=()=>finish();script.onerror=()=>finish(new Error('Impossible de charger le service sécurisé. Vérifiez votre connexion Internet puis réessayez.'));document.head.appendChild(script);
 });
}
async function serverCheck(session){
 let sessionId=readSessionId(session?.access_token);
 const userId=session?.user?.id;
 const forceFreshProfile=location.pathname.endsWith('/profil.html');
 let lastError=null;
 for(let attempt=0;attempt<3;attempt++){
  try{
   const {data,error}=await client.functions.invoke('igt-session-start',{body:{}});
   let payload=data||null;
   if(error&&error.context&&typeof error.context.clone==='function'){try{payload=await error.context.clone().json()}catch(_){}}
   if(!error&&payload?.success){
    if(userId&&payload.profile){try{localStorage.setItem('inspecteurbot_profile_cache_v2_'+userId,JSON.stringify({profile:payload.profile,savedAt:Date.now(),session_id:sessionId}))}catch(_){}}
    armSessionExpiry(payload);return {...payload,session};
   }
   const code=payload?.code||'';
   // Un JWT expiré ne signifie pas que la session est terminée : renouveler
   // le refresh token avant de déclarer l'utilisateur déconnecté.
   if((code==='INVALID_SESSION'||error?.context?.status===401)&&attempt<2){
    const refreshed=await client.auth.refreshSession();
    if(!refreshed.error&&refreshed.data?.session){
     session=refreshed.data.session;sessionId=readSessionId(session.access_token);
     continue;
    }
    lastError=refreshed.error||new Error('Renouvellement de session impossible.');
    break;
   }
   if(code==='SESSION_ALREADY_INITIALIZED'&&attempt<2){await new Promise(resolve=>setTimeout(resolve,180));continue}
   const fatal=['LOGIN_REQUIRED','INVALID_SESSION_ID','SESSION_REVOKED','SESSION_EXPIRED','PROFILE_INACTIVE','ACCOUNT_SUSPENDED','ROLE_NOT_ALLOWED'].includes(code);
   const err=new Error(payload?.message||error?.message||'Vérification de sécurité momentanément indisponible.');
   err.authFatal=fatal;err.authTransient=!fatal;lastError=err;if(fatal)throw err;
  }catch(error){if(error?.authFatal)throw error;lastError=error}
 }
 // Une panne temporaire ne transforme pas une session locale déjà validée en écran de connexion.
 if(userId&&!forceFreshProfile){
  try{
   const cached=JSON.parse(localStorage.getItem('inspecteurbot_profile_cache_v2_'+userId)||'null');
   const age=Date.now()-Number(cached?.savedAt||0);
   if(cached?.profile?.id===userId&&cached.profile.is_active===true&&age>=0&&age<=24*60*60*1000){
    armSessionExpiry({cached:true,session_open:true});
    console.warn('Validation distante indisponible : restauration temporaire du profil déjà validé.');
    return {success:true,cached:true,profile:cached.profile,session};
   }
  }catch(_){}
 }
 const err=lastError||new Error('Vérification de sécurité momentanément indisponible.');
 if(typeof err.authFatal!=='boolean'){err.authFatal=false;err.authTransient=true}
 throw err;
}
async function syncLocalProfilePhotoOnLogin(accountId){
 try{
  if(!accountId||!client)return null;
  const key='inspecteurbot_local_profile_v1_'+accountId;
  let localProfile;
  try{localProfile=JSON.parse(localStorage.getItem(key)||'null')}catch(_){return null}
  const photo=localProfile?.avatar;
  // Seules les photos réellement présentes dans le profil local sont envoyées.
  // Aucun profil, document, cache ou autre donnée locale n'est effacé.
  if(typeof photo!=='string'||!/^data:image\/(?:jpeg|png|webp);base64,/.test(photo))return null;
  const match=photo.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
  if(!match)return null;
  const type=match[1],raw=atob(match[2]);
  if(raw.length>2*1024*1024)return null;
  const bytes=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
  const ext=type==='image/jpeg'?'jpg':type.split('/')[1];
  const path=accountId+'/avatar.'+ext;
  const {error:uploadError}=await client.storage.from('profile-photos').upload(path,new Blob([bytes],{type}),{upsert:true,contentType:type,cacheControl:'3600'});
  if(uploadError)throw uploadError;
  const {data:publicData}=client.storage.from('profile-photos').getPublicUrl(path);
  const url=publicData.publicUrl+'?v='+Date.now();
  const {error:updateError}=await client.from('profiles').update({avatar_url:url,updated_at:new Date().toISOString()}).eq('id',accountId);
  if(updateError)throw updateError;
  return url;
 }catch(error){console.warn('Synchronisation automatique de la photo au démarrage:',error);return null}
}
async function validate(session){
 if(!session){user=null;profile=null;clearTimeout(expiry);sessionDeadline=0;stopMenuUsageTracking();stopPresenceTracking();stopRealtimePresence();stopIncomingMessageNotifications();stopHeaderBadgeTracking();gate();return}
 if(busy)return;busy=true;
 try{
  const cacheKey='inspecteurbot_profile_cache_v2_'+session.user.id;
  const sessionResult=await serverCheck(session);
  session=sessionResult?.session||session;
  const data=sessionResult?.profile;
  if(!data)throw Object.assign(new Error('Profil utilisateur indisponible. Réessayez.'),{authTransient:true});
  if(data.is_active!==true)throw Object.assign(new Error('Ce compte est suspendu ou ne dispose pas d’un profil actif. Contactez l’administrateur.'),{authFatal:true});
  try{localStorage.setItem(cacheKey,JSON.stringify({profile:data,savedAt:Date.now()}))}catch(_){}
  user=session.user;profile=data;startPostAuthServices(user.id);startSubscriptionMonitor();startMenuUsageTracking();
  hideSplash();document.documentElement.classList.add('inspecteur-auth-ready');byId('auth-gate').hidden=true;
  const path=location.pathname;
  const isHome=path==='/'||path.endsWith('/index.html')||path.endsWith('/InspecteurBot-2.0/');
  const isCertified=true; // La certification n'est plus une condition d'accès.
  const isSuperAdmin=data.role==='super_admin';
  const subscription=data.subscription||{};
  const launchDate=subscription.launch_date||'2027-03-05';
  const kinshasaToday=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Kinshasa',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const billingEnabled=subscription.billing_enabled===true||kinshasaToday>=launchDate;
  const localPeriodEnd=subscription.current_period_end?new Date(subscription.current_period_end).getTime():0;
  const localSubscriptionActive=subscription.status==='active'&&Number.isFinite(localPeriodEnd)&&localPeriodEnd>Date.now();
  const subscriptionBlocked=!isSuperAdmin&&billingEnabled&&!localSubscriptionActive;
  const isProfilePage=path.endsWith('/profil.html');
  document.body.classList.toggle('ib-subscription-required',subscriptionBlocked&&isProfilePage);
  if(subscriptionBlocked&&!isProfilePage){
   location.replace(new URL('profil.html?abonnement=requis',appRootUrl()).href);
   return;
  }
  document.body.classList.remove('ib-unverified-comms');
  if(!document.getElementById('ib-unverified-comms-style')){
   const style=document.createElement('style');style.id='ib-unverified-comms-style';
   style.textContent='body.ib-unverified-comms #ib-header-presence,body.ib-unverified-comms #ib-header-messages{display:none!important}';
   document.head.appendChild(style);
  }
  if(!document.getElementById('ib-subscription-lock-style')){
   const style=document.createElement('style');style.id='ib-subscription-lock-style';
   style.textContent='body.ib-subscription-required .profile-hero .topbar>a,body.ib-subscription-required .avatar-card,body.ib-subscription-required #editProfile,body.ib-subscription-required #mes-informations,body.ib-subscription-required #privacyAccountActions{display:none!important}body.ib-subscription-required #parametres{margin:18px auto!important}body.ib-subscription-required #profile{max-width:900px;margin:auto;padding:0 14px}body.ib-subscription-required #ib-passkey-panel{display:none!important}';
   document.head.appendChild(style);
  }
  const leaf=path.split('/').filter(Boolean).pop()||'index.html';
  const allowedBeforeCertification=isHome||leaf==='profil.html'||leaf==='notifications.html';
  // Les comptes agents actifs non certifiés conservent l'accès aux menus.
  // Le parcours de certification reste disponible depuis le profil et les notifications.

  if(path.endsWith('/admin.html')&&data.role!=='super_admin'){gate('Accès réservé au super-administrateur.');return;}
   // Le Menu IGT est accessible à tous les comptes agents connectés.
  window.inspecteurBotAuthUser=user;window.inspecteurBotAuthProfile=profile;
  window.dispatchEvent(new CustomEvent('inspecteurbot:authenticated',{detail:{client,user,profile,session}}));
  try{if(window.__ibCertificationChannel)client.removeChannel(window.__ibCertificationChannel);window.__ibCertificationChannel=client.channel('ib-certification-live-'+user.id).on('postgres_changes',{event:'UPDATE',schema:'public',table:'profiles',filter:'id=eq.'+user.id},payload=>{const updated=payload.new;if(!updated)return;profile=updated;window.inspecteurBotAuthProfile=updated;window.dispatchEvent(new CustomEvent('inspecteurbot:certification-updated',{detail:{profile:updated}}));document.body.classList.remove('ib-unverified-comms');
   startPostAuthServices(user.id);
   document.body.classList.remove('ib-account-pending');}).subscribe();}catch(certChannelError){console.warn('Actualisation automatique de la certification indisponible',certChannelError)}
   // À chaque authentification, synchroniser en arrière-plan la photo locale
   // du compte vers Supabase, sans recharger la page ni toucher aux données locales.
   void syncLocalProfilePhotoOnLogin(user.id).then(url=>{
    if(!url)return;
    data.avatar_url=url;
    profile.avatar_url=url;
    window.inspecteurBotAuthProfile=profile;
    const img=document.querySelector('#ib-auth-chip .ib-avatar-image');
    const icon=document.querySelector('#ib-auth-chip .ib-avatar i');
    if(img){img.src=url;img.hidden=false;if(icon)icon.hidden=true}
    if(typeof window.inspecteurBotSetAvatar==='function')window.inspecteurBotSetAvatar(url);
    window.dispatchEvent(new CustomEvent('inspecteurbot:avatar-updated',{detail:{userId:user.id,avatarUrl:url}}));
   });
  if(isHome){
   document.body.classList.remove('ib-account-pending');
   // Le lien du Menu IGT reste visible pour tous les utilisateurs connectés.
   // Le message de personnalisation à la connexion a été supprimé.
   let chip=byId('ib-auth-chip')||byId('auth-chip');
   if(!chip){
    const appHeader=document.createElement('header');appHeader.id='ib-app-header';
    appHeader.innerHTML='<div id="ib-auth-slot"></div><div class="ib-brand"><span class="ib-brand-copy">InspecteurBot<small>Votre assistant numérique</small></span></div><div class="ib-header-actions"><a class="ib-header-action" id="ib-header-presence" href="./messagerie.html?view=presence&v=20261118-stable-presence-typing-v66" aria-label="Agents en ligne" title="Agents en ligne"><i class="fa-solid fa-user-group"></i><span class="ib-header-count" hidden></span></a><a class="ib-header-action" id="ib-header-messages" href="./messagerie.html?v=20261116-certification-access-v36" aria-label="Messages" title="Messages"><i class="fa-brands fa-facebook-messenger"></i><span class="ib-header-count" hidden></span></a><a class="ib-header-action" id="ib-notification-link" href="./notifications.html?v=20261116-certification-access-v36" aria-label="Annonces et formations" title="Annonces et formations"><i class="fa-regular fa-bell"></i><span class="ib-notification-count" hidden></span></a><button type="button" id="ib-header-menu" aria-label="Ouvrir le menu principal" aria-expanded="false"><i class="fa-solid fa-bars"></i></button></div>';
    document.body.insertBefore(appHeader,document.body.firstChild);
    // Liens relatifs directs : pas de redirection JavaScript ni de reconstruction d'URL.
    // Le navigateur conserve la session de cet onglet entre les pages de même origine.
    setTimeout(()=>scheduleHeaderBadgeRefresh(),0);
    chip=document.createElement('div');chip.id='ib-auth-chip';
    chip.innerHTML='<button type="button" id="ib-auth-account" aria-label="Ouvrir le menu de votre profil" aria-expanded="false" aria-controls="ib-auth-menu"><span class="ib-avatar"><i class="fa-solid fa-user"></i><img class="ib-avatar-image" alt="" hidden></span><span class="ib-account-label"></span><i class="fa-solid fa-chevron-down"></i></button><div id="ib-auth-menu" hidden><a href="profil.html"><i class="fa-solid fa-user"></i> Mon profil</a><a href="profil.html#parametres"><i class="fa-solid fa-gear"></i> Paramètres</a><a href="profil.html#mes-informations"><i class="fa-solid fa-address-card"></i> Mes informations</a><button type="button" id="ib-auth-logout"><i class="fa-solid fa-right-from-bracket"></i> Déconnexion</button></div>';
    appHeader.querySelector('#ib-auth-slot').appendChild(chip);
    const toggle=chip.querySelector('#ib-auth-account'),menu=chip.querySelector('#ib-auth-menu'),hamb=appHeader.querySelector('#ib-header-menu');
    function setMenu(open){menu.hidden=!open;toggle.setAttribute('aria-expanded',String(open));hamb.setAttribute('aria-expanded',String(open));hamb.innerHTML=open?'<i class="fa-solid fa-xmark"></i>':'<i class="fa-solid fa-bars"></i>'}
    toggle.addEventListener('click',()=>setMenu(menu.hidden));
    hamb.addEventListener('click',()=>setMenu(menu.hidden));
    chip.querySelector('#ib-auth-logout').addEventListener('click',signOut);
    document.addEventListener('click',e=>{if(!chip.contains(e.target)&&!hamb.contains(e.target))setMenu(false)});
   }
   const label=chip.querySelector('.ib-account-label');label.textContent=data.display_name||session.user.email||'Utilisateur';
   const menu=chip.querySelector('#ib-auth-menu');if(data.role==='super_admin'){if(menu&&!menu.querySelector('#ib-admin-link')){const link=document.createElement('a');link.id='ib-admin-link';link.href='admin.html';link.innerHTML='<i class="fa-solid fa-gauge-high"></i> Tableau de bord administrateur';const logout=menu.querySelector('#ib-auth-logout');menu.insertBefore(link,logout||null);}}else if(menu){menu.querySelectorAll('#ib-admin-link,a').forEach(link=>{if(/administrateur|admin\.html|se connecter comme/i.test(link.textContent+' '+link.getAttribute('href')))link.remove()})}
   const avatarBox=chip.querySelector('.ib-avatar'),avatarImg=chip.querySelector('.ib-avatar-image'),avatarIcon=avatarBox.querySelector('i');
   let localAvatar='';
   try{const localProfile=JSON.parse(localStorage.getItem('inspecteurbot_local_profile_v1_'+session.user.id)||'null');if(localProfile&&typeof localProfile.avatar==='string')localAvatar=localProfile.avatar}catch(_){}
   const initialAvatar=localAvatar||data.avatar_url||'';
   if(initialAvatar){avatarImg.src=initialAvatar;avatarImg.hidden=false;avatarIcon.hidden=true}
   else{avatarImg.hidden=true;avatarImg.removeAttribute('src');avatarIcon.hidden=false}
   window.inspecteurBotSetAvatar=function(url){
    if(url){avatarImg.src=url;avatarImg.hidden=false;avatarIcon.hidden=true}
    else{avatarImg.hidden=true;avatarImg.removeAttribute('src');avatarIcon.hidden=false}
   };
  }
 }catch(e){console.error('Authentification InspecteurBot : erreur de validation ou d’interface',e);if(e.authFatal){stopRealtimePresence();await client.auth.signOut({scope:'local'}).catch(()=>{});user=null;profile=null;gate(e.message||'Accès refusé.')}else{gate(e.message||'Une erreur temporaire empêche le chargement. Votre session est conservée : réessayez.','retry');return}}
 finally{busy=false}
}
async function signOut(){clearTimeout(expiry);sessionDeadline=0;stopPresenceTracking();stopRealtimePresence();stopIncomingMessageNotifications();clearInterval(validation);if(client)await client.auth.signOut({scope:'local'}).catch(()=>{});try{sessionStorage.removeItem('inspecteurbot-auth-session-v3')}catch(_){}user=null;profile=null;gate('Vous êtes déconnecté.')}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&sessionDeadline&&Date.now()>=sessionDeadline)void expireSession();else{if(user&&navigator.onLine!==false)void updatePresence();if(!document.hidden&&user&&window.__ibPresenceRealtimeHealthy!==true)startRealtimePresence()}});
window.addEventListener('focus',()=>{if(sessionDeadline&&Date.now()>=sessionDeadline)void expireSession()});
function installPasswordEye(id){
 const input=byId(id);if(!input||input.parentElement?.classList.contains('ib-password-wrap'))return;
 const wrap=document.createElement('div');wrap.className='ib-password-wrap';
 input.parentNode.insertBefore(wrap,input);wrap.appendChild(input);
 const button=document.createElement('button');button.type='button';button.className='ib-password-toggle';button.textContent='👁';button.setAttribute('aria-label','Afficher le mot de passe');button.title='Afficher le mot de passe';
 button.addEventListener('click',()=>{const show=input.type==='password';input.type=show?'text':'password';button.setAttribute('aria-label',show?'Masquer le mot de passe':'Afficher le mot de passe');button.title=show?'Masquer le mot de passe':'Afficher le mot de passe';button.textContent=show?'🙈':'👁';input.focus()});
 wrap.appendChild(button);
}
function setup(){
 const form=byId('auth-form'),email=byId('auth-email'),pw=byId('auth-password'),confirm=byId('auth-confirm'),wrap=byId('auth-confirm-wrap'),submit=byId('auth-submit'),forgot=byId('auth-forgot');
 submit.disabled=false;
 const loginOpen=byId('auth-login-open'),choiceBox=byId('auth-card')?.querySelector('.ib-auth-choices');
 if(loginOpen&&!loginOpen.dataset.bound){loginOpen.dataset.bound='1';loginOpen.addEventListener('click',()=>{const card=byId('auth-card');if(card)card.classList.add('ib-login-mode');loginOpen.dataset.open='true';if(form)form.hidden=false;if(choiceBox)choiceBox.hidden=true;if(forgot)forgot.hidden=false;byId('auth-passkey-login')?.removeAttribute('hidden');byId('auth-login-back')?.removeAttribute('hidden');byId('auth-register-open')?.setAttribute('hidden','');email?.focus()});}
 const loginBack=byId('auth-login-back');
 if(loginBack&&!loginBack.dataset.bound){loginBack.dataset.bound='1';loginBack.addEventListener('click',()=>{loginOpen.dataset.open='false';const card=byId('auth-card');if(card)card.classList.remove('ib-login-mode');if(form)form.hidden=true;if(choiceBox)choiceBox.hidden=false;if(forgot)forgot.hidden=false;byId('auth-passkey-login').hidden=true;loginBack.hidden=true;byId('auth-register-open').hidden=false;msg('')});}
 const retry=byId('auth-retry');
 ['auth-password','auth-confirm','auth-register-password','auth-register-password2'].forEach(installPasswordEye);
 retry.addEventListener('click',async()=>{retry.disabled=true;gate('Nouvelle vérification de votre session…','loading');try{const {data,error}=await client.auth.getSession();if(error)throw error;if(data.session)await validate(data.session);else gate()}catch(e){gate(e.message||'Vérification impossible. Réessayez.','retry')}finally{retry.disabled=false}});
 form.addEventListener('submit',async e=>{
  e.preventDefault();submit.disabled=true;msg('');
  try{
   if(recovery){if(pw.value.length<8)throw Error('Le mot de passe doit contenir au moins 8 caractères.');if(pw.value!==confirm.value)throw Error('Les deux mots de passe ne correspondent pas.');const {error}=await client.auth.updateUser({password:pw.value});if(error)throw error;recovery=false;wrap.hidden=true;email.parentElement.hidden=false;email.required=true;pw.value='';confirm.value='';await client.auth.signOut();submit.textContent='Se connecter';msg('Mot de passe mis à jour. Connectez-vous avec votre compte existant.',true);return}
   const enrollPasskey=byId('auth-passkey-enroll')?.checked===true;
   // Priorité à l'ouverture de session : aucune vérification biométrique supplémentaire
   // ne doit retarder l'accès à l'application.
   passkeyEnrollmentInProgress=false;
   submit.textContent='Vérification…';
   const {data,error}=await client.auth.signInWithPassword({email:email.value.trim().toLowerCase(),password:pw.value});
   if(error){
    const code=String(error.code||'').toLowerCase(),detail=String(error.message||'').toLowerCase();
    if(code==='invalid_credentials'||detail.includes('invalid login credentials')||detail.includes('invalid credentials')){
     throw Error('Mot de passe incorrect ou adresse e-mail invalide. Vérifiez vos identifiants puis réessayez.');
    }
    if(detail.includes('email not confirmed'))throw Error('Votre adresse e-mail n’est pas encore confirmée. Consultez votre boîte de réception.');
    if(detail.includes('too many requests'))throw Error('Trop de tentatives. Patientez quelques instants avant de réessayer.');
    throw Error('Connexion momentanément impossible. Vérifiez votre connexion Internet puis réessayez.');
   }
   rememberLastEmail(email.value);
   await validate(data.session);
   // L'inscription biométrique est facultative et ne bloque plus la connexion.
   if(enrollPasskey){
    void (async()=>{
     try{
      const {data:existingPasskeys,error:listError}=await client.auth.passkey.list();
      if(!listError&&Array.isArray(existingPasskeys)&&existingPasskeys.length){
       msg('Une connexion biométrique est déjà associée à votre compte.',true);return;
      }
      const {data:passkeyData,error:passkeyError}=await client.auth.registerPasskey();
      if(passkeyError||!passkeyData?.id)throw passkeyError||new Error('Enregistrement non confirmé.');
      msg('La connexion biométrique est activée sur cet appareil.',true);
     }catch(passkeyError){console.warn('Activation Passkey facultative',passkeyError)}
    })();
   }
  }catch(e){msg(e.message||'Une erreur est survenue.')}finally{submit.disabled=false;if(!recovery)submit.textContent='Se connecter'}
 });
 const passkeyLogin=byId('auth-passkey-login');
 const passkeySupported=!!(window.isSecureContext&&window.PublicKeyCredential&&navigator.credentials&&navigator.credentials.get);
 const passkeyEnrollChoice=byId('auth-passkey-enroll'),signupPasskeyChoice=byId('auth-register-passkey');
 if(passkeyEnrollChoice?.closest('label'))passkeyEnrollChoice.closest('label').hidden=!passkeySupported;
 if(signupPasskeyChoice?.closest('label'))signupPasskeyChoice.closest('label').hidden=!passkeySupported;
 if(passkeyLogin){
  // La biométrie reste enregistrable dans le profil, mais chaque nouvelle connexion exige le mot de passe.\n  passkeyLogin.hidden=true;
  passkeyLogin.addEventListener('click',async()=>{
   if(passkeyLogin.disabled)return;
   passkeyLogin.disabled=true;passkeyLogin.textContent='Vérification biométrique…';msg('Suivez les instructions de sécurité affichées par votre appareil.',true);
   try{
    const {data,error}=await client.auth.signInWithPasskey();
    if(error)throw error;
    if(!data?.session)throw new Error('Aucune session sécurisée n’a été créée.');
    await validate(data.session);
   }catch(error){
    console.warn('Connexion Passkey InspecteurBot',error);
    msg('Connexion biométrique impossible. Utilisez votre adresse e-mail et votre mot de passe. '+(error?.message||''));
   }finally{passkeyLogin.disabled=false;passkeyLogin.textContent='🫆 Se connecter avec mon empreinte digitale'}
  });
 }
 const recoveryPanel=byId('auth-recovery-panel'),recoveryEmail=byId('auth-recovery-email'),recoverySend=byId('auth-recovery-send'),recoveryBack=byId('auth-recovery-back'),recoveryMessage=byId('auth-recovery-message');
 let recoveryCloseTimer=null;
 function closeRecoveryPanel(){
  if(recoveryCloseTimer){clearTimeout(recoveryCloseTimer);recoveryCloseTimer=null}
  recoveryPanel.hidden=true;form.hidden=false;forgot.hidden=false;recoveryMessage.textContent='';
  recoverySend.disabled=false;recoverySend.textContent='Envoyer le lien de récupération';
 }
 forgot.addEventListener('click',()=>{
  if(recoveryCloseTimer){clearTimeout(recoveryCloseTimer);recoveryCloseTimer=null}
  recoveryEmail.value=email.value.trim();recoveryMessage.textContent='';
  recoverySend.disabled=false;recoverySend.textContent='Envoyer le lien de récupération';
  form.hidden=true;forgot.hidden=true;recoveryPanel.hidden=false;recoveryEmail.focus();
 });
 recoveryBack.addEventListener('click',closeRecoveryPanel);
 recoverySend.addEventListener('click',async()=>{
  const v=recoveryEmail.value.trim().toLowerCase();recoveryMessage.style.color='#b42318';
  if(!v||!recoveryEmail.checkValidity()){recoveryMessage.textContent='Veuillez saisir une adresse e-mail valide.';recoveryEmail.focus();return}
  recoverySend.disabled=true;recoverySend.textContent='Envoi en cours…';
  try{
   const redirectTo=new URL('./',appRootUrl()).href;
   const {error}=await client.auth.resetPasswordForEmail(v,{redirectTo});
   if(error)throw error;
   recoveryMessage.style.color='#167044';
   recoveryMessage.textContent='Votre demande a bien été prise en compte. Si cette adresse est associée à un compte InspecteurBot, un e-mail contenant un lien sécurisé de réinitialisation vient de vous être envoyé. Consultez votre boîte de réception ainsi que vos courriers indésirables, puis cliquez sur « Réinitialiser mon mot de passe ».';
   recoverySend.textContent='E-mail envoyé';
   recoveryCloseTimer=setTimeout(closeRecoveryPanel,7000);
  }catch(e){
   recoveryMessage.style.color='#b42318';
   recoveryMessage.textContent='Nous ne pouvons pas envoyer le lien pour le moment. Vérifiez votre connexion et réessayez.';
   recoverySend.disabled=false;recoverySend.textContent='Envoyer le lien de récupération';
  }
 });

 const regOpen=byId('auth-register-open'),regPanel=byId('auth-register-panel'),regForm=byId('auth-register-form'),regMessage=byId('auth-register-message'),regSubmit=byId('auth-register-submit');
 const regPhoto=byId('auth-register-photo'),regPhotoPreview=byId('auth-register-photo-preview');
 const cropBox=byId('auth-register-crop'),cropStage=byId('auth-register-crop-stage'),cropImg=byId('auth-register-crop-image'),cropZoom=byId('auth-register-crop-zoom');
 let cropFile=null,cropUrl=null,cropW=0,cropH=0,cropX=0,cropY=0,cropScale=1,cropDrag=null,croppedBlob=null;
 function cropRender(){const w=cropStage.clientWidth,h=cropStage.clientHeight,rw=cropW*cropScale,rh=cropH*cropScale;cropImg.style.width=rw+'px';cropImg.style.height=rh+'px';cropImg.style.left=((w-rw)/2+cropX)+'px';cropImg.style.top=((h-rh)/2+cropY)+'px'}
 function cropClamp(){const w=cropStage.clientWidth,h=cropStage.clientHeight,rw=cropW*cropScale,rh=cropH*cropScale;cropX=Math.max(-(rw-w)/2,Math.min((rw-w)/2,cropX));cropY=Math.max(-(rh-h)/2,Math.min((rh-h)/2,cropY))}
 async function beginRegistrationCrop(file){
  if(cropUrl)URL.revokeObjectURL(cropUrl);cropUrl=URL.createObjectURL(file);cropFile=file;croppedBlob=null;
  cropImg.src=cropUrl;await cropImg.decode();
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const w=cropStage.clientWidth,h=cropStage.clientHeight,scale=Math.max(w/cropImg.naturalWidth,h/cropImg.naturalHeight);
  cropW=cropImg.naturalWidth*scale;cropH=cropImg.naturalHeight*scale;cropX=0;cropY=0;cropScale=1;cropZoom.value='1';cropRender();cropBox.hidden=false;
 }
 regPhoto.addEventListener('change',async()=>{
  const file=regPhoto.files&&regPhoto.files[0];
  if(!file){regPhotoPreview.hidden=true;cropBox.hidden=true;croppedBlob=null;return}
  if(!file.type.startsWith('image/')||file.size>20*1024*1024){regPhoto.value='';regPhotoPreview.hidden=true;regMessage.style.color='#b42318';regMessage.textContent='Choisissez un fichier image lisible de 20 Mo maximum.';return}
  try{await beginRegistrationCrop(file);regMessage.style.color='#334155';regMessage.textContent='Déplacez la photo et réglez le zoom, puis confirmez le cadrage.'}
  catch(err){regPhoto.value='';regMessage.style.color='#b42318';regMessage.textContent='Impossible d’ouvrir cette photo. Choisissez une autre image.'}
 });
 byId('auth-register-photo-adjust').addEventListener('click',()=>{if(cropFile)beginRegistrationCrop(cropFile).catch(()=>{})});
 cropZoom.addEventListener('input',()=>{cropScale=Number(cropZoom.value);cropClamp();cropRender()});
 cropStage.addEventListener('pointerdown',e=>{cropDrag={x:e.clientX,y:e.clientY};cropStage.setPointerCapture(e.pointerId)});
 cropStage.addEventListener('pointermove',e=>{if(!cropDrag)return;cropX+=e.clientX-cropDrag.x;cropY+=e.clientY-cropDrag.y;cropDrag={x:e.clientX,y:e.clientY};cropClamp();cropRender()});
 const endCropDrag=()=>{cropDrag=null};cropStage.addEventListener('pointerup',endCropDrag);cropStage.addEventListener('pointercancel',endCropDrag);
 byId('auth-register-crop-cancel').addEventListener('click',()=>{cropBox.hidden=true});
 byId('auth-register-crop-confirm').addEventListener('click',()=>{
  const w=cropStage.clientWidth,h=cropStage.clientHeight,rw=cropW*cropScale,rh=cropH*cropScale,left=(w-rw)/2+cropX,top=(h-rh)/2+cropY,ratio=rw/cropImg.naturalWidth;
  const sx=Math.max(0,Math.min(cropImg.naturalWidth,(-left)/ratio)),sy=Math.max(0,Math.min(cropImg.naturalHeight,(-top)/ratio)),side=Math.min(cropImg.naturalWidth-sx,cropImg.naturalHeight-sy,w/ratio);
  const canvas=document.createElement('canvas');canvas.width=640;canvas.height=640;const ctx=canvas.getContext('2d',{alpha:false});
  if(!ctx){regMessage.textContent='Impossible de traiter la photo sur cet appareil.';return}
  ctx.fillStyle='#fff';ctx.fillRect(0,0,640,640);ctx.drawImage(cropImg,sx,sy,side,side,0,0,640,640);
  canvas.toBlob(blob=>{if(!blob){regMessage.textContent='Le recadrage a échoué. Réessayez.';return}croppedBlob=blob;const preview=URL.createObjectURL(blob),img=regPhotoPreview.querySelector('img');if(img.dataset.previewUrl)URL.revokeObjectURL(img.dataset.previewUrl);img.dataset.previewUrl=preview;img.src=preview;regPhotoPreview.hidden=false;cropBox.hidden=true;regMessage.style.color='#167044';regMessage.textContent='Photo ajustée et prête pour l’inscription.'},'image/jpeg',.86);
 });
 async function prepareRegistrationPhoto(file){
  if(!file)return null;
  if(!file.type.startsWith('image/')||file.size>20*1024*1024)throw new Error('Choisissez un fichier image lisible de 20 Mo maximum.');
  if(!croppedBlob)throw new Error('Veuillez ajuster puis confirmer le cadrage de votre photo, ou poursuivre sans photo.');
  let bitmap;
  try{bitmap=await createImageBitmap(croppedBlob)}catch(_){throw new Error('Cette photo ne peut pas être lue. Essayez une autre image JPG, PNG ou WEBP.')}
  try{
   let scale=Math.min(1,1400/Math.max(bitmap.width,bitmap.height));
   for(let resize=0;resize<4;resize++){
    const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const context=canvas.getContext('2d');if(!context)throw new Error('Impossible de préparer la photo sur cet appareil.');
    context.fillStyle='#ffffff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(bitmap,0,0,canvas.width,canvas.height);
    for(const quality of [0.86,0.78,0.70,0.62,0.54,0.46]){
     const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
     if(blob&&blob.size<=350*1024){
      const dataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Lecture de la photo impossible.'));reader.readAsDataURL(blob)});
      return dataUrl;
     }
    }
    scale*=0.78;
   }
   throw new Error('La photo est trop volumineuse après optimisation. Choisissez une photo plus simple.');
  }finally{bitmap.close?.()}
 }
 regOpen.addEventListener('click',()=>{regPanel.hidden=false;regMessage.textContent='';});
 byId('auth-register-close').addEventListener('click',()=>{regPanel.hidden=true;});
 regForm.addEventListener('submit',async e=>{
  e.preventDefault();const value=id=>byId('auth-register-'+id).value.trim();
  const password=byId('auth-register-password').value,password2=byId('auth-register-password2').value;
  if(password.length<8){regMessage.textContent='Le mot de passe doit contenir au moins 8 caractères.';return}
  if(password!==password2){regMessage.textContent='Les deux mots de passe ne correspondent pas.';return}
  regSubmit.disabled=true;regSubmit.textContent='Création du compte…';regMessage.style.color='#334155';regMessage.textContent='Vérification de votre identité dans le registre officiel…';
  const avatar_data_url=null;
  const payload={nom_complet:value('name'),categorie:({'inspecteur':'inspecteur_travail','controleur':'controleur_travail','agent_administratif':'agent_administratif'}[value('category')]||value('category')),matricule:value('matricule'),telephone:value('phone'),adresse_physique:value('address'),avatar_data_url,email:value('email').toLowerCase(),password,website:value('website')};
  try{
   const {data,error}=await client.functions.invoke('igt-registration',{body:payload});
   if(error){let detail='';try{const response=error.context;if(response&&typeof response.clone==='function'){const body=await response.clone().json();detail=body?.message||body?.error||body?.details||''}}catch(_){}if(!detail&&data)detail=data.message||data.error||'';if(!detail)detail=String(error.message||'Le service de création de compte est momentanément indisponible.');throw new Error(detail)}
   if(!data?.success)throw new Error(data?.message||'Vos informations n’ont pas été validées dans le registre officiel.');
   if(data.verification_status==='matricule_deja_utilise'){
    const identity=data.identity_conflict||{};
    const details=[
     identity.nom_complet&&'Identité officielle : '+identity.nom_complet,
     identity.matricule&&'Matricule : '+identity.matricule,
     identity.grade&&'Grade : '+identity.grade,
     identity.fonction&&'Fonction : '+identity.fonction,
     identity.categorie&&'Catégorie : '+identity.categorie,
     identity.direction&&'Direction : '+identity.direction,
     identity.lieu_affectation&&'Lieu d’affectation : '+identity.lieu_affectation,
     identity.province&&'Province : '+identity.province
    ].filter(Boolean).join(' · ');
    regPanel.hidden=true;
    email.value=payload.email;
    msg('COMPTE CRÉÉ — CERTIFICATION BLOQUÉE. Le nom et le numéro matricule sont déjà utilisés par une autre identité officielle. '+details+' Aucun téléphone ni aucune adresse ne sont communiqués. Veuillez contacter l’administrateur pour vérification avant toute certification.',true);
    return;
   }
   const wantsPasskey=byId('auth-register-passkey')?.checked===true;
   passkeyEnrollmentInProgress=true;
   const {data:login,error:loginError}=await client.auth.signInWithPassword({email:payload.email,password});
   if(loginError){passkeyEnrollmentInProgress=false;throw new Error('Compte créé, mais la connexion automatique a échoué. Connectez-vous avec vos identifiants habituels.');}
   rememberLastEmail(payload.email);
   let passkeyRegistered=false,passkeyNotice='';
   if(wantsPasskey){
    if(!(window.isSecureContext&&window.PublicKeyCredential&&navigator.credentials&&navigator.credentials.create)){
     passkeyNotice=' La biométrie n’est pas prise en charge par ce navigateur ou cet appareil. Vous pouvez continuer avec votre mot de passe.';
    }else{
     regMessage.style.color='#334155';regMessage.textContent='Compte créé. Suivez les instructions de sécurité de votre appareil pour activer la connexion biométrique…';
     try{
      const {data:passkeyData,error:passkeyError}=await client.auth.registerPasskey();
      if(passkeyError||!passkeyData?.id)throw passkeyError||new Error('Enregistrement non confirmé.');
      passkeyRegistered=true;
     }catch(passkeyError){
      console.warn('Enregistrement Passkey facultatif',passkeyError);
      passkeyNotice=' La protection biométrique n’a pas été configurée. Votre compte reste actif et vous pouvez vous connecter avec votre mot de passe. '+(passkeyError?.message||'');
     }
    }
   }
   passkeyEnrollmentInProgress=false;
   regPanel.hidden=true;regForm.reset();await validate(login.session);
   const passkeyStatus=passkeyRegistered?' La connexion par empreinte digitale est activée sur cet appareil.':' La connexion biométrique n’a pas été activée ; vous pouvez toujours utiliser votre adresse e-mail et votre mot de passe.';
   if(data.verification_status==='reconnu'){msg('Votre compte est créé. Votre identité a été reconnue dans le registre officiel ; votre grade et votre fonction seront certifiés après enregistrement de vos paramètres.'+passkeyStatus+passkeyNotice,true)}else{msg('Votre compte est créé. Votre identité est transmise à l’administrateur pour vérification.'+passkeyStatus+passkeyNotice,true)}
  }catch(err){console.error('Inscription InspecteurBot',err);const detail=String(err&&err.message||'');if(/already registered|already exists|user already|email_exists|user_already_exists|matricule_already_registered|matricule déjà utilisé|déjà inscrit|déjà un compte|compte existe|duplicate key|unique constraint/i.test(detail)){showDuplicateAccountToast()}else{regMessage.style.color='#b42318';regMessage.textContent=detail||'Impossible de créer le compte. Vérifiez les informations.'}}
  finally{regSubmit.disabled=false;regSubmit.textContent='Créer mon compte'}
 });

 client.auth.onAuthStateChange((event,session)=>{
  if(event==='PASSWORD_RECOVERY'){recovery=true;const enrollChoice=byId('auth-passkey-enroll');if(enrollChoice?.closest('label'))enrollChoice.closest('label').hidden=true;const recoveryPanel=byId('auth-recovery-panel');if(recoveryPanel)recoveryPanel.hidden=true;form.hidden=false;forgot.hidden=true;gate('Choisissez un nouveau mot de passe.');wrap.hidden=false;email.parentElement.hidden=true;email.required=false;pw.autocomplete='new-password';forgot.hidden=true;submit.textContent='Enregistrer le mot de passe'}
  else if(event==='SIGNED_OUT'){stopMenuUsageTracking();stopPresenceTracking();stopRealtimePresence();user=null;profile=null;window.inspecteurBotAuthUser=null;window.inspecteurBotAuthProfile=null;window.dispatchEvent(new Event('inspecteurbot:signed-out'));stopIncomingMessageNotifications();stopHeaderBadgeTracking();gate()}
  else if(event==='SIGNED_IN'||event==='TOKEN_REFRESHED'||event==='INITIAL_SESSION'){if(!passkeyEnrollmentInProgress)setTimeout(()=>validate(session),0)}
 });
}
async function loadGlobalTheme(){
 const authScript=Array.from(document.scripts).find(s=>s.src.includes('auth-gate.js'));
 const base=document.createElement('a');base.href=authScript?authScript.src:location.href;base.pathname=base.pathname.replace(/[^/]*$/,'');
 if(!document.querySelector('link[data-ib-auth-background]')){const authBg=document.createElement('link');authBg.rel='stylesheet';authBg.href=(()=>{const a=document.createElement('a');a.href=base.href;a.pathname=base.pathname+'auth-background.css';a.search='?v=20261117-webpush-controls-v56';return a.href;})();authBg.dataset.ibAuthBackground='1';document.head.appendChild(authBg);}
 if(!document.querySelector('link[data-ib-global-theme]')){const link=document.createElement('link');link.rel='stylesheet';link.href=(()=>{const a=document.createElement('a');a.href=base.href;a.pathname=base.pathname+'global-theme.css';a.search='?v=20261108-theme-5';return a.href;})();link.dataset.ibGlobalTheme='1';document.head.appendChild(link);}
 if(window.InspecteurBotTheme)return;
 await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=(()=>{const a=document.createElement('a');a.href=base.href;a.pathname=base.pathname+'global-theme.js';a.search='?v=20261108-theme-5';return a.href;})();script.onload=resolve;script.onerror=()=>reject(new Error('Thèmes globaux indisponibles'));document.head.appendChild(script);});
}
async function start(){
 setupNetworkStatus();
 // Afficher immédiatement la porte d'accès : aucun thème externe ne doit bloquer l'application.
 makeGate();
 gate('', 'boot');
 startLiveUpdateChecks();
 // Le thème est facultatif : son téléchargement se fait en arrière-plan.
 void loadGlobalTheme().catch(themeError=>console.warn('Thèmes globaux non chargés',themeError));
 try{
  await loadLib();
  // Session Supabase persistante sur cet appareil : l’utilisateur reste connecté
  // après fermeture/réouverture de l’application, jusqu’à déconnexion volontaire
  // ou révocation/expiration de la session côté serveur.
  // Migration unique de la session encore ouverte dans l’ancienne sessionStorage.
  const IB_AUTH_STORAGE_KEY='inspecteurbot-auth-session-v4';
  let ibAuthStorage;
  try{
   ibAuthStorage=window.localStorage;
   const legacySession=window.sessionStorage.getItem('inspecteurbot-auth-session-v3');
   if(legacySession&&!ibAuthStorage.getItem(IB_AUTH_STORAGE_KEY))ibAuthStorage.setItem(IB_AUTH_STORAGE_KEY,legacySession);
   window.sessionStorage.removeItem('inspecteurbot-auth-session-v3');
  }catch(storageError){
   console.error('Stockage sécurisé de session indisponible.',storageError);
   gate('Le stockage sécurisé de cette session est indisponible. Activez le stockage du navigateur puis réessayez.','retry');
   return;
  }
  client=window.supabase.createClient(SUPABASE_URL,KEY,{auth:{persistSession:true,storage:ibAuthStorage,storageKey:IB_AUTH_STORAGE_KEY,autoRefreshToken:true,detectSessionInUrl:true,experimental:{passkey:true}},realtime:{heartbeatIntervalMs:10000}});
  window.inspecteurBotAuthClient=client;
  setup();
  const {data,error}=await client.auth.getSession();
  if(error)throw error;
  if(data.session)await validate(data.session);else gate();
  // La session reste active dans cet onglet jusqu'à la déconnexion ou sa fermeture.
  document.addEventListener('click',e=>{
   const a=e.target.closest&&e.target.closest('a');
   if(a&&(/logout/i.test(a.getAttribute('onclick')||'')||/déconnexion|logout/i.test(a.textContent||''))){
    e.preventDefault();e.stopImmediatePropagation();signOut();
   }
  },true);
  window.inspecteurBotSignOut=signOut;
 }catch(e){
  console.error('Démarrage InspecteurBot :',e);
  gate(e.message||'Service d’authentification indisponible. Vérifiez votre connexion puis réessayez.','retry');
 }
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
css.textContent += `
/* Centre de notifications : bouton de cloche reconstruit */
#ib-notification-link{position:relative;display:grid;place-items:center;width:44px;height:46px;flex:0 0 44px;border:1px solid #dbe8f2;border-radius:13px;background:#f3f8fc;color:#07518a;text-decoration:none;font-size:25px;transition:background .15s,border-color .15s}
#ib-notification-link:hover{background:#e6f2fb;border-color:#9bc7e3}
#ib-notification-link:focus-visible{outline:3px solid #0b9ac0;outline-offset:3px}
#ib-notification-link .ib-notification-count{top:-5px;right:-5px;min-width:20px;height:20px;border:2px solid #fff;border-radius:20px;background:#dc2638;color:#fff;font:700 10px Arial,sans-serif}
#ib-notification-link .ib-notification-count[hidden]{display:none!important}
@media(max-width:520px){#ib-notification-link{width:38px;height:40px;flex-basis:38px;font-size:22px}}

`;
})()
