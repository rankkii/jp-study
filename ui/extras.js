(()=>{
const read=(k,v)=>{try{return JSON.parse(localStorage.getItem(k))??v}catch{return v}}
const save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true}catch{showToast('저장 공간을 확인하세요')}}
const scales=read('haruScale',{jp:100,rt:53})
const apply=()=>{for(let k of ['jp','rt'])document.documentElement.style.setProperty('--'+k,Number(scales[k])/100+'em')}
apply()
$('#extras').innerHTML='<p><b>하루한자 6.4.8</b> · 동사 1,000개와 일일 학습</p><label>일본어 크기<input id="jpSize" type="range" min="90" max="135" step="5"></label><label>후리가나 크기<input type="range" id="rtSize" min="45" max="75"></label><a href="./lab.html">일본어 음성 비교실</a><details><summary>기능 개선 요청</summary><textarea rows="3" maxlength="1500" id="requestText" placeholder="어떤 점이 불편하셨나요?"></textarea><button type="button" class="btn" id="requestSave">이 기기에 기록</button> <button type="button" class="btn" id="requestExport">JSON 내보내기</button><p id="requestState"></p></details>'
for(let k of ['jp','rt']){
 let el=$('#'+k+'Size');el.value=scales[k];el.oninput=()=>{scales[k]=Number(el.value);apply();save('haruScale',scales)}
}
const show=()=>$('#requestState').textContent=read('haruRequests',[]).length+'건 저장됨 · 자동 전송되지 않아요'
show()
$('#requestSave').onclick=()=>{const memo=$('#requestText').value.trim()
 if(memo&&save('haruRequests',[...read('haruRequests',[]),{view:V,memo,version:'6.4.8',created:new Date().toISOString(),fixed:false}])){$('#requestText').value='';show()}}
$('#requestExport').onclick=()=>{const a=document.createElement('a');a.download='haru-requests.json';a.href=URL.createObjectURL(new Blob([JSON.stringify(read('haruRequests',[]),null,2)],{type:'application/json'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6000)}
let last=Date.now(),tick=last
for(let name of ['pointerdown','keydown','scroll'])addEventListener(name,()=>last=Date.now(),{passive:true})
setInterval(()=>{let now=Date.now();if(!document.hidden&&now-last<90000&&now-tick<15000)save('haruSeconds',(+read('haruSeconds',0)||0)+Math.round((now-tick)/1000));tick=now},5000)
})()