(()=>{
const d=document.createElement('dialog');d.id='home15';document.body.append(d)
const $=s=>document.querySelector(s),go=k=>$('[data-view="'+k+'"]')?.click()
const tabs=['오늘의 학습 시작','한자','단어','동사','い형용사','な형용사','조사','문법','작문','실전 회화','일본 취업','IT 인프라','오답 노트','오프라인 학습','암기 카드','퀴즈','즐겨찾기','음성 설정','기록 내보내기','집중 모드']
function home(){
 let s={},v={}
 try{s=JSON.parse(HaruPlatform.records.getItem('haruKanji-v1')||'{}');v=JSON.parse(HaruPlatform.records.getItem('haru-verbs-1')||'{}')}catch{}
 d.innerHTML='<form method="dialog"><button class="btn" style="float:right">닫기</button></form><h2>하루한자</h2><p>암기한 한자 '+(s?.mastered?.length||0)+' / '+window.KANJI.length+' · 동사 '+(v?.done?.length||0)+' / '+lexicon.length+'</p><section>'+tabs.map((k,i)=>'<button class="btn '+(i?'':'primary')+'" data-home="'+i+'">'+k+'</button>').join('')+'</section><small>JSUT 여성 · C 0.90 · 개인 학습용</small>'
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