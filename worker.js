'use strict'
const release={"payload":"{\"kind\":\"jp-ui-1\",\"version\":\"1.1.1\",\"changes\":\"변경 파일만 자동 업데이트 · 개인용 변경분 가져오기\",\"files\":{\"index.html\":\"8f702cff1c5553a8b72d28b2dac667b45ccec08e4cbda26d25e1869ed1a77972\",\"client.js\":\"0068d85684f601fa0eb2a8f9309f96e8a0ece77dc8d758da294edf191f3191c6\",\"manifest.webmanifest\":\"6f1f6942838e1fd9451af16384735a49fed033cd4772d0d84495c5bc86d5c8d9\",\"icon-180.png\":\"bf40ffc85570530fa9db5d60b3a9648c53d8a43c4410e1ac418fc024d5ec4e4a\",\"icon-192.png\":\"2659b563646834a0e0fd35d2921ea135d0008b45725db1b5a570409bda157c27\",\"icon-512.png\":\"80dfcb29ba45edce47e9611a215a3bae24cc0eda272f69eb8f49e3a3d4340ee5\",\"ui/app.js\":\"da21872309d0c8f14adac7150913aab9f7f4b628ec78d27202e12f2123a483d3\",\"ui/extras.js\":\"e86918e0576d5222f630caca8614a4a521533b928fe2bb586d8fe3dcc183f7f5\",\"ui/shared15.js\":\"cb98ffb0ea7f1be8e3343845e1cc138c323d02b61d825caabe1332d90bc4bf73\",\"ui/home15.js\":\"99a254714e40d57eee51a226e1ed9bd5896603a40c87b4f305f84cd7f5fc46fe\",\"ui/beta-ui.js\":\"283edf719dcda9d32f14f267516af63886cf892eb19381d50c5fcd458ac03388\",\"ui/study9.js\":\"fd4c8ad2c755e3b783b9a04196268bff91a1922cd8f2538d76f110ab6f34669c\",\"ui/day.js\":\"e2dfd2491e6cbb2a9e08ba6248dab7f02bd3ab8dd2ccff55f53211ea5ed1d6c0\",\"ui/verbs.js\":\"e63f0ed851259e7fca6a6f7d8897cb2030337ed18833ad45a70cec28cbb1b21e\",\"ui/lesson.js\":\"b64298da05cd2ffb4ff8299e56560c6d2152dd10350ee31cc4180f14a712c4d2\",\"ui/style.css\":\"9540917bbc58455c2048347da4c60ba8d877b8d329a9bebcdb15bd0e6bb6fbbc\",\"ui/lesson.css\":\"c5da87f457e7c0b1ef27a4fef7d790da2e8ba5b9c258acb433e9d9d917edd990\",\"ui/mobile.css\":\"dd7ae7e64d1c6f9d98a1aa524ff7742b0bd9c681d4a7bd6c5db1c9cb0f8eb8b2\",\"ui/study9.css\":\"99a439ceaa7cbbd06d3c341df181f4a19e68d64a7b5045bc753b432fa5bea6c7\",\"ui/learn.css\":\"d0cd05856a702f1ee7082f98d89b13bba0de712702219ead2ab636a5baf835e6\",\"ui/beta.css\":\"f289a6cae563b7fc5e62ae2b457ea414f8ea1d6401f6a6c1136eaaec2ac0227a\"}}","sig":"PvJnV/xoAbWP28NKermtVmJONmKBszVHitR2tg408KYpefBncrPW6Z+1dgcJ+J6/Ehhayg+m/4sSzGuagfBW+Q=="},pin='MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE+YwgzSuFfrd8M7UZrASiMto32Y46XNMp3QAiKtlwFrFkQQ4bzO66n2OCYJ+Cbb8XT2uzQ92+PiviPq8UHbhftw=='
const {files}=JSON.parse(release.payload),scope=self.registration.scope,cacheName='jp-shell-a49224862c545234a8d2'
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


