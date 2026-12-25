'use strict'
const release={"payload":"{\"kind\":\"jp-ui-1\",\"version\":\"1.2.0\",\"changes\":\"모바일 활용 카드 · 읽기와 발음 · 일일 랜덤 학습과 맞춤 테스트\",\"files\":{\"index.html\":\"8f702cff1c5553a8b72d28b2dac667b45ccec08e4cbda26d25e1869ed1a77972\",\"client.js\":\"0068d85684f601fa0eb2a8f9309f96e8a0ece77dc8d758da294edf191f3191c6\",\"manifest.webmanifest\":\"6f1f6942838e1fd9451af16384735a49fed033cd4772d0d84495c5bc86d5c8d9\",\"icon-180.png\":\"bf40ffc85570530fa9db5d60b3a9648c53d8a43c4410e1ac418fc024d5ec4e4a\",\"icon-192.png\":\"2659b563646834a0e0fd35d2921ea135d0008b45725db1b5a570409bda157c27\",\"icon-512.png\":\"80dfcb29ba45edce47e9611a215a3bae24cc0eda272f69eb8f49e3a3d4340ee5\",\"ui/app.js\":\"4927191b787b243e7621e98e8fb898407b372e8b2e4a362aa124821f1648372e\",\"ui/extras.js\":\"e86918e0576d5222f630caca8614a4a521533b928fe2bb586d8fe3dcc183f7f5\",\"ui/shared15.js\":\"cb98ffb0ea7f1be8e3343845e1cc138c323d02b61d825caabe1332d90bc4bf73\",\"ui/home15.js\":\"d2f13b0f3c301ab4ad38ae9ef41c9cc2d6d6b38741e463f6d2b62a089b64e401\",\"ui/beta-ui.js\":\"283edf719dcda9d32f14f267516af63886cf892eb19381d50c5fcd458ac03388\",\"ui/study9.js\":\"9ef612dfd430f25e5f81a63b8bab5f0f8792bad4b780fe9f9d0f642b7f600051\",\"ui/day.js\":\"10cd871c035fdb154ddc132abffb7e93ba023534ecbc5e4a85f6d92bfff04ff6\",\"ui/verbs.js\":\"68fc2405680dc184f62cdfc2f5d7255c96775fb5006079881db12a9a5f928509\",\"ui/lesson.js\":\"836786976314ddddc486f1eb35899c08dc5df56e62da6317338d3fad56c20f11\",\"ui/style.css\":\"9540917bbc58455c2048347da4c60ba8d877b8d329a9bebcdb15bd0e6bb6fbbc\",\"ui/lesson.css\":\"c5da87f457e7c0b1ef27a4fef7d790da2e8ba5b9c258acb433e9d9d917edd990\",\"ui/mobile.css\":\"0a8258ca8c8118b8bd74aba35dc1fa9b629ef1164b994114c7f997fc634ea1de\",\"ui/study9.css\":\"99a439ceaa7cbbd06d3c341df181f4a19e68d64a7b5045bc753b432fa5bea6c7\",\"ui/learn.css\":\"d0cd05856a702f1ee7082f98d89b13bba0de712702219ead2ab636a5baf835e6\",\"ui/beta.css\":\"f289a6cae563b7fc5e62ae2b457ea414f8ea1d6401f6a6c1136eaaec2ac0227a\"}}","sig":"gW6+BxIxKJM9+vQq4DgkYeeqp36extUkDTHpHySH4atf7NSN7WSQbGHpP1Ynp+hscNl2GInmTtBRjL98WKS8Vg=="},pin='MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE+YwgzSuFfrd8M7UZrASiMto32Y46XNMp3QAiKtlwFrFkQQ4bzO66n2OCYJ+Cbb8XT2uzQ92+PiviPq8UHbhftw=='
const {files}=JSON.parse(release.payload),scope=self.registration.scope,cacheName='jp-shell-75f0ab12fb268ca52860'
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


