// App: rede primeiro, para atualizar sozinho. CDN (detector, fonte): cache primeiro, para abrir rápido e sem internet.
const C='filtros-1';
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
const guarda=(req,r)=>{if(r.ok){const x=r.clone();caches.open(C).then(c=>c.put(req,x)).catch(()=>{})}return r};
self.addEventListener('fetch',e=>{
 const q=e.request;if(q.method!=='GET'||!q.url.startsWith('http'))return;
 const rede=o=>fetch(q,o).then(r=>guarda(q,r));
 e.respondWith(new URL(q.url).origin===location.origin?rede({cache:'reload'}).catch(()=>caches.match(q)):caches.match(q).then(r=>r||rede()));
});
