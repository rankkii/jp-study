const notes13=[
/*local:1*/
/*local:2*/
/*local:3*/
/*local:4*/
/*local:5*/
/*local:6*/
/*local:7*/
]
function order13(stage,c){
 let j=c.ex[0][0],a=Studies[j][1].map(t=>t[0]).filter(x=>!/[。！？]/.test(x))
 if(a.length<2)return
 let box=document.createElement('details');box.innerHTML='<summary>문장 배열 연습</summary><p>'+c.ex[0][1]+'</p><b lang="ja"></b><div class="strip"></div><button class="btn">한 칸 취소</button><p role="status"></p>'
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
 if(tray.children.length)stage.prepend(box)
}
(()=>{
const key='course9',mem=JSON.parse(HaruPlatform.records.getItem(key)||'{}'),save=()=>HaruPlatform.records.setItem(key,JSON.stringify(mem))
const panel=document.createElement('section'),main=document.getElementById('mainContent')
panel.hidden=true;panel.className='content course9';main.before(panel)
/*local:33*/
const id=c=>c.kind+'|'+c.w,pick=a=>a[Math.floor(Math.random()*a.length)]
let card=Course9.find(x=>id(x)===mem.last)||Course9[0],mode='학습',pool=[],n=0,quiz='종합',start
const btn=(k,l)=>'<button class="btn" data-c9="'+k+'">'+l+'</button>'
const select=(k,arr,val)=>'<select aria-label="'+k+'" id="'+k+'">'+arr.map(x=>'<option '+(x===val?'selected':'')+'>'+x+'</option>').join('')+'</select>'
const q=k=>panel.querySelector('#'+k)
panel.innerHTML='<div class="strip"><strong>일본어 표현 연습</strong>'+btn('listen','♪ 듣기 설정')+btn('exit','닫기')+'</div><h2 id="summary"></h2><small>급수는 학습용 분류입니다</small><details open class="filters15"><summary>과목 · 급수 · 검색</summary><div class="tools">'+select('과목',kinds,card.kind)+select('급수',['전체','N5','N4','N3','N2','N1'],'전체')+'<input id="search9" type="search" placeholder="표현 · 읽기 · 뜻 검색"></div></details><div id="tabs9" class="tools">'+types.map(x=>btn(x,x)).join('')+'</div><div id="stage9"></div><div class="tools">'+btn('prev','← 이전')+btn('random','무작위')+btn('next','다음 →')+'</div>'
const head=(w,r)=>Lesson.word(w,r)
const play=(w,r,t)=>'<button class="btn" aria-label="'+esc(t==='form'?'활용형 '+w+' 듣기':t==='word'?'표현 '+w+' 듣기':'예문 듣기')+'" data-speak="'+w+'" data-read="'+r+'" data-type="'+t+'">♪</button>'
const date11=(n=0)=>{let d=new Date();d.setDate(d.getDate()+n);return d.toLocaleDateString('sv-SE')}
function schedule(c,ok){
 const x=mem[id(c)]??={}
 if(ok&&x.due>date11()&&!x.wrong)return
 x.wrong=!ok;const next=HaruCore.review(x.step,ok);x.step=next.step;x.due=date11(next.days)
 save();Day.expression(id(c))
}
function filter(reset=true){
 const term=q('search9').value.trim()
 pool=Course9.filter(c=>c.kind===q('과목').value&&(c.kind==='회화'||q('급수').value==='전체'||'N'+c.l===q('급수').value)&&[c.w,c.r||'',c.m].some(x=>x.includes(term))&&(mode!=='저장'||mem[id(c)]?.star)&&(mode!=='오답'||mem[id(c)]?.wrong))
 n=reset?0:Math.max(0,pool.indexOf(card));draw()
}
function draw(){
 const stage=q('stage9'),a=Course9.filter(x=>x.kind===q('과목').value)
 q('급수').disabled=q('과목').value==='회화';panel.querySelectorAll('#tabs9 button').forEach(b=>b.hidden=q('과목').value==='회화'&&['퀴즈','빈칸','오답'].includes(b.dataset.c9));q('summary').textContent=q('과목').value+'　'+a.filter(c=>mem[id(c)]?.done).length+' / '+a.length+' 학습'
 panel.querySelectorAll('#tabs9 button').forEach(b=>b.classList.toggle('primary',b.dataset.c9===mode))
 if(!pool.length){stage.innerHTML='<p>해당 항목이 없습니다. 다른 급수나 학습 모드를 선택하세요.</p>';return}
 card=pool[n];mem.last=id(card);save();localStorage.setItem('betaTab','course')
 let c=card,s=mem[id(c)]||{},jp=c.ex[0][0],ko=c.ex[0][1],h='<small>'+(c.l?'N'+c.l:'실전')+'　·　'+(n+1)+' / '+pool.length+'</small>'
 const examples=()=>c.ex.map(([j,k])=>Lesson.sentence(j,k).replace('data-type="sentence"',c.kind==='회화'?'data-type="talk"':'data-type="sentence"')).join('')
 if(['학습','저장'].includes(mode)||(c.kind==='회화'&&mode!=='작문')){
 h+='<div class="strip"><h1 lang="ja">'+(c.r?head(c.w,c.r):Studies[c.w]?Lesson.phrase(c.w):esc(c.w))+'</h1>'+(c.r?play(c.w,c.r,'word')+Lesson.reading(c.w,c.r):'')+btn('star',s.star?'★ 저장됨':'☆ 저장')+btn('done',s.done?'학습 완료 ✓':'학습 완료')+'</div><h3 class="koText">'+c.m+'</h3><b>'+c.rule+'</b><p>'+c.hint+'</p>'
 if(c.forms)h+='<p>반대·대조 표현　'+c.op+'　·　관련 표현　'+c.syn+'</p>'+Lesson.report(c.w,c.kind,c.r)
 if(c.kind==='조사'){
 for(const [z,m] of notes13)if((typeof z==='string'?[...z]:z).includes(c.w))h+='<p>'+m+'</p>'
/*local:67*/
 const z=a.find(x=>pair?.includes(x.w)&&x!==c)
 if(z)h+='<details><summary>'+c.w+'와 '+z.w+' 비교</summary>'+z.w+' · '+z.m+'<p>'+z.hint+'</p>'+Lesson.sentence(...z.ex[0])+'</details>'
 }
 if(!c.r&&c.kind!=='회화'){
  const exact=jsutIds[c.w+'|'+c.w]
  h+=exact&&HaruSound.ready(c.w,c.w)?'<p>'+play(c.w,c.w,'word')+' 표현 듣기</p>':'<small>단독 음원 없음 · 아래 예문에서 발음을 들어 보세요.</small>'
 }
 h+=examples()
 if(c.forms){
/*local:73*/
 h+='<details class="formFold" '+(matchMedia('(max-width:780px)').matches?'':'open')+'><summary>활용 '+labels.length+'가지</summary><div class="grid9">'+c.forms.map(([w,r,y],i)=>'<section class="form9"><small>'+labels[i]+' · 어간 + '+y+'</small><div class="strip"><strong lang="ja">'+head(w,r)+'</strong>'+play(w,r,'form')+Lesson.report(w,'활용형',r)+'</div>'+Lesson.reading(w,r)+'</section>').join('')+'</div></details>'
 }
 }else if(mode==='작문'){
 h+='<h2>'+ko+'</h2><p>사용할 표현　'+c.w+'</p><textarea id="draft" placeholder="일본어로 써 보세요" rows="3"></textarea><details><summary>모범 답안과 자기 점검</summary>'+Lesson.sentence(jp,ko)+'<p>□ '+c.rule+'<br>□ 시제와 조사 확인<br>□ '+c.hint+'</p>다른 자연스러운 답도 가능합니다. 자동 채점하지 않습니다.<div class="strip">'+btn('good11','스스로 맞힘')+btn('again11','다시 연습')+'</div><span id="due11"></span></details>'
 }else{
 const choices=c.forms?['뜻','일본어','종류','활용','기본형','대조어','듣기']:c.gap?['빈칸','뜻','듣기']:['뜻','접속','듣기','빈칸']
 if(!choices.includes(quiz))quiz='종합'
 if(mode==='퀴즈')h+=select('유형',['종합',...choices],quiz)
 let k=mode==='빈칸'?'빈칸':quiz==='종합'?pick(choices):quiz
 let prompt=c.w,ans=[c.m],opts=[],sound='',form=c.forms&&pick(c.forms.slice(1))
 if(k==='일본어'||k==='듣기'){prompt=k==='듣기'?'듣고 해당 '+c.kind+'를 입력하세요':c.m;ans=[c.w,c.r];if(k==='듣기')sound=c.forms?play(c.w,c.r,'word'):play(jp,Studies[jp][0],'sentence')}
 if(k==='종류'){opts=kinds.slice(0,2);ans=[c.kind]}
 if(k==='활용'){prompt=c.w+' → 어간 + '+form[2];ans=form.slice(0,2)}
 if(k==='기본형'){prompt=form[0]+' → 기본 단어';ans=[c.w,c.r]}
 if(k==='대조어'){prompt=c.w+'의 반대·대조 표현';ans=[c.op,Course9.find(z=>z.w===c.op)?.r]}
 if(k==='빈칸'){
 const b=c.blank
 if(!b||b.prompt.split('（　）').length!==2||b.prompt.includes(b.answer)){stage.textContent='확인 중인 문제입니다. 다음 카드를 이용해 주세요';return}
 prompt=b.prompt+'<p>'+b.ko+'</p>';ans=b.accept
 }
 if(['뜻','접속'].includes(k)){
 const prop=k==='뜻'?'m':'rule';ans=[c[prop]];opts=[...new Set([ans[0],...a.map(z=>z[prop]).sort(()=>Math.random()-.5)])].slice(0,4).sort(()=>Math.random()-.5)
 }
 h+='<h2>'+prompt+'</h2>'+sound+(opts.length?opts.map((x,i)=>btn('ans'+i,x)).join(' '):'<input id="answer" lang="ja" placeholder="정답 입력">'+btn('check','확인'))+'<div id="result"></div>'
 stage.innerHTML=h

 function check(x){
 if(!x.trim()||q('result').innerHTML)return
 let ok=HaruCore.grade(x,ans,k==='빈칸'&&!!c.gap,c.blank?.reject||[])
 if(k==='빈칸'&&c.gap&&ok===null){q('result').textContent='기준 답안과 비교하세요 · '+ans.join(' / ')+' · '+c.hint+' '+c.blank.note+' (미채점)';return}
 schedule(c,ok)
 q('result').innerHTML='<h3>'+(ok?'정답':'학습 기준 답안')+' · '+ans.join(' / ')+'</h3>'+(k==='빈칸'?c.blank.note+' ':'')+c.rule+'<p>'+c.hint+'</p>'+examples()
 }
 stage.querySelectorAll('[data-c9^=ans]').forEach((b,i)=>b.onclick=()=>check(opts[i]))
 if(!opts.length)stage.querySelector('[data-c9=check]').onclick=()=>check(q('answer').value)
 if(q('유형'))q('유형').onchange=e=>{quiz=e.target.value;draw()}
 return
 }
 stage.innerHTML=h
 if(stage.querySelector('.grid9'))Lesson.compact(stage.querySelector('.grid9'),[0,1,2,4,8,9],c)
 if(c.kind==='문법'&&mode==='학습')order13(stage,c)
 if(q('draft')){q('draft').value=s.draft||'';q('draft').oninput=e=>{mem[id(c)]={...mem[id(c)],draft:e.target.value};save()}}
}
function close(){panel.hidden=true;main.hidden=false;HaruSound.stop()}
function move(step){if(pool.length){n=(n+step+pool.length)%pool.length;draw();panel.scrollIntoView()}}
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return
 if(b.dataset.view&&!panel.hidden)close()
 if(b.hasAttribute('data-open9')){if(b.hasAttribute('data-write9')){
 let group=Course9.filter(c=>mem[id(c)]?.wrong||mem[id(c)]?.due<=date11());if(!group.length)group=Course9
 card=group[Math.floor((Date.now()-new Date().getTimezoneOffset()*60000)/86400000)%group.length];q('과목').value=card.kind;q('급수').value='전체';q('search9').value='';mode='작문'}
 main.hidden=true;panel.hidden=false;filter(false);panel.scrollIntoView();document.querySelector('.nav [data-view]')?.closest('aside')?.classList.remove('open')}
})
panel.onclick=e=>{
 let k=e.target.closest('[data-c9]')?.dataset.c9
 if(!k)return
 if(k==='good11'||k==='again11'){schedule(card,k==='good11');q('due11').textContent='다음 복습 '+mem[id(card)].due;return}
 if(k==='exit')return close()
 if(k==='listen')return document.getElementById('sound').click()
 if(types.includes(k)){mode=k;filter(false);return}
 if(!pool.length)return
 if(k==='star'||k==='done'){let s=mem[id(card)]??={};s[k]=!s[k];save();filter(false)}
 if(k==='prev'||k==='next'||k==='random')move(k==='prev'?-1:k==='next'?1:1+Math.floor(Math.random()*Math.max(1,pool.length-1)))
}
q('과목').onchange=()=>{quiz='종합';mode='학습';q('search9').value='';filter()};q('급수').onchange=q('search9').oninput=()=>filter()
panel.ontouchstart=e=>{start=e.target.closest('select,input,textarea,button')?null:e.touches[0]}
panel.ontouchend=e=>{if(start){let t=e.changedTouches[0],x=t.clientX-start.clientX;if(Math.abs(x)>70&&Math.abs(t.clientY-start.clientY)<45)move(x<0?1:-1)}}
})()