(()=>{
const d=document.createElement('dialog');d.id='home15';document.body.append(d)
const $=s=>document.querySelector(s),go=k=>$('[data-view="'+k+'"]')?.click()
const tabs=['오늘의 학습 시작','한자','단어','동사','い형용사','な형용사','조사','문법','작문','실전 회화','일본 취업','IT 인프라','오답 노트','오프라인 학습','암기 카드','퀴즈','즐겨찾기','음성 설정','기록 내보내기','집중 모드']
function home(){
 let s={},v={}
 try{s=JSON.parse(HaruPlatform.records.getItem('haruKanji-v1')||'{}');v=JSON.parse(HaruPlatform.records.getItem('haru-verbs-1')||'{}')}catch{}
 d.innerHTML='<form method="dialog"><button class="btn" style="float:right">닫기</button></form><h2>하루한자</h2><p>암기한 한자 '+(s?.mastered?.length||0)+' / '+window.KANJI.length+' · 동사 '+(v?.done?.length||0)+' / '+lexicon.length+'</p><section>'+tabs.map((k,i)=>'<button class="btn '+(i?'':'primary')+'" data-home="'+i+'">'+k+'</button>').join('')+'<button class="btn" data-practice="daily">오늘의 랜덤 학습</button><button class="btn" data-practice="test">맞춤 테스트</button></section><small>JSUT 여성 · C 0.90 · 개인 학습용</small>'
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
    if(i){const f=forms[i];add(w+'|'+i,w+' → '+labels[i],f.slice(0,2),f[2]+' · '+f[3],[f[0],'form',f[1]],known,err.some(x=>x.i===i))}
   }
  }
 }else if(a===1){
  for(const [w,r,m,l] of nouns13)if(matches(l))add(w+'|'+r,w,[r],m,[w,'word',r],daily.cards13?.['명사|'+w])
 }else if(a===2||a===10){
  for(const c of KANJI)if(matches(c.level)){
   const known=S.mastered.includes(c.k)||S.seen[c.k]
   if(a===2)add(c.k,c.ko,[c.k],'음독 '+c.on+' · 훈독 '+c.kun,[c.on==='—'?c.kun:c.on,'word'],known,hasWrong(c.k))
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
   add(id,b.prompt+' · '+b.ko,[b.answer,...b.accept,b.reading],[j,b.note,c.rule,c.hint].filter(Boolean).join(' · '),[j,'sentence',Studies[j]?.[0]],done,wrong,{blank:b})
  }
  if(a===6&&c.kind==='회화'){
   const [j,k]=c.ex[0];add(id,k,[j,Studies[j]?.[0]],c.m+' · '+c.hint,[j,'talk',Studies[j]?.[0]],done,wrong)
  }
 }
 return Array.from(new Map(out.map(x=>[x.id,x])).values())
}
const dlg=document.createElement('dialog')
dlg.id='customStudy';dlg.setAttribute('aria-labelledby','p2title')
document.body.append(dlg)
dlg.onclose=()=>{HaruSound.stop();dlg.replaceChildren()}
const q=s=>dlg.querySelector(s)
function page(title,body){
 dlg.innerHTML='<button data-close-study class="btn">닫기</button><h2 id="p2title">'+title+'</h2>'+body
 q('[data-close-study]').onclick=()=>dlg.close()
 dlg.scrollTop=0
}
function select(name,title,items){
 return '<label>'+title+'<select name="'+name+'">'+items.map((t,i)=>'<option value="'+i+'">'+t+'</option>').join('')+'</select></label>'
}
function config(daily){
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
  const hear=q('#hearStudy'),box=q('#respond'),note=q('.studyNote')
  hear.hidden=!listening;hear.onclick=play
  function grade(ok){Day.mark(x.id,ok);n++;draw()}
  function reveal(t){
   const ok=daily?null:HaruCore.grade(t,x.answers,x.a===4,x.blank?.reject||[])
   box.replaceChildren()
   hear.hidden=!HaruSound.ready(sound[0],sound[2])
   if(!hear.hidden)hear.textContent=sound[1]==='sentence'?'♪ 예문 듣기':'♪ 발음 듣기'
   note.innerHTML='<strong>'+(daily?'답':ok===null?'기준 답안 · 미채점':ok?'정답':'오답')+' · '+esc([...new Set(x.answers)].join(' / '))+'</strong><p>'+esc((listening?x.question+' · ':'')+x.why)+'</p>'
   if(daily){
    note.insertAdjacentHTML('beforeend','<button class="btn">다시 학습</button> <button class="btn primary">기억함</button>')
    note.querySelectorAll('button').forEach((b,i)=>b.onclick=()=>grade(i===1))
   }else{
    if(ok===null)ungraded++
    else{Day.mark(x.id,ok);if(ok)correct++}
    note.insertAdjacentHTML('beforeend','<button class="btn primary">다음</button>')
    note.querySelector('button').onclick=()=>{n++;draw()}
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
 config(b.dataset.practice==='daily');dlg.showModal()
})
})()

