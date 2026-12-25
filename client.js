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
 const db=await new Promise((resolve,reject)=>{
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
 await boot()
})().catch(()=>document.querySelector('#vaultStatus').textContent='저장소 확인 실패 · 개인 정보 보호 모드를 해제하거나 저장 공간을 확인하세요.')
