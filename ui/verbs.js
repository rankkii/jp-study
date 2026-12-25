const Verbs=(()=>{
const key='haru-verbs-1',db=lexicon,lookup=new Map(db.map(v=>[v[1],v])),root=()=>$('#mainContent')
/*local:2*/
try{Object.assign(st,JSON.parse(HaruPlatform.records.getItem(key)))}catch{}
function saveV(){try{HaruPlatform.records.setItem(key,JSON.stringify(st))}catch{showToast('저장 공간을 확인하세요')}}
const pick=a=>a[Math.floor(Math.random()*a.length)],mix=a=>{let b=[...a];for(let i=b.length-1;i;i--){let j=Math.floor(Math.random()*(i+1));[b[i],b[j]]=[b[j],b[i]]}return b}
const btnV=(a,t,on=false)=>'<button class="btn '+(on?'primary':'')+'" data-v="'+esc(a)+'">'+esc(t)+'</button>'
const say=(w,r=w,s=false)=>'<button class="btn" aria-label="'+esc(w)+' 듣기" data-speak="'+esc(w)+'" data-read="'+esc(r)+'" data-type="'+(s==='form'?'form':s?'sentence':'word')+'">♪</button>'
const sel=(k,arr,val,title)=>'<select aria-label="'+title+'" data-sel="'+k+'">'+arr.map(([v,l])=>'<option value="'+v+'" '+(val===v?'selected':'')+'>'+l+'</option>').join('')+'</select>'
function pool(){return db.filter(v=>(!lvl||lvl===v[0])&&(!group||group===v[4])&&(!filter||(filter==='fav'?st.fav.includes(v[1]):filter==='new'?!st.done.includes(v[1]):filter==='pairs'?v[6]!=='-':Object.values(st.wrong).some(x=>x.w===v[1]))))}
function active(){let a=pool();return a.find(v=>v[1]===st.current)||a[0]}
function renderV(){
try{st.wrong=JSON.parse(HaruPlatform.records.getItem(key)||'{}').wrong||st.wrong}catch{}
 let list=pool(),v=active()
/*local:14*/
 if(!v){$('#deck').innerHTML='<p>조건에 해당하는 동사가 없습니다.</p>';return}
 if(mode==='test'){if(q?.done)q=null;return quiz(list)}
 st.current=v[1];saveV()
 let [l,w,r,m,g,t,p,...ex]=v
/*local:19*/
 const grid=$('#deck .forms')
 if(grid){
  const fold=document.createElement('details')
  fold.className='formFold';fold.open=!matchMedia('(max-width:780px)').matches
  const title=document.createElement('summary')
  title.textContent=grid.previousElementSibling.textContent
  grid.previousElementSibling.replaceWith(fold)
  fold.append(title,grid);Lesson.compact(grid,[0,1,2,3,4,9],null,inflect(v),say)
 }
}
function change(k,value){
 HaruSound.stop();q=null
 if(k==='lvl')lvl=value
 if(k==='group')group=value
 if(k==='current')st.current=value
 if(k==='filter')filter=value
 if(k==='kind')kind=value
 if(k==='focus')focus=value
 renderV()
}
function handle(a){
 let v=active(),list=pool(),w=v?.[1]
 if(['fav','done'].includes(a)){st[a]=st[a].includes(w)?st[a].filter(x=>x!==w):[...st[a],w];saveV()}
 if(a==='reset'||a==='miss'){lvl=group=filter='';if(a==='miss'){mode='test';filter='miss'}}
 if(a==='card'||a==='test'){mode=a;if(filter==='miss')filter=''}
 if(a==='hide')hidden=!hidden
 if(a==='pair'){st.current=v[6];group=filter=lvl=''}
 if(a==='rand')st.current=pick(list.filter(z=>z!==v))?.[1]||w
 if(['prev','next'].includes(a))st.current=list[(list.indexOf(v)+(a==='next'?1:-1)+list.length)%list.length][1]
 if(a==='sequence'||a==='auto')return HaruSound.play((a==='auto'?list.slice(list.indexOf(v)):[v]).flatMap(z=>[[z[1],'word',z[2]],...z.slice(7).map(j=>[j,'sentence'])]))
 if(a.startsWith('ans:'))return answer(a.slice(4))
 if(a==='submit')return answer($('#reply').value)
 HaruSound.stop();q=null;renderV()
}
document.addEventListener('click',e=>{let b=e.target.closest('[data-v]');if(b)handle(b.dataset.v)})
document.addEventListener('change',e=>{let k=e.target.dataset.sel;if(k)change(k,e.target.value)})
document.addEventListener('keydown',e=>{if(e.target.id==='reply'&&e.key==='Enter'&&!e.isComposing){e.preventDefault();handle('submit')}})
function quiz(list){
 const kinds=['선택','히라가나','한자 포함','뜻 보고 쓰기','그룹','자타','짝 찾기']
 let ctl='<div class="strip">'+(filter==='miss'?'저장한 오답 다시 풀기':sel('kind',kinds.map((k,i)=>[k,i?k:'4지선다']),kind,'유형')+(kinds.indexOf(kind)<3?sel('focus',[['all','전체 활용 랜덤'],...labels.map((x,j)=>[String(j),x])],focus,'활용형'):''))+'</div>'
 if(!q){
 let wrong=pick(Object.values(st.wrong).filter(a=>list.includes(lookup.get(a.w))&&quizSafe(lookup.get(a.w),a.i)))
 let v=pick(kind==='짝 찾기'?list.filter(z=>z[6]!=='-'):kinds.indexOf(kind)<3&&focus!=='all'?list.filter(z=>quizSafe(z,+focus)):list)
 if(filter==='miss'&&wrong){q={...wrong};v=lookup.get(q.w)}
 if(!v){$('#deck').innerHTML=ctl+'이 조건에서 출제할 동사가 없습니다.';return}
 let forms=inflect(v)
 if(!q)q={w:v[1],k:kind,i:kinds.indexOf(kind)<3?(focus==='all'?pick(forms.map((_,i)=>i).filter(i=>!forms[i][4])):+focus):0}
 }
 let {w,k,i}=q,v=lookup.get(w),f=inflect(v)[i],msg=labels[i]+' 선택',title=w,opts=[],sol=f[0],why=f[3]+' '+f[4]
 if(k==='선택'){
 let others=[...new Set(inflect(v).filter(x=>safeRow(x)).map(x=>x[0]).filter(x=>x!==sol))]
 opts=mix([sol,...mix(others).slice(0,3)])}
 if(k==='히라가나'||k==='한자 포함'){msg=labels[i]+' · '+k+' 입력';if(k==='히라가나')sol=f[1]}
 if(k==='뜻 보고 쓰기'){msg='일본어 기본형을 쓰세요 · N'+v[0]+' / '+v[4]+'그룹';title=v[3].replaceAll('_',' ');if(db.filter(z=>z[3]===v[3]).length>1)msg+=' · '+v[7].split(inflect(v)[1][0])[0].slice(0,20)+' …';why=v[2]}
 if(k==='그룹'){msg='어느 그룹에 속하나요?';opts=['1그룹','2그룹','3그룹'];sol=v[4]+'그룹';why=sol+' · '+inflect(v)[1][0]+' / '+inflect(v)[2][0]}
 if(k==='자타'){msg='수록된 대표 용법을 고르세요';opts=['자동사','타동사','양용'];sol=v[5]==='양용'?'양용':v[5]+'동사';why=v[7]+' '+v[8]}
 if(k==='짝 찾기'){msg='대응하는 '+(v[5]==='자'?'타':'자')+'동사를 찾으세요';sol=v[6];opts=mix([sol,...mix(db.filter(z=>z[5]!==v[5]&&z[6]!=='-'&&z[1]!==sol)).slice(0,3).map(z=>z[1])]);why=v[7]+' / '+lookup.get(sol)[7]}
 q.sol=sol;q.f=f;q.why=why
 $('#deck').innerHTML=ctl+'<div class="face"><span>'+msg+'</span><strong>'+title+'</strong><div class="strip center" id="opts">'+(opts.length?opts.map(o=>btnV('ans:'+o,o)).join(''):'<input id="reply" autocomplete="off" lang="ja" aria-label="답 입력" placeholder="일본어 입력">'+btnV('submit','확인',true))+'</div><div role="status" id="result"></div></div>'
}
function answer(raw){
 if(!q||q.done)return
 const v=lookup.get(q.w);let val=raw.normalize('NFKC').trim()
 if(!val)return showToast('답을 입력해 주세요')
 let {w,i,k,sol,f,why}=q,id=[w,i,k].join('|'),ok=val===sol||(['뜻 보고 쓰기','히라가나','한자 포함'].includes(k)&&[f[0],f[1]].includes(val))
 if(k==='뜻 보고 쓰기'&&!ok&&db.some(z=>z[3]===v[3]&&z[4]===v[4]&&z[0]===v[0]&&[z[1],z[2]].includes(val))){ok=true;why+=' · 같은 급수와 그룹에서 뜻이 같은 다른 답도 인정했어요'}
 if(['히라가나','한자 포함'].includes(k)&&[12,15].includes(i)){
/*local:78*/
 if(alt.includes(val)&&!ok){ok=true;why+=' · 같은 뜻의 '+(i===15?'문어 명령형':'회화 축약형')+'도 인정했어요'}
 }
 Day.record(w,i,ok,k);if(!ok)st.wrong[id]={w,i,k};else delete st.wrong[id]
 saveV();q.done=true
 document.querySelector('.verb .strip span').textContent='암기 '+st.done.length+' / '+db.length+' · 오답 '+Object.keys(st.wrong).length
 $('#opts').querySelectorAll('button,input').forEach(b=>b.disabled=true)
 $('#result').innerHTML='<h3>'+(ok?'정답입니다':'다시 연습해 보세요 · 오답 저장')+'</h3><b>'+sol+'</b> '+(sol===f[0]?f[1]:'')+' '+say(k==='짝 찾기'?sol:f[0],k==='짝 찾기'?lookup.get(sol)[2]:f[1])+ '<p>'+why+'</p>'+Lesson.report(w,'퀴즈 '+labels[i],v[2])+btnV('again','다음 문제',true)
}
return renderV
})()

