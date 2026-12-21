import {planningDialog} from './planning-dialog.mjs';

const installed=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const available='serviceWorker' in navigator&&window.isSecureContext;
let registration,promptEvent,dialog,ready=false,failed=false;
const badge=document.createElement('button');
badge.type='button';badge.textContent='Offline';badge.hidden=true;
badge.style.cssText='background:#fff4dc;border:1px solid #e3bf78;color:#774500;font:600 12px "Segoe UI",sans-serif;border-radius:5px;padding:5px 8px;flex:none';
badge.onclick=open;
document.querySelector('.commandbar')?.prepend(badge);

function paint(){
  badge.hidden=navigator.onLine;
  if(!dialog)return;
  const q=s=>dialog.querySelector(s);
  q('[data-connection]').textContent=navigator.onLine?'Online':'Offline';
  q('[data-ready]').textContent=!available?'Offline mode unavailable in this browser':ready?'Ready offline':failed?'Offline files incomplete. Reconnect and retry.':'Preparing offline files…';
  q('[data-update]').hidden=!registration?.waiting;
  q('[data-install]').hidden=installed()||!promptEvent;
  q('[data-retry]').hidden=!available||!navigator.onLine||(!failed&&!ready);
  q('[data-help]').textContent=installed()?'Running as an installed app.':promptEvent?'Select Install app to add Project Schedule to this device.':'Use the browser menu to install the app. On iPhone or iPad, open in Safari and choose Share → Add to Home Screen.';
}

async function verify(repair=false){
  const active=registration?.active;
  if(!active){paint();return}
  try{
    const channel=new MessageChannel();
    const result=await new Promise((resolve,reject)=>{
      const timer=setTimeout(reject,6000);
      channel.port1.onmessage=e=>{clearTimeout(timer);resolve(e.data)};
      active.postMessage(repair===true?'repair-shell':'check-shell',[channel.port2]);
    });
    ready=result.ready;failed=!ready;
  }catch{failed=true;ready=false}
  paint();
}
function observe(worker){
  if(!worker)return;
  worker.addEventListener('statechange',()=>{
    if(worker.state==='activated')verify();
    if(worker.state==='redundant'&&!registration?.active)failed=true;
    paint();
  });
}
async function prepare(retry=false){
  if(!available)return;
  failed=false;paint();
  try{
    if(!registration){
      registration=await navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'});
      registration.addEventListener('updatefound',()=>observe(registration.installing));
      observe(registration.installing);
      navigator.serviceWorker.addEventListener('controllerchange',verify);
      navigator.serviceWorker.ready.then(verify);
    }
    if(retry){
      if(!registration.active&&!registration.installing){registration=null;return prepare()}
      await registration.update();
    }
    await verify(retry||navigator.onLine);
  }catch{failed=true;paint()}
}
function open(){
  if(dialog?.open)return;
  dialog=planningDialog('offline-dialog','Install & offline',
    '<div role="status" style="display:grid;gap:4px"><strong data-ready></strong><small data-connection></small></div>'+
    '<p data-update hidden>Update downloaded. Close all planner tabs and app windows, then reopen to use it.</p>'+
    '<p data-help></p><p>Open this site online until it says Ready offline. You can then open and edit personal plans on this device. Team Sync, shared reports and AI require a connection.</p>'+
    '<p>Personal plans stay in this browser on this site. Clearing site data can remove them. Keep a .grantt backup from Project library.</p>',
    '<button class="button" data-retry>Check for updates</button><button class="button primary" data-install>Install app</button>');
  dialog.style.width='min(450px,95vw)';
  dialog.querySelector('[data-install]').onclick=async()=>{
    const event=promptEvent;if(!event)return;
    promptEvent=null;await event.prompt();paint();
  };
  dialog.querySelector('[data-retry]').onclick=async e=>{
    const button=e.currentTarget;button.disabled=true;
    await prepare(true);button.disabled=false;
  };
  dialog.onclose=()=>{dialog.remove();dialog=null};
  paint();dialog.showModal();verify();
}
window.addEventListener('schedule-offline',open);
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();promptEvent=event;paint()});
window.addEventListener('appinstalled',()=>{promptEvent=null;paint()});
window.addEventListener('offline',paint);
window.addEventListener('online',()=>{paint();prepare(true)});
paint();
prepare();
