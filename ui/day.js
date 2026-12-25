/*local:0*/
function daily13(s,x,date,save,render){
const box=document.createElement('section')
document.getElementById('round').before(box)
let goals=s.more13??=[10,5,10,3,5,5],log=x.more13??=goals.map(()=>[]),hist=s.cards13??={}
const names=['명사','형용사','형용사 활용','신규 문법','조사','문법 복습']
const due=k=>hist[k]?.next<=date()
const noun=nouns13.filter(t=>!s.level||t[3]==='N'+s.level).map(([w,r,m])=>({w,r,m,kind:'명사'}))
const cards=Course9.filter(c=>!s.level||c.l===s.level),a=cards.filter(c=>c.forms),g=cards.filter(c=>c.kind==='문법'),p=cards.filter(c=>c.gap)
const key=(c,i)=>c.kind+'|'+c.w+(i===2?'|활용':'')
let pools=[noun,a,a,g.filter(c=>!hist[key(c,3)]),p,g.filter(c=>due(key(c,5)))]
const week=[noun,a,g,p].flat().filter(c=>hist[key(c)]?.last>=date(-6)&&hist[key(c)].last<=date())
const remaining=Math.max(1,Math.ceil((new Date(2027,1,28,23,59)-new Date())/86400000))
const count=Course9.filter(c=>c.kind==='문법'&&+c.l>=2&&hist[key(c)]).length
box.innerHTML='<h3>오늘의 표현</h3><p>2월 28일까지 N5~N2 학습 목표 510개 기준 · 하루 '+Math.ceil((510-count)/remaining)+'개 권장</p><div class="strip">'+names.map((n,i)=>'<button class="btn" data-more="'+i+'">'+n+' '+log[i].length+'/'+goals[i]+'</button>').join('')+'<button class="btn" data-more="6">최근 7일 복습 '+week.length+'</button></div><details><summary>표현 학습량 변경</summary>'+names.map((n,i)=>'<label class="strip">'+n+'<input min="0" max="100" type="number" value="'+goals[i]+'"></label>').join('')+'<button class="btn" id="apply13">저장</button></details><article></article>'
box.querySelector('#apply13').onclick=()=>{s.more13=[...box.querySelectorAll('input')].map(e=>Math.min(100,Math.max(0,Math.floor(+e.value))));save();render()}
let stage=box.querySelector('article')
box.querySelectorAll('[data-more]').forEach((b,i)=>b.onclick=()=>{
 let used=i===6?(x.week13??=[]):log[i]
 if(i!==6&&used.length>=goals[i]){stage.textContent='오늘 목표를 마쳤습니다';return}
 let c=(i===6?week:pools[i]).filter(v=>!used.includes(key(v,i))).sort((u,v)=>Number(due(key(v,i)))-Number(due(key(u,i)))||Number(!!hist[key(u,i)])-Number(!!hist[key(v,i)]))[0]
 if(!c){stage.textContent='현재 이 범위에서 더 학습할 항목이 없습니다';return}
 let k=key(c,i),f=i===2?c.forms[1+(used.length+new Date().getDate())%(c.forms.length-1)]:null
/*local:23*/
 stage.innerHTML='<h2 lang="ja">'+(i===4?c.gap:c.w)+'</h2><p>'+(f?tags[c.forms.indexOf(f)]:i===4?c.ex[0][1]:'뜻과 쓰임을 떠올려 보세요')+'</p><details><summary>정답 보기</summary><h3>'+(f?Lesson.word(f[0],f[1]):i===4?c.blank.accept.join(' / ')+' '+c.blank.note:Lesson.word(c.w,c.r))+'</h3>'+c.m+'<p>'+(c.rule||'')+'</p>'+(c.r?'<button class="btn" data-type="'+(f?'form':'word')+'" data-speak="'+(f?f[0]:c.w)+'" data-read="'+(f?f[1]:c.r)+'">듣기</button>':'')+(c.ex?Lesson.sentence(...c.ex[0]):'')+'<button class="btn" data-grade="1">기억함</button> <button class="btn" data-grade="0">다시 연습</button></details>'
 stage.querySelectorAll('[data-grade]').forEach(btn=>btn.onclick=()=>{
 let ok=btn.dataset.grade==='1',old=hist[k],step=HaruCore.review(old?.step,ok).step
 if(!ok||!old||due(k))hist[k]={step,last:date(),next:date(HaruCore.review(old?.step,ok).days)}
 used.push(k);x.active=true;save();b.textContent=i===6?'최근 7일 복습 '+used.length:names[i]+' '+used.length+'/'+goals[i];b.click()
 })
})
}
const Day=(()=>{
const key='haruDaily-v1',steps=[1,3,7,14,30]
let s={limits:[10,5,20,5,3],history:{},due:{},stats:{},seen:[],drafts:{}}
try{Object.assign(s,JSON.parse(HaruPlatform.records.getItem(key)))}catch{}
const save=()=>{try{HaruPlatform.records.setItem(key,JSON.stringify(s))}catch{showToast('저장 공간을 확인하세요')}}
function date(n=0){let t=new Date();t.setDate(t.getDate()+n);return t.toLocaleDateString('sv-SE')}
const find=w=>lexicon.find(x=>x[1]===w)
const row=()=>s.history[date()]??={tasks:[[],[],[],[],[]],review:[]}
function review(w,ok){let r=s.due[w]||{step:-1};if(ok&&r.next>date())return;let step=ok?Math.min(4,r.step+1):0;s.due[w]={step,next:date(steps[step])}}
function record(w,i,ok,k){
 const v=find(w),x=row()
 if(['선택','히라가나','한자 포함'].includes(k)){
 for(let id of ['g'+v[4],'f'+i]){const z=s.stats[id]??=[0,0];z[0]+=Number(ok);z[1]++}
 }
 review(w,ok);x.active=true;save()
}
const names=['신규 동사','자동사·타동사','활용 문제','이전 오답','작문']
function renderDay(){
 let st=JSON.parse(HaruPlatform.records.getItem('haru-verbs-1')||'{}'),wrong=Object.values(st.wrong||{}).filter(t=>quizSafe(find(t.w),t.i)),x=row()
 const pool=lexicon.filter(v=>!s.level||v[0]===s.level).sort((a,b)=>Number(!!st.done?.includes(a[1]))-Number(!!st.done?.includes(b[1])))
 wrong=wrong.filter(y=>pool.includes(find(y.w)))
 let pairs=pool.filter(v=>v[5]==='자'&&v[6]!=='-'),fresh=pool.filter(v=>!s.seen.includes(v[1])&&!st.done?.includes(v[1]))
 let due=Object.keys(s.due).filter(k=>s.due[k].next<=date()&&pool.includes(find(k)))
 let choices=[fresh,pairs.filter(v=>!x.tasks[1].includes(v[1])),lexicon,wrong,lexicon]
 let goals=s.limits.map((n,i)=>[0,1,3].includes(i)?Math.min(n,x.tasks[i].length+choices[i].length):n)
 if(!x.old)x.old={}
 x.old[s.level||'*']=Math.max(x.old[s.level||'*']||0,wrong.length)
 goals[3]=Math.min(s.limits[3],x.old[s.level||'*'])
 let count=goals.reduce((a,b)=>a+b,0),done=goals.reduce((a,b,i)=>a+Math.min(b,x.tasks[i].length),0)
 let streak=0;for(let i=x.active?0:1;s.history[date(-i)]?.active;i++)streak++
 let lines=(a,p)=>a.map((n,j)=>{let [c,t]=s.stats[p+j]||[0,0];return '<div>'+n+' · '+(t?Math.round(c*100/t)+'% ('+c+'/'+t+')':'미응시')+'</div>'}).join('')
 $('#mainContent').innerHTML='<div class="verb"><h2>오늘의 학습</h2><button class="btn primary" data-practice="daily">오늘의 랜덤 학습</button> <button class="btn" data-practice="test">맞춤 테스트</button><button class="btn" data-open9 data-write9>오늘의 표현 작문 · 오답·복습 우선 · 오늘 읽고 쓴 표현 '+(row().expressions||[]).length+'개</button><div class="strip"><label>학습 범위 <select id="dayLevel">'+['','5','4','3','2','1'].map(l=>'<option value="'+l+'" '+(s.level===l?'selected':'')+'>'+(l?'N'+l:'전체 급수')+'</option>').join('')+'</select></label>누적 '+Math.floor((+HaruPlatform.records.getItem('haruSeconds')||0)/60)+'분</div><p>'+date()+' · '+streak+'일 연속</p><progress style="width:100%;accent-color:var(--accent)" max="'+(count||1)+'" value="'+done+'"></progress><b>'+done+' / '+count+' · '+(count?Math.floor(done*100/count):0)+'%</b><div class="strip">'+[3,0,1,2,4].map(i=>'<button class="btn" data-day="'+i+'" '+(x.tasks[i].length>=goals[i]||(i===3&&!wrong.length)?'disabled':'')+'>'+names[i]+' '+x.tasks[i].length+'/'+goals[i]+'</button>').join('')+'<button class="btn" data-day="5" '+(due.length?'':'disabled')+'>간격 복습 '+due.length+'</button></div><section id="round"></section><details><summary>오늘의 분량 설정</summary><p>복습 간격은 1·3·7·14·30일입니다. 대상이 부족하면 가능한 만큼만 반영됩니다.</p>'+names.map((n,i)=>'<label class="strip">'+n+'<input type="number" min="0" max="100" value="'+Number(s.limits[i])+'"></label>').join('')+'<button id="setDay" class="btn primary">저장</button></details><details><summary>그룹별·활용별 정답률</summary>'+lines(['','1그룹','2그룹','3그룹'],'g').replace('<div> · 미응시</div>','')+lines(labels,'f')+'</details></div>'
 daily13(s,x,date,save,renderDay)
 $('#dayLevel').onchange=e=>{s.level=e.target.value;save();renderDay()}
 $('#setDay').onclick=()=>{s.limits=[...document.querySelectorAll('.verb > details input[type=number]')].map(e=>Math.min(100,Math.max(0,Math.floor(+e.value))));save();renderDay()}
 for(let b of document.querySelectorAll('[data-day]')){
 b.onclick=()=>{s.resume=[date(),+b.dataset.day];save();run(+b.dataset.day)}
 if(s.resume?.[0]===date()&&+b.dataset.day===s.resume[1]&&!b.disabled){b.textContent+=' · 이어하기';run(s.resume[1])}
 }
 function run(i){
 let n=i===5?0:x.tasks[i].length,seed=(Number(date().replaceAll('-',''))+n*29)%pool.length
 let old=i===3?wrong[n%wrong.length]:null
 let v=old?find(old.w):i===5?find(due[0]):i===0?fresh[0]:i===1?choices[i][seed%choices[i].length]:pool[(seed+i)%pool.length]
 let w=v[1],f=inflect(v),idx=old?old.i:[1,2,3,4,5,6,7,8,14][seed%9],task=old?.k||'한자 포함'
 let expected=i===1||task==='짝 찾기'?[v[6],find(v[6])[2]]:task==='그룹'?[v[4]+'그룹',v[4]]:task==='자타'?[v[5]==='양용'?'양용':v[5]+'동사']:task==='뜻 보고 쓰기'?[w,v[2]]:[f[idx][0],f[idx][1]]
 let card=i===0||i===5,writing=i===4
 let ask=card?'뜻을 떠올린 뒤 답을 확인하세요':writing?'이 동사를 써서 한 문장을 만들어 보세요':i===1?'짝 동사를 쓰세요':task==='뜻 보고 쓰기'?'기본형을 쓰세요':['짝 찾기','그룹','자타'].includes(task)?task:labels[idx]+' · 한자 또는 히라가나'
 let box=$('#round')
 box.innerHTML='<div class="face"><h3>'+ask+'</h3><strong>'+(task==='뜻 보고 쓰기'?esc(v[3]):Lesson.word(w,v[2]))+'</strong>'+(card?'':'<input id="dayAnswer" aria-label="답" placeholder="답 입력">')+'<button class="btn primary" id="dayCheck">확인</button><div id="feedback"></div></div>'
 $('#dayCheck').onclick=()=>{
 let r=$('#dayAnswer')?.value.normalize('NFKC').trim()
 if(!card&&!r)return
 let right=expected.includes(r)||(!card&&!writing&&i!==1&&['히라가나','한자 포함','선택'].includes(task)&&alternate(v,idx).includes(r))
 $('#dayCheck').disabled=true
 $('#feedback').innerHTML='<h3>'+(card?esc(v[3].replaceAll('_',' ')):writing?'예문과 비교해 보세요':(right?'정답 · ':'복습 · ')+expected.map(esc).join(' / '))+'</h3><p>'+v.slice(7).map(j=>Lesson.sentence(j,examplesKo.get(j))).join('')+'</p>'+(!card&&!writing&&i!==1?'<p>'+f[idx][3]+'</p>':'')+(card?'<button class="btn" id="retryDay">다시 복습</button>':'')+'<button class="btn" id="dayNext">'+(card?'기억했어요':'기록하고 돌아가기')+'</button>'
 if(card)$('#retryDay').onclick=()=>{review(w,false);s.resume=null;save();renderDay()}
 $('#dayNext').onclick=()=>{
 s.resume=null;if(writing)s.drafts[date()+'-'+n]=r
 if(!card&&!writing){
 st.wrong??={};let kind=i===1?'짝 찾기':task,ii=i===1?0:idx
 let id=[w,ii,kind].join('|');if(right)delete st.wrong[id];else st.wrong[id]={w,i:ii,k:kind}
 let current=JSON.parse(HaruPlatform.records.getItem('haru-verbs-1')||'{}');current.wrong=st.wrong;HaruPlatform.records.setItem('haru-verbs-1',JSON.stringify(current))
 record(w,ii,right,kind)
 }else if(card)review(w,true)
 if(card&&!s.seen.includes(w))s.seen.push(w)
 if(i===5)x.review.push(w);else x.tasks[i].push(w)
 x.active=true;save();renderDay()
 }
 }
 }
}
return {record,renderDay,
 completed(i){return Object.entries(s.cards13||{}).filter(([k,v])=>k.startsWith('p2|'+i+'|')&&v.last===date()).length},
 progress(id){return s.cards13?.[id]},
 mark(id,ok){
  const cards=s.cards13??={},last=date(),old=cards[id],next=HaruCore.review(old?.step,ok)
  cards[id]={step:next.step,next:date(next.days),last}
  row().active=true;save()
 },expression(id){let x=row();x.active=true;let a=x.expressions??=[];if(!a.includes(id))a.push(id);save()}}
})()
