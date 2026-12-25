// Platform-neutral quiz, schedule and media contracts.
globalThis.HaruCore=Object.freeze({
 normalize:x=>x.normalize('NFKC').replace(/[。？?\s]/g,'').replace(/[ァ-ヶ]/g,t=>String.fromCharCode(t.charCodeAt(0)-96)),
 grade(input,accept,open=false,reject=[]){return accept.filter(Boolean).some(t=>this.normalize(t)===this.normalize(input))?true:open&&!reject.some(t=>this.normalize(t)===this.normalize(input))?null:false},
 review(step,ok){let index=ok?Math.min(4,(step??-1)+1):-1;return {step:index,days:ok?[1,3,7,14,30][index]:1}},
 pack(items,levels,speakers=[6,2]){let seen=new Map();for(let i of items)if(levels.includes(i.level)&&speakers.includes(i.voice)&&i.approved&&i.hash)seen.set(i.hash,i);return {files:[...seen.values()],bytes:[...seen.values()].reduce((a,i)=>a+i.bytes,0)}}
})
globalThis.HaruPlatform={native:!!globalThis.Capacitor?.isNativePlatform?.(),records:{getItem:k=>localStorage.getItem(k),setItem:(k,x)=>localStorage.setItem(k,x),removeItem:k=>localStorage.removeItem(k)},settings:null,downloads:null}
HaruPlatform.settings=HaruPlatform.records