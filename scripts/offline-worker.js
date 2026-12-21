// BUILD_ASSETS is replaced with the release manifest by build-vercel.mjs.
const release=BUILD_ASSETS;
const prefix='grantt-shell-v1-';
const cacheName=prefix+release.version;
const local=new Set(release.paths);

self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(cacheName);
    // Install the release atomically. Never cache user requests or API responses.
    const requests=release.paths.map(path=>new Request(new URL(path,self.location.origin),{
      cache:'reload',credentials:'omit',redirect:'error'
    }));
    await cache.addAll(requests);
  })());
});

self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const names=await caches.keys();
    await Promise.all(names.filter(name=>name.startsWith(prefix)&&name!==cacheName).map(name=>caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('message',event=>{
  if(!['check-shell','repair-shell'].includes(event.data)||!event.ports[0])return;
  event.waitUntil((async()=>{
    const cache=await caches.open(cacheName);
    const keys=new Set((await cache.keys()).map(r=>new URL(r.url).pathname));
    const missing=release.paths.filter(path=>!keys.has(path));
    if(missing.length&&event.data==='repair-shell'){
      try{
        // Only repair against the same release. A newer worker installs its own files.
        const script=await fetch('/sw.js',{cache:'no-store',credentials:'omit'});
        if(script.ok&&(await script.text()).includes('"version":"'+release.version+'"')){
          await cache.addAll(missing.map(path=>new Request(new URL(path,self.location.origin),{
            cache:'reload',credentials:'omit',redirect:'error'
          })));
          missing.length=0;
        }
      }catch{}
    }
    event.ports[0].postMessage({ready:!missing.length,version:release.version});
  })());
});

self.addEventListener('fetch',event=>{
  const req=event.request,url=new URL(req.url);
  if(req.method!=='GET'||url.origin!==self.location.origin||req.headers.has('range'))return;
  const home=req.mode==='navigate'&&(url.pathname==='/'||url.pathname==='/index.html');
  const path=home?'/':url.pathname;
  if(!local.has(path)||(!home&&(url.search||path==='/')))return;
  event.respondWith((async()=>{
    const hit=await caches.match(path,{cacheName});
    if(hit)return hit;
    return fetch(req);
  })());
});
