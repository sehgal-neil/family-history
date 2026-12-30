const $=s=>document.querySelector(s), enc=new TextEncoder(), dec=new TextDecoder();
const norm=p=>p.normalize('NFKC').trim().toLowerCase().split(/[\s-]+/).join(' ');
const bytes=async f=>{const r=await fetch(f,{cache:f==='lock.json'||f==='list.bin'?'no-cache':'default'});if(!r.ok)throw new Error('missing '+f);return new Uint8Array(await r.arrayBuffer())};
let key=null,data=null,files={},url=null,run=0,spot=0;

async function derive(pw,lock){
  const salt=Uint8Array.from(atob(lock.salt),c=>c.charCodeAt(0));
  const base=await crypto.subtle.importKey('raw',enc.encode(norm(pw)),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:lock.rounds},base,{name:'AES-GCM',length:256},false,['decrypt']);
}
async function open(name,k=key){
  const b=await bytes(name);
  return crypto.subtle.decrypt({name:'AES-GCM',iv:b.subarray(0,12),additionalData:enc.encode(name)},k,b.subarray(12));
}
// The unlocked key is kept as a non exportable browser key, never the password itself.
function store(mode,val){return new Promise(ok=>{let q;try{q=indexedDB.open('family-history',1)}catch{return ok(null)}
  q.onupgradeneeded=()=>q.result.createObjectStore('k');q.onerror=()=>ok(null);
  q.onsuccess=()=>{const t=q.result.transaction('k',mode==='get'?'readonly':'readwrite'),s=t.objectStore('k');
    const r=mode==='get'?s.get('key'):mode==='put'?s.put(val,'key'):s.delete('key');
    t.oncomplete=()=>{q.result.close();ok(r.result??null)};t.onerror=t.onabort=()=>ok(null)}})}

const el=(tag,props={},...kids)=>{const e=document.createElement(tag);for(const[k,v]of Object.entries(props))k==='class'?e.className=v:k in e?e[k]=v:e.setAttribute(k,v);e.append(...kids.filter(x=>x!=null));return e};
const M=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const when=d=>{const p=d.split('-');return p.length===3?`${+p[2]} ${M[p[1]-1]} ${p[0]}`:d||'Undated'};

function draw(){
  const p=id=>data.people.find(x=>x.id===id), link=(id,small)=>el('span',{},el('a',{href:'#/p/'+id},p(id).name),small?el('small',{},small):null);
  const branch=b=>el('ul',{},el('li',{},...b.top.flatMap((id,n)=>n?[' and ',link(id)]:[link(id)]),el('ul',{},...b.kids.map(([id,small])=>el('li',{},link(id,small))))));
  const tree=el('nav',{class:'tree','aria-label':'Family tree'},el('h2',{},'The family'),el('div',{class:'lines'},...data.tree.map(branch)),
    data.timeline?el('p',{class:'jump'},el('a',{href:'#/p/timeline'},'See the family timeline')):null);
  const find=el('input',{id:'find',type:'search',placeholder:'Search the list, for example: math','aria-label':'Search the list'}), count=el('p',{id:'count',role:'status'});
  const secs=data.people.map(x=>el('section',{class:'person',id:'p-'+x.id},el('h2',{tabIndex:-1},x.name),
    el('p',{class:'who'},[x.also,x.life].filter(Boolean).join('. ')),...x.bio.map(b=>el('p',{class:'bio'},b)),
    ...x.groups.map(g=>el('div',{class:'group'},el('h3',{},g.h),el('ul',{class:'items'},...g.items.map(i=>{
      const href=i.f?'#/pdf/'+i.f:i.u, a=el('a',{class:'t',href},i.t); if(i.f)a.dataset.pdf=i.f;else{a.target='_blank';a.rel='noopener noreferrer'}
      return el('li',{class:i.star?'star':''},el('time',{},when(i.d)),el('div',{},a,i.x?el('p',{},i.x):null,el('p',{class:'src'},i.s)))}))))));
  // The timeline is built like a person's section, so the search covers it too.
  if(data.timeline)secs.push(el('section',{class:'person',id:'p-timeline'},el('h2',{tabIndex:-1},'Timeline'),el('p',{class:'who'},data.timeline.note),
    ...data.timeline.eras.map(e=>el('div',{class:'group'},el('h3',{},e.h),el('ul',{class:'items'},...e.items.map(i=>{
      const t=i.p?el('a',{class:'t',href:'#/pdf/'+i.p},i.t):el('span',{class:'t'},i.t);if(i.p)t.dataset.pdf=i.p;
      return el('li',{},el('time',{},i.d),el('div',{},t,i.x?el('p',{class:'src'},i.x):null))}))))));
  find.oninput=()=>{const w=find.value.toLowerCase().split(/\s+/).filter(Boolean);let n=0;
    for(const s of secs){const who=s.querySelector('h2').textContent.toLowerCase();let any=false;
      for(const g of s.querySelectorAll('.group')){let on=false;for(const li of g.querySelectorAll('li')){const t=who+' '+li.textContent.toLowerCase(),y=w.every(q=>t.includes(q));li.hidden=!y;if(y){on=true;n++}}g.hidden=!on;any||=on}
      s.hidden=w.length>0&&!any}
    count.textContent=w.length?(n===1?'1 item':n+' items'):''};
  const lock=el('button',{type:'button'},'Lock this device');lock.onclick=async()=>{await store('del');location.replace(location.pathname)};
  $('#book').replaceChildren(el('header',{},el('h1',{},data.title),el('p',{class:'intro'},data.intro)),tree,
    el('div',{class:'bar'},find,count),...secs,
    el('footer',{},el('p',{},'Please keep this site and its password within the family.'),lock));
  document.title=data.title;
}
function clear(){run++;if(url)URL.revokeObjectURL(url);url=null;$('#pages').replaceChildren();document.querySelector('.zoom')?.remove()}
async function route(){
  if(!data)return; const h=location.hash;
  if(h.startsWith('#/pdf/')){const id=decodeURIComponent(h.slice(6)),f=files[id];if(f)return read(id,f)}
  const was=!$('#reader').hidden;clear();$('#reader').hidden=true;$('#book').hidden=false;
  if(h.startsWith('#/p/')){const s=document.getElementById('p-'+h.slice(4));if(s){s.scrollIntoView();s.querySelector('h2').focus({preventScroll:true})}}
  else if(was)scrollTo(0,spot);
}
async function read(id,f){
  if(!$('#book').hidden)spot=scrollY; clear();const me=run;
  $('#book').hidden=true;$('#reader').hidden=false;$('#rtitle').textContent=f.title;
  $('#pages').replaceChildren(el('p',{class:'note',role:'status'},'Opening the page…'));
  try{
    const buf=await open(f.bin);if(me!==run)return;
    url=URL.createObjectURL(new Blob([buf],{type:'application/pdf'}));
    const s=$('#save');s.href=url;s.download=f.name;
    await paint(buf,me);
  }catch(e){console.error(e);if(me===run)$('#pages').replaceChildren(el('p',{class:'note'},'This page did not open. Check your connection, then go back and try again.'))}
}
$('#back').onclick=e=>{if(history.state?.in){e.preventDefault();history.back()}};
// Draws the pages here, so it works the same in every browser. Pages are drawn as they come into view.
async function paint(buf,me){
  const lib=await import('./pdf.min.mjs');lib.GlobalWorkerOptions.workerSrc=new URL('pdf.worker.min.mjs',document.baseURI).href;
  const doc=await lib.getDocument({data:new Uint8Array(buf),isEvalSupported:false,maxImageSize:-1}).promise;if(me!==run)return doc.destroy();
  const box=$('#pages');let zoom=1;const sheets=[];box.replaceChildren();
  const first=(await doc.getPage(1)).getViewport({scale:1});
  const render=async s=>{const z=zoom;if(s.done===z)return;s.done=z;s.job?.cancel();
    const page=await doc.getPage(s.n),v1=page.getViewport({scale:1}),w=box.clientWidth*z;s.e.style.height=w*v1.height/v1.width+'px';
    let sc=w/v1.width*Math.min(devicePixelRatio||1,3);sc=Math.min(sc,Math.sqrt(15e6/(v1.width*v1.height)));
    const v=page.getViewport({scale:sc}),c=el('canvas',{width:Math.floor(v.width),height:Math.floor(v.height)});
    s.job=page.render({canvasContext:c.getContext('2d'),viewport:v});
    try{await s.job.promise;if(s.done===z&&me===run)s.e.replaceChildren(c)}catch(e){if(e.name!=='RenderingCancelledException')throw e}};
  const eye=new IntersectionObserver(es=>es.forEach(x=>{const s=sheets[+x.target.dataset.n-1];s.on=x.isIntersecting;if(s.on)render(s);else{s.job?.cancel();s.done=0;s.e.replaceChildren()}}),{root:box,rootMargin:'400px'});
  const size=()=>sheets.forEach(s=>{const w=box.clientWidth*zoom;s.e.style.width=w+'px';s.e.style.height=w*first.height/first.width+'px'});
  for(let n=1;n<=doc.numPages;n++){const e=el('div',{class:'sheet'});e.dataset.n=n;sheets.push({n,e});box.append(e)}
  size();sheets.forEach(s=>eye.observe(s.e));
  const step=k=>{const old=zoom;zoom=Math.min(6,Math.max(1,zoom*k));const r=zoom/old,x=(box.scrollLeft+box.clientWidth/2)*r-box.clientWidth/2,y=(box.scrollTop+box.clientHeight/2)*r-box.clientHeight/2;size();box.scrollTo(x,y);sheets.filter(s=>s.on).forEach(render)};
  const b=(t,l,k)=>{const x=el('button',{type:'button','aria-label':l},t);x.onclick=()=>step(k);return x};
  $('#reader').append(el('div',{class:'zoom'},b('−','Zoom out',1/1.6),b('+','Zoom in',1.6)));
}
// Opens a PDF in the browser's own viewer: a new tab opens at once, the file is unlocked here, then handed to that tab.
// No web address for the unlocked file exists, so extensions and private windows do not get in the way.
async function popOut(id,tab){
  try{tab.document.title='Opening…';tab.document.body.textContent='Opening the page…'}catch{}
  try{const buf=await open(files[id].bin);
    if(!tab.closed)tab.location.replace(URL.createObjectURL(new File([buf],files[id].name,{type:'application/pdf'})));
  }catch(e){console.error(e);tab.close();location.hash='#/pdf/'+id}
}
document.addEventListener('click',e=>{const a=e.target.closest?.('a[data-pdf]');
  if(!a||e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||!navigator.pdfViewerEnabled)return;
  const tab=window.open('','_blank');if(!tab)return;e.preventDefault();popOut(a.dataset.pdf,tab)});
// Earlier versions used a service worker. Remove it where it was installed.
navigator.serviceWorker?.getRegistrations().then(r=>r.forEach(x=>x.unregister())).catch(()=>{});
async function enter(k){
  data=JSON.parse(dec.decode(await open('list.bin',k)));key=k;files=data.files;
  draw();$('#gate').hidden=true;$('#book').hidden=false;route();
}
addEventListener('hashchange',()=>{history.replaceState({in:1},'');route()});
$('#show').onchange=e=>$('#pw').type=e.target.checked?'text':'password';
$('#unlock').onsubmit=async e=>{e.preventDefault();const b=$('#go'),m=$('#msg');b.disabled=true;m.textContent='Checking…';
  try{const lock=JSON.parse(dec.decode(await bytes('lock.json')));const k=await derive($('#pw').value,lock);
    await enter(k);if($('#keep').checked)await store('put',k);$('#pw').value='';m.textContent=''}
  catch(x){m.textContent=x.name==='OperationError'?'That password did not work. Check the spelling and try again.':'The page could not load. Check your connection and try again.';if(x.name!=='OperationError')console.error(x)}
  b.disabled=false};
const saved=await store('get');
if(saved)await enter(saved).catch(async x=>{if(x.name==='OperationError')await store('del')});
