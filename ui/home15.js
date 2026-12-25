(()=>{
const d=document.createElement('dialog');d.id='home15';document.body.append(d)
const $=s=>document.querySelector(s),go=k=>$('[data-view="'+k+'"]')?.click()
const tabs=['오늘의 학습 시작','한자','단어','동사','い형용사','な형용사','조사','문법','작문','실전 회화','일본 취업','IT 인프라','오답 노트','오프라인 학습','암기 카드','퀴즈','즐겨찾기','음성 설정','기록 내보내기','집중 모드']
function home(){
 let s={},v={}
 try{s=JSON.parse(HaruPlatform.records.getItem('haruKanji-v1')||'{}');v=JSON.parse(HaruPlatform.records.getItem('haru-verbs-1')||'{}')}catch{}
 d.innerHTML='<form method="dialog"><button class="btn" style="float:right">닫기</button></form><h2>나랑 일본어랑</h2><p>암기한 한자 '+(s?.mastered?.length||0)+' / '+window.KANJI.length+' · 동사 '+(v?.done?.length||0)+' / '+lexicon.length+'</p><section>'+tabs.map((k,i)=>'<button class="btn '+(i?'':'primary')+'" data-home="'+i+'">'+k+'</button>').join('')+'<button class="btn" data-practice="daily">오늘의 랜덤 학습</button><button class="btn" data-practice="test">맞춤 테스트</button></section><small>JSUT 여성 · C 0.90 · 개인 학습용</small>'
 d.showModal()
}
d.onclick=e=>{
 if(e.target.dataset.home==null)return
 const i=+e.target.dataset.home;d.close()
 if(i===2)return $('#wordStart').click();if(i===19){document.body.classList.toggle('focus15');return}
 if(i===17||i===18)return $(i===17?'#sound':'#settingsBtn').click()
 if(i===13){const b=$('footer details[data-offline]');if(b){b.open=true;b.scrollIntoView()}return}
 if(i>=4&&i<=11){
 const launch=document.createElement('button');launch.dataset.open9='1';launch.hidden=true;document.body.append(launch);launch.click();launch.remove()
 $('#과목').value=i===8?'문법':i>=9?'회화':tabs[i];$('#급수').value='전체';$('#과목').onchange();$('#search9').value=i===10?'신졸':i===11?'IT':''
 $('#search9').oninput();$('[data-c9="'+(i===8?'작문':'학습')+'"]').click()
 return
 }
 go(({0:'today',1:'browse',2:'browse',3:'verbs',12:'review',14:'flash',15:'quiz',16:'favorites'})[i])
 if(i===2){$('.catalog [data-kanji]')?.click();$('.word-card')?.scrollIntoView({block:'center'})}
}
const nav=$('.mobileHaru')
nav.innerHTML='<button id="homeOpen">홈</button><button data-view="browse">학습</button><button data-view="today">오늘</button><button data-view="stats">기록</button><button id="preferences15">설정</button>'
$('#homeOpen').onclick=home;$('#preferences15').onclick=()=>$('#settingsBtn').click()
const key=document.createElement('button');key.className='btn desktop15';key.textContent='학습 홈';key.onclick=home;$('header').prepend(key)
})()
;(function(){
const areas=['동사','명사','한자','형용사','조사','문법','회화','자동사·타동사','동사 활용','형용사 활용','단어']
const fields=[...areas,'듣기','랜덤 종합','오답 전용']
const filters=['전체','미학습','학습한 내용','최근 7일','오답']
const pick=a=>a[Math.floor(Math.random()*a.length)]
function mix(a){
 for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}
 return a
}
function date(n=0){const d=new Date();d.setDate(d.getDate()+n);return d.toLocaleDateString('sv-SE')}
function read(k){try{return JSON.parse(localStorage.getItem(k))||{}}catch{return {}}}
const tag=(a,k)=>'p2|'+a+'|'+k
function bank(a,level,filter){
 const out=[],verb=read('haru-verbs-1'),daily=read('haruDaily-v1'),course=read('course9')
 const recent=date(-6)
 const matches=l=>!level||l===level
 function add(k,question,answers,why,sound,known=false,wrong=false,extra={}){
  const id=tag(a,k),h=Day.progress(id)
  if(!answers[0]||!question)return
  const seen=known||wrong||h
  if(filter===1&&seen||filter===2&&!seen||filter===3&&!(h?.last>=recent)||filter===4&&!(wrong||h?.step===-1))return
  out.push({id,a,question,answers:answers.filter(Boolean),why,sound,...extra})
 }
 if(a===0||a===7||a===8){
  const misses=Object.values(verb.wrong||{}),pairs=new Map(lexicon.map(v=>[v[1],v]))
  for(const v of lexicon){
   const [l,w,r,m]=v
   if(!matches('N'+l))continue
   const known=verb.done?.includes(w)||daily.seen?.includes(w),err=misses.filter(x=>x.w===w),meaning=m.replaceAll('_',' ')
   if(a===0)add(w,w,[r],meaning,[w,'word',r],known,err.length)
   if(a===7&&v[5]==='자'&&pairs.has(v[6])){
    const t=pairs.get(v[6])
    add(w,w+' → 대응 타동사',[t[1],t[2]],meaning+' → '+t[3].replaceAll('_',' '),[t[1],'word',t[2]],known,err.some(x=>x.k==='짝 찾기'))
   }
   if(a===8){
    const forms=inflect(v)
    const candidates=forms.map((f,i)=>i).filter(i=>i&&safeRow(forms[i]))
    const i=filter===4?candidates.find(i=>err.some(x=>x.i===i)||Day.progress(tag(a,w+'|'+i))?.step===-1):filter===3||filter===2&&!known?candidates.find(i=>Day.progress(tag(a,w+'|'+i))):pick(candidates)
    if(i){const f=forms[i];add(w+'|'+i,w+' → '+labels[i],f.slice(0,2),f[2]+' · '+f[3],[f[0],'form',f[1]],known,err.some(x=>x.i===i),{meaning:f[2]})}
   }
  }
 }else if(a===1){
  for(const [w,r,m,l] of nouns13)if(matches(l))add(w+'|'+r,w,[r],m,[w,'word',r],daily.cards13?.['명사|'+w])
 }else if(a===2||a===10){
  for(const c of KANJI)if(matches(c.level)){
   const known=S.mastered.includes(c.k)||S.seen[c.k]
   if(a===2)add(c.k,c.ko,[c.k],'음독 '+c.on+' · 훈독 '+c.kun,[c.on==='—'?c.kun:c.on,'word'],known,hasWrong(c.k),{meaning:c.ko})
   else for(const {word,read:r,meaning} of c.words)add(word+'|'+r,word,[r],meaning,[word,'word',r])
  }
 }else for(const c of Course9){
  if(!matches(c.l?'N'+c.l:''))continue
  const id=c.kind+'|'+c.w,rec=course[id],done=rec?.done||rec?.due,wrong=rec?.wrong
  if(a===3&&c.forms)add(id,c.w,[c.r],c.m,[c.w,'word',c.r],done,wrong)
  if(a===9&&c.forms||a===4&&c.kind==='조사'||a===5&&c.kind==='문법'){
   const b=c.blank
   if(!b||!b.prompt||!b.accept.length)continue
   const j=b.original
   add(id,b.prompt+' · '+b.ko,[b.answer,...b.accept,b.reading],[j,b.note,c.rule,c.hint].filter(Boolean).join(' · '),[j,'sentence',Studies[j]?.[0]],done,wrong,{blank:b,meaning:b.ko||c.m})
  }
  if(a===6&&c.kind==='회화'){
   const [j,k]=c.ex[0];add(id,k,[j,Studies[j]?.[0]],c.m+' · '+c.hint,[j,'talk',Studies[j]?.[0]],done,wrong,{meaning:k})
  }
 }
 return Array.from(new Map(out.map(x=>[x.id,x])).values())
}
let dlg,origin,offset,playing=false,confirmExit
function leaveTest(){
 if(!dlg||dlg.tagName!=='MAIN')return
 playing=false;confirmExit?.close()
 HaruSound.stop();dlg.remove();dlg=null
 document.body.classList.remove('testing131')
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
function config(daily){
 playing=false
 const prefs=read('haru-mix-goals'),levels=['전체','N5','N4','N3','N2','N1']
 const amounts=areas.map((t,i)=>'<label>'+t+'<input type="number" name="n'+i+'" min="0" max="30" required value="'+(Number.isInteger(prefs[i])?prefs[i]:i<3?5:0)+'"></label>').join('')
 const controls=daily?amounts:select('area','영역',fields)+select('type','답안',['객관식','직접 입력'])+'<label>문제 수<input type="number" name="count" min="1" max="100" value="10" required></label>'
 page(daily?'오늘의 랜덤 학습':'맞춤 테스트','<form><div class="choices">'+select('level','급수',levels)+select('filter','학습 범위',filters)+controls+'</div><small>회화는 전체 급수에 포함됩니다. 최근 7일은 이 학습실 기록 기준입니다. 기존 오답은 원래 오답 노트에서 관리합니다.'+(daily?' 오늘 완료한 카드는 제외합니다.':'')+'</small><p role="status"></p><button class="btn primary">시작하기</button></form>')
 q('form').onsubmit=e=>{
  e.preventDefault()
  const f=new FormData(e.target),level=levels[+f.get('level')]||'',filter=+f.get('filter'),a=+f.get('area'),listening=!daily&&a===11
  const count=areas.map((_,i)=>+f.get('n'+i))
  if(daily)try{localStorage.setItem('haru-mix-goals',JSON.stringify(count))}catch{}
  const pool=new Map(),today=date(),selected=[]
  for(const i of areas.keys()){
   if(daily?!count[i]:a<11?i!==a:listening&&![0,1,3,10].includes(i))continue
   const items=mix(bank(i,level==='전체'?'':level,a===13?4:filter).filter(x=>!listening||HaruSound.ready(x.sound[0],x.sound[2])))
   pool.set(i,!daily&&items.length>0&&items.length<8?mix(bank(i,'',0)):items)
   selected.push(...(daily?items.filter(x=>Day.progress(x.id)?.last!==today).slice(0,Math.max(0,count[i]-Day.completed(i))):items))
  }
  const list=mix(selected).slice(0,daily?selected.length:+f.get('count'))
  if(!list.length){q('[role=status]').textContent='남은 항목이 없습니다. 영역·급수·학습 범위를 확인하세요.';return}
  run(list,pool,daily,+f.get('type')===1,listening)
 }
}
function run(list,pool,daily,typed,listening){
 let n=0,correct=0,ungraded=0
 function draw(){
  HaruSound.stop()
  playing=!daily&&n<list.length
  if(n===list.length){
   page('학습 결과','<p>'+n+'문항 · '+(daily?'기억함 ':'정답 ')+correct+' · 다시 학습 '+(n-correct-ungraded)+' · 미채점 '+ungraded+'</p><button class="btn primary" id="againStudy">다시 설정</button>')
   q('#againStudy').onclick=()=>config(daily);return
  }
  const x=list[n],answer=x.answers[0],sound=x.sound
  const play=()=>HaruSound.play([sound])
  const read=[0,1,3,10].includes(x.a)
  const prompt=listening?'듣고 히라가나로 답하세요':x.question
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
  page(areas[x.a]+' · '+(n+1)+' / '+list.length,
   '<p class="prompt" lang="ja">'+esc(prompt)+'</p>'+(read&&!listening?'<p>히라가나 읽기</p>':'')+
   '<button class="btn" id="hearStudy" type="button">♪ 듣기</button><div id="respond">'+(daily?'<button class="btn primary">답 확인</button>':entry?'<form><input aria-label="정답" required autocomplete="off" placeholder="정답 직접 입력"><button class="btn primary">확인</button></form>':'<div class="choices answers">'+mix(opts).map(t=>'<button class="btn" lang="ja">'+esc(t)+'</button>').join('')+'</div>')+'</div><div class="studyNote" role="status"></div>')
  if(!daily){
   q('#p2title').insertAdjacentHTML('afterend','<progress aria-label="문제 진행률" max="'+list.length+'" value="'+(n+1)+'"></progress>')
   q('#respond input')?.setAttribute('lang','ja')
  }
  const hear=q('#hearStudy'),box=q('#respond'),note=q('.studyNote')
  hear.hidden=!listening;hear.onclick=play
  function grade(ok){Day.mark(x.id,ok);n++;draw()}
  function reveal(t){
   const ok=daily?null:HaruCore.grade(t,x.answers,x.a===4,x.blank?.reject||[])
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
    else{Day.mark(x.id,ok);if(ok)correct++}
    note.insertAdjacentHTML('beforeend','<button class="btn primary">다음</button>')
    note.querySelector('button').textContent=n+1===list.length?'결과 보기':'다음 문제';note.querySelector('button').onclick=()=>{n++;draw()}
   }
  }
  if(daily)box.querySelector('button').onclick=()=>reveal('')
  else if(entry)box.querySelector('form').onsubmit=e=>{e.preventDefault();const t=box.querySelector('input').value.trim();if(t)reveal(t)}
  else box.querySelectorAll('button').forEach(b=>b.onclick=()=>reveal(b.textContent))
 }
 draw()
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-practice]');if(!b)return
 if(document.querySelector('#home15').open)document.querySelector('#home15').close()
 openStudy(b.dataset.practice==='daily',b)
})
})()


;(function(){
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
 const today=dateKey(),daily=stored('haruDaily-v1'),hist=daily.history||{},dates=new Set(Object.keys(S.days).filter(d=>S.days[d]>0))
 for(const [d,x] of Object.entries(hist))if(x.active)dates.add(d)
 const key=n=>{const t=new Date();t.setDate(t.getDate()+n);return t.toLocaleDateString('sv-SE')}
 let streak=0;for(let i=dates.has(today)?0:1;dates.has(key(-i));i++)streak++
 const thisWeek=Array.from({length:(new Date().getDay()+6)%7+1},(_,i)=>key(-i)).filter(d=>dates.has(d)).length
 const done=S.days[today]||0
 return {streak,thisWeek,done,goal:S.goal,pct:Math.min(100,Math.round(done/S.goal*100)),dates,hist}
}
function cards(){
 const labels=['한자 학습','단어 학습','문법 학습','동사 활용']
 return '<div class="nCards">'+['漢','語','文','動'].map((k,i)=>'<button data-go="'+[1,2,7,3][i]+'"><strong lang="ja">'+k+'</strong><span>'+labels[i]+icon(6)+'</span></button>').join('')+'</div>'
}
const groups=[['오늘의 학습',0],['동사',3],['자동사·타동사','pair'],['い형용사',4],['な형용사',5],['조사',6],['작문',8],['실전 회화',9],['일본 취업',10],['IT 인프라',11],['암기 카드',14],['즐겨찾기',16],['오늘의 듣기','listen'],['집중 모드',19],['오프라인 저장',13]]
const links=arr=>'<div class="nLinks">'+arr.map(([t,i])=>'<button data-go="'+i+'">'+t+icon(6)+'</button>').join('')+'</div>'
function progress(){
 const {done,goal,pct,streak,thisWeek}=activity()
 return '<div class="nGoal"><section><div><b>오늘의 학습 목표</b><strong>'+pct+'% <small>한자 '+done+' / '+goal+'</small></strong></div><div class="nTrack"><i style="width:'+pct+'%"></i></div></section><aside>'+flame+'<div>연속 학습<strong>'+streak+'일</strong></div></aside><aside>'+icon(8)+'<div>이번 주 학습<strong>'+thisWeek+'일</strong></div></aside></div>'
}
function actions(){
 const goals=stored('haru-mix-goals')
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
function leave(n=1){
 page.hidden=true;document.body.classList.remove('atHome')
 active(n)
}
function screen(i){
 if(i===5)return click('#settingsBtn')
 HaruSound.stop()
 if(sheet)click('#overlay')
 if(!get('.course9').hidden)click('[data-c9=exit]')
 document.body.classList.add('atHome')
 page.hidden=false;active(i)
 get('#crumb').textContent=nav[i]
 const h='<h1>'+nav[i]+'</h1>'
 const start='<div class="nHello"><h1>오늘도 일본어랑! <span>👋</span></h1><p>매일 조금씩, 일본어와 가까워지는 시간.</p></div>'
 let html=start+progress()+'<div class="nSection"><h2>학습하기</h2><button data-go="resume">이어서 학습 '+icon(6)+'</button></div>'+cards()+'<h2>실력 확인하기</h2>'+actions()
 if(i===1)html=h+cards()+'<h2>전체 학습</h2>'+links(groups)
 if(i===2)html=h+actions()+'<h2>영역별 연습</h2>'+links([['한자 테스트',15],['동사 활용 퀴즈','vtest'],['표현 퀴즈','ctest'],['오늘의 듣기','listen']])
 if(i===3)html=h+'<p>틀린 문제를 다시 풀고 기억을 확인하세요.</p>'+links([['한자 오답 · '+Object.keys(S.wrong).filter(hasWrong).length,12],['동사 오답 · '+Object.keys(stored('haru-verbs-1').wrong||{}).length,'verr'],['표현 오답','cerr'],['단어 다시 보기','werr'],['오답 전용 테스트','errors']])
 if(i===4)html=h+calendar()
 page.innerHTML=html
 window.scrollTo(0,0)
}
function legacy(i){click('#homeOpen');click('[data-home="'+i+'"]')}
function go(k){
 if(k==='listen')return click('.betaLine button:last-child')
 if(k==='errors'){
  click('#homeOpen');click('#home15 [data-practice=test]');get('#customStudy [name=area]').value='13';return
 }
 if(k==='19'){document.body.classList.toggle('focus15');showToast(document.body.classList.contains('focus15')?'집중 모드 켜짐':'집중 모드 꺼짐');return}
 if(k==='13'){const b=get('footer [data-offline]');b.open=true;b.scrollIntoView();return}
 leave();window.scrollTo(0,0)
 if(k==='resume')return click('#quickResume')
 if(k==='stats'){click('.nav [data-view=stats]');active(4);return}
 if(['pair','vtest','verr'].includes(k)){
  legacy(3)
  if(k==='pair'){const sel=get('[data-sel=filter]');sel.value='pairs';sel.dispatchEvent(new Event('change',{bubbles:true}))}
  else click(k==='vtest'?'[data-v=test]':'[data-v=miss]')
 }else if(k==='ctest'||k==='cerr'){
  const marks=stored('course9')
  const c=k==='cerr'&&Course9.find(x=>marks[x.kind+'|'+x.w]?.wrong&&x.kind!=='회화')
  legacy(c?.kind==='조사'?6:c?.kind==='문법'?7:c?.kind==='な형용사'?5:4)
  click('[data-c9="'+(k==='ctest'?'퀴즈':'오답')+'"]')
 }else if(k==='werr'){
  legacy(2);const f=get('#wf'),o=[...f.options].find(e=>/다시|오답|복습/.test(e.text));if(o){f.value=o.value;f.onchange()}
 }else legacy(+k)
 if(['12','verr','cerr','werr'].includes(k))active(3)
 if(['15','vtest','ctest'].includes(k))active(2)
}
function theme(){
 const media=matchMedia('(prefers-color-scheme: dark)'),sel=get('#nTheme')
 const pref=localStorage.getItem('jp-theme')||(S.dark?'dark':'auto')
 sel.value=['light','dark','auto'].includes(pref)?pref:'auto'
 const apply=()=>{
  const dark=sel.value==='auto'?media.matches:sel.value==='dark'
  document.documentElement.dataset.theme=dark?'dark':'light'
  document.body.classList.toggle('dark-mode',dark)
  get('meta[name=theme-color]').content=dark?'#172337':'#F8F2E6'
 }
 sel.onchange=()=>{localStorage.setItem('jp-theme',sel.value);apply()}
 media.addEventListener('change',apply);apply()
 get('#settings').addEventListener('close',()=>{apply();if(!page.hidden)screen(+get('.nNav [aria-current=page]').dataset.n)})
}
function init(){
 document.title='나랑 일본어랑'
 const side=get('.sidebar')
 side.insertAdjacentHTML('afterbegin','<button class="nLogo" data-n="0">'+logo+'</button><nav class="nNav" aria-label="주 메뉴">'+menu([0,1,2,3,4,5])+'</nav><div class="nBottom">매일 조금씩,<br>일본어와 가까워지는 시간.</div>')
 get('.mobileHaru').insertAdjacentHTML('beforeend',menu([0,1,2,4],true))
 get('.topbar').insertAdjacentHTML('afterbegin','<button class="nLogo" data-n="0">'+logo+'</button>')
 get('#settingsBtn').innerHTML=icon(5)
 get('#settings form').insertAdjacentHTML('afterbegin','<label class="themeRow">화면 테마<select id="nTheme"><option value="auto">시스템 설정</option><option value="light">라이트</option><option value="dark">다크</option></select></label>')
 get('#mainContent').before(page)
 get('footer').childNodes.forEach(n=>{if(n.nodeType===3)n.textContent=n.textContent.replaceAll('하루한자','나랑 일본어랑')})
 const footer=get('footer')
 const credits=document.createElement('details')
 credits.innerHTML='<summary>나랑 일본어랑 · 학습 자료 및 출처</summary>'
 for(const node of [...footer.childNodes])if(!node.dataset?.offline)credits.append(node)
 footer.append(credits)
 get('footer').insertAdjacentHTML('beforeend','<details><summary>글꼴 및 획순 자료</summary><a href="./assets/pretendard.txt">Pretendard</a> · <a href="./assets/noto.txt">Noto Sans JP</a> (SIL OFL 1.1)<br>획순 © Ulrich Apel · <a href="https://kanjivg.tagaini.net/" rel="noopener noreferrer" target="_blank">KanjiVG</a> · <a href="https://creativecommons.org/licenses/by-sa/3.0/" rel="noopener noreferrer" target="_blank">CC BY-SA 3.0</a> · 경로와 번호 좌표 추출, 색상·배치 변경 · <a href="./assets/strokes.bin" download>동일 조건 데이터</a></details>')
 document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return
  if(b.dataset.n!=null)screen(+b.dataset.n)
  else if(b.dataset.go!=null)go(b.dataset.go)
  else if(b.dataset.view||b.hasAttribute('data-open9'))leave()
 },true)
 theme();screen(0)
}
document.addEventListener('DOMContentLoaded',init,{once:true})
})()
