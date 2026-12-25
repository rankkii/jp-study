const Lesson=(()=>{
const key='haru-display-1',issuesKey='haru-errors-1',get=(k,x)=>{try{return JSON.parse(HaruPlatform.settings.getItem(k))??x}catch{return x}},store=(k,v)=>{try{HaruPlatform.settings.setItem(k,JSON.stringify(v));return true}catch{showToast('브라우저 저장 공간을 확인하세요');return false}}
const config={ruby:true,full:true,split:true,korean:true,analysis:false,...get(key,{})}
const escape=s=>String(s).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]))
const parts=(w,r)=>Rubies[w+'|'+r]||[[w,r]]
function ruby(ar,mark=''){
 return ar.map(([w,r])=>{let main=mark===w?'<mark>'+escape(w)+'</mark>':escape(w)
 return r?'<ruby>'+main+'<rt>'+escape(r)+'</rt></ruby>':main}).join('')
}
function separate(ar){return ar.map(([a,b])=>b||a).join('・')}
function word(w,r){let a=parts(w,r);if(w===r)return '<span class="jpText" lang="ja">'+escape(w)+'</span>';return '<span class="jpText" lang="ja">'+ruby(a)+'</span>'}
function reading(w,r){if(separate(parts(w,r))===r)return "<span class=full-ja lang=ja>"+escape(r)+"</span>";return '<span class="full-ja" lang="ja">'+escape(r)+'</span><span class="seg-ja" lang="ja">'+escape(separate(parts(w,r)))+'</span>'}
function report(w,type,r=''){return '<button type="button" class="signal" data-issue="'+escape(w)+'" data-group="'+type+'" data-reading="'+escape(r)+'" aria-label="'+escape(w)+' 오류 신고">오류 신고</button>'}
const pos={'名詞':'명사','助詞':'조사','動詞':'동사','助動詞':'조동사','代名詞':'대명사','形容詞':'형용사','形状詞':'형용동사','副詞':'부사','接尾辞':'접미사','接頭辞':'접두사','連体詞':'연체사','接続詞':'접속사','感動詞':'감탄사'}
const form={'連用形':'연용형','連体形':'연체형','終止形':'종지형','未然形':'미연형','仮定形':'가정형','命令形':'명령형','意志推量形':'의지·추량형'}
function info([w,r,b,m,p,f,ar]){
return '<div class="exinfo"><b lang="ja">'+escape(w)+'</b> <span lang="ja">'+readingFrom(ar,r)+'</span> <span class="koText">'+escape(m)+'</span><small>'+escape(pos[p]||p)+(p==='動詞'?' · 기본형 '+escape(b):'')+(f?' · '+escape(form[f]||f):'')+'</small></div>'}
function readingFrom(a,r){return '<span class="plainRead">'+escape(r)+'</span><span class="seg-ja">'+escape(separate(a))+'</span>'}
function sentence(j,ko,mark=''){
 let [r,t]=Studies[j],txt=t.map(([w,a,b,m,p,f,ar],i)=>p==='補助記号'?escape(w):'<button type="button" class="piece" data-piece="'+i+'">'+ruby(ar,mark)+'</button>').join('')
 return '<article class="exStudy" data-j="'+escape(j)+'"><div class="exHead"><div class="jpText" lang="ja">'+txt+'</div><button class="audio" data-speak="'+escape(j)+'" data-read="'+escape(r)+'" data-type="sentence" aria-label="예문 듣기">♪</button></div><div class="picked" aria-live="polite"></div><div class="full-ja" lang="ja">'+escape(r)+'</div><div class="seg-ja" lang="ja">'+t.map(x=>escape(separate(x[6]))).join(' ')+'</div><div class="koText">'+escape(ko)+'</div><details class="analyse" '+(config.analysis?'open':'')+'><summary>띄어 읽기 · 단어 분석</summary><div class="spaced" lang="ja">'+t.map(x=>escape(x[0])).join(' ').replace(/ ([、。！？])/g,'')+'</div>'+t.filter(x=>x[4]!=='補助記号').map(info).join('')+'<small>자동 형태 분석 · 단어 뜻은 대표 풀이이며 문맥과 다를 수 있습니다</small></details>'+report(j,'예문',r)+'</article>'
}
const settings=document.createElement('dialog'),dialog=document.createElement('dialog')
settings.className=dialog.className='listen optionsJa'
document.body.append(settings,dialog)
function apply(){for(let k in config)document.body.classList.toggle('no-'+k,!config[k])}
apply()
const labels={ruby:'후리가나',full:'전체 히라가나',split:'한자별 읽기 구분',korean:'한국어 뜻과 해석',analysis:'단어 분석 기본 펼침'}
function showSettings(){
 let count=get(issuesKey,[]).length
 settings.innerHTML='<button class="btn" style="float:right" data-close>닫기</button><h2>읽기 설정</h2>'+Object.keys(labels).map(k=>'<label>'+labels[k]+'<input type="checkbox" data-pref="'+k+'" '+(config[k]?'checked':'')+'></label>').join('')+'<p>가운데점은 읽기 구분입니다. 나누기 어려운 표현은 묶어 표시합니다. 설정과 신고 내용은 이 브라우저에 저장됩니다.</p><button class="btn" data-download '+(count?'':'disabled')+'>오류 신고 '+count+'건 JSON 저장</button><p> · </p>'
 const space=document.createElement('label')
 space.textContent='예문 띄어 읽기'
 const check=document.createElement('input')
 check.type='checkbox';check.checked=document.body.classList.contains('spaceJa')
 check.onchange=()=>{document.body.classList.toggle('spaceJa',check.checked);store('haru-space',check.checked)}
 space.append(check);settings.querySelector('label').after(space)
 settings.showModal()
}
document.getElementById('rubyBtn').onclick=showSettings
document.body.classList.toggle('spaceJa',get('haru-space',false)===true)
settings.onchange=e=>{let k=e.target.dataset.pref;if(!k)return;config[k]=e.target.checked;apply();store(key,config);if(k==='analysis')document.querySelectorAll('.analyse').forEach(d=>d.open=config[k])}
const kinds=['발음이 이상함','악센트가 이상함','히라가나 오류','한국어 뜻 오류','예문이 부자연스러움','동사 활용형 오류','음성이 힘없이 들림','한자별 읽기 구분 오류','퀴즈 정답 오류','화면 표시 오류','너무 빠름','중간 발음 누락','마지막 발음 잘림','재생 중 끊김','발화 속도가 일정하지 않음','문장 끊어 읽기가 부자연스러움','숨소리 또는 잡음 발생','기타']
function openIssue(b){
 let {issue:original,group,reading}=b.dataset
 let sound=HaruSound.current(),voice=sound[group==='예문'?'sentence':'word']
 let data={model:'JSUT Full-band VITS',synthesis:{speed:.9,id:HaruSound.lookup(original,reading)},version:'gh-full01',fixed:false,engine:'ESPnet JSUT',id:[group,original,reading].join('|'),original,reading,group,voice:'여성',speed:HaruSound.actual(true,group==='예문'?'sentence':group==='활용형'?'form':'word')}
 dialog.innerHTML='<form><h2>오류 신고</h2><b lang="ja">'+escape(original)+'</b><p>'+data.voice+' · '+data.speed+'배속</p><select name="type" aria-label="신고 유형">'+kinds.map(k=>'<option>'+k+'</option>').join('')+'</select><textarea name="memo" rows="4" maxlength="1500" placeholder="어떤 부분이 이상한가요?" aria-label="신고 내용"></textarea><p>이 기기에 저장됩니다. 읽기 설정에서 JSON 파일로 내보낼 수 있어요.</p><button type="button" class="btn" data-close>취소</button> <button class="btn primary">신고 저장</button></form>'
 dialog.querySelector('form').onsubmit=e=>{e.preventDefault();let f=new FormData(e.target);let rows=get(issuesKey,[]);rows.push({...data,type:f.get('type'),memo:f.get('memo'),created:new Date().toISOString()});if(store(issuesKey,rows)){dialog.close();showToast('오류 신고를 저장했습니다')}}
 dialog.showModal()
}
document.addEventListener('click',e=>{
 let b=e.target.closest('[data-close],[data-piece],[data-issue],[data-download]');if(!b)return
 e.stopPropagation()
 if(b.hasAttribute('data-close'))return b.closest('dialog').close()
 if(b.dataset.issue)return openIssue(b)
 if(b.dataset.piece!=null){let a=b.closest('.exStudy'),box=a.querySelector('.picked');box.innerHTML=box.dataset.idx===b.dataset.piece?'':info(Studies[a.dataset.j][1][+b.dataset.piece]);box.dataset.idx=box.innerHTML?b.dataset.piece:'';return}
 let link=document.createElement('a');link.href=URL.createObjectURL(new Blob([JSON.stringify(get(issuesKey,[]),null,2)],{type:'application/json'}));link.download='haru-errors-'+new Date().toISOString().slice(0,10)+'.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),15000)
},true)
return {word,reading,report,sentence}
})()

