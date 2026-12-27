'use strict';
(async()=>{
 const $=s=>document.querySelector(s),raw=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)),utf=s=>new TextEncoder().encode(s)
 const sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('')
 const root=new URL('./',location.href),url=f=>new URL(f,root).href
 const pub=await crypto.subtle.importKey('spki',raw('MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE+YwgzSuFfrd8M7UZrASiMto32Y46XNMp3QAiKtlwFrFkQQ4bzO66n2OCYJ+Cbb8XT2uzQ92+PiviPq8UHbhftw=='),{name:'ECDSA',namedCurve:'P-256'},false,['verify'])
 async function verify(envelope){
  const {payload,sig}=envelope
  if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},pub,raw(sig),utf(payload)))throw Error('서명 오류')
  const m=JSON.parse(payload)
  if((m.shell!==undefined&&!/^[a-f0-9]{20}$/.test(m.shell))||!/^[a-f0-9]{32}$/.test(m.id)||!Number.isSafeInteger(m.seq)||m.count!==36304||m.iterations!==600000||m.parts.length!==1+Math.ceil(m.count/64)||new Set(m.parts).size!==m.parts.length||!m.parts.every(x=>/^[a-f0-9]{64}$/.test(x)))throw Error('목록 오류')
  return m
 }
 const db=location.search!=="?private=1"?null:await new Promise((resolve,reject)=>{
  const req=indexedDB.open('jp-study-sealed-v1',1)
  req.onupgradeneeded=()=>{for(const name of ['state','packs'])req.result.createObjectStore(name)}
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)
 })
 function op(name,fn,write=false){
  return new Promise((resolve,reject)=>{
   const tx=db.transaction(name,write?'readwrite':'readonly')
   const r=fn(tx.objectStore(name))
   tx.oncomplete=()=>resolve(r?.result);tx.onabort=()=>reject(Error('저장 중단'))
  })
 }
 const state=()=>op('state',s=>s.get('install'))
 // Atomic lease and compare-and-swap also fence suspended tabs after expiry.
 let owner=null
 function transaction(fn,stores=['state']){
  return new Promise((resolve,reject)=>{
   const tx=db.transaction(stores,'readwrite'),s=tx.objectStore('state')
   const l=s.get('owner'),st=s.get('install')
   st.onsuccess=()=>fn(tx,s,l.result,st.result)
   tx.oncomplete=()=>resolve()
   tx.onabort=()=>reject(Error('다른 창에서 변경됨'))
  })
 }
 async function guarded(fn){
  const token=crypto.randomUUID()
  const renew=(tx,s)=>s.put({token,until:Date.now()+60000},'owner')
  await transaction((tx,s,l)=>l&&l.until>Date.now()?tx.abort():renew(tx,s))
  owner=token
  const timer=setInterval(()=>transaction((tx,s,l)=>{if(l?.token===token)renew(tx,s)}).catch(()=>{}),12000)
  try{return await fn()}finally{
   clearInterval(timer);owner=null
   await transaction((tx,s,l)=>{if(l?.token===token)s.delete('owner')})
  }
 }
 const exclusive=f=>navigator.locks?navigator.locks.request('jp-study-install',()=>guarded(f)):guarded(f)
 const valid=(lease,actual,expected)=>!closing&&lease?.token===owner&&lease.until>Date.now()&&JSON.stringify(actual)===JSON.stringify(expected)
 const commit=(st,next)=>transaction((tx,s,l,a)=>{
  if(!valid(l,a,st))return tx.abort()
  s.put(next,'install')
 })
 async function part(m,n){
  const hash=m.parts[n]
  let b=await op('packs',s=>s.get(hash))
  if(b instanceof ArrayBuffer&&await sha(b)===hash)return b
  if(b!==undefined){
   await op('packs',s=>{
    const q=s.get(hash)
    q.onsuccess=()=>{
     const now=q.result,before=b instanceof ArrayBuffer?new Uint8Array(b):null
     if(!(now instanceof ArrayBuffer)||(b instanceof ArrayBuffer&&now.byteLength===b.byteLength&&new Uint8Array(now).every((v,i)=>v===before[i])))s.delete(hash)
    }
   },true)
  }
  throw Error('로컬 파일 복구 필요')
 }
 async function derive(m,bytes){
  const p=bytes instanceof CryptoKey?bytes:await crypto.subtle.importKey('raw',bytes,'PBKDF2',false,['deriveKey'])
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:raw(m.salt),iterations:m.iterations},p,{name:'AES-GCM',length:256},false,['decrypt'])
 }
 async function decrypt(m,k,n,bytes){
  return crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12),additionalData:utf(m.id+'/'+n),tagLength:128},k,bytes.slice(12))
 }
 async function bundle(m,k,first){
  const b=await decrypt(m,k,0,first||await part(m,0))
  const app=await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).json()
  if(Object.keys(app.audio).length!==m.count)throw Error('음원 목록 오류')
  const lengths=new Array(m.parts.length).fill(0)
  let i=0
  for(const [id,[group,offset,len,hash]] of Object.entries(app.audio)){
   if(!/^[a-f0-9]{20}$/.test(id)||group!==1+Math.floor(i++/64)||offset!==lengths[group]||!Number.isSafeInteger(len)||len<=0||!/^[a-f0-9]{64}$/.test(hash))throw Error('음원 범위 오류')
   lengths[group]+=len
  }
  app.packSizes=lengths
  return app
 }
 const status=t=>$('#vaultStatus').textContent=t
 let current,manifest,key,activeAudio,closing=false,source,offline=false
 const lock=()=>{closing=true;source=key=activeAudio=null;document.body.replaceChildren();location.reload()}
 addEventListener('pagehide',()=>{if(key){closing=true;key=activeAudio=source=null;document.body.replaceChildren()}})
 addEventListener('pageshow',e=>{if(e.persisted&&closing)location.reload()})
 async function readFile(file){
  const slice=async(i,n)=>file.slice(i,i+n).arrayBuffer()
  if(file.size<16||file.size>650*1024*1024)throw Error()
  const header=await slice(0,12),decode=b=>new TextDecoder('utf-8',{fatal:true}).decode(b)
  const magic=decode(header.slice(0,8)),delta=magic==='HARUDLT1'
  if(!delta&&magic!=='HARUPKG1')throw Error()
  const len=new DataView(header).getUint32(8)
  if(len>131072)throw Error()
  const {payload,sig}=JSON.parse(decode(await slice(12,len)))
  const env={payload,sig},m=await verify(env)
  const st=await state()
  if(st&&(m.seq<st.highest||m.seq===st.highest&&st.highDigest!==await sha(utf(payload))))throw Error()
  if(!Number.isSafeInteger(m.seq)||m.parts.length!==569)throw Error()
  let pos=12+len
  const base=delta&&st?.active?await verify(st.active):null
  if(delta){
   if(!base||base.id!==m.id||base.salt!==m.salt||decode(await slice(pos,64))!==await sha(utf(st.active.payload)))throw Error('base')
   pos+=64
  }
  const reuse=n=>base&&base.parts[n]===m.parts[n]
  return {m,env,reuse,async next(n){
   if(reuse(n)){
    if(n===m.parts.length-1&&pos!==file.size)throw Error()
    return part(m,n)
   }
   const size=new DataView(await slice(pos,4)).getUint32(0)
   if(size<29||size>32*1024*1024||pos+4+size>file.size)throw Error()
   const b=await slice(pos+4,size)
   pos+=size+4
   if(n===m.parts.length-1&&pos!==file.size||await sha(b)!==m.parts[n])throw Error()
   return b
  }}
 }
 async function install(file,secret){
  const st=await state()
  source=await readFile(file)
  const {m,env}=source
  key=await derive(m,secret)
  const first=await source.next(0)
  const app=await bundle(m,key,first)
  await op('packs',s=>s.put(first,m.parts[0]),true)
  for(let n=1;n<m.parts.length;n++){
   if(closing)throw Error()
   const b=await source.next(n),hash=m.parts[n]
   if(b.byteLength!==app.packSizes[n]+28)throw Error()
   if(source.reuse(n)){if(n%64===0)status('기존 음원 확인 중 · '+n+' / '+(m.parts.length-1));continue}
   const existing=await op('packs',s=>s.get(hash))
   if(!(existing instanceof ArrayBuffer)||await sha(existing)!==hash)await op('packs',s=>s.put(b,hash),true)
   if(n%8===0)status('이 기기에 저장 중 · '+n+' / '+(m.parts.length-1))
  }
  await commit(st,{active:env,previous:st?.active.payload===env.payload?st.previous:st?.active,highest:m.seq,highDigest:await sha(utf(env.payload))})
  current=env;manifest=m;source=null
  return app
 }
 async function restore(){
  const st=await state(),m=await verify(st.previous)
  for(let i=0;i<m.parts.length;i++)await part(m,i)
  await commit(st,{...st,active:st.previous,previous:st.active})
  location.reload()
 }
  const layout={"app.js":{"slots":[22,32],"hash":"da21872309d0c8f14adac7150913aab9f7f4b628ec78d27202e12f2123a483d3"},"extras.js":{"slots":[],"hash":"e86918e0576d5222f630caca8614a4a521533b928fe2bb586d8fe3dcc183f7f5"},"shared15.js":{"slots":[],"hash":"cb98ffb0ea7f1be8e3343845e1cc138c323d02b61d825caabe1332d90bc4bf73"},"home15.js":{"slots":[],"hash":"99a254714e40d57eee51a226e1ed9bd5896603a40c87b4f305f84cd7f5fc46fe"},"beta-ui.js":{"slots":[1,55],"hash":"283edf719dcda9d32f14f267516af63886cf892eb19381d50c5fcd458ac03388"},"study9.js":{"slots":[1,2,3,4,5,6,7,33,67,73],"hash":"fd4c8ad2c755e3b783b9a04196268bff91a1922cd8f2538d76f110ab6f34669c"},"day.js":{"slots":[0,23],"hash":"e2dfd2491e6cbb2a9e08ba6248dab7f02bd3ab8dd2ccff55f53211ea5ed1d6c0"},"verbs.js":{"slots":[2,14,19,78],"hash":"e63f0ed851259e7fca6a6f7d8897cb2030337ed18833ad45a70cec28cbb1b21e"},"lesson.js":{"slots":[],"hash":"b64298da05cd2ffb4ff8299e56560c6d2152dd10350ee31cc4180f14a712c4d2"},"style.css":{"slots":[],"hash":"9540917bbc58455c2048347da4c60ba8d877b8d329a9bebcdb15bd0e6bb6fbbc"},"lesson.css":{"slots":[],"hash":"c5da87f457e7c0b1ef27a4fef7d790da2e8ba5b9c258acb433e9d9d917edd990"},"mobile.css":{"slots":[],"hash":"dd7ae7e64d1c6f9d98a1aa524ff7742b0bd9c681d4a7bd6c5db1c9cb0f8eb8b2"},"study9.css":{"slots":[],"hash":"99a439ceaa7cbbd06d3c341df181f4a19e68d64a7b5045bc753b432fa5bea6c7"},"learn.css":{"slots":[],"hash":"d0cd05856a702f1ee7082f98d89b13bba0de712702219ead2ab636a5baf835e6"},"beta.css":{"slots":[],"hash":"f289a6cae563b7fc5e62ae2b457ea414f8ea1d6401f6a6c1136eaaec2ac0227a"}}
 let summary='기본 실행 화면',pending=false
 const info=document.createElement('p')
 info.setAttribute('role','status')
 $('#gate').append(info)
 function announce(){
  info.textContent=summary+(pending?' · 업데이트 준비 완료. 모든 탭과 홈 화면 앱을 닫고 다시 열면 적용됩니다.':'')
  if(pending&&$('#settings')&&!$('#releaseHint')){
   const hint=document.createElement('div')
   hint.id='releaseHint';hint.setAttribute('role','status')
   hint.style.cssText='position:fixed;bottom:12%;left:5%;right:5%;background:#143e37;color:white;padding:12px;border-radius:12px;z-index:9999;text-align:center;pointer-events:none'
   hint.textContent='업데이트 준비 완료 · 다음 실행 시 적용됩니다.'
   document.body.append(hint);setTimeout(()=>hint.remove(),6500)
  }
 }
 async function activeRelease(worker){
  const {payload,sig}=await new Promise((ok,no)=>{
   const c=new MessageChannel(),timer=setTimeout(()=>{c.port1.close();no(Error())},3500)
   c.port1.onmessage=e=>{clearTimeout(timer);c.port1.close();ok(e.data)}
   worker.postMessage('jp-release',[c.port2])
  })
  if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},pub,raw(sig),utf(payload)))throw Error()
  const r=JSON.parse(payload)
  if(r.kind!=='jp-ui-1')throw Error()
  summary='앱 '+r.version+' · '+r.changes;announce()
  return r
 }
 async function watch(){
  const sw=navigator.serviceWorker
  let reg=await sw.getRegistration(root)
  if(!reg||reg.scope!==root.href||!reg.active)reg=await sw.register('./worker.js',{scope:'./',updateViaCache:'none'})
  else reg.update().catch(()=>{})
  const check=()=>{if(reg.waiting&&reg.active){pending=true;announce()}}
  function follow(){reg.installing?.addEventListener('statechange',check);check()}
  reg.addEventListener('updatefound',follow);follow()
  await sw.ready;offline=true
  return activeRelease(sw.controller||reg.active)
 }
 let ready
 async function applyUI(app){
  try{
   const r=await Promise.race([ready,new Promise(ok=>setTimeout(()=>ok(null),8000))])
   if(!r)throw Error()
   const changes={}
   await Promise.all(Object.entries(layout).map(async ([f,{slots,hash}])=>{
    const lines=app.files[f].split('\n'),local=lines.slice()
    for(const i of slots)lines[i]='/*local:'+i+'*/'
    if(await sha(utf(lines.join('\n').replaceAll('\r\n','\n')))!==hash)throw Error()
    const name='ui/'+f,b=await (await fetch(url(name),{cache:'no-store',redirect:'error',credentials:'omit'})).arrayBuffer()
    if(await sha(b)!==r.files[name])throw Error()
    let s=new TextDecoder().decode(b)
    for(const i of slots){
     const token='/*local:'+i+'*/'
     if(s.split(token).length!==2)throw Error()
     s=s.replace(token,()=>local[i])
    }
    changes[f]=s
   }))
   Object.assign(app.files,changes)
   document.documentElement.dataset.ui=r.version
  }catch{summary='패키지 기본 화면 · 업데이트 확인을 다시 시도하세요.'}
 }


 async function boot(){
  const st=await state()
  if(st){
   current=st.active;manifest=await verify(current)
   $('#choose').open=false
   $('#choose summary').textContent='변경분 불러오기 · 패키지 교체 또는 복구'
   $('#restore').hidden=!st.previous
  }
  $('#restore').onclick=()=>exclusive(restore).catch(()=>status('이전 저장본 확인 실패'))
  $('#file').onchange=()=>{status($('#file').files.length?'선택 완료 · 비밀번호를 입력하세요.':'파일 선택 취소')}
  $('#unlock').disabled=false
  status(st?'잠김 · 저장된 패키지가 있습니다.':'처음 한 번만 .haru 파일을 선택하세요.')
  ready=watch().catch(()=>null)
 }
 $('#gate').onsubmit=async e=>{
  e.preventDefault()
  const f=$('#file').files[0]
  if(!f&&!current){status('개인용 패키지를 먼저 선택하세요.');return}
  $('#unlock').disabled=$('#file').disabled=true
  const b=utf($('#pass').value);$('#pass').value=''
  status('잠금 해제 중')
  try{
   let app
   if(f){
    navigator.storage?.persist?.().catch(()=>{})
    app=await exclusive(()=>install(f,b))
   }else{
    key=await derive(manifest,b)
    app=await bundle(manifest,key)
   }
   b.fill(0)
   await mount(app)
  }catch(err){
   key=source=null
   if(!$('#unlock')){location.reload();return}
   status(err.message==='base'?'현재 설치본과 맞는 변경분 파일을 선택하세요.':err.name==='QuotaExceededError'?'저장 공간이 부족합니다.':'잠금 해제 실패 · 비밀번호와 원본 패키지를 확인하세요.')
   $('#unlock').disabled=$('#file').disabled=false
  }finally{b.fill(0)}
 }

 async function mount(app){
  
  await applyUI(app)
  const doc=new DOMParser().parseFromString(app.files[''],'text/html')
  const scripts=[...doc.querySelectorAll('script')].map(x=>x.getAttribute('src'))
  doc.querySelectorAll('script,link[rel=stylesheet]').forEach(e=>e.remove())
  for(const f of app.styles){
   const style=document.createElement('style');style.textContent=app.files[f];document.head.append(style)
  }
  document.title=doc.title;document.documentElement.dataset.release=doc.documentElement.dataset.release
  document.body.replaceWith(document.adoptNode(doc.body))
  const panel=document.createElement('details');panel.dataset.offline='1'
  panel.innerHTML='<summary>오프라인 학습 · 전체 저장</summary><p id="vaultStatus" role="status"></p><button class="btn" id="vaultLock">잠금 / 패키지 다시 선택</button>'
  $('footer').append(panel)
  $('#vaultLock').onclick=lock
  $('#settings form').insertBefore(info,$('#settings .setting-actions'))
  announce()
  const notices=document.createElement('details')
  notices.innerHTML='<summary>출처 및 라이선스</summary><p>JMdict · KANJIDIC © Electronic Dictionary Research and Development Group. 한국어 풀이·읽기 등 가공. <a href="https://www.edrdg.org/edrdg/licence.html">EDRDG</a> · <a href="https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project">JMdict</a> · <a href="https://www.edrdg.org/wiki/index.php/KANJIDIC_Project">KANJIDIC</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a></p><p><a href="data.js" download="data.js">가공한 한자·단어 자료 저장</a> · <a href="license.txt">kanjiapi.dev / kanji-data MIT</a> · <a href="unidic.txt">The UniDic Consortium BSD</a> · <a href="unicode.txt">Unicode V3</a></p><p><a href="https://huggingface.co/espnet/kan-bayashi_jsut_full_band_vits_prosody">ESPnet / kan-bayashi JSUT</a> · 0.90배 합성 및 AAC 변환 · <a href="https://creativecommons.org/licenses/by/4.0/">모델 CC BY 4.0</a></p>'
  notices.querySelectorAll('a').forEach(a=>{a.target='_blank';a.rel='noopener noreferrer'})
  $('#settings form').insertBefore(notices,$('#settings .setting-actions'))
  app.files['unicode.txt']="UNICODE LICENSE V3\n\nCOPYRIGHT AND PERMISSION NOTICE\n\nCopyright © 1991-2026 Unicode, Inc.\n\nNOTICE TO USER: Carefully read the following legal agreement. BY\nDOWNLOADING, INSTALLING, COPYING OR OTHERWISE USING DATA FILES, AND/OR\nSOFTWARE, YOU UNEQUIVOCALLY ACCEPT, AND AGREE TO BE BOUND BY, ALL OF THE\nTERMS AND CONDITIONS OF THIS AGREEMENT. IF YOU DO NOT AGREE, DO NOT\nDOWNLOAD, INSTALL, COPY, DISTRIBUTE OR USE THE DATA FILES OR SOFTWARE.\n\nPermission is hereby granted, free of charge, to any person obtaining a\ncopy of data files and any associated documentation (the \"Data Files\") or\nsoftware and any associated documentation (the \"Software\") to deal in the\nData Files or Software without restriction, including without limitation\nthe rights to use, copy, modify, merge, publish, distribute, and/or sell\ncopies of the Data Files or Software, and to permit persons to whom the\nData Files or Software are furnished to do so, provided that either (a)\nthis copyright and permission notice appear with all copies of the Data\nFiles or Software, or (b) this copyright and permission notice appear in\nassociated Documentation.\n\nTHE DATA FILES AND SOFTWARE ARE PROVIDED \"AS IS\", WITHOUT WARRANTY OF ANY\nKIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF\nMERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT OF\nTHIRD PARTY RIGHTS.\n\nIN NO EVENT SHALL THE COPYRIGHT HOLDER OR HOLDERS INCLUDED IN THIS NOTICE\nBE LIABLE FOR ANY CLAIM, OR ANY SPECIAL INDIRECT OR CONSEQUENTIAL DAMAGES,\nOR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS,\nWHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION,\nARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THE DATA\nFILES OR SOFTWARE.\n\nExcept as contained in this notice, the name of a copyright holder shall\nnot be used in advertising or otherwise to promote the sale, use or other\ndealings in these Data Files or Software without prior written\nauthorization of the copyright holder.\n"
  const download=URL.createObjectURL(new Blob([app.files['data.js']],{type:'text/plain;charset=utf-8'}))
  for(const a of document.querySelectorAll('a[href="data.js"]'))a.href=download
  for(const a of document.querySelectorAll('a[href]')){
   const f=a.getAttribute('href')
   if(f.endsWith('.txt')&&Object.hasOwn(app.files,f))a.href=URL.createObjectURL(new Blob([app.files[f]],{type:'text/plain;charset=utf-8'}))
  }
  window.haruSealedAudio=async id=>{
   const [n,offset,len,h]=app.audio[id]
   try{
    if(activeAudio?.n!==n){
     const bytes=await decrypt(manifest,key,n,await part(manifest,n))
     if(!key)throw Error()
     activeAudio={n,bytes}
    }
    const b=activeAudio.bytes.slice(offset,offset+len)
    if(await sha(b)!==h||!key)throw Error()
    return URL.createObjectURL(new Blob([b],{type:'audio/mp4'}))
   }catch(e){panel.open=true;status('음원 복구 필요 · 잠근 후 원본 패키지를 다시 선택하세요.');throw e}
  }
  for(const f of scripts){
   if(f==='offline11.js')continue
   if(!Object.hasOwn(app.files,f))throw Error('script')
   const src=URL.createObjectURL(new Blob([app.files[f]],{type:'text/javascript'}))
   try{await new Promise((ok,no)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=no;document.head.append(s)})}
   finally{URL.revokeObjectURL(src)}
   delete app.files[f]
  }
  document.dispatchEvent(new Event('DOMContentLoaded',{bubbles:true}))
  window.dispatchEvent(new Event('load'))
  status(offline?'이 기기에 저장 완료':'오프라인 실행 준비가 필요합니다.')
 }
async function openStudy140(){
 const catalog={"a0":["open/29d5c9b1b1d65462bb6cdb57e3a26a7fa7513dba0094bc9e1b134b1f770ab654.mp3","29d5c9b1b1d65462bb6cdb57e3a26a7fa7513dba0094bc9e1b134b1f770ab654"],"a1":["open/06ae0c1ade804d11bdba179772c36818607ad24b2a967fda9c90c1772c0471f8.mp3","06ae0c1ade804d11bdba179772c36818607ad24b2a967fda9c90c1772c0471f8"],"a2":["open/85cd0843c2833afa6cd59c43b4a01d171465bb02c1a9b052ee7b02afab0e324e.mp3","85cd0843c2833afa6cd59c43b4a01d171465bb02c1a9b052ee7b02afab0e324e"],"a3":["open/09984c70a8f957429b3ce6df901cd4ee56df0a201a3936187001051e622cd3ba.mp3","09984c70a8f957429b3ce6df901cd4ee56df0a201a3936187001051e622cd3ba"],"k":["open/dce3750ee032d65dd72d7c82f46f701cef6da615e764f923536fe16fcdb55c2f.json","dce3750ee032d65dd72d7c82f46f701cef6da615e764f923536fe16fcdb55c2f"],"w":["open/fe5bd756184dc11c6b859d99b09464befc470d206877c062ba4bd2970921ee6a.json","fe5bd756184dc11c6b859d99b09464befc470d206877c062ba4bd2970921ee6a"],"v":["open/b2085c1e8393a9c9fd46e9fd683601013457b3626437da6c6eafe55fdca013df.json","b2085c1e8393a9c9fd46e9fd683601013457b3626437da6c6eafe55fdca013df"],"i":["open/0704e7930f1f2c0732a9b43c2dc7040271866987b2293a0641cbfb41cb65e5d8.json","0704e7930f1f2c0732a9b43c2dc7040271866987b2293a0641cbfb41cb65e5d8"],"n":["open/5d6114a321ff8cdff8e696403291b292be3ea6628e128fda950645ba5bbc3891.json","5d6114a321ff8cdff8e696403291b292be3ea6628e128fda950645ba5bbc3891"],"p":["open/740f315b3d898ece7e3c69bd79f3f85316299e6763c0d6038abe24c055cf2b13.json","740f315b3d898ece7e3c69bd79f3f85316299e6763c0d6038abe24c055cf2b13"],"g":["open/cce5c5e3900e0427e444fd5594393b22a05bff55cfabb4edd136d946e42467ac.json","cce5c5e3900e0427e444fd5594393b22a05bff55cfabb4edd136d946e42467ac"],"t":["open/1e9c10ee5ddc586389c16f050b6344b63b054b5716d6a01729992b444b02ef6c.json","1e9c10ee5ddc586389c16f050b6344b63b054b5716d6a01729992b444b02ef6c"],"s":["open/84a3a1214332831b674f32047a6ad038b83c7d3422417513c50bfe5f11ffbb2c.json","84a3a1214332831b674f32047a6ad038b83c7d3422417513c50bfe5f11ffbb2c"]}
 const style=document.createElement('style')
 style.textContent=":root{--bg:#f5f7fa;--panel:#fff;--ink:#1c2c39;--muted:#667789;--line:#e1e7ed;--accent:#176d66;--accent-dark:#11544f;--soft:#e3f2ef;--sidebar:#142d36;--side-ink:#d0dce0;--orange:#dc855d;--shadow:0 8px 25px #1c2c390a;--red:#b94743;--redsoft:#ffedef;--success:#13745e;--radius:16px} \n*{box-sizing:border-box}body{margin:0;font-family:\"Pretendard\",\"Noto Sans KR\",\"Apple SD Gothic Neo\",\"Malgun Gothic\",system-ui,sans-serif;color:var(--ink);background:var(--bg);font-size:16px;line-height:1.55}button,input,select{font:inherit;color:inherit}button{cursor:pointer}button:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid #8abebb;outline-offset:2px}button{transition:background .15s,border-color .15s,color .15s,transform .15s}button:active{transform:translateY(1px)}[lang=ja],.jp{font-family:\"Noto Sans JP\",\"Yu Gothic\",\"Hiragino Kaku Gothic ProN\",Meiryo,sans-serif}.shell{display:grid;grid-template-columns:248px minmax(0,1fr);min-height:100vh}.sidebar{background:var(--sidebar);color:var(--side-ink);position:sticky;top:0;height:100vh;display:flex;flex-direction:column;padding:27px 16px 20px;overflow:auto}.brand{display:flex;align-items:center;gap:12px;padding:0 8px 27px}.brand-mark{width:46px;height:46px;display:grid;place-items:center;background:#dd835e;color:#fff;font-size:28px;border-radius:13px;line-height:1;font-weight:700}.brand strong{display:block;font-size:21px;letter-spacing:-.04em;color:#fff;line-height:1.25}.brand span{font-size:13px;color:#a9bfc6}.side-label{font-size:13px;font-weight:700;color:#98b0b8;padding:0 12px;margin-bottom:8px}.nav{display:flex;flex-direction:column;gap:5px}.nav-item,.side-level{display:flex;align-items:center;gap:12px;width:100%;text-align:left;background:transparent;border:0;border-radius:9px;color:var(--side-ink);padding:10px 12px;font-size:15px}.nav-item:hover,.side-level:hover{background:#ffffff12;color:white}.nav-item.active,.side-level.active{background:#2a5059;color:white;font-weight:700}.nav-icon{font-size:21px;width:22px;text-align:center;line-height:1}.count-badge{margin-left:auto;font-size:12px;background:#ffffff20;border-radius:20px;padding:0 7px}.count-badge:empty{display:none}.levels-label{margin-top:28px}.side-levels{display:grid;gap:3px}.side-level{font-weight:600;font-size:14px;gap:10px}.side-level .pill{padding:1px 8px;font-size:13px;font-weight:800;border-radius:6px;background:var(--level-color);color:#fff;min-width:34px;text-align:center}.side-level small{font-weight:400;margin-left:auto;color:#abc1c7;font-size:12px}.side-bottom{margin-top:auto;padding:24px 10px 0}.goal-title{display:flex;justify-content:space-between;font-size:14px;font-weight:600}.goal-title b{color:#fff;font-size:13px}.side-track{background:#ffffff20;height:7px;border-radius:10px;margin-top:10px;overflow:hidden}.side-track div{height:100%;width:0%;background:#8ccec1;border-radius:10px;transition:width .25s}.side-bottom p{font-size:13px;color:#a9bfc6}.side-action{background:transparent;border:1px solid #51707a;color:var(--side-ink);border-radius:9px;width:100%;padding:9px;margin-top:8px}.side-action:hover{background:#ffffff12}.main{min-width:0}.topbar{height:68px;display:flex;align-items:center;justify-content:space-between;padding:0 32px;background:var(--panel);border-bottom:1px solid var(--line);gap:12px}.crumb{font-size:14px;color:var(--muted)}.crumb span{margin:0 8px;color:#a6b5c0}.crumb b{color:var(--ink)}.top-actions{display:flex;align-items:center;gap:18px}.date{font-size:14px;color:var(--muted)}.icon-button,.close,.mobile-menu{border:1px solid var(--line);background:var(--panel);width:36px;height:36px;border-radius:9px;font-size:18px;display:grid;place-items:center}.icon-button:hover,.close:hover{background:var(--soft)}.mobile-menu{display:none}.content{max-width:1500px;margin:auto;padding:28px 32px 32px}.intro{display:flex;align-items:flex-start;justify-content:space-between;gap:15px;margin-bottom:22px}.intro h1{font-size:30px;letter-spacing:-.05em;line-height:1.2;margin:0 0 8px;font-weight:800}.intro p{color:var(--muted);margin:0;font-size:15px}.btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;background:var(--panel);border:1px solid var(--line);border-radius:10px;min-height:42px;padding:8px 15px;font-size:14px;font-weight:650;white-space:nowrap;word-break:keep-all}.btn:hover{background:var(--soft);border-color:#8eb8ae}.primary{background:var(--accent);color:#fff;border-color:var(--accent)}.primary:hover{background:var(--accent-dark);color:white}.btn.danger{color:var(--red);border-color:#dca5a2}.btn.active{background:var(--soft);color:var(--accent);border-color:var(--accent)}.full{width:100%}.summary{display:grid;grid-template-columns:1.55fr 1fr 1fr;gap:14px;margin-bottom:23px}.stat-card{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius);padding:18px 20px;box-shadow:var(--shadow);min-width:0}.stat-card small{color:var(--muted);font-size:14px;font-weight:600;display:block}.stat-number{font-size:29px;font-weight:800;letter-spacing:-.035em;line-height:1.35;margin:4px 0}.stat-number span{font-size:16px;color:var(--muted);font-weight:500}.stat-card p{font-size:13px;color:var(--muted);margin:5px 0 0}.track{height:8px;background:var(--line);border-radius:999px;overflow:hidden;margin-top:10px}.track div{height:100%;background:var(--accent);border-radius:999px}.tabs{display:flex;gap:7px;align-items:center;flex-wrap:wrap;margin-bottom:17px}.tab{border:1px solid var(--line);border-radius:10px;padding:9px 16px;display:flex;align-items:center;gap:8px;background:var(--panel);font-size:15px;font-weight:750}.tab small{font-weight:500;font-size:12px;color:var(--muted)}.tab.active{background:var(--accent);color:white;border-color:var(--accent)}.tab.active small{color:#d4ebe8}.tab:hover:not(.active){background:var(--soft)}.workspace{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:20px;align-items:start}.panel{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius);box-shadow:var(--shadow);min-width:0}.catalog{overflow:hidden}.catalog-head{padding:19px 20px 13px;border-bottom:1px solid var(--line)}.search{display:flex;align-items:center;gap:10px;border:1px solid var(--line);border-radius:10px;padding:0 12px;height:45px;background:var(--bg)}.search span{font-size:22px;color:var(--muted)}.search input{width:100%;background:transparent;border:0;outline:0;min-width:0;font-size:15px}.search input:focus-visible{outline:0}.search:focus-within{border-color:var(--accent)}.search button{border:0;background:transparent;font-size:20px;color:var(--muted)}.toolbar{margin-top:12px;display:flex;flex-wrap:wrap;gap:8px;align-items:center}.toolbar select{appearance:none;background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:8px 30px 8px 10px;font-size:14px;max-width:100%;background-image:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 14 14'%3E%3Cpath d='m3 5 4 4 4-4' fill='none' stroke='%23708090' stroke-width='1.5'/%3E%3C/svg%3E\");background-repeat:no-repeat;background-position:right 10px center}.toolbar .btn{min-height:37px;padding:6px 11px;font-size:13px}.catalog-sub{display:flex;align-items:center;justify-content:space-between;padding:12px 20px;gap:8px;color:var(--muted);font-size:13px}.catalog-sub b{color:var(--ink)}.kanji-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(98px,1fr));gap:10px;padding:0 20px 20px}.kanji-tile{position:relative;min-height:112px;display:flex;flex-direction:column;align-items:center;justify-content:center;border:1px solid var(--line);border-radius:12px;background:var(--panel);padding:11px 4px 9px;text-align:center;min-width:0}.kanji-tile:hover{background:var(--bg);border-color:#a0c5bc;transform:translateY(-2px)}.kanji-tile.selected{border:2px solid var(--accent);background:var(--soft);padding:10px 3px 8px}.kanji-tile .symbol{font-size:43px;font-weight:500;line-height:1.35;letter-spacing:0}.kanji-tile .ko{font-size:13px;color:var(--muted);line-height:1.3;text-overflow:ellipsis;white-space:nowrap;max-width:100%;overflow:hidden}.tile-check{position:absolute;top:6px;right:7px;color:var(--success);font-size:14px;font-weight:800}.tile-fav{position:absolute;top:5px;left:7px;color:#c08327;font-size:14px}.tile-due{position:absolute;bottom:6px;right:6px;width:7px;height:7px;border-radius:50%;background:#d9855f}.detail{position:sticky;top:20px;overflow:hidden}.detail-top{padding:19px 22px 15px;border-bottom:1px solid var(--line);display:flex;justify-content:space-between;align-items:center}.level-label{background:var(--soft);color:var(--accent);padding:4px 9px;border-radius:7px;font-size:13px;font-weight:800}.detail-top .star{font-size:21px;background:none;border:1px solid var(--line);border-radius:9px;height:36px;width:36px;color:#ad7a2e}.detail-hero{display:flex;align-items:center;gap:17px;padding:22px}.kanji-art{width:104px;height:104px;border-radius:13px;background:var(--bg);border:1px solid var(--line);display:grid;place-items:center;flex:none;font-size:76px;font-weight:500;line-height:1;position:relative;isolation:isolate}.kanji-art:before,.kanji-art:after{content:\"\";position:absolute;z-index:-1;background:var(--line)}.kanji-art:before{height:1px;width:100%;top:50%}.kanji-art:after{width:1px;height:100%;left:50%}.detail-hero h2{font-size:23px;letter-spacing:-.04em;margin:0 0 9px}.detail-hero p{color:var(--muted);font-size:14px;margin:0}.detail-main{padding:0 22px 22px}.reading{padding:14px 0;border-top:1px solid var(--line)}.reading label,.section-label{display:block;font-size:13px;font-weight:750;color:var(--muted);margin-bottom:5px}.reading p{margin:0;font-size:18px;font-weight:650;line-height:1.65;overflow-wrap:anywhere}.readline{display:flex;justify-content:space-between;align-items:start;gap:7px}.readline button,.audio{border:1px solid var(--line);background:var(--panel);border-radius:8px;width:33px;height:33px;flex:none;font-size:16px;color:var(--accent)}.readline button:disabled{opacity:.4;cursor:default}.examples{display:grid;gap:7px;margin-top:8px;margin-bottom:20px}.word-card{padding:12px;background:var(--bg);border:1px solid var(--line);border-radius:10px;display:flex;align-items:center;justify-content:space-between;gap:8px}.word-card b{font-size:20px;display:block;line-height:1.3}.word-card .kana{font-size:14px;color:var(--accent);font-weight:650;display:block}.word-card small{font-size:13px;color:var(--muted)}.detail-action{display:grid;grid-template-columns:1fr 1fr;gap:8px}.detail-nav{display:flex;justify-content:space-between;margin-top:14px}.detail-nav .btn{min-height:37px}.muted{color:var(--muted)}.empty{padding:40px 20px;text-align:center;color:var(--muted)}.empty h3{color:var(--ink);margin:0 0 5px}.empty .btn{margin-top:12px}.practice{max-width:800px;margin:0 auto}.practice-controls{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:16px}.practice-controls .btn{font-size:14px}.practice-card{padding:26px 28px}.progress-line{display:flex;justify-content:space-between;align-items:center;color:var(--muted);font-size:14px;margin-bottom:10px;gap:20px}.practice-card .track{margin:0 0 22px}.flash-face{text-align:center;display:flex;min-height:310px;flex-direction:column;justify-content:center;align-items:center;padding:20px 10px;gap:7px;border:1px solid var(--line);border-radius:14px;background:var(--bg);cursor:pointer}.flash-symbol{font-size:110px;font-weight:500;line-height:1.35}.flash-answer h2{font-size:26px;margin:8px 0}.flash-answer p{font-size:17px;margin:5px 0}.flash-answer .reading-small{color:var(--muted);font-size:14px}.flash-reveal{margin-top:20px;text-align:center;display:flex;gap:10px}.flash-reveal .btn{flex:1;white-space:normal;min-height:48px}.quiz-title{font-size:19px;font-weight:700;margin:0;text-align:center}.quiz-symbol{font-size:92px;text-align:center;font-weight:500;line-height:1.4;margin:10px 0 20px}.quiz-choices{display:grid;grid-template-columns:1fr 1fr;gap:12px}.choice{padding:15px;border:1px solid var(--line);border-radius:12px;background:var(--panel);text-align:left;display:flex;gap:10px;align-items:center;white-space:normal;font-size:17px;min-height:65px}.choice:hover:not(:disabled){border-color:var(--accent);background:var(--soft)}.choice .letter{display:grid;place-items:center;width:25px;height:25px;border-radius:6px;border:1px solid var(--line);font-size:13px;color:var(--muted);flex:none}.choice.correct{border-color:var(--success);background:var(--soft);color:var(--success)}.choice.incorrect{border-color:var(--red);background:var(--redsoft);color:var(--red)}.choice:disabled{cursor:default}.feedback{border-radius:12px;background:var(--bg);border:1px solid var(--line);padding:16px;margin-top:18px}.feedback h3{margin:0 0 4px}.feedback p{margin:5px 0}.feedback .btn{margin-top:12px}.settings-row{display:flex;flex-wrap:wrap;gap:10px;align-items:end;margin-bottom:18px}.settings-row label{flex:1;min-width:150px;display:grid;gap:6px;color:var(--muted);font-size:14px}.settings-row select{width:100%;border:1px solid var(--line);border-radius:10px;padding:10px;background:var(--panel);font-size:16px;color:var(--ink)}.quiz-config{padding:25px}.quiz-config h2{margin:0 0 8px;font-size:22px}.quiz-config p{margin:0 0 24px}.table-wrap{overflow:auto}.stats-table{width:100%;border-collapse:collapse}.stats-table th,.stats-table td{padding:15px 18px;text-align:left;border-bottom:1px solid var(--line);font-size:14px;white-space:nowrap}.stats-table th{color:var(--muted);font-size:13px}.stats-table tr:last-child td{border-bottom:0}.stats-table .track{min-width:80px;margin:0}.stats-title{padding:18px 20px;border-bottom:1px solid var(--line);font-weight:750}.result-score{text-align:center;padding:30px 0}.result-score strong{font-size:66px;line-height:1;display:block;color:var(--accent);margin:20px 0}.result-score p{color:var(--muted)}.result-actions{display:flex;justify-content:center;gap:12px;flex-wrap:wrap}.result-list{margin-top:18px;display:grid;gap:8px}.result-row{border:1px solid var(--line);border-radius:10px;background:var(--bg);padding:10px 15px;display:flex;align-items:center;justify-content:space-between;gap:8px}.result-row .jp{font-size:27px}.result-row .ok{color:var(--success)}.result-row .bad{color:var(--red)}.toast{position:fixed;bottom:24px;left:50%;transform:translate(-50%,20px);background:#142d36;color:#fff;z-index:1000;border-radius:10px;padding:11px 18px;opacity:0;pointer-events:none;transition:opacity .2s,transform .2s;font-size:14px;max-width:90%;text-align:center}.toast.show{opacity:1;transform:translate(-50%,0)}footer{max-width:1500px;margin:auto;padding:15px 32px 28px;font-size:13px;color:var(--muted)}footer a{color:var(--accent)}dialog{border:1px solid var(--line);border-radius:16px;background:var(--panel);color:var(--ink);padding:25px;width:min(440px,90vw)}dialog::backdrop{background:#142d3680}dialog h2{margin:0 0 20px}dialog .close{position:absolute;right:17px;top:17px;font-size:24px}dialog label{display:grid;gap:8px;font-size:14px}dialog input[type=number]{border:1px solid var(--line);padding:10px;border-radius:10px;background:var(--bg)}.setting-actions{display:flex;gap:8px;margin:18px 0}.setting-actions .btn{flex:1}.detail .close-detail{display:none}.overlay{display:none}\n[data-theme=dark]{--bg:#17242c;--panel:#20333e;--ink:#f0f5f6;--muted:#b0c1ca;--line:#37515d;--accent:#79c9b8;--accent-dark:#5cae9c;--soft:#284b49;--sidebar:#101e28;--side-ink:#d5e1e5;--shadow:0 8px 25px #00000014;--red:#f2aba6;--redsoft:#4e3036;--success:#99e1b4}.dark-mode .primary,.dark-mode .tab.active{color:#142f31}.dark-mode .tab.active small{color:#254c48}\n@media(max-width:1100px){.shell{grid-template-columns:210px minmax(0,1fr)}.content{padding:23px}.topbar{padding:0 23px}.workspace{grid-template-columns:minmax(0,1fr) 300px;gap:14px}.detail-hero{padding:18px;gap:12px}.detail-top,.detail-main{padding-left:18px;padding-right:18px}.kanji-art{width:90px;height:90px;font-size:66px}.kanji-grid{grid-template-columns:repeat(auto-fill,minmax(85px,1fr));gap:8px;padding:0 14px 14px}.kanji-tile{min-height:100px}.catalog-head{padding:14px}.catalog-sub{padding:12px 14px}}\n@media(max-width:900px){.shell{display:block}.sidebar{position:fixed;left:0;top:0;bottom:0;z-index:100;width:245px;transform:translateX(-100%);transition:transform .2s}.sidebar.open{transform:translateX(0);box-shadow:0 0 0 100vmax #132a3755}.mobile-menu{display:grid;flex:none}.crumb{flex:1}.topbar{height:60px;padding:0 18px}.content{padding:20px 18px}.date{display:none}.detail{position:sticky;top:12px}.intro h1{font-size:26px}}\n@media(max-width:650px){.content{padding:17px 12px}.topbar{padding:0 12px}.intro{align-items:start;flex-direction:column;gap:12px;margin-bottom:17px}.intro h1{font-size:25px}.intro p{font-size:14px}.intro .btn{width:100%}.summary{gap:7px;grid-template-columns:1.25fr 1fr 1fr;margin-bottom:17px}.stat-card{padding:12px 10px;border-radius:11px}.stat-card small{font-size:12px}.stat-number{font-size:23px}.stat-number span{font-size:13px}.stat-card p{font-size:11px}.tabs{gap:5px;flex-wrap:nowrap;overflow:auto;margin-bottom:12px}.tab{padding:8px 11px;font-size:14px;flex:none;gap:5px}.tab small{font-size:11px}.workspace{grid-template-columns:1fr}.detail{position:fixed;inset:auto 0 0;z-index:200;max-height:90vh;overflow:auto;border-radius:20px 20px 0 0;box-shadow:0 -8px 40px #0004;display:none}.detail.sheet-open{display:block}.detail .close-detail{display:grid;place-items:center;border:1px solid var(--line);border-radius:9px;background:var(--panel);width:36px;height:36px;font-size:22px;margin-left:8px}.detail-top div:last-child{display:flex}.overlay.show{display:block;position:fixed;inset:0;background:#0005;z-index:199}.kanji-grid{grid-template-columns:repeat(auto-fill,minmax(75px,1fr));gap:7px;padding:0 10px 13px}.kanji-tile{min-height:91px}.kanji-tile .symbol{font-size:36px}.kanji-tile .ko{font-size:12px}.catalog-sub{font-size:12px;padding:10px 12px}.toolbar{gap:6px}.toolbar select{font-size:13px;max-width:140px}.toolbar .btn{font-size:13px}.practice-card{padding:17px 13px}.flash-face{min-height:280px}.flash-symbol{font-size:90px}.quiz-choices{grid-template-columns:1fr}.choice{min-height:53px;padding:11px}.quiz-symbol{font-size:78px;margin-bottom:12px}.quiz-config{padding:18px}.settings-row label{min-width:110px}.date,.crumb span{display:none}.crumb{font-size:0}.crumb b{font-size:14px}footer{padding:12px;font-size:12px}.result-actions .btn{flex:1}}\n.hint{padding:12px 13px;background:var(--soft);border-radius:10px;margin:0 0 16px}.hint .section-label{color:var(--accent);margin:0 0 4px}.hint p{font-size:14px;margin:0;line-height:1.6}.hint + .detail-action{margin-top:6px}\nmain{min-width:0}.detail{max-height:calc(100dvh - 42px);overflow-y:auto;scrollbar-width:thin;overscroll-behavior:contain}.detail-top{position:sticky;top:0;background:var(--panel);z-index:3;padding:12px 17px}.detail-main{padding:0 17px 12px}.detail-hero{padding:16px 17px}.detail-hero h2{word-break:keep-all;overflow-wrap:anywhere}.detail-action{position:sticky;bottom:0;padding:10px 0;background:var(--panel);box-shadow:0 -6px 9px var(--panel)}.reading{padding:10px 0}.examples{margin-bottom:4px}.word-card b{overflow-wrap:anywhere}.sentences{margin:4px 0 18px;text-align:left}.sentences article{border-left:3px solid var(--accent);padding:4px 0 4px 12px;margin:12px 0;overflow-wrap:anywhere}.sentences b{font-size:17px;line-height:1.65;font-weight:600}.sentences mark{background:var(--soft);color:var(--accent);font-weight:800}.sentences .kana{font-size:14px;color:var(--accent);margin:5px 0}.translation{font-size:15px;word-break:keep-all}.practice-card .sentences{margin-top:22px}.detail .detail-nav{margin-top:0}.quiz-symbol{overflow-wrap:anywhere;font-size:clamp(34px,7vw,74px)}.choice{overflow-wrap:anywhere}.kanji-tile .ko{font-size:14px}.detail .word-card small{font-size:14px}.side-level{padding:7px 10px}.sidebar{padding-top:20px}.side-bottom{padding-top:14px}.levels-label{margin-top:18px}.brand{padding-bottom:18px}.tabs{scrollbar-width:thin}.flash-answer{overflow-wrap:anywhere}.practice-controls select{max-width:100%}footer{line-height:1.9}footer details{margin-top:6px}footer summary{cursor:pointer}\n@media(min-width:1150px){.workspace{grid-template-columns:minmax(0,1fr) 370px}.kanji-grid{grid-template-columns:repeat(auto-fill,minmax(92px,1fr))}}\n@media(max-width:650px){.detail{max-height:88dvh}.detail-action{bottom:-1px}.kanji-tile .ko{font-size:12px}.tabs{flex-wrap:wrap}.tab{padding:7px 9px}.settings-row select{min-width:0}.detail-main{padding-bottom:env(safe-area-inset-bottom,12px)}}\n\n.mobileHaru{display:none}\n#round input,.verb input[type=number]{font:inherit;font-size:16px;color:var(--ink);background:var(--panel);border:1px solid var(--line);padding:10px;border-radius:10px;max-width:100%}\n#round input{width:100%;margin:12px auto}\n#upgrade{position:fixed;top:calc(12px + env(safe-area-inset-top));right:12px;z-index:1000}\n@media(max-width:780px){\n.mobileHaru{position:fixed;display:flex;inset:auto 0 0;background:var(--panel);border-top:1px solid var(--line);padding:6px env(safe-area-inset-right) calc(6px + env(safe-area-inset-bottom)) env(safe-area-inset-left);z-index:18}\n.mobileHaru button{height:44px;flex:1;border:none;border-radius:10px;color:var(--accent);font-weight:700;background:transparent}\n.mobileHaru button:active{background:var(--soft)}\nbody{padding-bottom:calc(80px + env(safe-area-inset-bottom))}\n}\n.jpText ruby{font-size:var(--jp,1em)}\n.jpText ruby rt{font-size:var(--rt,.53em)}\n#settings{max-height:88dvh;overflow-y:auto}\n#extras textarea{width:100%;font:inherit;color:inherit;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:10px}\n#extras a,footer a{color:var(--accent)}\n#extras details, #mainContent .verb details{margin:12px 0}\n#extras summary,.verb summary{cursor:pointer;padding:10px 0}\n.pauseHaru{position:fixed;z-index:95;right:10px;bottom:calc(15px + env(safe-area-inset-bottom))}\n.pauseHaru[hidden]{display:none!important}\n@media(max-width:780px){body .playing{bottom:calc(76px + env(safe-area-inset-bottom));max-width:64vw;left:36%;overflow:hidden;text-overflow:ellipsis}.pauseHaru{bottom:calc(76px + env(safe-area-inset-bottom))}.verb .face{padding:20px 12px}#mainContent .verb strong{overflow-wrap:anywhere}.mobileHaru button{font-size:16px}button[data-device]{width:auto!important;max-width:100%;font-size:14px;padding:4px;white-space:normal}.pitch{max-width:100%;overflow:auto}body:has(.sheet-open) .mobileHaru{display:none}}\n\n#home15{width:min(94vw,520px);max-height:84dvh;overflow:auto;background:var(--panel);color:var(--ink);border:1px solid var(--line);border-radius:20px;padding:18px}#home15 section{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}#home15 .primary{grid-column:span 2}#home15 button,button.audio,button[data-speak]{min-height:44px;min-width:44px}#home15::backdrop{background:#12211f77}#home15 small{display:block;margin-top:14px}\n@media(max-width:780px){.desktop15,.focus15 header,.focus15 footer{display:none}.focus15 .content{padding-top:calc(env(safe-area-inset-top) + 10px)}}\n\n/* Compact expression and conjugation views */\n.course9 .tools>*,.course9 .strip>*,.verb .strip>*,.exStudy,.formFold,.formFold .strip>*{min-width:0;max-width:100%}\n.course9 .tools input[type=search]{flex:1 1 11rem}\n#stage9 .strip h1{line-height:1.8;margin:0}\n.formFold>summary{cursor:pointer;font-size:1.08rem;font-weight:700;padding:15px 0;color:var(--accent)}\n.formFold>summary::after{content:'펼치기';float:right;font-size:.85rem;font-weight:500}\n.formFold[open]>summary::after{content:'접기'}\n#deck .formFold .forms,.grid9{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}\n#deck .forms>div,.grid9 .form9{min-width:0;padding:12px;border:1px solid var(--line);border-radius:14px;overflow-wrap:anywhere;background:var(--panel)}\n.formFold .strip{gap:6px;margin:5px 0;flex-wrap:wrap}\n.formFold strong,.formFold .full-ja,.formFold .seg-ja{max-width:100%;overflow-wrap:anywhere;white-space:normal}\n.readingClips{display:flex;gap:6px;flex-wrap:wrap;margin:5px 0}\n.spaceJa .piece+.piece{margin-inline-start:.32em}\n.exHead .jpText .piece{max-width:100%;white-space:normal;overflow-wrap:anywhere}\n.exHead>.audio,.formFold [data-speak]{flex-shrink:0}\n#customStudy{background:var(--panel);color:var(--ink);border:1px solid var(--line);border-radius:20px;padding:clamp(14px,4vw,26px);width:min(94vw,580px);max-height:86dvh;overflow:auto;overflow-wrap:anywhere;overscroll-behavior:contain}\n#customStudy::backdrop{background:#12211f80}\n#customStudy h2{font-size:1.3rem;margin:6px 0 16px}\n#customStudy .choices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-block:12px}\n#customStudy :is(input,select){width:100%;font:inherit;font-size:16px;color:inherit;background:var(--panel);border:1px solid var(--line);border-radius:10px;min-height:44px;padding:8px;margin-top:4px}\n#customStudy .btn{white-space:normal;min-height:44px;max-width:100%;overflow-wrap:anywhere}\n#customStudy .prompt{font-size:1.35rem;line-height:1.7}\n#customStudy .studyNote{border-top:1px solid var(--line);padding-top:12px;line-height:1.8}\n#customStudy [data-close-study]{float:right;margin-left:8px}\n@media(max-width:780px){\n .course9 .tools,.course9 .strip{margin:10px 0;gap:7px}\n .course9 .tools :is(select,input){flex:1 1 36%}\n .course9 .tools input[type=search]{flex-basis:100%}\n #tabs9{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}\n #stage9,.verb .forms>div{padding:12px}\n #stage9 h1{font-size:1.55rem}\n #stage9 :is(h2,h3){font-size:1.12rem;line-height:1.65}\n .course9 :is(.btn,summary),.verb :is(.btn,summary),.readingClips .btn{min-height:44px;white-space:normal}\n .course9 summary{padding-block:11px}\n .course9 .btn,.verb .btn{padding:8px 11px}\n .verb .strip{flex-wrap:wrap}\n .verb :is(input,select,textarea),#stage9 input{min-width:0;max-width:100%;font-size:16px}\n .verb,.course9,.exStudy,.verb .forms,.verb .face,.course9 .analyse{overflow-wrap:anywhere;min-width:0}\n .course9 [lang=ja],.verb [lang=ja]{white-space:normal;word-break:normal;overflow-wrap:anywhere}\n .exStudy .jpText .piece{line-height:2.15}\n .course9 .exStudy{padding-block:10px}\n}\n@media(max-width:519px){\n #deck .formFold .forms,.grid9{grid-template-columns:minmax(0,1fr)}\n #customStudy .answers{grid-template-columns:minmax(0,1fr)}\n}\n@media(max-width:359px){#customStudy .choices{grid-template-columns:minmax(0,1fr)}}\r\n\n#customStudy [hidden],#tabs9 button[hidden]{display:none!important}\n#customStudy #respond{margin:12px 0}\n#customStudy .prompt{word-break:keep-all;overflow-wrap:anywhere}\n#customStudy .studyNote:empty{display:none}\n#customStudy form button{margin-top:8px}\n.formFold .strip button[data-speak]{min-width:44px}\n\nhtml:root,html:root[data-theme=light]{\n --navy:#25344B;--ivory:#F8F2E6;--vermilion:#B73E45;--blue:#DCE4F0;--sand:#D4C9B3;--paper:#E9DFCD;--rose:#EAD9D6;--leaf:#E3E7D9;\n --bg:#f8f2e6;--ink:#1d2c43;--panel:#fffdf8;--line:#dfd6c8;--muted:#625e5b;--soft:#eee7d9;--accent:#25344b;--accent-dark:#17263e;--red:#b73e45;--redsoft:#f8e6e2;--sidebar:#25344b;--success:#38684d;--shadow:0 3px 8px #4b372009;--radius:17px;--grid:#25344b20;--hot:#b73e45;color-scheme:light}\nhtml:root[data-theme=dark],html[data-theme=dark] body.dark-mode{\n --bg:#131e30;--panel:#202f46;--ink:#fff6e7;--line:#43536b;--soft:#33435c;--muted:#c2cada;--red:#ff9c98;--hot:#ffaaa4;--redsoft:#54303d;--accent:#dce4f0;--accent-dark:#fff7eb;--grid:#fff3dc25;--success:#abe2bf;--sidebar:#19283f;color-scheme:dark}\nhtml body{font-family:Pretendard,\"Malgun Gothic\",sans-serif;color:var(--ink);background:var(--bg);word-break:keep-all;overflow-wrap:anywhere;letter-spacing:-.018em}\nhtml body [lang=ja],html .jp{font-family:\"Noto Sans JP\",Pretendard,sans-serif;word-break:normal}\nbody .shell{grid-template-columns:236px minmax(0,1fr)}\nbody .shell>main{min-width:0}\nbody .sidebar{display:flex;position:sticky;top:0;transform:none;visibility:visible;width:auto;height:100dvh;padding:30px 17px 0;background:linear-gradient(160deg,#1d2e46,#283e59);gap:34px;z-index:10}\nbody .sidebar>:not(.nLogo,.nNav,.nBottom),body .topbar :is(#menuBtn,.desktop15,.date),body .mobileHaru>:not([data-n]),body .betaLine,body.atHome #mainContent,body.atHome .course9,body.atHome .crumb,#noteHome[hidden]{display:none!important}\n.nLogo,.nNav button,.nSection button,.nCards button,.nActions button,.nLinks button{border:0;color:inherit;background:none;display:flex;align-items:center;gap:10px;text-align:left;padding:0}\n.nLogo{font-size:21px;color:var(--ink);letter-spacing:-.055em;white-space:nowrap}\n.nLogo b{font-weight:810}\n.nLogo span{color:var(--hot)}\n.sidebar .nLogo{color:#fff9ee}\n.sidebar .nLogo span{color:#ffaaa2}\n.ni{width:23px;height:23px;flex:none}\n.nNav{display:grid;gap:7px}\n.nNav button{padding:16px 19px;gap:18px;border-radius:13px;color:var(--ivory);font-size:17px;font-weight:600}\n.nNav button:hover,.nNav button[aria-current=page]{background:#ffffff20;box-shadow:inset 0 0 0 1px #ffffff19}\n.nBottom{margin:auto -17px 0;padding:0 30px 162px;background:url('./assets/pagoda.svg') bottom center/100% auto no-repeat;color:#c1cedf;font-size:14px;line-height:1.7}\nbody .topbar{display:flex;position:relative;justify-content:space-between;padding:18px clamp(18px,4vw,66px);background:transparent;border:none;min-height:74px;height:auto;gap:10px}\nbody .topbar .nLogo{display:none}\nbody .topbar .top-actions{display:flex;gap:8px;margin-left:auto}\nbody .btn,body .icon-button,body button.audio{border-radius:12px;color:var(--ink);background:var(--panel);border:1px solid var(--line);min-height:44px}\nbody .btn:hover,body .icon-button:hover,body button.audio:hover{background:var(--soft)}\nbody .btn.primary,body .btn.primary:hover,body .btn.active,#tabs9 .primary,body button[data-v].primary{background:#293e59;color:#fff9ef;border-color:#526780}\nbody #settingsBtn{display:grid;place-items:center;width:44px}\nbody .content,body footer,#noteHome{max-width:1180px;margin-inline:auto;width:100%;padding-inline:clamp(20px,4vw,66px)}\n#noteHome{max-width:1130px;padding-block:5px 64px}\n#noteHome h1{font-size:clamp(28px,2.55vw,38px);line-height:1.2;letter-spacing:-.05em;font-weight:820;margin:0 0 9px}\n#noteHome h1 span{font-size:.82em}\n#noteHome h2{font-size:23px;letter-spacing:-.04em;font-weight:780;margin:34px 0 14px}\n.nHello{position:relative;padding:0 0 26px}\n.nHello:after{content:\"\";position:absolute;right:0;bottom:-6px;width:32%;height:100%;background:url('./assets/bloom.svg') no-repeat right bottom/contain;pointer-events:none}\n.nHello p{margin:0;font-size:17px;color:var(--muted)}\n.nGoal,.nActions,.nCards,.nLinks,.nStats{display:grid;gap:16px}\n.nGoal{grid-template-columns:minmax(0,1fr) minmax(148px,21%) minmax(148px,21%)}\n.nGoal section,.nGoal aside,.nActions button,.nCards button,.nLinks button,.nStats>div{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius);box-shadow:0 3px 1px #523d1a06,0 6px 12px #493b2d04}\n.nGoal section{padding:24px 26px;background:linear-gradient(120deg,#1e3049,#304964);color:#fff9ef;border-color:#31425a}\n.nGoal section>div:first-child,.nSection,.nCards span,.nStats li,.nStats p,.themeRow{display:flex;align-items:center;justify-content:space-between;gap:10px}\n.nGoal b{font-size:18px}\n.nGoal strong{font-size:24px;line-height:1.25;font-weight:800}\n.nGoal small{font-size:14px;font-weight:550;color:#ecedf0;margin-left:4px;white-space:nowrap}\n.nTrack{background:#ffffff4a;border-radius:15px;overflow:hidden;height:13px;margin-top:19px;box-shadow:inset 0 1px 3px #0002}\n.nTrack i{display:block;height:100%;background:var(--ivory);border-radius:15px}\n.nGoal aside{display:flex;align-items:center;justify-content:center;gap:14px;font-weight:650}\n.nGoal aside strong{display:block;font-size:28px}\n.nGoal aside:first-of-type strong{color:var(--hot)}\n.nGoal aside svg{width:32px;height:38px}\n.nSection{margin:34px 0 14px}\n#noteHome .nSection h2{margin:0}\n.nSection button{font-size:15px;font-weight:650;gap:3px;min-height:40px;color:var(--hot)}\n.nSection svg,.nCards .ni,.nLinks .ni{width:18px}\n.nCards{grid-template-columns:repeat(4,minmax(0,1fr))}\n.nCards button{display:block;background:var(--paper);padding:15px 22px 19px;border-color:#25344b16;color:#17283f}\n.nCards button:nth-child(2){background:var(--blue)}\n.nCards button:nth-child(3){background:var(--rose)}\n.nCards button:nth-child(4){background:var(--leaf)}\n.nCards button:hover,.nActions button:hover,.nLinks button:hover{transform:translateY(-2px);box-shadow:0 5px 13px #25344b15}\n.nCards strong{display:block;font-size:clamp(40px,4vw,58px);font-weight:680;line-height:1.4;margin-bottom:9px}\n.nCards span{font-weight:730;font-size:18px}\n.nActions{grid-template-columns:1fr 1fr 1.35fr}\n.nActions button{justify-content:center;min-height:84px;padding:14px;font-size:18px;font-weight:720}\n.nActions button:first-child,.nActions button:nth-child(2){background:var(--navy);color:#fff9ee;border-color:#ffffff25}\n.nActions button:nth-child(2){background:var(--vermilion)}\n.nActions small{display:block;font-size:14px;font-weight:530;color:var(--muted)}\n.nLinks{grid-template-columns:repeat(3,minmax(0,1fr));margin-top:18px}\n.nLinks button{padding:20px;justify-content:space-between;font-weight:650}\n.nStats{grid-template-columns:1fr 1fr;margin-top:26px}\n.nStats>div{padding:22px}\n.nStats h3{margin:0 0 16px}\n.nStats ul{list-style:none;padding:0}\n.nStats li,.nStats p{font-size:15px;margin:0;padding:9px 0;border-bottom:1px solid var(--line)}\n.nStats h3:not(:first-child){margin-top:24px}\n.nCal{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px;text-align:center}\n.nCal span{aspect-ratio:1;border-radius:50%;display:grid;place-items:center}\n.nCal .hit{background:#436b58;color:white}\n.nCal .now{outline:2px solid var(--hot);outline-offset:-2px}\nbody footer{font-size:13px;line-height:1.8;color:var(--muted);padding-block:24px 104px;border-top:1px solid var(--line);background:none}\nbody.atHome footer{margin-top:8vh}\nbody dialog,body #settings,body .listen,body .face,body .panel,body .verb .face,body #wordDeck,body #wcard{background:var(--panel);color:var(--ink);border-color:var(--line)}\nbody dialog::backdrop{background:#17283f70}\nbody :is(input,select,textarea){background:var(--panel);color:var(--ink);border-color:var(--line)}\n.themeRow{padding:10px 0}\n.themeRow select{padding:8px;border-radius:10px}\nbody .formFold>summary,body .course9 summary,body summary{cursor:pointer}\nbody .course9 .tools{gap:8px}\nbody .course9 .form9,body #deck .forms>div{background:var(--bg)}\nbody .verb .face strong,body #stage9 h1,body #wcard h1{font-size:clamp(27px,3vw,42px);line-height:1.8}\nbody .piece,body .exHead .jpText{color:var(--ink)}\nbody #customStudy,body #settings{border-radius:20px}\nbody #customStudy>.btn,body #customStudy .choices button{border-radius:12px}\nbody #customStudy form>.primary{width:100%;margin-top:15px}\nbody #customStudy label{font-weight:640}\nbody .playing{background:#25344b;color:#fff}\nbody .detail .kanji-art{background-color:var(--bg);color:var(--ink)}\n.nInk{padding-block:15px}\n.nInk summary{list-style:none;color:var(--hot);background:var(--redsoft);padding:12px 15px;border-radius:12px;font-weight:700;min-height:44px}\n.nInk summary:after{content:'＋';float:right}\n.nInk details[open]>summary:after{content:'−'}\n.nInk details{margin:10px 0}\n.nInk section{padding-top:10px;text-align:center}\n.nPaper{aspect-ratio:1;max-width:380px;border-radius:14px;border:1px solid var(--line);margin:12px auto;position:relative;background-color:var(--panel);background-image:linear-gradient(var(--grid) 1px,transparent 1px),linear-gradient(90deg,var(--grid) 1px,transparent 1px);background-size:25% 25%;overflow:hidden}\n.nPaper>svg{position:absolute;inset:0;width:100%;height:100%}\n.nPaper>span:not([hidden]){display:grid;position:absolute;inset:0;place-items:center;font-size:80cqw;opacity:.12;line-height:1}\n.nPaper{container-type:inline-size}\n.nPaper span+svg{touch-action:none;cursor:crosshair;stroke:var(--hot);stroke-width:6;stroke-linecap:round;stroke-linejoin:round;fill:none}\n.nNums{font:700 7px Pretendard,sans-serif;fill:var(--hot);paint-order:stroke;stroke:var(--panel);stroke-width:1.25}\n.inkTools{display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:center;padding-top:12px}\n.inkTools label{font-size:14px}\n@media(max-width:1100px){\nbody .shell{grid-template-columns:202px minmax(0,1fr)}\nbody .sidebar{padding-inline:12px}\n.sidebar .nLogo{font-size:18px;gap:6px}\n.nGoal{grid-template-columns:1fr 1fr;gap:10px}\n.nGoal section{grid-column:1/-1}\n.nGoal aside{padding:10px}\n.nGoal aside strong{font-size:21px}\n.nCards button{padding:14px}\n.nCards span{font-size:16px}\n.nActions button{font-size:16px}\n}\n@media(max-width:900px){\nbody .shell{display:block}\nbody .shell>.sidebar{display:none}\nbody .topbar{display:flex!important;padding:calc(8px + env(safe-area-inset-top)) 4% 8px;min-height:65px;gap:5px}\nbody .topbar .nLogo{display:flex;font-size:19px;gap:6px}\n.topbar .nLogo img{width:37px;height:37px}\nbody .topbar .crumb{display:none}\nbody .mobileHaru{position:fixed;inset:auto 0 0;display:flex;z-index:18;border-top:1px solid var(--line);background:var(--panel);padding:5px env(safe-area-inset-right) calc(5px + env(safe-area-inset-bottom)) env(safe-area-inset-left)}\nbody .mobileHaru [data-n]{display:flex;flex:1;align-items:center;justify-content:center;flex-direction:column;gap:3px;font-size:12px;height:54px;min-width:0;background:none;border:0;color:var(--muted);border-radius:12px}\nbody .mobileHaru [aria-current=page]{color:var(--ink);font-weight:800;background:var(--soft)}\nbody:has(.sheet-open) .mobileHaru{display:none}\nbody .content,body footer,#noteHome{padding-inline:4%}\nbody main{padding-bottom:calc(70px + env(safe-area-inset-bottom))}\nbody{padding-bottom:0}\n.nStats{grid-template-columns:1fr}\nbody .topbar .btn{font-size:14px;padding:7px}\nbody .topbar .top-actions{gap:5px}\nbody .topbar #sound{font-size:0;width:42px}\nbody .topbar #sound:before{content:'♫';font-size:18px}\n}\n@media(max-width:680px){\n#noteHome{padding-block:18px 30px}\n#noteHome h1{font-size:24px;margin-bottom:6px}\n#noteHome h2{font-size:19px;margin:22px 0 11px}\n.nHello{padding-bottom:18px}\n.nHello p{font-size:14px;max-width:73%}\n.nHello:after{width:30%;bottom:14px}\n.nGoal,.nActions,.nCards,.nLinks{gap:10px;grid-template-columns:repeat(2,minmax(0,1fr))}\n.nGoal section{padding:15px 16px}\n.nGoal b{font-size:15px}\n.nGoal strong{font-size:18px}\n.nGoal small{font-size:12px}\n.nTrack{margin-top:12px;height:10px}\n.nGoal aside{gap:10px;font-size:13px}\n.nGoal aside svg{width:24px;height:29px}\n.nGoal aside strong{font-size:18px}\n.nSection{margin:19px 0 10px}\n.nSection button{font-size:14px}\n.nCards button{padding:12px 14px;border-radius:14px}\n.nCards strong{font-size:32px;margin-bottom:3px}\n.nActions button{min-height:60px;font-size:16px;padding:10px 6px;gap:7px}\n.nActions button:last-child{grid-column:1/-1;padding:12px 16px;justify-content:flex-start}\n.nActions button:last-child svg:last-child{margin-left:auto}\n.nActions small{font-size:13px}\n.nLinks button{padding:13px;font-size:15px}\n.nStats>div{padding:16px}\nbody .topbar .nLogo{font-size:17px}\nbody.atHome footer{margin-top:5vh}\n}\n@media(max-width:359px){\n.nGoal small{display:block;text-align:right}\nbody .topbar .nLogo{font-size:15px}\nbody .topbar .nLogo img{width:32px;height:32px}\nbody .topbar .btn{font-size:13px;padding:5px}\nbody .topbar #sound{width:34px}\n.nCards span{font-size:14px}\n.nActions button{font-size:14px}\n}\n@media(max-width:299px){.nCards,.nActions,.nLinks{grid-template-columns:1fr}}\n\r\n\n.nJump{display:flex;gap:8px;margin:4px 0 12px}\n.nJump button{flex:1;min-height:44px;font-weight:700;border:1px solid var(--hot);border-radius:12px;background:var(--redsoft);color:var(--hot)}\n.nJump button+button{background:var(--vermilion);color:white;border-color:var(--vermilion)}\n.nInk details{scroll-margin:76px}\nbody footer{display:flex;flex-wrap:wrap;gap:4px 22px;align-items:flex-start}\nbody footer details[open]{flex-basis:100%}\nbody footer summary{padding:9px 0}\nbody.focus15 .shell .topbar,body.focus15 .shell footer{display:none!important}\nbody.focus15 .shell{grid-template-columns:minmax(0,1fr)}\n@media(min-width:901px){body.focus15 .shell>.sidebar{display:flex}body.focus15 .shell{grid-template-columns:202px minmax(0,1fr)}}\n@media(max-width:680px){\n #noteHome{padding-top:12px}\n #noteHome h2{margin-top:17px}\n .nHello{padding-bottom:14px}\n .nGoal section{padding-block:13px}\n .nSection{margin:12px 0 7px}\n .nActions button:last-child{padding-block:9px}\n .nCards button{padding-block:9px}\n .nHello p{max-width:76%}\n .nHello:after{width:26%}\n body .topbar #sound,body #settingsBtn,body .topbar #rubyBtn{min-width:44px;min-height:44px}\n .nSection button{min-height:44px}\n .nLogo{min-height:44px}\n}\n@media(max-width:359px){\n .nHello p{font-size:13px}\n .nGoal section{padding:12px}\n .nGoal small{display:inline}\n .nGoal b{font-size:14px}\n .nGoal strong{font-size:16px}\n .nGoal small{font-size:11px}\n}\n\n/* Keep the original conjugation nodes, labels and speaker controls. */\n.formFold{container-type:inline-size}\n#deck .formFold .forms,.formFold .grid9{gap:8px;grid-template-columns:repeat(2,minmax(0,1fr))}\n@container (max-width:305px){#deck .formFold .forms,.formFold .grid9{grid-template-columns:minmax(0,1fr)}}\nbody #deck .formFold .forms>div,body .formFold .grid9 .form9{display:block;min-width:0;padding:10px;border-radius:13px;line-height:1.45;overflow-wrap:anywhere}\nbody .formFold .strip{margin:0;gap:4px;line-height:1.35}\nbody .formFold :is(.form9,.forms>div)>button[data-speak]{float:right;display:grid;place-items:center;padding:0;margin:-6px -6px 0 2px;width:44px;height:44px;color:var(--ink);background:var(--panel)}\nbody .formFold :is(.form9,.forms>div)>small{color:var(--muted);display:block;line-height:1.35;font-size:13px}\nbody #deck .forms>div>strong,body .formFold .form9 strong{display:block;font-size:1.12rem;line-height:1.95;margin:2px 0;clear:both;max-width:100%}\nbody .formFold .form9 .strip{clear:both}\nbody .formFold :is(.forms,.grid9) :is(.full-ja,.seg-ja,.koText,p){font-size:14px;line-height:1.5;margin:2px 0}\nbody .formFold :is(.forms,.grid9) .signal{display:block;margin:2px 0 0;padding:5px 0}\nbody .formFold .pitch{margin:2px 0}\n.extraForms>summary{font-weight:700;padding:14px 4px;border-top:1px solid var(--line)}\n.extraForms>summary:after{content:'펼치기';float:right;color:var(--muted);font-size:14px}\n.extraForms[open]>summary:after{content:'접기'}\nhtml[data-theme=dark] .nCards button{background:#403c39;color:#fff3de;border-color:#60564b}\nhtml[data-theme=dark] .nCards button:nth-child(2){background:#2e415c;border-color:#495d77;color:#edf4ff}\nhtml[data-theme=dark] .nCards button:nth-child(3){background:#48343e;border-color:#77545e;color:#ffe8e7}\nhtml[data-theme=dark] .nCards button:nth-child(4){background:#2e403c;border-color:#496257;color:#e0f2dc}\nhtml[data-theme=dark] body .formFold :is(.forms>div,.form9) :is(p,small,.full-ja,.seg-ja,.signal){color:var(--muted)}\n.inkTools :is(label,button){min-height:44px;display:inline-flex;align-items:center;justify-content:center;gap:6px}\n.inkTools input{width:20px;height:20px;accent-color:var(--vermilion)}\n.nInk .nPaper span+svg{user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;overscroll-behavior:contain}\n.nInk .nPaper span{pointer-events:none}\n.nInk details:last-child[open]{padding-bottom:env(safe-area-inset-bottom)}\nbody.testing131 .shell,body.testing131 .mobileHaru,body.testing131 .pauseHaru{display:none!important}\nbody.testing131{padding:0;margin:0}\nbody.testing131 main#customStudy{box-sizing:border-box;width:min(100%,840px);margin:auto;min-height:100dvh;max-height:none;overflow:visible;border:0;background:none;padding:calc(16px + env(safe-area-inset-top)) max(16px,4%) calc(34px + env(safe-area-inset-bottom));border-radius:0}\n.testBrand{display:inline-flex;align-items:center;gap:9px;font-weight:800;letter-spacing:-.04em;font-size:18px;min-height:44px}\nmain#customStudy #p2title{margin:30px 0 16px;line-height:1.4;font-size:clamp(23px,4vw,32px);letter-spacing:-.045em;outline:none}\nmain#customStudy progress{appearance:none;display:block;width:100%;height:9px;margin:14px 0 24px;border:none;border-radius:9px;background:var(--line);color:var(--hot);accent-color:var(--hot);overflow:hidden}\nmain#customStudy progress::-webkit-progress-bar{background:var(--line)}\nmain#customStudy progress::-webkit-progress-value{background:var(--hot);border-radius:9px}\nmain#customStudy>form,main#customStudy .prompt,main#customStudy .studyNote:not(:empty){background:var(--panel);border:1px solid var(--line);border-radius:18px;padding:clamp(16px,3.5vw,30px)}\nmain#customStudy .choices{gap:16px;margin:0 0 20px}\nmain#customStudy label{display:block;min-width:0}\nmain#customStudy select,main#customStudy input{padding:12px;margin-top:7px;min-width:0;border-color:var(--line)}\nmain#customStudy small{display:block;color:var(--muted);line-height:1.65}\nmain#customStudy .prompt{font-size:clamp(24px,4vw,32px);line-height:1.65;font-weight:650;text-align:center;min-height:128px;display:grid;align-items:center;margin:16px 0}\nmain#customStudy .answers{counter-reset:choice;gap:10px;margin-top:18px}\nmain#customStudy .answers button{display:flex;align-items:center;gap:12px;padding:14px 16px;min-height:66px;line-height:1.5;font-size:19px;font-weight:550;text-align:left}\nmain#customStudy .answers button:before{counter-increment:choice;content:counter(choice);flex:none;border-radius:50%;font:600 15px/30px Pretendard,sans-serif;width:30px;text-align:center;background:var(--soft)}\nmain#customStudy .answers button:hover{border-color:var(--accent)}\nmain#customStudy .answers button:hover:before{color:var(--panel);background:var(--accent)}\nmain#customStudy .primary{width:100%;min-height:52px;font-size:17px;margin-top:14px}\nmain#customStudy #respond input{font-size:20px}\nmain#customStudy #hearStudy{min-width:124px;margin:4px auto;display:block}\nmain#customStudy #hearStudy[hidden]{display:none!important}\nmain#customStudy .studyNote strong{font-size:20px}\n@media(max-width:520px){main#customStudy .choices:not(.answers){grid-template-columns:repeat(2,minmax(0,1fr));gap:14px 9px}main#customStudy select{padding:10px 5px}main#customStudy #p2title{margin-top:22px}}\n\r\n\n/* Local C slots still call pitch() in the installed package. */\r\nbody .pitch,body .pnote,body .seg-ja{display:none!important}\r\nbody .jpText ruby{ruby-align:center;ruby-position:over;white-space:nowrap;margin:0;padding:0 .035em}\r\nbody .jpText ruby rt{letter-spacing:normal;text-align:center;line-height:1.15}\r\nbody .jpText .piece{vertical-align:baseline;overflow:visible}\r\nbody .read131{font:400 14px/1.5 Pretendard,sans-serif}\r\nbody .read131 button{border:0;background:transparent;color:var(--muted);text-decoration:underline;text-underline-offset:3px;padding:6px 8px;cursor:pointer}\r\nbody:not(.no-ruby) .read131,body:not(.no-ruby) .kana:has(.read131){display:none!important}\r\nbody .read131 span:not([hidden]),.kana131{font-family:'Noto Sans JP',sans-serif}\r\nbody .formFold :is(.forms>div,.form9)>:is(b,small){font-size:14px;line-height:1.3;display:flex;min-height:32px;align-items:center;color:var(--ink)}\r\nbody #deck .forms>div>strong,body .formFold .form9>strong{display:block;font-size:1.18rem;line-height:1.95;margin:4px 0 0;clear:both;overflow-wrap:anywhere}\r\nbody .formFold :is(.forms>div,.form9)>.koText{display:block;font-weight:550;color:var(--ink);line-height:1.45}\r\nbody .formFold details.formInfo{margin:3px 0 0;padding:0;border:0;background:transparent}\r\nbody .formFold .formInfo summary{font:500 13px/32px Pretendard,sans-serif;cursor:pointer;padding:0;color:var(--muted)}\r\nbody .formFold .formInfo summary:after{content:none}\r\nbody .formFold .formInfo p{color:var(--ink);margin:5px 0;overflow-wrap:anywhere}\r\nhtml[data-theme=dark] body .jpText ruby rt{color:#f8c6b2}\r\nhtml[data-theme=dark] body .formFold .formInfo summary{color:#dce4f0}\r\ndialog.exit131{width:min(390px,90vw);padding:22px;background:var(--panel);color:var(--ink);border:1px solid var(--line);border-radius:18px}\r\ndialog.exit131::backdrop{background:#101c30a6}\r\n.exit131 h2{margin-top:0;font-size:21px}\r\n.exit131 form{display:flex;gap:8px;flex-wrap:wrap}\r\n.exit131 button{flex:1 0 auto;min-height:46px}\r\nmain#customStudy .studyNote{overflow-wrap:anywhere}\r\nmain#customStudy .studyNote dl{display:grid;grid-template-columns:auto 1fr;gap:7px 16px;margin:12px 0}\r\n.studyNote dt{color:var(--muted);font-size:14px}\r\n.studyNote dd{margin:0;font-weight:600}\r\n.studyNote .right131{color:#236746}\r\n.studyNote .wrong131{color:#ae303e}\r\nhtml[data-theme=dark] .studyNote .right131{color:#abe5c4}\r\nhtml[data-theme=dark] .studyNote .wrong131{color:#ffb7b5}\r\n\r\n#mainContent #deck .formFold .formInfo,body #stage9 .formFold .formInfo{margin:0;padding:0;border:none}\r\n#mainContent #deck .formFold .formInfo summary,body #stage9 .formFold .formInfo summary{min-height:36px;padding:0;line-height:36px}\r\nbody #deck .formFold .forms>div,body .formFold .grid9 .form9{padding-bottom:3px}\r\nbody #deck .formFold .forms>div>strong,body #stage9 .formFold .form9>strong{margin:0;line-height:1.8}\r\nbody .formFold .formInfo[open]{padding-bottom:5px}\r\nbody .formFold .formInfo[open] .signal{min-height:44px}\r\nbody .read131 button{min-height:40px}\r\nbody .word-card .kana:has(.read131){white-space:normal;overflow-wrap:anywhere}\n\n#noteHome .nSection:has([data-go=list]){margin:0 0 8px;gap:8px;align-items:center;flex-wrap:wrap}\n#noteHome .nSection:has([data-go=list]) h2{margin:0;font-size:18px}\n#noteHome .nSection [data-go=list]{padding:6px 10px}\n#noteHome>select.btn{width:100%;min-width:0;margin:0 0 10px;font-size:16px}\n#noteHome .detail-hero,#noteHome .detail-main>p,#noteHome .relatedCard{\n background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:14px;margin:0;min-width:0;word-break:keep-all;overflow-wrap:anywhere;line-height:1.6}\n#noteHome .detail-hero{display:grid;grid-template-columns:minmax(0,1fr);text-align:center;gap:6px;align-items:center}\n#noteHome .detail-hero>*{min-width:0;margin:0}\n#noteHome .detail-hero h1{font-size:clamp(26px,8vw,36px);line-height:1.45;letter-spacing:0;word-break:normal;padding:3px 0}\n#noteHome .detail-hero[data-area=k] h1{font-size:48px;line-height:1.2}\n#noteHome .detail-hero[data-area=t] h1,#noteHome .detail-hero[data-area=g] h1{font-size:22px}\n#noteHome .detail-hero rt{font-size:15px;letter-spacing:0;font-weight:600}\n#noteHome .detail-hero ruby+ruby{margin-inline-start:.12em}\n#noteHome .detail-hero .meaning{font-size:18px;color:var(--ink);font-weight:700}\n#noteHome .detail-hero .sense{font-size:16px}\n.readings{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));border-block:1px solid var(--line);padding:8px 0}\n.readings div+div{border-left:1px solid var(--line)}\n.readings b{display:block;color:var(--muted);font-size:13px}\n.readings span{font-size:17px;word-break:normal}\n#noteHome .studyTools,#noteHome .relatedCard,#noteHome .grid5 p{display:flex;align-items:center;gap:8px;flex-wrap:wrap}\n#noteHome .studyTools{justify-content:center;margin-top:5px}\n#noteHome .studyTools button,#noteHome .localVoice6,#noteHome .relatedCard button{min-height:40px;padding:6px 9px;margin:0;font-size:13px;white-space:normal}\n#noteHome .signal{font-size:12px;min-height:36px;padding:5px 8px;margin:0;background:transparent;color:var(--muted);border-color:var(--line);white-space:nowrap}\n#noteHome small[role=status]:empty{display:none}\n#noteHome small[role=status]:not(:empty){flex-basis:100%}\n#noteHome .studyNav,#noteHome .nJump{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:10px 0}\n#noteHome .studyNav button{min-height:44px;font-size:14px;padding:6px}\n#noteHome .detail-main{padding:0;display:grid;grid-template-columns:minmax(0,1fr);gap:10px}\n#noteHome .detail-main strong{display:block;flex-basis:100%;font-size:13px;color:var(--muted);margin-bottom:3px}\n#noteHome .relatedCard span[lang]{font-size:21px;font-weight:700}\n#noteHome .detail-main>p:not(.relatedCard) button{margin:6px 6px 0 0}\n#noteHome .grid5 p{align-content:start;word-break:normal}\n#noteHome .grid5 p>button{flex-shrink:0}\nbody.atHome footer{margin:14px auto 0;padding-block:12px;gap:5px 14px;overflow-wrap:anywhere}\nbody.atHome footer p{margin:0}\nbody.atHome footer p:empty{display:none}\nbody.atHome footer details{flex-basis:100%}\nbody.atHome footer #private{font-size:13px;min-height:38px;padding:6px 10px}\n@media(max-width:900px){\n body.atHome .shell .topbar{position:sticky;top:0;z-index:15;height:calc(56px + env(safe-area-inset-top,0px));padding-top:env(safe-area-inset-top,0px);background:var(--panel)}\n body.atHome .shell main{padding-bottom:calc(86px + env(safe-area-inset-bottom,0px))}\n body.atHome .mobileHaru{bottom:0;padding-bottom:calc(6px + env(safe-area-inset-bottom,0px))}\n #noteHome{padding-block:10px}\n #noteHome .nInk details{scroll-margin-top:calc(64px + env(safe-area-inset-top,0px))}\n}\n@media(max-width:365px){#noteHome .detail-hero{padding:10px}#noteHome .studyTools{gap:6px}#noteHome .studyTools button{font-size:12px;padding-inline:6px}}\n\r\n\n#noteHome .grid5 p{gap:6px;align-items:center}\n#noteHome .grid5 .formText{flex:1 1 100%;font-size:17px;min-width:0;line-height:1.7}\n#noteHome .formText b{display:block;font-size:13px;color:var(--muted)}\n#noteHome .grid5 p button{font-size:12px;padding-inline:6px;min-height:38px}\n#noteHome .detail-hero[data-area=t] h1{text-wrap:balance}\n@media(max-width:900px){\n html:has(body.atHome){scroll-padding-block:calc(66px + env(safe-area-inset-top)) calc(78px + env(safe-area-inset-bottom))}\n #noteHome .nInk details{scroll-margin-top:0}\n}\n\n#noteHome .formText{text-wrap:balance}\n#noteHome .formText rt{font-size:11px}\n#noteHome .detail-hero[data-area=k] rt{ruby-align:center;letter-spacing:0}\n#noteHome .detail-hero ruby{ruby-align:center}\n\n/* Study cards and practice screens. */\n#noteHome .study142{--pad:clamp(20px,2.1vw,34px);display:grid;grid-template-columns:minmax(0, 41fr) minmax(0,59fr);gap:22px;max-width:1140px;margin:0 auto;align-items:start;line-height:1.6}\n#noteHome .study142>*{min-width:0}\n#noteHome .study142 .nSection{grid-column:1/-1;display:flex;align-items:center;gap:16px;margin:0;flex-wrap:nowrap}\n#noteHome .study142 .nSection h2{margin:0 auto 0 0;font-size:23px;letter-spacing:-.04em}\n#noteHome .study142 .nSection select{width:32%;min-width:0;font-size:16px;height:46px;padding:0 14px;text-overflow:ellipsis}\n#noteHome .study142 .nSection button{font-size:15px;padding:8px 14px}\n#noteHome .study142 .detail-hero,#noteHome .study142 .detail-main{background:var(--panel);border:1px solid var(--line);border-radius:17px;box-shadow:var(--shadow);padding:var(--pad);gap:0;min-width:0;text-align:left}\n#noteHome .study142 .detail-main{display:block}\n#noteHome .study142 .detail-hero h1{font-size:clamp(44px,4vw,62px);font-weight:750;line-height:1.42;padding:0;letter-spacing:0;overflow-wrap:anywhere}\n#noteHome .study142 .detail-hero h1 rt{font-size:20px;font-weight:500}\n#noteHome .study142 .detail-hero ruby+ruby{margin-left:.1em}\n#noteHome .study142 .detail-hero .meaning{font-size:25px;line-height:1.5;margin-top:14px;color:var(--ink)}\n#noteHome .study142 .detail-hero .sense{font-size:18px;line-height:1.65;margin-top:6px}\n#noteHome .study142 .glyph142{display:grid;grid-template-columns:128px minmax(0,1fr);align-items:center;gap:20px}\n#noteHome .study142 .glyph142 h1{display:grid;place-items:center;font-size:78px;line-height:1.05;min-height:144px;background:var(--bg);border:1px solid var(--line);border-radius:14px}\n#noteHome .study142 .glyph142 .meaning{margin:0}\n#noteHome .study142 .readings{display:block;border:0;margin-top:4px}\n#noteHome .study142 .readings div{border:0;border-top:1px solid var(--line);padding:15px 0 0;margin-top:14px}\n#noteHome .study142 .readings b,#noteHome .study142 .meta142{font-size:15px;font-weight:600;color:var(--muted);margin-bottom:6px}\n#noteHome .study142 .readings span{font-size:24px;font-weight:650;line-height:1.5}\n#noteHome .study142 .studyTools{border-top:1px solid var(--line);padding-top:16px;margin-top:20px;justify-content:flex-start;gap:10px}\n#noteHome .study142 .btn{font-size:15px;min-height:44px;padding:8px 12px;line-height:1.4}\n#noteHome .study142 .signal{color:var(--muted);font-size:13px;font-weight:500;background:none;border:0;text-decoration:underline;text-underline-offset:4px;padding:5px 4px;min-height:38px}\n#noteHome .study142 .note142{font-size:13px;color:var(--muted);margin-top:6px}\n#noteHome .study142 svg:not(.nInk svg){width:20px;height:20px;vertical-align:middle}\n#noteHome .study142 .studyNav{gap:12px;margin:14px 0 0}\n#noteHome .study142 .studyNav button{font-size:16px;min-height:50px}\n#noteHome .study142 [data-go=next]{background:#29405d;color:white;border-color:transparent}\nhtml[data-theme=dark] #noteHome .study142 [data-go=next]{background:#405672}\n#noteHome .study142 .detail-main>p,#noteHome .study142 .relatedCard{border:none;border-radius:0;background:none;padding:0;margin:0;line-height:1.7;font-size:18px;word-break:keep-all;overflow-wrap:anywhere}\n#noteHome .study142 .detail-main>*+*:not(:first-child){border-top:1px solid var(--line);margin-top:20px;padding-top:20px}\n#noteHome .study142 .detail-main strong,#noteHome .study142 h3{display:block;font-size:16px;color:var(--muted);margin:0 0 10px;font-weight:700}\n#noteHome .study142 .relatedCard{gap:10px 16px}\n#noteHome .study142 .relatedCard strong{margin:0}\n#noteHome .study142 .relatedCard span[lang]{font-size:30px}\n#noteHome .study142 .relatedCard button[data-go]{font-size:18px;padding:12px 16px}\n#noteHome .study142 .sampleJa,#noteHome .study142 .rule142{display:block;font-size:24px;line-height:1.6;word-break:normal;font-weight:650}\n#noteHome .study142 .sampleKo,#noteHome .study142 .hintText142{display:block;margin-top:6px;font-size:18px;color:var(--muted)}\n#noteHome .study142 .sample142,#noteHome .study142 .relatedCard:has(span[lang]){position:relative}\n#noteHome .study142 .sample142 .sampleJa{padding-right:50px}\n#noteHome .study142 .detail-main .localVoice6{display:grid;place-items:center;width:44px;height:44px;margin:0;padding:0;background:var(--panel)}\n#noteHome .study142 .sample142 .localVoice6{position:absolute;top:18px;right:0}\n#noteHome .study142 .sample142:has(strong) .localVoice6{top:52px}\n#noteHome .study142 .sample142:first-child .localVoice6{top:32px}\n#noteHome .study142 .sample142 .signal{margin:2px 0 0}\n#noteHome .study142 .relatedCard .localVoice6{margin-left:auto}\n#noteHome .study142 .forms142 h3{font-size:20px;color:var(--ink);margin-bottom:14px}\n#noteHome .study142 .grid5{gap:12px}\n#noteHome .study142 .grid5 p{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px;background:var(--bg);border:1px solid var(--line);padding:10px 14px;border-radius:13px}\n#noteHome .study142 .grid5 p>b{font-size:16px;font-weight:650}\n#noteHome .study142 .grid5 .formText{grid-column:1/-1;font-size:24px;line-height:1.65;font-weight:700}\n#noteHome .study142 .grid5 .formText rt{font-size:14px;font-weight:500}\n#noteHome .study142 .grid5 .signal{justify-self:start;grid-column:1/-1;padding:0}\n#noteHome .study142 .forms142 summary{font-size:16px;cursor:pointer;padding:14px 0 2px}\n#noteHome .study142 .forms142 details[open] summary{margin-bottom:12px}\n#noteHome .study142 .detail-main .nInk{padding-top:16px}\n#noteHome .study142.solo142{grid-template-columns:minmax(0,1fr);max-width:760px}\n#noteHome .solo142 .detail-main{display:none}\nhtml[data-theme=dark] #noteHome .study142 rt{color:#f8c6b2}\n@media(max-width:1120px){\n #noteHome .study142{grid-template-columns:minmax(0,1fr);gap:16px;max-width:780px}\n}\n@media(max-width:620px){\n #noteHome .study142{--pad:18px;gap:14px}\n #noteHome .study142 .nSection{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px}\n #noteHome .study142 .nSection h2{font-size:20px}\n #noteHome .study142 .nSection button{grid-row:1;grid-column:2;font-size:14px}\n #noteHome .study142 .nSection select{grid-row:2;grid-column:1/-1;width:100%}\n #noteHome .study142 .detail-hero h1{font-size:39px}\n #noteHome .study142 .detail-hero h1 rt{font-size:17px}\n #noteHome .study142 .glyph142{grid-template-columns:106px minmax(0,1fr);gap:16px}\n #noteHome .study142 .glyph142 h1{font-size:64px;min-height:118px}\n #noteHome .study142 .detail-hero .meaning{font-size:22px}\n #noteHome .study142 .detail-hero .sense{font-size:16px}\n #noteHome .study142 .readings span{font-size:21px}\n #noteHome .study142 .studyTools{gap:8px;margin-top:16px;padding-top:12px}\n #noteHome .study142 .studyTools button{padding-inline:9px;font-size:14px}\n #noteHome .study142 .studyTools .signal{font-size:13px;padding:3px}\n #noteHome .study142 .detail-main>p,#noteHome .study142 .sampleKo,#noteHome .study142 .hintText142{font-size:17px}\n #noteHome .study142 .sampleJa,#noteHome .study142 .rule142{font-size:21px}\n #noteHome .study142 .grid5{gap:9px}\n #noteHome .study142 .grid5 p{padding:8px 10px}\n #noteHome .study142 .grid5 p>b{font-size:14px}\n #noteHome .study142 .grid5 .formText{font-size:20px}\n #noteHome .study142 .grid5 .formText rt{font-size:12px}\n #noteHome .study142 .studyNav{margin-top:10px}\n}\r\n\n#noteHome .study142 .relatedCard button[data-go]{display:flex;flex-direction:column;flex:1 1 80px;justify-content:center;gap:10px;padding:16px 7px;font-size:16px;line-height:1.6;background:var(--bg)}\n#noteHome .study142 .relatedCard button .char142{font-size:36px;line-height:1.3}\n#noteHome .study142 .grid5 small[role=status],#noteHome .study142 .sample142 small[role=status]:not(:empty){display:block;grid-column:1/-1;font-size:14px}\n#noteHome .study142 .grid5 small[role=status]:empty{display:none}\n@media(min-width:1121px){\n #noteHome .study142[data-kind=w] .relatedCard button[data-go]{min-height:184px;font-size:18px}\n #noteHome .study142[data-kind=w] .relatedCard button .char142{font-size:42px}\n}\n@media(max-width:620px){\n #noteHome .study142[data-kind=w] .relatedCard{gap:9px}\n #noteHome .study142 .relatedCard button[data-go]{font-size:15px}\n}\n\n#noteHome .study142[data-kind=t] .detail-hero h1{font-size:clamp(26px,2.4vw,36px);line-height:1.6;text-wrap:pretty}\n#noteHome .study142[data-kind=t] .meaning{font-size:21px}\n#noteHome .study142[data-kind=t] .detail-hero>p:first-child{margin-bottom:12px;font-size:16px}\n#noteHome .study142 .grid5 p{min-width:0}\n#noteHome .study142 .grid5 p .formText{max-width:100%;word-break:normal;overflow-wrap:anywhere}\n#noteHome .study142 .grid5 p .formText ruby{white-space:normal}\n#noteHome:is([data-view=compose],[data-view=stats],[data-view=wrong],[data-view=stars],[data-view=quiz]){max-width:1140px;margin:auto;overflow-wrap:anywhere}\n#noteHome:is([data-view=compose],[data-view=stats],[data-view=wrong],[data-view=stars])>h1{font-size:26px;margin:0 0 18px}\n#noteHome .compose142,#noteHome .review142 .btn,#noteHome .record142,#noteHome .nStats>div{background:var(--panel);padding:clamp(18px,2.1vw,32px);border-radius:17px;border:1px solid var(--line);box-shadow:var(--shadow);color:var(--ink)}\n#noteHome .compose142 h2{font-size:25px;line-height:1.6;margin:0;word-break:keep-all;overflow-wrap:anywhere}\n#noteHome #guide{font-size:20px;margin:14px 0;color:var(--muted)}\n#noteHome #draft{font:500 24px/1.7 'Noto Sans JP',sans-serif;padding:14px;border:1px solid var(--line);border-radius:12px;background:var(--bg);color:var(--ink);resize:vertical}\n#noteHome #answer{margin:16px 0;padding:16px 0;border-block:1px solid var(--line);font-size:18px}\n#noteHome #answer summary{cursor:pointer;font-weight:650}\n#noteHome #answer p{font-size:26px;line-height:1.7;margin:14px 0}\n#noteHome .compose142>button,#noteHome .record142 .btn{padding:12px 18px;min-height:48px;font-size:16px}\n#noteHome .review142{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}\n#noteHome .review142 .btn{display:grid;grid-template-columns:minmax(0,1fr) 24px;text-align:left;gap:10px;min-width:0;white-space:normal}\n#noteHome .review142 .btn span{font-size:18px;line-height:1.6;font-weight:500;color:var(--muted);overflow-wrap:anywhere}\n#noteHome .review142 .btn [lang=ja]{font-size:30px;color:var(--ink);font-weight:700}\n#noteHome .review142 rt{font-size:15px;font-weight:500}\n#noteHome .review142 svg{grid-column:2;grid-row:1/3;width:20px}\n#noteHome .review142 button:hover{border-color:var(--accent)}\n#noteHome .nStats{gap:18px;grid-template-columns:repeat(2,minmax(0,1fr))}\n#noteHome .nStats>div{min-width:0}\n#noteHome .nStats h3{font-size:21px}\n#noteHome .nStats :is(p,li),#noteHome .record142 p{font-size:18px;line-height:1.7;flex-wrap:wrap}\n#noteHome .nStats .nCal{grid-template-columns:repeat(7,minmax(0,1fr))}\n#noteHome .nStats .nCal span{font-size:16px}\n#noteHome .record142{margin-top:18px;display:flex;gap:14px;align-items:center;flex-wrap:wrap}\n#noteHome .record142 p{margin:0 auto 0 0}\nbody #customStudy{font-size:18px;line-height:1.65;word-break:keep-all;overflow-wrap:anywhere}\nbody dialog#customStudy{width:min(94vw,690px);max-height:calc(92dvh - env(safe-area-inset-top) - env(safe-area-inset-bottom));padding:clamp(16px,3vw,30px)}\nbody #customStudy #p2title{font-size:25px;margin:12px 0 22px;line-height:1.4}\nbody #customStudy .prompt,#noteHome[data-view=quiz] h1{background:var(--panel);color:var(--ink);border:1px solid var(--line);border-radius:17px;text-align:center;padding:clamp(20px,3vw,38px);margin:20px 0;font-size:clamp(30px,4vw,46px);font-weight:700;line-height:1.55;word-break:normal;text-wrap:balance}\nbody #customStudy .choices{gap:16px;margin:16px 0}\nbody #customStudy label{font-size:17px;min-width:0}\nbody #customStudy :is(select,input){font-size:17px;min-width:0;min-height:48px;margin-top:7px}\nbody #customStudy .answers button,#noteHome [data-answer]{font-size:23px;line-height:1.6;min-height:62px;padding:12px;word-break:normal;min-width:0;white-space:normal}\nbody #customStudy .studyNote{padding-top:18px;font-size:19px}\nbody #customStudy .studyNote strong{font-size:26px;line-height:1.5}\nbody #customStudy .studyNote dd{min-width:0;font-size:19px;line-height:1.6;overflow-wrap:anywhere}\nbody #customStudy .studyNote dd[lang=ja]{font-size:23px;word-break:normal}\nbody #customStudy .signal{font-size:13px;text-decoration:underline;text-underline-offset:4px;background:transparent;color:var(--muted);border:0;display:block;margin-top:14px}\nbody #customStudy .primary{font-size:17px}\nbody #customStudy .choices label:first-child:has(+label input[name=n0]){grid-column:1/-1}\n@media(max-width:760px){\n #noteHome .review142,#noteHome .nStats{grid-template-columns:minmax(0,1fr)}\n #noteHome .review142 .btn [lang=ja]{font-size:26px}\n #noteHome .compose142 h2,#noteHome #answer p{font-size:21px}\n #noteHome #draft{font-size:21px}\n #noteHome .nStats :is(p,li),#noteHome .record142 p{font-size:16px}\n #noteHome .nStats .nCal span{font-size:14px}\n #noteHome .record142 .btn{width:100%}\n body #customStudy .choices{gap:12px}\n body #customStudy label,body #customStudy :is(input,select){font-size:16px}\n body #customStudy .answers button{font-size:20px;padding:10px}\n body #customStudy #p2title{font-size:21px}\n body #customStudy .studyNote dd[lang=ja]{font-size:20px}\n}\n@media(max-width:365px){\n body #customStudy .choices:not(.answers):has(select[name=area]),body #customStudy .answers{grid-template-columns:1fr}\n #noteHome .study142 .nSection h2{font-size:17px}\n}\n\nbody #customStudy .prompt{word-break:keep-all;overflow-wrap:anywhere}\n#noteHome #answer .localVoice6{margin:0 12px 0 0;min-height:44px}\n#noteHome #answer .signal{background:none;border:none;text-decoration:underline;text-underline-offset:4px;color:var(--muted);min-height:44px}\nbody dialog#customStudy form>.primary{min-height:48px;margin:0}\nbody dialog#customStudy form [role=status]:empty{display:none}\nbody dialog#customStudy form .choices{row-gap:10px}\nbody dialog#customStudy form input,body dialog#customStudy form select{min-height:44px;height:44px;margin-top:4px;padding:4px 10px}\nbody dialog#customStudy #p2title{margin:6px 0 14px}\nbody dialog#customStudy form+p{font-size:15px;color:var(--muted);margin:12px 0 0}\nbody #customStudy .answers button{line-break:strict;word-break:normal;text-wrap:balance;overflow-wrap:anywhere}\n\n#noteHome .bar143{display:flex;gap:9px;flex-wrap:wrap;margin:16px 0;align-items:center}\n#noteHome .bar143 .btn,#noteHome .bar143 input{min-width:0;min-height:44px;padding:9px 14px;font:inherit;font-weight:650}\n#noteHome .bar143 input{background:transparent;color:inherit;border:1px solid #8592a5;border-radius:12px;flex:1 1 150px;width:100%}\n#noteHome .courses143{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:16px}\n#noteHome .courses143 section{display:block;text-align:left;padding:20px;border:1px solid #8592a565;border-radius:18px;min-height:0}\n#noteHome .courses143 h2,#noteHome .courses143 .bar143{margin:0}\n#noteHome .courses143 progress{width:100%;accent-color:#b73e45;margin-bottom:14px}\n#noteHome .facts143{grid-column:1/-1;display:grid;gap:12px;line-height:1.85;overflow-wrap:anywhere;text-align:left;font-size:16px;padding:14px 0;border-top:1px solid #8592a555}\n#noteHome .facts143 strong{display:block;font-size:14px;margin:0 0 5px}\n#noteHome .study142[data-kind=s] .detail-hero h1{font-size:clamp(23px,2vw,32px);line-height:2;white-space:normal;word-break:normal;overflow-wrap:anywhere}\n#noteHome .study142 .sample142 .btn[data-go]{width:auto;justify-self:start;font-size:14px;padding:6px 10px}\n#noteHome .sample142 .sampleJa ruby,#noteHome .facts143 ruby{line-height:2}\n@media(max-width:530px){#noteHome .filter143 input{flex-basis:65%}#noteHome .filter143 select{flex:1}#noteHome .bar143 .btn{padding:8px 11px}}\r\n\n#noteHome .filter143{display:grid;grid-template-columns:auto minmax(90px,auto) minmax(110px,auto) minmax(130px,1fr) auto}\n#noteHome .filter143 .btn,#noteHome .filter143 input{width:100%;margin:0}\n@media(max-width:800px){\n #noteHome .filter143{grid-template-columns:auto minmax(86px,1fr) minmax(110px,1.2fr);gap:8px}\n #noteHome .filter143 input{grid-column:1/3}\n #noteHome .filter143 .btn{padding:8px;font-size:15px}\n}\n\n#noteHome .conceal143 :is(rt,.meaning,.definition142,.readings,.detail-main,.studyTools,.note142),#noteHome .bar143 [hidden]{display:none!important}\n#noteHome .order143 .btn{margin:4px;min-height:44px}\n#noteHome .order143 b{font-size:22px;line-height:1.7;overflow-wrap:anywhere}\n"
 style.textContent+=' .grid5{display:grid;gap:8px}.grid5 p{min-width:0;margin:0;padding:8px;border:1px solid var(--line);border-radius:12px;overflow-wrap:anywhere} #noteHome input{max-width:100%} @media(min-width:390px){.grid5{grid-template-columns:repeat(2,minmax(0,1fr))}}'
 style.textContent+=' .localVoice6{font-size:13px;padding:6px 10px;margin:4px} .grid5 p{word-break:normal} #noteHome select{max-width:100%} #customStudy .prompt{overflow-wrap:anywhere} #noteHome details{overflow-wrap:anywhere}'
 style.textContent+="#noteHome .target04{margin:10px 0 16px}\n#noteHome .target04 summary{font-weight:650;cursor:pointer;padding:10px 0}\n#plan04{display:flex;flex-wrap:wrap;gap:10px;align-items:end;margin:8px 0}\n#plan04 label{display:grid;gap:5px;min-width:0;flex:1 0 90px;font-size:14px}\n#plan04 :is(input,select){box-sizing:border-box;min-height:44px;border:1px solid #8592a586;border-radius:12px;font:inherit;font-weight:650;padding:6px;color:inherit;background:transparent;width:100%;min-width:0}\n#plan04 option{color:CanvasText;background:Canvas}\n#noteHome #start04{background:transparent;color:inherit;border:none;padding:0;font:inherit;font-weight:bold;cursor:pointer;text-decoration:underline;text-underline-offset:4px}\n#noteHome .gradecards04{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,265px),1fr));gap:12px}\n#noteHome .gradecards04 .grade04{display:grid;grid-template-columns:48px 1fr 24px;align-items:center;text-align:left;gap:12px;min-height:0;padding:16px;border-radius:16px;width:100%;white-space:normal;background:transparent;color:inherit;border:1px solid #8592a576;cursor:pointer}\n#noteHome .grade04 strong{font-size:24px}\n#noteHome .grade04 span{display:grid;gap:6px;min-width:0;font:inherit}\n#noteHome .grade04 small{font-size:14px;font-weight:550}\n#noteHome .grade04 progress,#noteHome .summary04 progress{width:100%;accent-color:#b73e45;margin:0}\n#noteHome .summary04{margin-bottom:16px}\n#noteHome .summary04 .bar143{justify-content:center;margin-bottom:0}\n#noteHome .summary04 .bar143 button:disabled{opacity:.6}\n#noteHome .summary04+.courses143{grid-template-columns:repeat(2,minmax(0,1fr))}\n@media(max-width:640px){\n#noteHome .gradecards04{grid-template-columns:1fr;gap:9px}\n#noteHome .gradecards04 .grade04{padding:11px 14px;gap:8px}\n#noteHome .summary04+.courses143{grid-template-columns:1fr}\n#noteHome .summary04{padding:14px}\n#noteHome .summary04 .bar143 .btn{padding:9px;font-size:14px}\n#noteHome .nGoal section>div:first-child{flex-wrap:wrap;gap:4px}\n#noteHome .nGoal section strong{font-size:17px}\n#plan04 .btn{width:100%}\n}\r\n"
 document.head.append(style)
 // Existing v1.3.1 drawing tools and dashboard, extracted at build time.
 'use strict';
;(function(){
let source
async function entries(){
 if(!source)source=(async()=>{
  const res=await fetch('./assets/strokes.bin',{credentials:'omit',redirect:'error'})
  if(!res.ok)throw Error()
  const data=await res.arrayBuffer(),sum=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),n=>n.toString(16).padStart(2,'0')).join('')
  if(sum!=='aef24ce6c5becf34c68629ab56358a0f42da58bb754fadca95894bdfb15315e2')throw Error()
  return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).json()
 })().catch(e=>{source=null;throw e})
 return source
}
function tools(d,c){
 const box=document.createElement('div')
 box.className='nInk'
 box.innerHTML='<details><summary>획순 보기</summary><section role="status">자료 확인 중</section></details><details><summary>쓰기 연습</summary><div class="inkTools"><label><input type="checkbox" checked> 한자 가이드</label><button type="button" class="btn" disabled>되돌리기</button><button type="button" class="btn" disabled>전체 지우기</button></div><div class="nPaper"><span lang="ja"></span><svg viewBox="0 0 300 300" aria-label="한자 쓰기 연습장"></svg></div></details>'
 d.querySelector('.detail-main').append(box)
 const [order,write]=box.querySelectorAll('details')
 const jump=document.createElement('div')
 jump.className='nJump'
 jump.innerHTML='<button type="button">획순 보기</button><button type="button">쓰기 연습</button>'
 jump.querySelectorAll('button').forEach((b,i)=>b.onclick=()=>{
  const detail=i?write:order
  detail.open=true
  requestAnimationFrame(()=>detail.scrollIntoView({block:'start',behavior:'instant'}))
 })
 d.querySelector('.detail-hero').after(jump)
 order.ontoggle=async()=>{
  if(!order.open||order.querySelector('svg'))return
  const body=order.querySelector('section')
  try{
   const rows=(await entries())[c.k]
   if(!rows){body.textContent='이 한자의 획순 자료는 지원하지 않습니다.';return}
   const paths=rows.map(([p])=>'<path d="'+p+'"/>').join('')
   const nums=rows.map(([,n,x,y])=>'<text x="'+x+'" y="'+y+'">'+n+'</text>').join('')
   body.innerHTML='<b>총 '+rows.length+'획</b>'+(rows.length!==+c.strokes?' · 기존 사전 '+Number(c.strokes)+'획과 차이 있음':'')+'<div class="nPaper"><svg viewBox="-3 -3 115 115" role="img" aria-label="획순"><g stroke="currentColor" stroke-width="3.3" stroke-linecap="round" stroke-linejoin="round" fill="none">'+paths+'</g><g class="nNums">'+nums+'</g></svg></div><small>KanjiVG · © Ulrich Apel · CC BY-SA 3.0</small>'
  }catch{body.textContent='획순 자료를 열지 못했습니다. 연결 후 다시 펼쳐 주세요.'}
 }
 const pad=write.querySelector('svg'),guide=write.querySelector('span'),[undo,clear]=write.querySelectorAll('button')
 guide.textContent=c.k
 write.querySelector('input').onchange=e=>guide.hidden=!e.target.checked
 let pen=null,line
 const sync=()=>undo.disabled=clear.disabled=!pad.childElementCount
 const point=e=>{const r=pad.getBoundingClientRect();return [(e.clientX-r.left)*300/r.width,(e.clientY-r.top)*300/r.height].map(x=>x.toFixed(1)).join(' ')}
 pad.onpointerdown=e=>{
  if(!e.isPrimary||pen!==null||e.button!==0)return
  e.preventDefault();pen=e.pointerId;pad.setPointerCapture(pen)
  line=document.createElementNS('http://www.w3.org/2000/svg','path')
  line.setAttribute('d','M'+point(e)+'l.01 .01');path=line.getAttribute('d');pad.append(line);sync()
 }
 let path=''
 pad.onpointermove=e=>{
  if(e.pointerId!==pen)return
  const points=e.getCoalescedEvents?.()
  path+=Array.from(points?.length?points:[e],p=>'L'+point(p)).join('')
  line.setAttribute('d',path)
 }
 pad.onpointerup=e=>{if(e.pointerId===pen){pad.onpointermove(e);pen=null}}
 pad.onpointercancel=pad.onlostpointercapture=e=>{if(e.pointerId===pen){pen=null;line.remove();sync()}}

 pad.addEventListener('touchstart',e=>e.stopPropagation(),{passive:true})
 undo.onclick=()=>{if(pen===null){pad.lastElementChild?.remove();sync()}}
 clear.onclick=()=>{if(pen===null){pad.replaceChildren();sync()}}
}
window.nInk=tools
})()
 const paths=[
'M3 11 12 3l9 8M5 10v11h5v-7h4v7h5V10',
'M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15',
'M8 4H4v17h16V4h-4M8 3h8v4H8ZM8 14l3 3 5-6',
'M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15M5 11l4 4m0-4-4 4m10-4h4m-4 4h3',
'M21 12a9 9 0 1 1-9-9 9 9 0 0 1 9 9ZM12 7v6l4 2',
'M9 4l1-2h4l1 2 3 1 2 0 2 4-2 2v2l2 2-2 4h-3l-2 1-1 2h-4l-1-2-2-1H4l-2-4 2-2v-2L2 9l2-4h3ZM16 12a4 4 0 1 0-8 0 4 4 0 0 0 8 0Z',
'M9 6l6 6-6 6','M12 2l9 5v10l-9 5-9-5V7ZM3 7l9 5 9-5M12 12v10M8 7h.2M16 15h.2M7 14h.2',
'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2M7 3v4m10-4v4M3 10h18M8 15h.2m4 0h.2m4 0h.2',
'M3 10h4l5-5v14l-5-5H3ZM16 8q4 4 0 8M19 5q7 7 0 14',
'M5 20l1-5L17 4q3-2 4 3L10 18ZM4 21h15',
'M3 6h18M3 12h18M3 18h18']
const icon=i=>'<svg class="ni" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[i]+'"/></svg>'
const flame='<svg class="fire" viewBox="0 0 32 40" aria-hidden="true"><path fill="#d35638" d="M8 12Q9 17 10 17Q17 9 15 1Q26 9 24 17L28 12C44 44-5 48 3 21Z"/><path fill="#ffc55b" d="M16 13C31 36 7 40 8 26L10 21L13 24Z"/><path fill="#fff6ce" d="M17 23Q10 33 17 34Q23 33 17 23"/></svg>'
const get=s=>document.querySelector(s),click=s=>get(s)?.click(),nav=['홈','학습','테스트','오답노트','학습 기록','설정']
const logo='<img width="46" height="46" src="./assets/book.svg" alt=""><b>나랑 일본어<span>랑</span></b>'
function menu(ids,mobile=false){return ids.map(i=>'<button data-n="'+i+'">'+icon(i)+(mobile&&i===4?'기록':nav[i])+'</button>').join('')}
function stored(k){try{return JSON.parse(localStorage.getItem(k))||{}}catch{return {}}}
const page=document.createElement('section')
page.id='noteHome'
function activity(){
 const today=dateKey(),daily={},hist=daily.history||{},dates=new Set(Object.keys(S.days).filter(d=>S.days[d]>0))
 for(const [d,x] of Object.entries(hist))if(x.active)dates.add(d)
 const key=n=>{const t=new Date();t.setDate(t.getDate()+n);return t.toLocaleDateString('sv-SE')}
 let streak=0;for(let i=dates.has(today)?0:1;dates.has(key(-i));i++)streak++
 const thisWeek=Array.from({length:(new Date().getDay()+6)%7+1},(_,i)=>key(-i)).filter(d=>dates.has(d)).length
 const done=S.days[today]||0
 return {streak,thisWeek,done,goal:S.goal,pct:Math.min(100,Math.round(done/S.goal*100)),dates,hist}
}
function cards(){
 const labels=['JLPT 학습','단어 학습','문법 학습','동사 활용']
 return '<div class="nCards">'+['N','語','文','動'].map((k,i)=>'<button data-go="'+['levels',2,7,3][i]+'"><strong lang="ja">'+k+'</strong><span>'+labels[i]+icon(6)+'</span></button>').join('')+'</div>'
}
const groups=[['오늘의 학습',0],['동사',3],['자동사·타동사','pair'],['い형용사',4],['な형용사',5],['조사',6],['작문',8],['실전 회화',9],['일본 취업',10],['IT 인프라',11],['암기 카드',14],['즐겨찾기',16],['오늘의 듣기','listen'],['집중 모드',19],['오프라인 저장',13]]
const links=arr=>'<div class="nLinks">'+arr.map(([t,i])=>'<button data-go="'+i+'">'+t+icon(6)+'</button>').join('')+'</div>'
function goalPanel(){
 const choices=(values,chosen)=>Object.entries(values).map(([key,label])=>'<option value="'+key+'" '+(String(chosen)===key?'selected':'')+'>'+label+'</option>').join('')
 return '<details class="target04"><summary>목표 설정 · '+levels143[S.goalGrade]+' '+areas[S.goalArea]+' · 하루 '+S.goal+'개</summary><form id="plan04"><label>목표 급수<select name="grade">'+choices(levels143.slice(0,6),S.goalGrade)+'</select></label><label>학습 영역<select name="subject">'+choices({k:"한자",w:"단어",g:"문법",s:"문장"},S.goalArea)+'</select></label><label>하루 목표<input name="amount" type="number" required min="1" max="999" step="1" value="'+S.goal+'"></label><button class="btn primary">저장</button></form><small>선택한 범위에서 오늘 학습 완료하거나 정답을 맞힌 항목을 한 번씩 셉니다.</small></details>'
}
function bindTarget04(g){
 const form=page.querySelector('#plan04')
 if(!form)return
 form.onsubmit=e=>{
  e.preventDefault()
  if(!form.reportValidity())return
  const f=new FormData(form)
  load()
  const before=[S.goalGrade,S.goalArea,S.goal]
  try{
   S.goalGrade=Number(f.get('grade'));S.goalArea=f.get('subject');S.goal=Number(f.get('amount'))
   save()
  }catch{[S.goalGrade,S.goalArea,S.goal]=before;fail();return}
  run('home')
 }
 const start=page.querySelector('#start04')
 if(!start)return
 start.onclick=()=>{grade143=S.goalGrade;term143='';filter143=0;run('course'+S.goalArea)}
 const today=dateKey(),ids=new Set(Object.keys(S.seen).filter(id=>S.seen[id]===today&&S.progress.includes(id)&&!S.wrong.includes(id)))
 if(S.day04===today)for(const id of S.done04)ids.add(id)
 if(!ids.size)return
 data(S.goalArea).then(rows=>{
  if(g!==generation||!start.isConnected)return
  const done=rows.filter(x=>ids.has(x.id)&&!x.hold&&!x.demo&&matches143(x,S.goalGrade)).length
  const pct=Math.min(100,Math.floor(done*100/S.goal))
  page.querySelector('#goalCount04').textContent=done+' / '+S.goal
  page.querySelector('#goalPercent04').textContent=pct+'%'
  page.querySelector('.nTrack i').style.width=pct+'%'
 }).catch(()=>{if(g===generation)page.querySelector('#goalCount04').textContent='확인 대기'})
}


function progress(){
 const {done,goal,pct,streak,thisWeek}=activity()
 return '<div class="nGoal"><section><div><button type="button" id="start04">'+levels143[S.goalGrade]+' '+areas[S.goalArea]+' 학습</button><strong><span id="goalPercent04">0%</span> <small id="goalCount04">0 / '+goal+'</small></strong></div><div class="nTrack"><i style="width:0%"></i></div></section><aside>'+flame+'<div>연속 학습<strong>'+streak+'일</strong></div></aside><aside>'+icon(8)+'<div>이번 주 학습<strong>'+thisWeek+'일</strong></div></aside></div>'
}
function actions(){
 const goals={}
 const list=['동사','명사','한자','형용사','조사','문법','회화','자타','동사 활용','형용사 활용','단어'].flatMap((x,i)=>{const n=Number.isInteger(goals[i])?goals[i]:i<3?5:0;return n?[x+' '+n]:[]})
 return '<div class="nActions"><button data-practice="test">'+icon(2)+'맞춤 테스트</button><button data-n="3">'+icon(3)+'오답노트</button><button data-practice="daily">'+icon(7)+'<span>오늘의 랜덤 학습<small>'+esc(list.slice(0,3).join(' · ')+(list.length>3?' 외 '+(list.length-3)+'개 영역':''))+'</small></span>'+icon(6)+'</button></div>'
}
function calendar(){
 const {dates,streak,hist}=activity(),d=new Date(),y=d.getFullYear(),m=d.getMonth()
 const days=Array.from({length:new Date(y,m+1,0).getDate()},(_,i)=>{const k=new Date(y,m,i+1).toLocaleDateString('sv-SE');return '<span class="'+(dates.has(k)?'hit ':'')+(k===dateKey()?'now':'')+'">'+(i+1)+'</span>'}).join('')
 const recent=[...dates].sort().reverse().slice(0,5).map(k=>'<li>'+esc(k)+'<b>'+[S.days[k]?'한자 '+S.days[k]+'회':'',hist[k]?.active?'일일 학습':''].filter(Boolean).join(' · ')+'</b></li>').join('')
 return '<div class="nStats"><div><h3>'+y+'년 '+(m+1)+'월</h3><div class="nCal">'+[...'일월화수목금토'].map(t=>'<b>'+t+'</b>').join('')+'<i></i>'.repeat(new Date(y,m,1).getDay())+days+'</div></div><div><h3>학습 기록</h3><p>누적 한자 학습 <b>'+Object.values(S.days).reduce((a,b)=>a+b,0)+'회</b></p><p>연속 학습 <b>'+streak+'일</b></p><p>한자 테스트 정답률 <b>'+(S.quizTotal?Math.round(S.quizCorrect/S.quizTotal*100)+'%':'—')+'</b></p><h3>최근 학습</h3><ul>'+(recent||'<li>첫 학습을 시작해 보세요.</li>')+'</ul><button class="btn" data-go="stats">상세 기록 보기</button></div></div>'
}
function active(n){
 for(const el of document.querySelectorAll('.nNav [data-n],.mobileHaru [data-n]'))el.setAttribute('aria-current',+el.dataset.n===n?'page':'false')
}
 const start='<div class="nHello"><h1>오늘도 일본어랑! <span>👋</span></h1><p>매일 조금씩, 일본어와 가까워지는 시간.</p></div>'
 const dateKey=()=>new Date().toLocaleDateString('sv-SE')
 const esc=x=>String(x).replace(/[&<>"']/g,'')
 const defaults5={goalGrade:0,goalArea:'k',day04:'',done04:[],progress:[],recentAreas:{},seen:{},due:{},steps:{},mix:[5,5,5,0,0,0,0,0,0,0,0],soundChosen:false,volume:80,rate:1}
 const S={...structuredClone(defaults5),days:{},goal:5,wrong:[],stars:[],quizTotal:0,quizCorrect:0}
 const storage='jp-public-study-1'
 const clean=x=>{
  if(!x||!Array.isArray(x.stars)||!Array.isArray(x.wrong)||![...x.stars,...x.wrong].every(i=>typeof i==='string'&&/^[kwvingpts]\d+$/.test(i))||
   typeof x.days!=="object"||!x.days||Array.isArray(x.days)||Object.entries(x.days).some(([d,n])=>!/^\d{4}-\d\d-\d\d$/.test(d)||!Number.isSafeInteger(n)||n<0)||
   ![x.goal,x.quizTotal,x.quizCorrect].every(n=>Number.isSafeInteger(n)&&n>=0)||x.goal<1||x.goal>999||x.quizCorrect>x.quizTotal)throw Error()
  x={...structuredClone(defaults5),...x}
  const valid=id=>typeof id==='string'&&/^[kwvingpts]\d{1,16}$/.test(id)
  if(!Number.isInteger(x.goalGrade)||x.goalGrade<0||x.goalGrade>5||!['k','w','g','s'].includes(x.goalArea)||!Array.isArray(x.done04)||x.done04.length>20000||!x.done04.every(id=>valid(id)&&'kwgs'.includes(id[0]))||typeof x.day04!=='string'||x.day04!==''&&!/^\d{4}-\d{2}-\d{2}$/.test(x.day04))throw Error()
  if(typeof x.soundChosen!=='boolean'||!Array.isArray(x.progress)||!x.progress.every(valid)||!Array.isArray(x.mix)||x.mix.length!==11||!x.mix.every(n=>Number.isInteger(n)&&n>=0&&n<=30)||!Number.isFinite(x.rate)||x.rate<.5||x.rate>2||!Number.isFinite(x.volume)||x.volume<0||x.volume>100)throw Error()
  if(!x.recentAreas||typeof x.recentAreas!=='object'||Array.isArray(x.recentAreas)||Object.entries(x.recentAreas).some(([id,a])=>!valid(id)||!Number.isInteger(a)||a<0||a>11&&!(a===14&&id.startsWith("s"))))throw Error()
  for(let k of ['seen','due','steps'])if(!x[k]||typeof x[k]!=='object'||Array.isArray(x[k])||Object.entries(x[k]).some(([i,n])=>!valid(i)||(k==='steps'?!Number.isInteger(n)||n< -1||n>4:typeof n!=='string'||!/^\d{4}-\d\d-\d\d$/.test(n)||!Number.isFinite(Date.parse(n)))))throw Error()
  return Object.fromEntries(Object.keys(S).map(k=>[k,x[k]]))
 }
 function store143(input){
  const main=structuredClone(clean(input)),sent={}
  for(const field of ['stars','progress','wrong']){
   sent[field]=main[field].filter(id=>id.startsWith('s'))
   main[field]=main[field].filter(id=>!id.startsWith('s'))
  }
  for(const field of ['due','steps','seen','recentAreas']){
   sent[field]={}
   for(const id of Object.keys(main[field]))if(id.startsWith('s')){sent[field][id]=main[field][id];delete main[field][id]}
  }
  localStorage.setItem(storage,JSON.stringify({...main,sent143:sent}))
 }
 const load=()=>{
  const old=localStorage.getItem(storage);if(!old)return
  const rec=JSON.parse(old),s=rec.sent143
  if(s){
   for(const field of ['stars','progress','wrong'])rec[field]=rec[field].concat(s[field])
   for(const field of ['due','steps','seen','recentAreas'])rec[field]={...rec[field],...s[field]}
  }
  Object.assign(S,clean(rec))
 }
 const save=()=>store143(S)
 load()
 document.body.className='atHome'
 document.body.innerHTML='<div class="shell"><aside class="sidebar"><button class="nLogo" data-n="0">'+logo+'</button><nav class="nNav">'+menu([0])+'<button data-go="levels" class="jlNav">'+icon(1)+'JLPT</button>'+menu([1,2,3,4,5])+'</nav></aside><main><header class="topbar"><button class="nLogo" data-n="0">'+logo+'</button><span class="crumb">나랑 일본어랑</span><div class="top-actions"><button class="btn" data-n="5" aria-label="설정">'+icon(5)+'</button></div></header><footer><p role="status" id="msg"></p><button class="btn" id="private">기존 C 패키지 열기</button><details><summary>공개 학습판 · 출처 및 라이선스</summary>발음 원본 MP3 · <a href="https://github.com/tofugu/japanese-vocabulary-pronunciation-audio">Tofugu / WaniKani</a> · <a href="https://www.tofugu.com">Tofugu</a> · <a href="https://www.wanikani.com">WaniKani</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a><br>획순 경로와 번호 추출 · <a href="https://kanjivg.tagaini.net/">KanjiVG © Ulrich Apel</a> · <a href="https://creativecommons.org/licenses/by-sa/3.0/">CC BY-SA 3.0</a><br>OFL 1.1 · <a href="./assets/pretendard.txt">Pretendard</a> · <a href="./assets/noto.txt">Noto Sans JP</a></details></footer></main></div><nav class="mobileHaru">'+menu([0,1,2,4],true)+'</nav>'
 get('footer').before(page);get('footer').append(info)
 get('#private').onclick=()=>location.replace('?private=1')
 const msg=t=>get('#msg').textContent=t
 const mode=localStorage.getItem('jp-theme')||'auto'
 function theme(v){
  const dark=v==='dark'||v==='auto'&&matchMedia('(prefers-color-scheme: dark)').matches
  document.documentElement.dataset.theme=dark?'dark':'light'
  document.body.classList.toggle('dark-mode',dark)
 }
 theme(mode)
 let generation=0,audio,src,seq=0
 function stop(){seq++;if(utterance6){utterance6=null;window.speechSynthesis?.cancel()}audio?.pause();if(src)URL.revokeObjectURL(src);src=null}
 const jobs6=new Map()
function asset(id){
 if(!jobs6.has(id))jobs6.set(id,fetch6(id).finally(()=>jobs6.delete(id)))
 return jobs6.get(id)
}
const sync6=document.createElement('p')
sync6.setAttribute('role','status')
get('footer').prepend(sync6)
let warming6
function warm6(){
 if(warming6)return warming6
 warming6=(async()=>{
  let done=0,miss=0
  const keys=['k','w','v','i','n','p','g','t','s','a0','a1','a2','a3']
  for(const k of keys){
   try{await asset(k);done++}catch{miss++}
   sync6.textContent='학습 자료 준비 '+done+' / '+keys.length
  }
  if(!await ready||miss){
   sync6.textContent='오프라인 준비 미완료 · 연결 후 다시 시도합니다.'
   return false
  }
  sync6.textContent='오프라인 저장 완료 · 학습 자료 9종과 녹음 4개'
  return true
 })().finally(()=>warming6=null)
 return warming6
}
let utterance6
function voice6(){
 try{return window.speechSynthesis?.getVoices().find(v=>v.localService===true&&/^ja(?:[-_]JP)?$/i.test(v.lang))}catch{return null}
}
function speak6(target,text){
 if(!text)return
 const b=document.createElement('button')
 b.className='btn localVoice6';b.type='button';b.textContent='♪ 기기 음성 · 임시'
 const status=document.createElement('small')
 status.setAttribute('role','status')
 b.onclick=()=>{
  const v=voice6()
  if(!v){status.textContent='일본어 기기 음성을 사용할 수 없습니다.';return}
  stop()
  try{
   const u=utterance6=new SpeechSynthesisUtterance(text)
   u.voice=v;u.lang=v.lang;u.rate=S.rate;u.volume=S.volume/100
   status.textContent=''
   u.onerror=()=>{if(utterance6===u){status.textContent='기기 재생 실패';utterance6=null}}
   u.onend=()=>{if(utterance6===u)utterance6=null}
   speechSynthesis.speak(u)
  }catch{status.textContent='기기 재생 실패'}
 }
 target.append(b,status)
}
voice6()

 async function fetch6(id){
  const [f,h]=catalog[id],u=url(f)
  const cache=await caches.open('jp-open-v1')
  const cached=await cache.match(u)
  if(cached){const b=await cached.arrayBuffer();if(await sha(b)===h)return b}
  const r=await fetch(u,{cache:'no-store',credentials:'omit',redirect:'error'})
  if(!r.ok)throw Error()
  const b=await r.arrayBuffer()
  if(await sha(b)!==h)throw Error()
  await cache.put(u,new Response(b))
  return b
 }
 const isDemo143=id=>id==='w2'||id==='w3'
const wordNotice143='단어 급수는 표기 한자 난이도만 반영한 임시 참고 분류입니다. JLPT 공식 어휘 목록이 아닙니다.'
const levels143=['전체','N5','N4','N3','N2','N1','미분류'],tests143={k:2,w:10,g:5,s:14}
let filter143=0,grade143=0,term143='',preset143=null,library143,index143
const matches143=(x,l)=>!l||(x.lv||'미분류')===levels143[l]
const data=async id=>{
 if(!library143)library143=Promise.all(Object.keys(areas).map(async a=>[a,await raw143(a)])).then(entries=>{
  const db=Object.fromEntries(entries)
  db.w=db.w.filter(x=>!x.demo&&!isDemo143(x.id))
  index143=new Map(entries.flatMap(([,rows])=>rows.map(x=>[x.id,x])))
  for(const x of db.s){
   x.key=x.id;x.m=x.ko;x.r='';x.ruby=[]
   let last=0
   for(const [i,n,r] of x.spans){
    if(i>last)x.ruby.push([x.j.slice(last,i),''])
    x.ruby.push([x.j.slice(i,i+n),r]);last=i+n
   }
   if(last<x.j.length)x.ruby.push([x.j.slice(last),''])
   x.reading=x.ruby.map(([j,r])=>r||j).join('')
  }
  for(const [a,rows] of entries)for(const x of rows){
   if(!x.examples&&!x.refs)continue
   x.links=(x.examples||x.refs).filter(([id])=>!index143.get(id).hold&&(!x.examples||index143.get(id).j.includes(x.j)))
   x.ex=x.links.map(([id,v])=>{const s=index143.get(id);return [s.j,!x.examples&&v?s.alt[v-1]:s.ko]})
   if(a==='t'&&x.ex.length){x.j=x.ex[0][0];x.ko=x.m=x.ex[0][1];x.ruby=index143.get(x.links[0][0]).ruby}
   if(a==='t'&&!x.ex.length)x.hold=true
  }
  for(const s of db.s){
   if(s.hold)continue
   for(const [i,n,id] of s.core){
    if(id[0]!=='w')continue
    const w=index143.get(id)
    if(w.j!==s.j.slice(i,i+n)||w.hold)continue
    w.links??=[];w.ex??=[]
    if(w.links.length<2&&!w.links.some(([sid])=>sid===s.id)){
     w.links.push([s.id,0]);w.ex.push([s.j,s.ko])
    }
   }
  }
  return db
 }).catch(e=>{library143=null;throw e})
 return (await library143)[id]
}
const courseLinks=()=>'<div class="bar143">'+button('s','문장 학습')+'</div>'
const note143='비공식 학습 분류 · 한자는 참고 급수, 문법은 과정 급수, 문장은 출처 수업 기준입니다. 실제 시험 난이도와 다를 수 있습니다. '+wordNotice143
const picker143=()=>'<select class="btn" aria-label="학습 급수">'+levels143.map((l,i)=>'<option value="'+i+'" '+(grade143===i?'selected':'')+'>'+l+'</option>').join('')+'</select>'
async function hub143(g){
 const db=await all5();if(g!==generation)return
 const done=new Set(S.progress),wrong=new Set(S.wrong),parts=Object.keys(tests143)
 const rows=(l,a)=>db[a].filter(x=>!x.hold&&!x.demo&&matches143(x,l))
 const progress=items=>{
  const c=items.filter(x=>done.has(x.id)).length,n=items.length
  return '<p>완료 '+c+' / '+n+' · '+(n?Math.floor(c*100/n):0)+'%</p><progress value="'+c+'" max="'+(n||1)+'"></progress>'
 }
 const grade=l=>'<button type="button" class="btn" data-grade="'+l+'">'+levels143[l]+' 학습 '+icon(6)+'</button>'
 const l=grade143
 if(!l){
  page.innerHTML='<h1>JLPT 학습</h1><p>한자 · 단어 · 문법 · 문장</p><div class="courses143 gradecards04">'+[1,2,3,4,5].map(i=>{
   const items=parts.flatMap(a=>rows(i,a)),n=items.length,c=items.filter(x=>done.has(x.id)).length
   return '<button type="button" class="grade04" data-grade="'+i+'"><strong>'+levels143[i]+'</strong><span><small>완료 '+c+' / '+n+' · '+(n?Math.floor(c*100/n):0)+'%</small><progress value="'+c+'" max="'+(n||1)+'"></progress></span>'+icon(6)+'</button>'
  }).join('')+'</div><div class="bar143">'+button('coursek','전체 상용한자 '+rows(0,'k').length.toLocaleString('ko-KR')+'자')+grade(6)+'</div><p>'+note143+'</p>'
 }else{
  const all=parts.flatMap(a=>rows(l,a)),n=all.filter(x=>wrong.has(x.id)).length
  page.innerHTML='<div class="nSection"><h1>'+levels143[l]+' 학습</h1>'+button('levels','급수 선택')+'</div><section class="detail-hero summary04"><h2>학습 진도</h2>'+progress(all)+'<div class="bar143"><button class="btn" data-plan="mix">랜덤 학습</button><button class="btn primary" data-plan="exam">'+levels143[l]+' 테스트</button><button class="btn" data-plan="wrong" '+(n?'':'disabled')+'>오답 복습 · '+n+'</button></div></section><div class="courses143">'+Object.entries(tests143).map(([a,t])=>{
   const list=rows(l,a)
   return '<section class="detail-hero"><h2>'+areas[a]+'</h2>'+progress(list)+'<div class="bar143">'+(list.length?button('course'+a,areas[a]+' 학습')+'<button class="btn" data-quiz="'+t+'">테스트</button>':'연결된 자료 없음')+'</div></section>'
  }).join('')+'</div><p>'+note143+'</p>'
 }
 for(const el of page.querySelectorAll('[data-grade]'))el.onclick=()=>run('grade'+el.dataset.grade)
 for(const el of page.querySelectorAll('[data-quiz],[data-plan]'))el.onclick=()=>{preset143=[Number(el.dataset.quiz||12),l,el.dataset.plan||'area'];run('test')}
}


const states143=['전체 상태','미학습','학습 완료','즐겨찾기','오답','복습 예정','명사']
function filters143(a){

 const bar=document.createElement('form')
 bar.className='bar143 filter143'
 bar.innerHTML=button('levels','JLPT')+picker143()+'<select aria-label="학습 상태" class="btn">'+states143.slice(0,a==='w'?7:6).map((v,i)=>'<option value="'+i+'">'+v+'</option>').join('')+'</select><input type="search" aria-label="학습 검색" placeholder="일본어 · 읽기 · 뜻"><button class="btn">검색</button>'
 bar.firstChild.type='button';if(grade143){bar.firstChild.dataset.go='grade'+grade143;bar.firstChild.textContent=levels143[grade143]+' 메뉴'}
 const input=bar.querySelector('input'),sel=bar.querySelector('select')
 const state=bar.querySelectorAll('select')[1]
 state.value=filter143;state.onchange=()=>{filter143=+state.value;run('course'+a)}
 input.value=term143
 sel.onchange=()=>{grade143=+sel.value;term143='';run('course'+a)}
 bar.onsubmit=e=>{e.preventDefault();term143=input.value.trim();run('course'+a)}
 input.onsearch=()=>{if(!input.value&&term143){term143='';run('course'+a)}}
 page.prepend(bar)
 if(a==='w'){const note=document.createElement('p');note.className='wordNotice143';note.textContent=wordNotice143;bar.after(note)}
}
function info143(s,ch){
 const items=s.core.map(([i,n,id])=>{const x=index143.get(id);return [s.j.slice(i,i+n),id[0]==='k'?{j:x.related[0],r:x.related[1],ko:x.related[2]}:x]}).filter(([w,x])=>x?.ko&&(!ch||w.includes(ch)))
 const g=index143.get(s.grammar)
 const rule=g?[g.j,(g.ko||g.m)+(g.rule?' · '+g.rule:'')]:s.basic
 const words=items.slice(0,ch?1:5).map(([w,x])=>'<span lang="ja">'+spell(x)+'</span> · '+esc(x.ko)).join('<br>')
 return '<div class="facts143"><small>학습 급수 · '+(s.lv||'미분류')+' (비공식)'+'</small>'+(words?'<div><strong>핵심 단어</strong>'+words+'</div>':'')+(rule?'<div><strong>관련 문법</strong>'+esc(rule.join(' · '))+'</div>':'')+'</div>'
}


function order143(stage,c){
 if(!Intl.Segmenter)return
 let j=c.j,a=Array.from(new Intl.Segmenter('ja',{granularity:'word'}).segment(j),p=>p.segment).filter(t=>!/[。！？]/.test(t))
 if(a.length<2)return
 let box=document.createElement('details');box.innerHTML='<summary>문장 배열 연습</summary><p>'+esc(c.ko)+'</p><b lang="ja"></b><div class="bar143"></div><button class="btn">한 칸 취소</button><p role="status"></p>'
 let used=[],out=box.querySelector('b'),msg=box.lastElementChild
 function refresh(){out.textContent=used.map(x=>x.textContent).join('');msg.textContent=used.length===a.length?(out.textContent===a.join('')?'모범 문장과 일치합니다':'자동 판정 보류 · 모범 답안과 비교하세요 '+j+'') : ''}
 box.querySelector('button').onclick=()=>{let b=used.pop();if(b)b.disabled=false;refresh()}
 const tray=box.querySelector('div')
 function reset(){used=[];for(let b of tray.children)b.disabled=false;refresh()}
 function shuffle(){reset();const seq=[...a];for(let i=seq.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[seq[i],seq[j]]=[seq[j],seq[i]]}
 if(seq.join('')===a.join(''))seq.reverse()
 if(seq.join('')===a.join('')){let i=seq.findIndex(t=>t!==seq[0]);if(i<0)return;[seq[0],seq[i]]=[seq[i],seq[0]]}
 if(seq.join('')===a.join(''))return
 tray.replaceChildren()
 for(let t of seq){let b=document.createElement('button');b.className='btn';b.textContent=t;b.onclick=()=>{b.disabled=true;used.push(b);refresh()};box.querySelector('div').append(b)}
 }
 for(let [label,fn] of [['다시 섞기',shuffle],['초기화',reset]]){let b=document.createElement('button');b.className='btn';b.textContent=label;b.onclick=fn;box.append(b)}
 shuffle()
 if(tray.children.length){box.className='order143';stage.append(box)}
}
let flash143=false
function cards143(a){
 if(!['k','w'].includes(a)){flash143=false;return}
 const root=page.querySelector('.study142'),bar=document.createElement('div')
 bar.className='bar143'
 const toggle=document.createElement('button'),flip=document.createElement('button')
 toggle.className=flip.className='btn'
 function display(conceal){
  root.classList.toggle('conceal143',conceal)
  toggle.textContent=flash143?'일반 학습':'암기 카드'
  flip.textContent=conceal?'정답 보기':'다시 가리기'
  flip.hidden=!flash143
 }
 toggle.onclick=()=>{flash143=!flash143;display(flash143)}
 flip.onclick=()=>display(!root.classList.contains('conceal143'))
 bar.append(toggle,flip);root.querySelector('.studyNav').before(bar)
 display(flash143)
}

 const raw143=async id=>JSON.parse(new TextDecoder().decode(await asset(id)))
 async function play(id){
  stop();const n=seq,b=await asset(id)
  if(seq!==n)return
  src=URL.createObjectURL(new Blob([b],{type:'audio/mpeg'}))
  audio=new Audio(src);audio.onended=()=>{if(seq===n)stop()}
  audio.volume=S.volume/100;audio.playbackRate=S.rate;await audio.play()
 }
 const button=(k,t)=>'<button class="btn" data-go="'+k+'">'+t+'</button>'
 const areas={k:'한자',w:'단어',v:'동사',i:'い형용사',n:'な형용사',g:'문법',p:'조사',t:'실전 회화',s:'문장'}
 const issueKey='jp-public-issues-1'
 function issueRows(){
  const rows=JSON.parse(localStorage.getItem(issueKey)||'[]')
  if(!Array.isArray(rows))throw Error()
  return rows
 }
 function reportButton(x,target,original,reading,meaning,part,voice){
  const b=document.createElement('button')
  b.className='btn signal';b.textContent='오류 신고';b.type='button'
  b.onclick=()=>{
   const d=document.createElement('dialog')
   d.innerHTML='<form><h2>오류 신고</h2><p lang="ja"></p><select aria-label="오류 유형"></select><p><textarea rows="4" maxlength="1500" style="width:100%" aria-label="사용자 의견"></textarea></p><p>기기에만 저장됩니다. 설정에서 JSON으로 내보낼 수 있습니다.</p><button type="button" class="btn">취소</button> <button class="btn primary">신고 저장</button></form>'
   const select=d.querySelector('select')
   for(const t of ['한국어 번역 오류','일본어 표기 오류','후리가나 오류','한자 읽기 오류','실제 음성 발음 오류','후리가나와 음성 불일치','음성 깨짐','부자연스러운 억양','예문 오류','문법 설명 오류','테스트 정답 오류','기타 오류'])select.add(new Option(t))
   d.querySelector('p').textContent=original
   d.querySelector('button').onclick=()=>d.close()
   d.onclose=()=>d.remove()
   d.querySelector('form').onsubmit=e=>{
    e.preventDefault()
    try{
     const rows=issueRows(),a=x.id[0],audioId=voice?catalog[voice][1]:null
     rows.push({id:x.key,publicId:x.id,part,original,reading,meaning,group:areas[a],synthesis:{id:audioId},engine:audioId?'Tofugu / WaniKani':null,type:select.value,memo:d.querySelector('textarea').value,created:new Date().toISOString(),version:'1.4.0.4',dataVersion:catalog[a][1]})
     localStorage.setItem(issueKey,JSON.stringify(rows));d.close();msg('오류 신고를 저장했습니다.')
    }catch{d.querySelector('p').textContent='저장하지 못했습니다. 기기 저장 공간을 확인하세요.'}
   }
   document.body.append(d);d.showModal()
  }
  target.append(b)
 }
 // Platform-neutral quiz, schedule and media contracts.
const HaruCore=Object.freeze({
 normalize:x=>x.normalize('NFKC').replace(/[。？?\s]/g,'').replace(/[ァ-ヶ]/g,t=>String.fromCharCode(t.charCodeAt(0)-96)),
 grade(input,accept,open=false,reject=[]){return accept.filter(Boolean).some(t=>this.normalize(t)===this.normalize(input))?true:open&&!reject.some(t=>this.normalize(t)===this.normalize(input))?null:false},
 review(step,ok){let index=ok?Math.min(4,(step??-1)+1):-1;return {step:index,days:ok?[1,3,7,14,30][index]:1}},
 pack(items,levels,speakers=[6,2]){let seen=new Map();for(let i of items)if(levels.includes(i.level)&&speakers.includes(i.voice)&&i.approved&&i.hash)seen.set(i.hash,i);return {files:[...seen.values()],bytes:[...seen.values()].reduce((a,i)=>a+i.bytes,0)}}
})

const all5=async()=>Object.fromEntries(await Promise.all(Object.keys(areas).map(async a=>[a,await data(a)])))
function mark5(id,ok,quiz,a){
 load()
 const d=new Date(),step=HaruCore.review(S.steps[id],ok)
 if(a!=null)S.recentAreas[id]=a;else delete S.recentAreas[id]
 if(ok&&'kwgs'.includes(id[0])){if(S.day04!==dateKey()){S.done04=[];S.day04=dateKey()}if(!S.done04.includes(id))S.done04.push(id)}
 S.seen[id]=dateKey();d.setDate(d.getDate()+step.days)
 S.due[id]=d.toLocaleDateString('sv-SE');S.steps[id]=step.step
 if(quiz){S.quizTotal++;S.quizCorrect+=+ok}
 else if(id[0]==='k')S.days[dateKey()]=(S.days[dateKey()]||0)+1
 S.wrong=S.wrong.filter(v=>v!==id)
 if(!ok)S.wrong.push(id)
 else if(!S.progress.includes(id))S.progress.push(id)
 save()
}
function preferences5(){
 page.insertAdjacentHTML('beforeend','<p><label>음량 <input id="volume5" type="range" min="0" max="100"></label><label>속도 <input id="rate5" type="number" min="0.5" max="2" step="0.05"></label></p><details><summary>개인판 기록 선택 이전</summary><p>haru-v6 JSON 파일을 기기 안에서만 읽습니다. 기존 기록과 충돌하면 현재 값을 유지합니다.</p><input type="file" id="legacy5" accept=".json"><div id="fields5"></div><button class="btn" id="preview5">미리보기</button><p id="summary5"></p><button id="apply5" class="btn" disabled>백업 후 합치기</button><button class="btn" id="rollback5">이전 직전으로 복구</button></details>')
 for(let [id,k] of [['volume5','volume'],['rate5','rate']]){
 const el=get('#'+id);el.value=S[k];el.onchange=()=>{if(el.value&&el.checkValidity()){load();S.soundChosen=true;S[k]=+el.value;save()}}
 }
 const select={favorites:'한자 즐겨찾기',wrong:'한자 오답',mastered:'한자 완료',verbs:'동사 완료',courses:'과정 완료·즐겨찾기·오답·복습일',verbNotes:'동사 즐겨찾기·오답',sound:'음량·단어 속도'}
 const panel=get('#fields5'),apply=get('#apply5'),preview=get('#preview5'),summary=get('#summary5'),backup=storage+'-before5'
 panel.innerHTML=Object.entries(select).map(([k,v])=>'<label><input type="checkbox" value="'+k+'">'+v+'</label> ').join('')
 let rev=0
 panel.parentElement.onchange=()=>{rev++;apply.disabled=true;summary.textContent=''}
 preview.onclick=async()=>{
  const stamp=++rev;apply.disabled=true
  try{
   const f=get('#legacy5').files[0],chosen=[...panel.querySelectorAll(':checked')].map(b=>b.value)
   if(!f||f.size>8000000||!chosen.length)throw Error()
   const input=JSON.parse(await f.text()),db=await all5()
   if(stamp!==rev||!panel.isConnected)return
   const before=localStorage.getItem(storage);load()
   const next=structuredClone(S),result=plan(db,input,next,chosen.filter(k=>!['sound','verbNotes'].includes(k)))
   let n=0
   for(const {target,id} of result.add)next[target].push(id)
   if(chosen.includes('verbNotes')){
    const v=input.data['haru-verbs-1']||{},lookup=new Map(db.v.map(x=>[x.key,x.id]))
    if(!Array.isArray(v.fav??[])||v.wrong&&typeof v.wrong!=='object')throw Error()
    for(const [target,keys] of [['stars',v.fav||[]],['wrong',Object.values(v.wrong||{}).map(x=>x.w)]]){
     for(const k of keys){
      const id=lookup.get(k)
      if(!id)result.hold.push({})
      else if(next[target].includes(id))result.dups.push({})
      else{next[target].push(id);n++}
     }
    }
   }
   if(chosen.includes('courses')){
    const index=new Map(Object.values(db).flat().map(x=>[x.key,x.id]))
    for(const [key,x] of Object.entries(input.data.course9||{})){
     let id=index.get(key)
     if(!id||!key.includes('|')||!['i','n','p','t','g'].includes(id[0]))continue
     if(x.star===true&&!next.stars.includes(id)){next.stars.push(id);n++}
     if(x.wrong===true&&!next.wrong.includes(id)){next.wrong.push(id);n++}
     if(x.due&&next.due[id]&&next.due[id]!==x.due)result.hold.push({})
     if(x.due&&!next.due[id]){next.due[id]=x.due;next.steps[id]=x.step??-1;n++}
    }
   }
   if(chosen.includes('sound')){
    const sound=input.data['haruSound-v1']
    if(sound&&!next.soundChosen&&next.rate===1&&next.volume===80&&sound.volume!=null&&sound.wordJsut!=null){next.soundChosen=true;next.volume=sound.volume;next.rate=sound.wordJsut;n++}
    else result.hold.push({})
   }
   clean(next)
   summary.textContent='추가 '+(result.add.length+n)+' · 중복 '+result.dups.length+' · 보류 '+result.hold.length+' · 적용 후 음량 '+next.volume+'%, 속도 '+next.rate+'배'
   apply.disabled=!(result.add.length+n)
   apply.onclick=()=>{
    if(stamp!==rev||!confirm('현재 공개판 기록을 백업하고 선택한 항목을 합칠까요?'))return
    try{
     if(localStorage.getItem(storage)!==before||stamp!==rev)throw Error()
     localStorage.setItem(backup,JSON.stringify(clean(S)))
     store143(next)
     load();apply.disabled=true;summary.textContent='이전 완료'
    }catch{summary.textContent='저장 실패 또는 기록 변경 · 미리보기를 다시 확인하세요.'}
   }
  }catch{summary.textContent='파일 형식과 이전 항목을 확인하세요.'}
 }
 get('#rollback5').onclick=()=>{try{
 const prev=clean(JSON.parse(localStorage.getItem(backup)))
 if(confirm('이전 후 추가한 기록도 되돌립니다. 복구할까요?')){store143(prev);run('prefs')}
 }catch{summary.textContent='복구할 백업이 없습니다.'}}
}

'use strict'
// Development only. No storage, network or writes. Inputs must already be parsed by the app.
const fields4=['동사','명사','한자','형용사','조사','문법','회화','자동사·타동사','동사 활용','형용사 활용','단어','듣기','랜덤 종합','오답 전용']
function plan(db,backup,current,selected=[]){
 if(backup?.schema!=='haru-v6'||!backup.data||!Array.isArray(selected)||!Array.isArray(current?.stars)||!Array.isArray(current?.wrong))throw Error('schema')
 const allowed=['favorites','wrong','mastered','verbs','courses']
 if(selected.some(x=>!allowed.includes(x)))throw Error('selection')
 const add=[],hold=[],dups=[],seen=new Set(),index=new Map()
 for(const [a,rows] of Object.entries(db))for(const x of rows){
  const ref=a+'|'+x.key
  index.set(ref,index.has(ref)?null:x.id)
 }
 function propose(kind,area,k,target){
  if(typeof k!=='string'||!k||k.length>200)throw Error('key')
  const id=index.get(area+'|'+k)
  if(!id){hold.push({kind,reason:'unknown or ambiguous'});return}
  if(target==='progress'&&!current.progress){hold.push({kind,id,reason:'no equivalent progress field'});return}
  const token=target+'|'+id
  if(current[target].includes(id)||seen.has(token)){dups.push({kind,id});return}
  seen.add(token);add.push({kind,target,id})
 }
 const own=backup.data['haruKanji-v1']||{}
 for(const [name,target] of [['favorites','stars'],['mastered','progress']]){
  if(!selected.includes(name))continue
  const arr=own[name]??[]
  if(!Array.isArray(arr)||arr.length>50000)throw Error('list')
  arr.forEach(k=>propose(name,'k',k,target))
 }
 if(selected.includes('wrong')){
  const obj=own.wrong??{}
  if(typeof obj!=='object'||Array.isArray(obj))throw Error('wrong')
  for(const [k,v] of Object.entries(obj)){
   if(!Number.isSafeInteger(v)||v<0)throw Error('counter')
   if(v)propose('wrong','k',k,'wrong')
  }
 }
 if(selected.includes('verbs')){
  const a=backup.data['haru-verbs-1']?.done??[]
  if(!Array.isArray(a))throw Error('done')
  a.forEach(k=>propose('verbs','v',k,'progress'))
 }
 if(selected.includes('courses'))for(const k of Object.keys(backup.data.course9||{})){
  const a=new Map([['い형용사','i'],['な형용사','n'],['조사','p'],['문법','g'],['회화','t']]).get(k.split('|')[0])
  const rec=backup.data.course9[k];if(!rec||typeof rec!=='object')throw Error('course');if(rec.done===true||rec.due&&rec.step>=0)propose('courses',a,k,'progress')
 }
 return {add,hold,dups}
}
// 1.3.1 index order. Supply candidates, not final graded questions.
function pools(db,wrong=[]){
 const {k,w,v,i,n,p,g,t}=db,adj=i.concat(n),all=Object.values(db).flat(),miss=new Set(wrong)
 const verbs=new Set(v.map(x=>x.j))
 const base=[v,w.filter(x=>x.noun),k,adj,p,g,t,v.filter(x=>x.tr==='자'&&verbs.has(x.pair)),v.filter(x=>x.forms?.length),adj.filter(x=>x.forms?.length),w]
 return fields4.map((field,a)=>{
  const rows=a<11?base[a]:a===11?all.filter(x=>x.a):a===12?all:all.filter(x=>miss.has(x.id))
  return {a,field,rows:rows.map(x=>({key:x.key,id:x.id})),needs:['읽기','읽기','검증 훈음','읽기','빈칸·허용답','빈칸·허용답','대화 원문','대응 동사','안전한 활용 필터','빈칸·허용답','읽기','재생 가능 ID','유효 문항','영역별 오답'][a]}
 })
}

const practice=(()=>{
 let scoped=null
 
 const areas=['동사','명사','한자','형용사','조사','문법','회화','자동사·타동사','동사 활용','형용사 활용','단어']
const fields=[...areas,'듣기','랜덤 종합','오답 전용','문장']
const filters=['전체','미학습','학습한 내용','최근 7일','오답']
const pick=a=>a[Math.floor(Math.random()*a.length)]
function mix(a){
 for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}
 return a
}
function date(n=0){const d=new Date();d.setDate(d.getDate()+n);return d.toLocaleDateString('sv-SE')}
let dlg,origin,offset,playing=false,confirmExit
function leaveTest(){
 if(!dlg||dlg.tagName!=='MAIN')return
 playing=false;confirmExit?.close()
 HaruSound.stop();dlg.remove();dlg=null
 document.body.classList.remove('testing131');if(scoped){grade143=scoped[1];scoped=null;load();void hub143(generation)}
 origin?.focus({preventScroll:true});window.scrollTo({top:offset,behavior:'instant'})
}
function askExit(){
 if(confirmExit?.open)return
 const box=confirmExit=document.createElement('dialog')
 box.className='exit131';box.setAttribute('aria-labelledby','exitTitle131')
 box.innerHTML='<h2 id="exitTitle131">테스트를 종료할까요?</h2><p>이미 채점한 답은 저장됩니다. 남은 문제는 이어 풀 수 없습니다.</p><form method="dialog"><button class="btn primary" autofocus value="stay">계속 풀기</button><button class="btn" value="end">테스트 종료</button></form>'
 document.body.append(box)
 box.onclose=()=>{box.remove();confirmExit=null
  if(box.returnValue==='end'&&dlg?.tagName==='MAIN'){playing=false;history.back()}
 }
 box.showModal()
}
function requestExit(){if(playing)askExit();else history.back()}
window.addEventListener('popstate',()=>{
 if(dlg?.tagName!=='MAIN')return
 if(!playing)return leaveTest()
 history.pushState({study131:true},'')
 askExit()
})
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&dlg?.tagName==='MAIN'&&!confirmExit?.open&&!document.querySelector('dialog[open]')){e.preventDefault();requestExit()}
})
function openStudy(daily,b){
 if(dlg?.isConnected)return
 origin=b;offset=scrollY
 dlg=document.createElement(daily?'dialog':'main')
dlg.id='customStudy';dlg.setAttribute('aria-labelledby','p2title')
document.body.append(dlg)
if(daily){
  dlg.onclose=()=>{HaruSound.stop();dlg.remove();dlg=null}
  config(true);dlg.showModal()
 }else{
  history.pushState({study131:true},'')
  document.body.classList.add('testing131')
  config(false)
 }
}
const q=s=>dlg.querySelector(s)
function page(title,body){
 dlg.innerHTML='<button data-close-study class="btn">닫기</button><h2 id="p2title">'+title+'</h2>'+body
 q('[data-close-study]').onclick=()=>dlg.tagName==='MAIN'?requestExit():dlg.close()
 if(dlg.tagName==='MAIN'){
  dlg.insertAdjacentHTML('afterbegin','<div class="testBrand"><img src="./assets/book.svg" width="36" height="36" alt="">나랑 일본어랑</div>')
  q('#p2title').tabIndex=-1;q('#p2title').focus({preventScroll:true})
  window.scrollTo({top:0,behavior:'instant'})
 }
 dlg.scrollTop=0
}
function select(name,title,items){
 return '<label>'+title+'<select name="'+name+'">'+items.map((t,i)=>'<option value="'+i+'">'+t+'</option>').join('')+'</select></label>'
}
function run(list,pool,daily,typed,listening){
 let n=0,correct=0,ungraded=0
 function draw(){
  dlg.querySelector('.signal')?.remove();HaruSound.stop()
  playing=!daily&&n<list.length
  if(n===list.length){
   page('학습 결과','<p>'+n+'문항 · '+(daily?'기억함 ':'정답 ')+correct+' · 다시 학습 '+(n-correct-ungraded)+' · 미채점 '+ungraded+'</p><button class="btn primary" id="againStudy">다시 설정</button>')
   q('#againStudy').onclick=()=>config(daily);return
  }
  const x=list[n],answer=x.answers[0],sound=x.sound
  const play=()=>HaruSound.play([sound])
  const read=[0,1,3,10].includes(x.a)
  listening=x.a===11;const prompt=listening?'듣고 히라가나로 답하세요':x.question
  const opts=[answer]
  if(!daily&&!typed){
   for(const z of pool.get(x.a)){
    const t=z.answers[0]
    if(!opts.includes(t)&&!HaruCore.grade(t,x.answers)&&(!x.blank||x.a!==4||x.blank.reject?.includes(t)))opts.push(t)
    if(opts.length===4)break
   }
  }
  if(!typed&&!daily&&x.a===4&&opts.length===1&&x.blank.reject?.length)opts.push(x.blank.reject[0])
  const entry=opts.length<2
  page(fields[x.a]+' · '+(n+1)+' / '+list.length,
   '<p class="prompt" lang="ja">'+esc(prompt)+'</p>'+(read&&!listening?'<p>히라가나 읽기</p>':'')+
   '<button class="btn" id="hearStudy" type="button">♪ 듣기</button><div id="respond">'+(daily?'<button class="btn primary">답 확인</button>':entry?'<form><input aria-label="정답" required autocomplete="off" placeholder="정답 직접 입력"><button class="btn primary">확인</button></form>':'<div class="choices answers">'+mix(opts).map(t=>'<button class="btn" lang="ja">'+esc(t)+'</button>').join('')+'</div>')+'</div><div class="studyNote" role="status"></div>')
  if(!daily){
   q('#p2title').insertAdjacentHTML('afterend','<progress aria-label="문제 진행률" max="'+list.length+'" value="'+(n+1)+'"></progress>')
   q('#respond input')?.setAttribute('lang','ja')
  }
  const hear=q('#hearStudy'),box=q('#respond'),note=q('.studyNote')
  hear.hidden=!listening;hear.onclick=play;if(listening)play()
  function grade(ok){Day.mark(x.id,ok,x.a);n++;draw()}
  function reveal(t){
   const ok=daily?null:HaruCore.grade(t,x.answers,[4,5,6].includes(x.a)&&typed,x.blank?.reject||[])
   box.replaceChildren()
   hear.hidden=!HaruSound.ready(sound[0],sound[2])
   if(!hear.hidden)hear.textContent=sound[1]==='sentence'?'♪ 예문 듣기':'♪ 발음 듣기'
const answers=esc([...new Set(x.answers)].join(' / '))
   const why=x.why||'',meaning=x.meaning||why
   const extra=why===meaning?'':why.startsWith(meaning+' · ')?why.slice(meaning.length+3):why
   if(daily){
    const [w,,r]=sound
    note.innerHTML='<strong>'+(r&&w===answer?Lesson.word(w,r)+Lesson.reading(w,r):r&&w===x.question?Lesson.word(w,r)+Lesson.reading(w,r):answers)+'</strong><p>'+esc(why)+'</p>'
   }else{
    note.innerHTML='<strong class="'+(ok===null?'':ok?'right131':'wrong131')+'">'+(ok===null?'미채점':ok?'정답입니다':'오답입니다')+'</strong><dl>'+
     (listening?'<dt>들은 표현</dt><dd lang="ja">'+esc(x.question)+'</dd>':'')+
     '<dt>내 답</dt><dd lang="ja">'+esc(t)+'</dd><dt>'+(ok===null?'기준 답안':'정답')+'</dt><dd lang="ja">'+answers+'</dd>'+
     '<dt>한국어 뜻</dt><dd>'+esc(meaning)+'</dd></dl>'+(extra?'<p>해설 · '+esc(extra)+'</p>':'')
   }
   if(daily){
    note.insertAdjacentHTML('beforeend','<button class="btn">다시 학습</button> <button class="btn primary">기억함</button>')
    note.querySelectorAll('button').forEach((b,i)=>b.onclick=()=>grade(i===1))
   }else{
    if(ok===null)ungraded++
    else{Day.mark(x.id,ok,x.a);if(ok)correct++}
    note.insertAdjacentHTML('beforeend','<button class="btn primary">다음</button>')
    note.querySelector('button').textContent=n+1===list.length?'결과 보기':'다음 문제';note.querySelector('button').onclick=()=>{n++;draw()}
   }
  }
  reportButton(x.row,dlg,x.question,null,null,'quiz',sound[0]);if(daily)box.querySelector('button').onclick=()=>reveal('')
  else if(entry)box.querySelector('form').onsubmit=e=>{e.preventDefault();const t=box.querySelector('input').value.trim();if(t)reveal(t)}
  else box.querySelectorAll('button').forEach(b=>b.onclick=()=>reveal(b.textContent))
 }
 draw()
}
 const Day={mark:(id,ok,a)=>mark5(id,ok,!dailyMode,a)}
 let dailyMode=false,db,groups
 const HaruSound={stop,ready:id=>!!id,play:([[id]])=>id&&play(id).catch(fail)}
 const Lesson={word:(j,r)=>spell({j,r}),reading:()=>''}
 const gaps={
  'を':['水（　）飲みます。','물을 마십니다.','へ','に','と'],
  'で':['図書館（　）本を読みます。','도서관에서 책을 읽습니다.','へ','に','を'],
  'から':['九時（　）五時まで働きます。','아홉 시부터 다섯 시까지 일합니다.','を','へ','まで'],
  'まで':['月曜から金曜（　）です。','월요일부터 금요일까지입니다.','を','から','へ'],
  'たいです':['海を見（　）。','바다를 보고 싶습니다.'],
  'てください':['ここで待っ（　）。','여기서 기다려 주세요.'],
  'ながら':['歌い（　）歩く。','노래하면서 걷는다.'],
  'かもしれません':['明日は雨（　）。','내일은 비가 올지도 모릅니다.']
 }
 function bank5(a,x,daily,reverse,level){
  const {j,r,ko,id}=x
  if(!ko||x.noQuiz||x.hold||x.demo||isDemo143(id))return
  let question=j,answers=[r],why=x.m,blank
  if(a===11){if(!x.a)return}
  else if(a===2){if(!x.hun)return;answers=[x.hun];if(reverse&&!daily){question=x.hun;answers=[j]}}
  else if(a===14||a===5&&level){answers=[ko];why=ko}
  else if(a===4||a===5){
   const gap=gaps[j];if(!gap)return
   const [prompt,meaning,...reject]=gap
   question=prompt+' · '+meaning;answers=[j];why=ko+' · '+(x.rule||meaning)
   blank={reject}
  }else if(a===6){const [s,t]=x.ex[0];question=daily?s:t;answers=[s];why=t}
  else if(a===7){if(!['開く','始まる','閉まる','落ちる','壊れる','決まる','集まる','直る'].includes(j))return
   const pair=db.v.find(y=>y.j===x.pair&&y.tr==='타'&&y.pair===j);if(!pair)return
   question=j+' → 타동사';answers=[pair.j,pair.r];why=ko+' → '+pair.ko
  }else if(a===8||a===9){
   if(a===8&&!'書く 読む 泳ぐ 食べる 待つ 話す 遊ぶ 行く 買う 飲む 見る 来る する'.split(' ').includes(j))return
   if(a===9&&!'高い 安い 小さい 大きい 新しい 寒い 静か 便利 親切 簡単'.split(' ').includes(j))return
   const [s,k]=x.forms[2];question=j+(a===8?' → て형':' → 현재 부정형 (보통체)');answers=[s,k];why=ko+' · '+s
   if(a===9&&id[0]==='n')answers.push(s.replace('じゃ','では'),k.replace('じゃ','では'))
  }else if(!r||j===r||!/[一-龯々]/.test(j))return
  if(daily){question=[8,9,7].includes(a)?question:j;if(a===6)question=x.ex[0][0]}
  return {a,id,answers,question,why,meaning:ko,sound:[x.a||'', 'word', r],blank,row:x}
 }
 function config(daily){
  playing=false;dailyMode=daily
  const counts=areas.map((t,i)=>'<label>'+t+'<input type="number" min="0" max="30" required name="n'+i+'" value="'+S.mix[i]+'"></label>').join('')
  const opts=select('level','학습 급수',levels143)+select('area','영역',fields)+select('type','답안',['객관식','직접 입력'])+select('dir','한자 방향',['한자 → 훈음','훈음 → 한자'])+'<label>문제 수<input type="number" name="count" min="1" max="100" value="10" required></label>'
  page(daily?'오늘의 랜덤 학습':'맞춤 테스트','<form><div class="choices">'+select('filter','학습 범위',filters.concat('복습 예정'))+(daily?counts:opts)+'</div><p role="status"></p><button class="btn primary">시작하기</button></form><p>확인된 자료만 출제합니다. 급수는 비공식 학습 기준입니다. '+(daily?'':wordNotice143+' ')+'급수를 고른 문법 시험과 문장 시험은 한국어 뜻을 고릅니다.</p>')
  if(!daily&&(preset143||scoped)){
   scoped=preset143||scoped;preset143=null
   const [area,l,mode]=scoped
   const restrict=(name,value,label)=>{
    const sel=q('[name='+name+']');sel.value=value
    for(const o of [...sel.options])if(+o.value!==value)o.remove()
    if(label)sel.options[0].textContent=label
   }
   restrict('level',l)
   restrict('area',area,mode==='mix'?'랜덤 학습':mode==='wrong'?'오답 복습':mode==='exam'?'급수 종합':null)
   if(mode==='wrong')restrict('filter',4)
   if(mode==='mix')q('[name=count]').value=15
  }
  q('form').onsubmit=async e=>{
   e.preventDefault();load()
   const f=new FormData(e.target),level=scoped?scoped[1]:+f.get('level'),a=scoped?scoped[0]:+f.get('area'),filter=scoped?.[2]==='wrong'?4:+f.get('filter'),reverse=+f.get('dir'),typed=+f.get('type'),count=areas.map((_,i)=>+f.get('n'+i))
   if(daily){S.mix=count;save()}
   const pool=new Map(),list=[],used=new Set()
   for(const i of (scoped?(a===12?Object.values(tests143):[a]):a===14?[14]:Array.from({length:a===13?15:12},(_,i)=>i))){if(i===12||i===13)continue
    const qs=groups[i].filter(x=>matches143(x,level)).map(x=>bank5(i,x,daily,reverse,level)).filter(Boolean)
    const unique=new Map()
    for(let item of qs){const k=item.question;unique.set(k,unique.has(k)?null:item)}
    let rows=mix([...unique.values()].filter(Boolean));pool.set(i,rows)
    if(daily?i===11||!count[i]:a<12&&i!==a||a===12&&i===11)continue
    let left=count[i]-(daily?Object.keys(S.seen).filter(k=>!isDemo143(k)&&S.seen[k]===date()&&S.recentAreas[k]===i).length:0)
    if(daily&&left<=0)continue
    for(const item of rows){
     let id=item.id,last=S.seen[id],wrong=S.wrong.includes(id),done=!!last||S.progress.includes(id)
     if(a===13&&S.recentAreas[id]!=null&&S.recentAreas[id]!==i)continue
     if(used.has(id)||a===13&&!wrong||daily&&last===date()||![true,!done,done,last>=date(-6)&&last<=date(),wrong,S.due[id]<=date()][filter])continue
     list.push(item);used.add(id);if(daily&&!--left)break
    }
   }
   if(!list.length){q('[role=status]').textContent='이 조건에서 출제할 수 있는 문제가 없습니다.';return}
   if(!daily&&list.some(x=>x.a===11))try{await Promise.all(list.filter(x=>x.a===11).map(x=>asset(x.row.a)))}catch{if(dlg)q('[role=status]').textContent='저장된 듣기 음원을 확인하세요.';return}
   if(!dlg||!e.target.isConnected)return
   if(scoped?.[2]==='mix'){const bins=Object.values(list.reduce((b,x)=>{(b[x.a]??=[]).push(x);return b},{}));list.length=0;while(bins.some(b=>b.length))for(const b of mix([...bins]))if(b.length)list.push(b.pop())}
   run((scoped?.[2]==='mix'?list:mix(list)).slice(0,daily?list.length:+f.get('count')),pool,daily,typed,a===11)
  }
 }
 return async(daily,g)=>{
  scoped=null;db=await all5()
  if(g!==generation)return
  const map=new Map(Object.values(db).flat().map(x=>[x.id,x]))
  groups=pools(db,S.wrong).map(p=>p.rows.map(y=>map.get(y.id)))
  groups[14]=db.s
  openStudy(daily,document.activeElement)
 }
})()

 function addReports(x){
  const box=page.querySelector('.detail-main')
  reportButton(x,page.querySelector('.studyTools'),x.j,x.r,x.ko||null,'entry',x.a)
  for(const p of box.querySelectorAll('p[data-index]')){
   const i=Number(p.dataset.index)
   const [s,r]=x.forms[i];speak6(p,r||s);const voice=p.querySelector('.localVoice6');if(voice)voice.textContent='♪ 기기 · 임시';reportButton(x,p,s,r,null,'form:'+(x.formIds?.[i]??i))
  }
  if(x.rule||x.hint){
   const p=document.createElement('p');p.textContent=[x.rule,x.hint].filter(Boolean).join(' · ');if(x.hint&&x.id.startsWith('k'))p.insertAdjacentHTML('afterbegin','<strong>암기 힌트</strong>');box.append(p)
  }
  for(const [i,[j,ko]] of (x.ex||[]).entries()){
   const p=document.createElement('p'),b=document.createElement('b')
   const [sid,label]=x.links[i],sentence=index143.get(sid)
   if(x.examples)p.insertAdjacentHTML('afterbegin','<strong>예문 · '+(label||'용례')+'</strong>')
   b.lang='ja';b.innerHTML=spell(sentence);p.append(b,document.createElement('br'),ko,' ')
   speak6(p,j.replaceAll('日本で働','にほんで働'));reportButton(sentence,p,j,sentence.reading,ko,'example:'+x.id)
   p.insertAdjacentHTML('beforeend',button(sid,'문장 학습'));box.append(p)
   if(x.examples)p.insertAdjacentHTML('beforeend',info143(sentence,x.j))
  }
 }
 function exportIssues(){
  const b=document.createElement('button');b.className='btn';b.id='issuesOut'
  b.textContent='오류 신고 '+issueRows().length+'건 JSON 저장';b.disabled=!issueRows().length
  b.onclick=()=>{try{
   const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(issueRows(),null,2)],{type:'application/json'}))
   a.download='haru-errors-public-'+dateKey()+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),15000)
  }catch{fail()}}
  page.append(b)
 }

 const title='<p>학습 자료는 자동 저장됩니다. 일부 뜻과 예문은 AI 작성 자료입니다. 임시 발음은 기기의 일본어 음성으로 재생합니다. 기존 음성과 기록은 '+button('private','C 패키지')+'에서 확인하세요.</p>'
 const notice=document.createElement('p')
 notice.innerHTML='한자·단어 읽기 · <a href="https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project">JMdict</a> / <a href="https://www.edrdg.org/wiki/index.php/KANJIDIC_Project">KANJIDIC</a> © <a href="https://www.edrdg.org/edrdg/licence.html">EDRDG</a> · 표제·읽기 선별, 배열·형식 변경 · JMdict Simplified 2026-12-21 대조, 한국어 풀이 추가 · <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a> · <a href="./dictionary-mit.txt">MIT · libhangul · UniDic 고지</a> · <a href="https://github.com/onlyskin/kanjiapi.dev/blob/master/jlpt.tsv">한자 급수 kanjiapi.dev</a> · 학습 급수 및 읽기 가공'
 for(const id of ['k','w','s']){const a=document.createElement('a');a.href=url(catalog[id][0]);a.download=areas[id]+'.json';a.textContent=' · '+areas[id]+' 자료';notice.append(a)}
 get('footer details').append(notice)
 const areaLinks=()=>links([['い형용사','i'],['な형용사','n'],['조사','p'],['문법 표현','g'],['실전 회화 · 취업 · IT','t'],['작문 연습','compose']])
 function spell(x){
  // The な-adjective reading includes the copula. Display the matching attested form.
  if(x.id?.startsWith('n')&&x.forms?.[0]?.[0]===x.j+'だ'&&x.forms[0][1]===x.r)return spell({j:x.forms[0][0],r:x.r})
  if(x.j===x.r)return x.j
  if(x.ruby)return x.ruby.map(([j,r])=>r?'<ruby>'+j+'<rt>'+r+'</rt></ruby>':j).join('')
  // Leave matching okurigana outside the ruby so long inflections wrap naturally.
  if(x.r&&/[一-龯々]/.test(x.j)){
   let i=x.j.length,j=x.r.length
   while(i>1&&j>1&&/[ぁ-ゖ]/.test(x.j[i-1])&&x.j[i-1]===x.r[j-1]){i--;j--}
   if(i<x.j.length)return '<ruby>'+x.j.slice(0,i)+'<rt>'+x.r.slice(0,j)+'</rt></ruby>'+x.j.slice(i)
  }
  return x.r?'<ruby>'+x.j+'<rt>'+x.r+'</rt></ruby>':x.j
 }
 async function show(k){
  if(!/^[kw]\d+$/.test(k)&&!k.startsWith("course"))flash143=false
  if(k==='levels')grade143=0; if(k.startsWith('grade')){grade143=+k.slice(5);k='levels'}
  if(k.startsWith('course'))k=k.slice(6)
  else if(k==='levels'){filter143=0;term143=''}
  else if(!/^[kwgvipnts]\d+$/.test(k)||page.querySelector('.study142')?.dataset.kind!==k[0]){filter143=0;grade143=0;term143=''}
  if(k==='test'||k==='random'){stop();load();return practice(k==='random',++generation)}
  stop();const g=++generation
  page.dataset.view=['compose','stats','wrong','stars','quiz'].includes(k)?k:''
  msg('');load();active(({home:0,list:1,test:2,wrong:3,stats:4,prefs:5})[k]??1)
  window.scrollTo(0,0)
  if(k==='private')return click('#private')
  document.querySelector('.jlNav').setAttribute('aria-current',k==='levels'||grade143?'page':'false');if(k==='levels'){document.querySelectorAll('.nNav [data-n]').forEach(b=>b.setAttribute('aria-current','false'));return hub143(g)}
  if(k==='home'){
   page.innerHTML=start+progress()+goalPanel()+title+'<h2>학습하기</h2>'+cards()+courseLinks()+'<h2>실력 확인하기</h2><div class="nActions">'+button('test',icon(2)+'맞춤 테스트')+button('wrong',icon(3)+'오답노트')+button('random',icon(7)+'오늘의 랜덤 학습')+'</div>';bindTarget04(g)
   return
  }
  if(k==='prefs'){
   page.innerHTML='<h1>설정</h1><label>화면 테마 <select id="theme"><option value="auto">시스템 설정</option><option value="light">라이트</option><option value="dark">다크</option></select></label><p>일일 학습 목표 <input id="goal" type="number" min="1" max="999"></p>'+button('offline','공개 자료와 발음 오프라인 저장')+'<p>'+button('out','학습 기록 내보내기')+' <label>학습 기록 불러오기 <input type="file" id="in" accept=".json"></label></p>'+title
   exportIssues();preferences5()
   const t=get('#theme');t.value=localStorage.getItem('jp-theme')||'auto';t.onchange=()=>{theme(t.value);localStorage.setItem('jp-theme',t.value)}
   const goal=get('#goal');goal.value=S.goal;goal.onchange=()=>{if(goal.value&&goal.checkValidity()){load();S.goal=+goal.value;save()}}
   get('#in').onchange=async e=>{try{
    const f=e.target.files[0];if(f.size>8000000)throw Error()
    const rec=clean(JSON.parse(await f.text()))
    if(confirm('공개 학습 기록 백업만 교체할까요?')){Object.assign(S,rec);save();await show('stats')}
   }catch{msg('학습 기록 파일을 확인하세요.')}}
   return
  }
  if(k==='out'){
   const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(clean(S))],{type:'application/json'}));a.download='jp-public.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);return
  }
  if(k==="offline"){if(!await warm6())throw Error();msg('공개 자료와 발음 저장 완료');return}
  if(k==='stats'){page.innerHTML=courseLinks()+'<h1>학습 기록</h1>'+calendar().replace('한자 테스트 정답률','테스트 정답률').replace(/<button.*?<\/button>/,'')+'<div class="record142">'+button('stars','즐겨찾기')+'<p>학습 완료 '+S.progress.filter(id=>!isDemo143(id)).length+' · 복습 예정 '+Object.entries(S.due).filter(([id,d])=>!isDemo143(id)&&d<=dateKey()).length+'</p>'+button('test','맞춤 테스트 · 복습 예정 선택')+'</div>';return}
  if(k==='compose'){
   const a=['g','p','t','i','n'][Math.floor(Math.random()*5)]
   const tasks=(await data(a)).filter(x=>x.ex?.length)
   if(g!==generation)return
   const x=tasks[Math.floor(Math.random()*tasks.length)]
   const [j,ko]=x.ex[0]
   page.innerHTML='<h1>작문 연습</h1><h2></h2><p id="guide"></p><textarea id="draft" lang="ja" rows="3" style="width:100%" aria-label="일본어로 작성"></textarea><details id="answer"><summary>모범 답안과 자기 점검</summary><p lang="ja"></p></details>'+button('compose','다음 문제')
   page.querySelector('h2').textContent=ko
   get('#guide').textContent=x.topic||'사용할 표현　'+x.j
   get('#answer p').textContent=j
   const card=document.createElement('section');card.className='compose142';card.append(...Array.from(page.children).slice(1));page.append(card)
   speak6(get('#answer'),j.replaceAll('日本で働','にほんで働'));reportButton(x,get('#answer'),j,null,ko,'example:0',null)
   return
  }
  if(k==='list'){page.innerHTML=courseLinks()+cards()+areaLinks()+links([['즐겨찾기','stars'],['오답노트','wrong'],['기존 전체 과정','private']]);return}
  if(k==='stars'||k==='wrong'){
   page.innerHTML='<h1>'+(k==='stars'?'즐겨찾기':'오답노트')+'</h1>'
   const rows=(await Promise.all([...new Set(S[k].map(id=>id[0]))].map(data))).flat()
   if(g!==generation)return
   const ids=new Set(S[k]),items=rows.filter(x=>ids.has(x.id))
   page.insertAdjacentHTML('beforeend',items.length?'<div class="review142">'+items.map(x=>{
    const jp=x.id.startsWith('k')?spell({j:x.j,r:x.r.split('、')[0]}):spell(x)
    return button(x.id,'<span lang="ja">'+jp+'</span><span>'+esc(x.ko||x.m)+'</span>'+icon(6))
   }).join('')+'</div>':'<p>아직 기록이 없습니다.</p>')
   return
  }
  if(k==='quiz'){
   const rows=(await data('w')).filter(x=>!x.hold);if(g!==generation)return
   const x=rows[Math.floor(Math.random()*rows.length)],options=[x];for(let i=0,j=Math.floor(Math.random()*rows.length);i<rows.length&&options.length<4;i++){const item=rows[(i+j)%rows.length];if(!options.some(z=>z.r===item.r))options.push(item)};options.unshift(...options.splice(Math.floor(Math.random()*options.length)))
   page.innerHTML='<h1 lang="ja">'+x.j+'</h1><p>읽기를 선택하세요.</p>'+options.map(y=>'<button class="btn" data-answer="'+y.id+'">'+y.r+'</button>').join('')+'<p id="result"></p>'
   reportButton(x,page,x.j,null,null,'quiz',null)
   for(const b of page.querySelectorAll('[data-answer]'))b.onclick=()=>{
    load();for(const t of page.querySelectorAll('[data-answer]'))t.disabled=true
    const ok=x.id===b.dataset.answer;S.quizTotal++;S.quizCorrect+=+ok
    S.wrong=S.wrong.filter(i=>i!==x.id);if(!ok)S.wrong.push(x.id);save()
    get('#result').innerHTML=(ok?'정답':'오답 · 내 답 '+b.textContent)+' · '+x.r+' · '+x.m+' '+button(x.id,'복습')+button('quiz','다음 문제')
   }
   return
  }
  const done143=new Set(S.progress),stars143=new Set(S.stars),wrong143=new Set(S.wrong),day143=dateKey()
  const rows=(await data(k[0])).filter(x=>[true,!done143.has(x.id),done143.has(x.id),stars143.has(x.id),wrong143.has(x.id),S.due[x.id]<=day143,x.noun][filter143]&&(!x.hold||x.id===k)&&matches143(x,grade143)&&(!term143||[x.j,x.r,x.m,x.reading,x.topic,x.ko].some(s=>s?.includes(term143))));if(g!==generation)return
  if(!rows.length){page.innerHTML='<p>조건에 맞는 학습 자료가 없습니다.</p>'+button('list','학습 목록');filters143(k[0]);return}
  const a=k[0]
  if(k.length===1)k=rows[0].id
  const x=rows.find(r=>r.id===k)
  if(!x&&filter143)return run("course"+a);if(!x)throw Error()
  const pos=rows.indexOf(x)
  const topic=document.createElement('p');topic.textContent=x.topic||''
  const heading='<div class="nSection"><h2>'+areas[a]+' · '+(pos+1)+' / '+rows.length+'</h2>'+button('list','학습 목록')+'</div>'
  const forms=x.forms?.map(([s,r,t],index)=>'<p data-index="'+index+'" lang="ja"><span class="formText"><b>'+t+'</b> '+spell({j:s,r})+'</span></p>')||[]
  const kan=a==='k',reading=kan?x.r.split('、')[0]:null
  const hero=kan?'<h1 lang="ja">'+spell({j:x.j,r:reading})+'</h1><p class="meaning">'+esc(x.hun||x.m.split(' · ')[0])+'</p><p class="sense">일본어 의미 · '+esc(x.ko||'')+'</p>'+
   '<div class="readings">'+x.m.split(' · ').filter(v=>/^(음독|훈독) /.test(v)).map(v=>'<div><b>'+v.slice(0,2)+'</b><span lang="ja">'+esc(v.slice(3))+'</span></div>').join('')+'</div>':
   '<h1 lang="ja">'+spell(x)+'</h1><p class="meaning">'+x.m+'</p>'
  page.innerHTML=heading+'<section class="detail-hero" data-area="'+a+'">'+hero+'<div class="studyTools">'+(x.a?button('play',icon(9)+' 발음 듣기'):'')+button('star',S.stars.includes(k)?'★ 즐겨찾기 해제':'☆ 즐겨찾기')+'</div></section><div class="studyNav">'+button('prev','이전')+button('next','학습 완료 · 다음')+'</div>'
  const priority=a==='v'?x.forms.findIndex(f=>f[2]==='가능형'):-1
  const featured=priority>=5?[0,1,2,3,4,priority]:[0,1,2,3,4,5]
  page.insertAdjacentHTML("beforeend","<div class=detail-main></div>");if(forms.length)page.querySelector('.detail-main').innerHTML='<div class="grid5">'+forms.filter((_,i)=>featured.includes(i)).join('')+'</div>'+'<details><summary>활용형 더 보기</summary>'+'<div class="grid5">'+forms.filter((_,i)=>!featured.includes(i)).join('')+'</div>'+'</details>'
  if(!x.a&&!x.hold)speak6(page.querySelector('.studyTools'),kan?reading:x.r||x.j.replaceAll('日本で働','にほんで働'))
  if(x.topic)page.querySelector('.detail-hero').prepend(topic)
  if(x.related||x.other||x.senses){
   const p=document.createElement('p')
   p.textContent=x.related?'관련 단어 · '+x.related.join(' · '):[x.other&&'다른 뜻 · '+x.other,x.senses&&'JMdict '+x.senses[0][0]+' · '+x.senses.map(s=>s[1]+' ('+s[2].join(', ')+')').join(' / ')].filter(Boolean).join(' · ')
   p.className='relatedCard'
   if(x.related){
    const [word,kana,meaning]=x.related
    p.innerHTML='<strong>관련 단어</strong><span lang="ja">'+spell({j:esc(word),r:esc(kana)})+'</span><span>'+esc(meaning)+'</span>'
    speak6(p,kana)
   }
   page.querySelector('.detail-main').append(p)
  }
  if(a==='w'){
   const chars=[...new Set(x.j)],items=(await data('k')).filter(c=>chars.includes(c.j)&&!c.hold)
   if(g!==generation)return
   if(items.length)page.querySelector('.detail-main').insertAdjacentHTML('beforeend','<div class="relatedCard"><strong>관련 한자</strong>'+chars.map(j=>items.find(c=>c.j===j)).filter(Boolean).map(c=>button(c.id,c.j+' · '+esc(c.hun||c.ko))).join('')+'</div>')
  }
  if(a==='s')page.querySelector('.detail-main').innerHTML=info143(x)
  addReports(x)
  if(a==='k'&&!x.ex.length)page.querySelector('.detail-main').insertAdjacentHTML('beforeend','<p>등록된 예문이 없습니다.</p>')
  if(x.exercise&&x.ex?.length)page.querySelector('.detail-main').insertAdjacentHTML('beforeend','<details><summary>쓰기 과제 · 예문 제외</summary><p lang="ja">'+esc(x.exercise[0])+'</p>'+esc(x.exercise[1])+'</details>')
  if(a==='k')window.nInk(page,{k:x.j,strokes:x.n})
  const next=rows[(pos+1)%rows.length].id
  page.querySelector('[data-go=prev]').onclick=e=>{e.stopPropagation();run(rows[(pos+rows.length-1)%rows.length].id)}
  const jump=document.createElement('select')
  jump.className='btn';jump.style.maxWidth='100%';jump.setAttribute('aria-label',areas[a]+' 선택')
  rows.forEach((row,i)=>jump.add(new Option((i+1)+' · '+(row.topic||row.j),row.id,false,row.id===k)))
  jump.onchange=()=>run(jump.value)
  page.querySelector('.detail-hero').before(jump)
// Reparent existing controls so handlers and storage remain unchanged.
if(['k','w','v','g','i','n','p','t','s'].includes(a)){
 const el=(tag,cls,text)=>{const n=document.createElement(tag);n.className=cls;if(text)n.textContent=text;return n}
 const hero=page.querySelector('.detail-hero'),box=page.querySelector('.detail-main'),nav=page.querySelector('.studyNav'),tools=hero.querySelector('.studyTools')
 const root=el('div','study142'),left=el('div','lesson142'),head=page.querySelector('.nSection')
 root.dataset.kind=a
 head.before(root);head.querySelector('h2').after(jump);root.append(head,left,box);left.append(hero,nav)
 const m=hero.querySelector('.meaning'),title=hero.querySelector('h1')
 if(a==='k'){
  const tile=el('div','glyph142'),def=el('div','definition142')
  hero.prepend(tile);tile.append(title,def);def.append(m,hero.querySelector('.sense'))
  for(const [i,b] of hero.querySelectorAll('.readings b').entries())b.textContent+=i?' · くんよみ':' · おんよみ'
  page.querySelector('.nJump')?.remove()
 }
 if(['v','n','i'].includes(a)&&x.ko&&x.m.startsWith(x.ko+' · ')){
  m.textContent=x.ko;title.before(el('div','meta142',x.m.slice(x.ko.length+3)))
 }
 const voice=tools.querySelector('.localVoice6,[data-go=play]')
 if(voice)tools.prepend(voice)
 for(const b of root.querySelectorAll('.localVoice6')){
  const label=b.closest('[data-index]')?.querySelector('b')?.textContent||b.closest('p')?.querySelector('[lang=ja]')?.textContent||x.j
  b.title=label+' · 임시 기기 음성';b.setAttribute('aria-label',b.title)
  b.innerHTML=icon(9)+(b.closest('.studyTools')?' 기기 음성':'')
 }
 if(voice?.classList.contains('localVoice6'))tools.after(el('small','note142','임시 일본어 기기 음성 사용'))
 const rows142=Array.from(box.querySelectorAll(':scope > p:not(.relatedCard)'))
 let first=true
 for(const row of rows142){
  const jp=row.querySelector('b[lang=ja]')
  if(!jp){
   row.classList.add('hint142')
   if(x.rule){
    row.replaceChildren(el('strong','','접속'),el('span','rule142',x.rule))
    if(x.hint)row.append(el('span','hintText142',x.hint))
   }
   continue
  }
  const br=row.querySelector('br'),ko=br.nextSibling
  jp.className='sampleJa';row.classList.add('sample142')
  if(first&&!row.querySelector('strong'))row.prepend(el('strong','','예문'))
  first=false
  ko.replaceWith(el('span','sampleKo',ko.textContent));br.remove()
 }
 for(const button of box.querySelectorAll('.relatedCard button[data-go]')){
  const [glyph,...meaning]=button.textContent.split(' · ')
  const char=el('span','char142',glyph);char.lang='ja'
  button.replaceChildren(char,el('span','',meaning.join(' · ')))
 }
 const group=box.querySelector(':scope>.grid5')
 if(group){
  const fold=el('div','formFold forms142'),more=box.querySelector(':scope>details')
  group.before(fold);fold.append(el('h3','','활용형 '+x.forms.length+'가지'),group,more)
  more.querySelector('summary').textContent='나머지 활용형 '+(x.forms.length-6)+'개'
  for(const card of fold.querySelectorAll('[data-index]')){
   const text=card.querySelector('.formText')
   card.prepend(text.querySelector('b'))
   const sound=card.querySelector('.localVoice6')
   if(sound)text.before(sound)
  }
 }
 if(!box.children.length)root.classList.add('solo142')
}

  filters143(a);cards143(a)
  if(a==="s")order143(page.querySelector(".detail-main"),x)
  page.querySelector('[data-go=next]').onclick=e=>{e.stopPropagation();load();mark5(k,true,false);run(next)}
  page.querySelector('[data-go=star]').onclick=e=>{e.stopPropagation();load();S.stars=S.stars.includes(k)?S.stars.filter(i=>i!==k):[...S.stars,k];save();run(k)}
  if(x.a)page.querySelector('[data-go=play]').onclick=e=>{e.stopPropagation();play(x.a).catch(fail)}
 }
 function fail(){msg('저장 공간과 연결 상태를 확인한 뒤 다시 시도하세요. 검증하지 못한 자료는 열지 않습니다.')}
 const run=k=>show(k).catch(fail)
 document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return
  if(b.dataset.n)run(['home','list','test','wrong','stats','prefs'][+b.dataset.n])
  else if(b.dataset.go)run(({1:'k0',2:'w0',3:'v',7:'g'})[b.dataset.go]||b.dataset.go)
 })
 await show('home')
 document.documentElement.dataset.ui='1.4.0.4'
 ready=watch().catch(()=>{msg('오프라인 준비 실패 · 연결 후 다시 열어 주세요.');return null})
 void warm6().catch(fail);window.addEventListener('online',()=>warm6().catch(fail))
}



 if(location.search==="?private=1"){ $("#gate").hidden=false;$("#gate").insertAdjacentHTML("beforeend",'<a href="./">공개 학습으로 돌아가기</a>');await boot()}else await openStudy140()
})().catch(()=>(document.querySelector('#msg')||document.querySelector('#vaultStatus')||document.body).textContent='저장소 확인 실패 · 개인 정보 보호 모드를 해제하거나 저장 공간을 확인하세요.')
