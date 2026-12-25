'use strict'
const files={"manifest.webmanifest":"6f1f6942838e1fd9451af16384735a49fed033cd4772d0d84495c5bc86d5c8d9","icon-180.png":"bf40ffc85570530fa9db5d60b3a9648c53d8a43c4410e1ac418fc024d5ec4e4a","icon-192.png":"2659b563646834a0e0fd35d2921ea135d0008b45725db1b5a570409bda157c27","icon-512.png":"80dfcb29ba45edce47e9611a215a3bae24cc0eda272f69eb8f49e3a3d4340ee5","index.html":"dc246997a0e848fa183b3926905a9f741a3952ab6b132abece9619337213cfcf","client.js":"3dbe72fca35b94dfb5e6a03b898e4177ce59fb0779397d3ca1e934cbe2a25051"},cacheName='jp-shell-312d9d9681aa4f3ceb9c',scope=self.registration.scope
async function validate(response,file){
 if(!response?.ok)throw Error('missing')
 const bytes=await response.clone().arrayBuffer()
 if(Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('')!==files[file])throw Error('integrity')
 return response
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(cacheName)
 for(const file of Object.keys(files)){
  const url=scope+file
  await cache.put(url,await validate(await fetch(url,{cache:'no-store',redirect:'error',credentials:'omit'}),file))
 }
})()))
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))
self.addEventListener('fetch',event=>{
 const r=event.request
 if(!r.url.startsWith(scope)||r.method!=='GET')return
 const f=new URL(r.url).pathname.slice(new URL(scope).pathname.length)||'index.html'
 if(!Object.hasOwn(files,f))return
 event.respondWith((async()=>validate(await(await caches.open(cacheName)).match(scope+f),f))().catch(()=>Response.error()))
})


