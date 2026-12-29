// Serves pdf/NAME.pdf by unlocking the matching file in this browser. Nothing unlocked ever leaves the device or is stored.
const enc=new TextEncoder(),dec=new TextDecoder();
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
const saved=()=>new Promise(ok=>{const q=indexedDB.open('family-history',1);q.onupgradeneeded=()=>q.result.createObjectStore('k');q.onerror=()=>ok(null);
  q.onsuccess=()=>{const g=q.result.transaction('k').objectStore('k').get('key');g.onsuccess=()=>{q.result.close();ok(g.result||null)};g.onerror=()=>ok(null)}});
// Not kept on this device: ask an open, unlocked page for it.
const asked=async()=>{const all=await self.clients.matchAll({type:'window'});
  return new Promise(ok=>{setTimeout(()=>ok(null),1500);for(const c of all){const ch=new MessageChannel();ch.port1.onmessage=e=>e.data&&ok(e.data);c.postMessage('key',[ch.port2])}})};
const open=async(name,key)=>{const r=await fetch(new URL(name,self.registration.scope),{cache:name==='list.bin'?'no-cache':'default'});if(!r.ok)throw new Error('missing');const b=new Uint8Array(await r.arrayBuffer());
  return crypto.subtle.decrypt({name:'AES-GCM',iv:b.subarray(0,12),additionalData:enc.encode(name)},key,b.subarray(12))};
self.addEventListener('fetch',e=>{const base=self.registration.scope+'pdf/',u=e.request.url.split(/[?#]/)[0];
  if(e.request.method!=='GET'||!u.startsWith(base)||!u.endsWith('.pdf'))return;
  const id=decodeURIComponent(u.slice(base.length,-4));
  e.respondWith((async()=>{try{const key=await saved()||await asked();if(!key)throw new Error('locked');
      const f=JSON.parse(dec.decode(await open('list.bin',key))).files[id];if(!f)throw new Error('unknown');const pdf=await open(f.bin,key);
      return new Response(pdf,{headers:{'Content-Type':'application/pdf','Content-Length':pdf.byteLength,'Content-Disposition':'inline; filename="'+f.name.replace(/[^\w.-]/g,'_')+'"','Cache-Control':'no-store'}})}
    catch{return Response.redirect(self.registration.scope+'#/pdf/'+encodeURIComponent(id),302)}})())});
