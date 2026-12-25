'use strict'
const release={"payload":"{\"kind\":\"jp-ui-1\",\"version\":\"1.3.1\",\"changes\":\"한자별 후리가나 · 활용형 상세 보기 · 맞춤 테스트와 필기 개선\",\"files\":{\"index.html\":\"d0e23eceba2922850e9e41722c6aff2593c772951733ccf3ff1b1430e4861f08\",\"client.js\":\"0068d85684f601fa0eb2a8f9309f96e8a0ece77dc8d758da294edf191f3191c6\",\"manifest.webmanifest\":\"8bd985b380a9ee1a590f0f05fccc3d330fbf40618fcff2934306ae985c105450\",\"icon-180.png\":\"1715e03f7ecd6054bebef8e084e86e49ef720698ff7d491ba5540173e00428b2\",\"icon-192.png\":\"a43e4a4b6a92eeb368aaaa37ef9f4ef843fcc798de925b8cffa59377a7bce9d8\",\"icon-512.png\":\"a5f2f0c6a7425c9463ba726f4a78a0fa4671a6910bb3a81a101b9f1cc27395eb\",\"icon-32.png\":\"8218162c81d4c2689ca46df894ba222e555352ca019254bd1b789a5a20b5ebfe\",\"assets/bloom.svg\":\"fece5deeb66ee50bc33c27ef92414fa8e4693ed2695be12c1e5c15699f48bcda\",\"assets/book.svg\":\"5a1935ef78bd8702cc409111718a6c018c70a1f7328bc6705707d4dde1db9d07\",\"assets/noto.ttf\":\"c2f3b4d463500a2ddcd3849cded1fceeb9fd6d1c32e6cbecd568453ba50fc68f\",\"assets/noto.txt\":\"1c05c68c34f9708415aada51f17e1b0092d2cea709bf4a94cd38114f9e73d7d9\",\"assets/pagoda.svg\":\"843305c1b5f90e5e7648860c370039e57f91e8c9f49ae30ae4a88d883cbe721e\",\"assets/pretendard.txt\":\"82e9c8a4b203261f10ddba1296422d64914ff3d4b7bd8a12896d03f0f088d70a\",\"assets/pretendard.woff2\":\"9599f12fd42fc0bce1cd50b47a0c022e108d7aa64dd0d1bb0ed44f3282d900b4\",\"assets/strokes.bin\":\"aef24ce6c5becf34c68629ab56358a0f42da58bb754fadca95894bdfb15315e2\",\"ui/app.js\":\"9a84451b4c63a792be501ddd3fd0d42294c8887eaa00ee0ecb202dc81b2cdab4\",\"ui/extras.js\":\"e86918e0576d5222f630caca8614a4a521533b928fe2bb586d8fe3dcc183f7f5\",\"ui/shared15.js\":\"cb98ffb0ea7f1be8e3343845e1cc138c323d02b61d825caabe1332d90bc4bf73\",\"ui/home15.js\":\"a19070d538d8292c01df228e74412e5a1289f865695f5b715e9aca0f0373c867\",\"ui/beta-ui.js\":\"be63ec174cf90cb2fc4fa6a1337c8e97f86d0256ab2437511a23bcb6d264f64b\",\"ui/study9.js\":\"7fabe286480e30e5a8360425e2c3be9fa099aa7e4c5cf4aba9d968a3f86e930e\",\"ui/day.js\":\"780715a8f82bfc8bf091afc06ed6acb9e69a4f572b8c9ac8ee8caf9a34561273\",\"ui/verbs.js\":\"fc60104f05acde5f7089177ccf4cf2acfcead0168c78c2310ac58cd304c5f185\",\"ui/lesson.js\":\"31256568d1bc114d2b7f13215fcebc12d75f3d430fc6d8f761908acd8af13d65\",\"ui/style.css\":\"9540917bbc58455c2048347da4c60ba8d877b8d329a9bebcdb15bd0e6bb6fbbc\",\"ui/lesson.css\":\"c5da87f457e7c0b1ef27a4fef7d790da2e8ba5b9c258acb433e9d9d917edd990\",\"ui/mobile.css\":\"e456c84c6e486bad12377277ac26a573d27f001f8848b9d19396ca9ad74ea060\",\"ui/study9.css\":\"99a439ceaa7cbbd06d3c341df181f4a19e68d64a7b5045bc753b432fa5bea6c7\",\"ui/learn.css\":\"d0cd05856a702f1ee7082f98d89b13bba0de712702219ead2ab636a5baf835e6\",\"ui/beta.css\":\"f289a6cae563b7fc5e62ae2b457ea414f8ea1d6401f6a6c1136eaaec2ac0227a\"}}","sig":"wRml4DQvTxZEttMcR1UmfCT2Jtqdfp8EyujTI+WJ1vaNz8MepCf2PP9i0et1b6v44CWzF2z99r7stEeatodxtg=="},pin='MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE+YwgzSuFfrd8M7UZrASiMto32Y46XNMp3QAiKtlwFrFkQQ4bzO66n2OCYJ+Cbb8XT2uzQ92+PiviPq8UHbhftw=='
const {files}=JSON.parse(release.payload),scope=self.registration.scope,cacheName='jp-shell-147a0130bbf61071bd2d'
async function validate(response,file){
 if(!response?.ok)throw Error('missing')
 const bytes=await response.clone().arrayBuffer()
 if(Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('')!==files[file])throw Error('integrity')
 return response
}
const raw=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0))
async function authenticate(){
 const k=await crypto.subtle.importKey('spki',raw(pin),{name:'ECDSA',namedCurve:'P-256'},false,['verify'])
 if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},k,raw(release.sig),new TextEncoder().encode(release.payload)))throw Error('signature')
}
self.addEventListener('message',e=>{
 if(e.data==='jp-release')e.ports[0]?.postMessage(release)
})
self.addEventListener('install',e=>e.waitUntil((async()=>{
 await authenticate()
 const names=(await caches.keys()).filter(k=>/^jp-shell-[a-f0-9]{20}$/.test(k)).reverse()
 const cache=await caches.open(cacheName)
 try{
  for(const f of Object.keys(files)){
   const u=scope+f
   let r
   for(const name of names){
    try{r=await validate(await caches.match(u,{cacheName:name}),f);break}catch{}
   }
   if(!r)r=await validate(await fetch(u,{cache:'no-store',credentials:'omit',redirect:'error'}),f)
   await cache.put(u,r)
  }
 }catch(err){
  if(!names.includes(cacheName))await caches.delete(cacheName)
  throw err
 }
})()))
// Do not replace the controller of a running study session.
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 const cache=await caches.open(cacheName)
 for(const f in files)await validate(await cache.match(scope+f),f)
 await self.clients.claim()
 const old=(await caches.keys()).filter(k=>/^jp-shell-[a-f0-9]{20}$/.test(k)&&k!==cacheName)
 for(const k of old.slice(0,-1))await caches.delete(k)
})()))

self.addEventListener('fetch',event=>{
 const r=event.request
 if(!r.url.startsWith(scope)||r.method!=='GET')return
 const f=new URL(r.url).pathname.slice(new URL(scope).pathname.length)||'index.html'
 if(!Object.hasOwn(files,f))return
 event.respondWith((async()=>validate(await(await caches.open(cacheName)).match(scope+f),f))().catch(()=>Response.error()))
})


