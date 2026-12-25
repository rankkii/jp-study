const newAvailable=new Set(Object.values(jsutIds));
/*local:1*/
document.addEventListener('DOMContentLoaded',()=>{
 const loc='betaTab'
 const record=tab=>{try{localStorage.setItem(loc,tab)}catch{}}
 document.addEventListener('click',e=>{
 let b=e.target.closest('button');if(!b)return
 if(b.dataset.view)record(b.dataset.view)
 if(b.dataset.kanji)record('browse')
 if(b.dataset.c9==='exit')record(V)
 })
 document.getElementById('quickResume').onclick=()=>{
 let tab=localStorage.getItem(loc)||'browse',k=localStorage.getItem('betaK')
 if(tab==='words')return document.getElementById('wordStart').click();if(tab==='course')return document.querySelector('[data-open9]').click()
 if(!['verbs','browse','today','review','favorites','flash','quiz','stats'].includes(tab))tab='browse'
 document.querySelector('[data-view="'+tab+'"]').click()
 if(tab==='browse'&&map.has(k)){
  level=map.get(k).level;selected=k;render()
  const b=document.querySelector('[data-kanji="'+k+'"]')
  b?.click();b?.scrollIntoView({block:'center'})
 }
 }
 const line=document.querySelector('.betaLine')
 const b=document.createElement('button');b.textContent='바로 듣기';line.append(b)
 const d=document.createElement('dialog');d.className='nowStudy';document.body.append(d)
 const samples=window.nowSet.filter(x=>newAvailable.has(jsutIds[x.w+"|"+x.r]))
 d.innerHTML='<form method="dialog"><button class="btn" style="float:right">닫기</button></form><h2>오늘의 듣기</h2><p>지금 들을 수 있는 '+samples.length+'개 표현 · JSUT 여성</p><div class="strip"><select aria-label="음성 종류"></select><button class="btn primary">연속 재생</button><button class="btn">정지</button><button class="btn">듣기 설정</button></div><div class="sampleList"></div>'
 const sel=d.querySelector('select'),controls=d.querySelectorAll('.strip button')
 for(let c of ['단어','한자','동사 활용','형용사','문법','회화'])sel.add(new Option(c,c))
 let seq=[]
 sel.onchange=()=>{
 const box=d.querySelector('.sampleList');box.replaceChildren();seq=[]
 for(let x of samples.filter(x=>x.cat===sel.value)){
 let row=document.createElement('button'),jp=document.createElement('strong'),ko=document.createElement('small')
 jp.innerHTML='▶　'+(x.cat==='한자'?esc(x.tag):Lesson.word(x.w,x.r));jp.lang='ja'
 ko.textContent=(x.cat==='한자'?x.r+'　·　':'')+x.m
 row.append(jp,ko)
 let item=[x.w,x.cat==='회화'?'talk':x.cat==='문법'?'sentence':x.cat==='동사 활용'?'form':'word',x.r]
 seq.push(item);row.onclick=()=>HaruSound.play([item]);box.append(row)
 }}
 controls[0].onclick=()=>HaruSound.play(seq);controls[1].onclick=()=>HaruSound.stop();controls[2].onclick=()=>document.getElementById('sound').click()
 b.onclick=()=>{sel.onchange();d.showModal()};d.onclose=()=>HaruSound.stop()
})
// word cards
document.addEventListener('DOMContentLoaded',()=>{
 const words=new Map(),key='haruBetaWords1'
 for(const x of window.KANJI)for(const w of x.words){
  if(!words.has(w.word))words.set(w.word,{...w,level:x.level,ex:[]})
  let v=words.get(w.word)
  for(const [j,r,m] of x.examples)if(j.includes(w.word)&&!v.ex.some(y=>y[0]===j))v.ex.push([j,r,m])
 }
 const all=[...words.values()],$w=s=>document.querySelector(s)
 let db={marks:{}},active,list=[]
 try{Object.assign(db,JSON.parse(localStorage.getItem(key)))}catch{}
 const persist=()=>{try{localStorage.setItem(key,JSON.stringify(db));localStorage.setItem('betaTab','words')}catch{showToast('브라우저 저장 공간을 확인하세요')}}
/*local:55*/
 $w('.nav [data-view=browse]').after(menu)
 menu.onclick=()=>{
 $w('.nav [data-view=browse]').click()
 const main=$w('#mainContent')
 main.innerHTML='<section id="wordDeck"><div class="strip"><h2>실용 단어</h2><button class="btn" id="wsound">듣기 설정</button></div><p id="wstats"></p><div class="strip"><select aria-label="단어 급수" id="wl"></select><select id="wf" aria-label="학습 범위"><option>전체</option><option>음성 준비</option><option>즐겨찾기</option><option>미암기</option><option>복습</option></select><input placeholder="표기 · 읽기 · 뜻 검색" id="ws" type="search"></div><article id="wcard"></article></section>'
 const level=$w('#wl'),filter=$w('#wf'),search=$w('#ws'),card=$w('#wcard')
 for(const l of ['전체 급수',...new Set(all.map(x=>x.level))])level.add(new Option(l,l))
 level.value=db.level||'전체 급수';filter.value=db.filter||'전체'
 $w('#wsound').onclick=()=>$w('#sound').click()
 function refresh(reset=true){
  const q=search.value.trim()
  db.level=level.value;db.filter=filter.value
  list=all.filter(v=>{
   const st=db.marks[v.word]||{}
   return (!level.selectedIndex||v.level===level.value)&&(!q||[v.word,v.read,v.meaning].some(s=>s.includes(q)))&&[true,HaruSound.ready(v.word,v.read),st.star,!st.done,st.again||st.due<=Date.now()][filter.selectedIndex]
  })
  draw(reset?0:Math.max(0,list.findIndex(x=>x.word===db.current)))
 }
 function draw(i){
 HaruSound.stop()
 $w('#wstats').textContent='암기 '+Object.values(db.marks).filter(x=>x.done).length+' / '+all.length.toLocaleString()+' · 수록 한자 기준 학습 급수'
 if(!list.length){card.textContent='이 조건에 맞는 단어가 없습니다.';return}
 i=(i+list.length)%list.length
 active=list[i];let {word:w,read:r,meaning:m,ex}=active;db.current=w;persist()
 const st=db.marks[w]||{}
 card.innerHTML='<small>'+active.level+' · '+(i+1)+' / '+list.length+'</small><h1 lang="ja">'+Lesson.word(w,r)+'</h1>'+Lesson.reading(w,r)+'<div class="strip"><button class="btn primary" id="wplay">▶ '+(HaruSound.ready(w,r)?'단어 듣기':'음성 준비 중')+'</button><button class="btn" id="wstar">'+(st.star?'★ 저장됨':'☆ 저장')+'</button><button class="btn" id="wshow">뜻 확인</button></div><div id="wanswer" hidden><h3>'+esc(m)+'</h3>'+Lesson.report(w,'단어',r)+ex.slice(0,2).map(([j,,ko])=>Lesson.sentence(j,ko)).join('')+'</div><div class="strip"><button class="btn" id="wprev">← 이전</button><button class="btn" id="wag">다시 보기</button><button class="btn" id="wok">'+(st.done?'복습 완료':'암기 완료')+'</button><button class="btn" id="wnext">다음 →</button></div>'
 $w('#wplay').onclick=()=>HaruSound.play([[w,'word',r]])
 $w('#wshow').onclick=()=>{$w('#wanswer').hidden=!$w('#wanswer').hidden}
 $w('#wstar').onclick=()=>{st.star=!st.star;db.marks[w]=st;persist();draw(i)}
 $w('#wprev').onclick=()=>draw(i-1);$w('#wnext').onclick=()=>draw(i+1)
 function score(ok){
  const now=Date.now()
  if(!ok||!st.due||st.due<=now||st.again){let next=HaruCore.review(st.step,ok);st.step=next.step;st.due=now+next.days*86400000}
  st.done=ok;st.again=!ok;db.marks[w]=st;db.current=list[(i+1)%list.length].word;persist();refresh(false)
 }
 $w('#wok').onclick=()=>score(true);$w('#wag').onclick=()=>score(false)
 }
 level.onchange=filter.onchange=search.oninput=()=>refresh()
 let start
 card.ontouchstart=e=>start=e.target.closest('button,input')?null:e.touches[0]
 card.ontouchend=e=>{if(!start)return;let t=e.changedTouches[0],dx=t.clientX-start.clientX;if(Math.abs(dx)>65&&Math.abs(t.clientY-start.clientY)<45)$w(dx<0?'#wnext':'#wprev').click()}
 refresh(false)
 }
})