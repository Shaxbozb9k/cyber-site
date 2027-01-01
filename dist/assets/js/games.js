// Мини-игры game.cyberzen.uz. Очки считает браузер и хранит у себя: рейтинга здесь нет, на сервер ничего не уходит.
{
const $=s=>document.querySelector(s), area=$('#area'), INK='#2b1038';
const pick=a=>a[Math.random()*a.length|0], mix=a=>{a=[...a];for(let i=a.length;i>1;){const j=Math.random()*i--|0;[a[i],a[j]]=[a[j],a[i]]}return a};
let mem={coins:0,best:{},day:''};
try{mem={...mem,...JSON.parse(localStorage.getItem('hiyla')||'{}')}}catch{}
const save=()=>{try{localStorage.setItem('hiyla',JSON.stringify(mem))}catch{}};

/* ---------- ovoz ---------- */
let ac,loud=true;
const beep=(...ns)=>{if(!loud)return;try{ac??=new AudioContext();ns.forEach(([f,at=0,d=.12,type='triangle'])=>{const o=ac.createOscillator(),g=ac.createGain(),t=ac.currentTime+at;o.type=type;o.frequency.value=f;g.gain.setValueAtTime(.16,t);g.gain.exponentialRampToValueAtTime(.001,t+d);o.connect(g).connect(ac.destination);o.start(t);o.stop(t+d)})}catch{}};
const yes=()=>beep([523],[659,.08],[784,.16,.2]), no=()=>beep([196,0,.18,'square'],[147,.14,.28,'square']), tick=()=>beep([440,0,.05]), win=()=>beep([523],[659,.1],[784,.2],[1047,.3,.4]);

/* ---------- rasmlar ---------- */
const cat=(fur,dark,sad)=>`<g><path d="M-42-12L-43-58-10-38zM42-12L43-58 10-38z" fill="${fur}"/><path d="M-36-24L-37-46-20-36zM36-24L37-46 20-36z" fill="#ff9fb0"/><ellipse rx="48" ry="39" fill="${fur}"/><path d="M18-36A48 39 0 0 1 14 37 62 56 0 0 0 18-36z" fill="${dark}"/>
<path d="M-29-29L-23-60Q0-70 23-60L29-29Q0-41-29-29z" fill="${INK}"/><path d="M-19-42q3-12 9-9-1 7-9 9zM5-46q3-12 9-9-1 7-9 9zM-7-46q0-9 5-11 3 7-5 11z" fill="#fffdf6"/>
<g fill="#fffdf6"><ellipse cx="-17" cy="-4" rx="11" ry="12"/><ellipse cx="17" cy="-4" rx="11" ry="12"/></g><g fill="${INK}"><circle cx="-15" cy="${sad?0:-4}" r="6"/><circle cx="19" cy="${sad?0:-4}" r="6"/></g>
<path d="M-5 9h10l-5 6z" fill="#d5174b"/><path d="${sad?'M-12 26Q0 15 12 26':'M-13 17Q-6 26 0 17 6 26 13 17'}" fill="none" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/><path d="M-30 12l-26-5M-30 18l-25 5M30 12l26-5M30 18l25 5" stroke="${INK}" stroke-width="2" stroke-linecap="round"/></g>`;
const fishArt=(c='#ff7a2f',d='#d9480f')=>`<path d="M8 48Q-4 20 4 8 26 16 40 36L40 52Q24 74 4 82-4 66 8 48z" fill="${d}"/><path d="M28 46C48 4 112 2 138 44 112 88 48 86 28 46z" fill="${c}"/><path d="M34 54C60 84 112 80 138 44 122 64 74 72 34 54z" fill="${d}"/><path d="M64 18Q82-4 104 14z" fill="${d}"/><path d="M62 34q8 10 0 22M78 30q9 14 0 30" stroke="#fffdf6" stroke-width="5" fill="none" stroke-linecap="round"/><circle cx="110" cy="36" r="11" fill="#fffdf6"/><circle cx="113" cy="36" r="5.5" fill="${INK}"/><path d="M122 56q7 1 11-4" stroke="${INK}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`;
const F={
 anor:['Anor','<path d="M24 14l2-11 6 6 6-6 2 11z" fill="#8f0b30"/><circle cx="32" cy="37" r="24" fill="#d5174b"/><path d="M38 14a24 24 0 0 1-10 46 30 30 0 0 0 10-46z" fill="#a50e38"/><path d="M16 32q3-11 12-12" stroke="#ff8ba5" stroke-width="4" fill="none" stroke-linecap="round"/>'],
 qovun:['Qovun','<g transform="rotate(-32 32 32)"><path d="M62 32l8-3" stroke="#1f8a4c" stroke-width="5" stroke-linecap="round"/><path d="M1 32Q12 13 34 13 56 14 63 32 56 50 34 51 12 51 1 32z" fill="#ffd34d"/><path d="M3 36Q30 48 62 35 55 50 34 51 12 51 3 36z" fill="#eda21f"/><path d="M14 20l20 29M26 14l20 34M40 14l15 27M50 19L30 50M38 14L16 46M26 14L8 40" stroke="#fff3c4" stroke-width="2.2" fill="none"/></g>'],
 uzum:['Uzum','<path d="M32 16V5" stroke="#8a5a1a" stroke-width="4" stroke-linecap="round"/><path d="M33 12q10-11 20-4-7 10-20 4z" fill="#1f8a4c"/><g fill="#6a35c9"><circle cx="18" cy="23" r="9"/><circle cx="32" cy="22" r="9"/><circle cx="46" cy="23" r="9"/><circle cx="25" cy="36" r="9"/><circle cx="39" cy="36" r="9"/><circle cx="32" cy="50" r="9"/></g><g fill="#b795f5"><circle cx="15" cy="20" r="3"/><circle cx="29" cy="19" r="3"/><circle cx="43" cy="20" r="3"/><circle cx="22" cy="33" r="3"/><circle cx="36" cy="33" r="3"/></g>'],
 olma:['Olma','<path d="M32 18q-18-9-25 8-3 20 14 34 6 2 11-1 5 3 11 1 17-14 14-34-7-17-25-8z" fill="#3aa655"/><path d="M50 15q8 24-14 45 4 1 7 0 17-14 14-34-2-8-7-11z" fill="#1f7a3c"/><path d="M32 19q-1-10 5-14" stroke="#6b3b12" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M14 31q1-7 7-8" stroke="#b6ecb9" stroke-width="4" fill="none" stroke-linecap="round"/>'],
 gilos:['Gilos','<path d="M19 42Q22 18 42 6 44 24 46 40" stroke="#1f8a4c" stroke-width="4" fill="none"/><path d="M42 6q13-5 18 5-11 6-18-5z" fill="#1f8a4c"/><circle cx="18" cy="46" r="14" fill="#8a1638"/><circle cx="46" cy="44" r="14" fill="#b01542"/><path d="M10 43q1-6 6-7M38 41q1-6 6-7" stroke="#ffb3c4" stroke-width="3.5" fill="none" stroke-linecap="round"/>'],
 tarvuz:['Tarvuz','<path d="M4 20A30 32 0 0 0 60 20z" fill="#157a3b"/><path d="M9 20A25 27 0 0 0 55 20z" fill="#fffdf6"/><path d="M13 20A21 23 0 0 0 51 20z" fill="#ff4d5e"/><path d="M24 27v5M32 30v5M40 27v5" stroke="#2b1038" stroke-width="4" stroke-linecap="round"/>']};
const fruit=k=>`<svg viewBox="0 0 64 64" aria-hidden="true">${F[k][1]}</svg>`;
const AZ='ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const ring=(r,size,fill)=>[...AZ].map((c,i)=>`<text transform="rotate(${i*360/26}) translate(0 ${-r})" text-anchor="middle" dy=".36em" font-size="${size}" font-weight="800" fill="${fill}">${c}</text>`).join('');
const GAMES=[
 {id:'qarmoq',name:'Qarmoq',line:'Xabardagi hiylani baliq yutmasdan top.',c:'#1d45b5',d:'#12307f',bg:'#1d57b8',fur:['#ff9d3d','#e07a17'],item:`<g transform="translate(112 98) rotate(-14) scale(.82)">${fishArt('#ffc53d','#e88a1a')}</g>`},
 {id:'seyf',name:'Meva qulfi',line:'Mevali kodni yetti urinişda oç.',c:'#d5174b',d:'#8f0b30',bg:'#c0154a',fur:['#f3ece0','#cfc2b2'],item:`<g transform="translate(18 150)"><svg width="62" height="62" viewBox="0 0 64 64">${F.anor[1]}</svg></g><g transform="translate(158 144)"><svg width="68" height="68" viewBox="0 0 64 64">${F.qovun[1]}</svg></g>`},
 {id:'gildirak',name:'Sirli ğildirak',line:'Harflarni aylantir, yaşirin sözni öqi.',c:'#6a2a9c',d:'#431566',bg:'#4b1a78',fur:['#8d8fa8','#6c6e88'],item:`<g transform="translate(190 168)"><circle r="42" fill="#431566"/><circle cy="-4" r="42" fill="#ffc53d"/><circle cy="-4" r="26" fill="#fffdf6"/><g transform="translate(0 -4)">${[...'ABDKLMOZ'].map((c,i)=>`<text transform="rotate(${i*45}) translate(0 -34)" text-anchor="middle" dy=".36em" font-size="13" font-weight="800" fill="${INK}">${c}</text>`).join('')}</g><path d="M0-22l6 14H-6z" fill="#d5174b"/></g>`},
 {id:'darvoza',name:'Darvoza',line:'Xavfli faylni bos, tozasini ötkaz.',c:'#1f8a4c',d:'#0f5a2e',bg:'#16784a',fur:['#5b3a2a','#40261a'],item:`<g transform="translate(160 146)"><rect y="8" width="66" height="56" rx="6" fill="#a8610f"/><rect width="66" height="56" rx="6" fill="#e8a13d"/><path d="M0 18h66M0 37h66" stroke="#a8610f" stroke-width="3"/><text x="33" y="33" text-anchor="middle" font-size="17" font-weight="800" fill="${INK}">.exe?</text></g>`}];
const awn=(a,b)=>[...Array(6)].map((_,i)=>`<path d="M${40+i*26.7} 14h26.7L${40*(i+1)} 66v10a20 20 0 0 1-40 0V66z" fill="${i%2?'#fffdf6':a}"/><path d="M${40*i} 66h40v10a20 20 0 0 1-40 0z" fill="${i%2?'#e9dcc8':b}"/>`).join('');
const stall=g=>`<a class="stall s-${g.id}" href="#${g.id}"><svg viewBox="0 0 240 212" aria-hidden="true"><path d="M14 70h212v142H14z" fill="${INK}" opacity=".82"/><g transform="translate(${g.id=='seyf'?120:92} 158)"><g class="who"><path d="M-52 70Q-50 24 0 24T52 70z" fill="${g.fur[1]}"/>${cat(...g.fur)}</g></g>${g.item}<path d="M10 66h10v146H10zM220 66h10v146h-10z" fill="#a8610f"/>${awn(g.c,g.d)}</svg><div class="sign"><h2>${g.name}</h2><p>${g.line}</p><em>${mem.best[g.id]?`Rekord: ${mem.best[g.id]}`:'Hali öynalmagan'}</em></div></a>`;

{ // manzara
 const dome=(x,y,s,c,l,w)=>`<g transform="translate(${x} ${y}) scale(${s})"><path d="M-96 0h192v200h-192z" fill="${w}"/><path d="M-96 20h192v26h-192z" fill="${c}"/><path d="${[...Array(8)].map((_,i)=>`M${-84+i*24} 33l8-9 8 9-8 9z`).join('')}" fill="${w}"/><path d="M-92 0C-122-84-44-128 0-182 44-128 122-84 92 0z" fill="${c}"/><path d="M0-182C26-120 50-70 42 0h50C122-84 44-128 0-182z" fill="${l}"/><path d="M0-178Q-62-90-54 0M0-178Q-24-90-20 0M0-178Q24-90 20 0" stroke="${w}" stroke-width="4" fill="none" opacity=".55"/><path d="M0-182v-30" stroke="#ffc53d" stroke-width="7"/><circle cy="-214" r="8" fill="#ffc53d"/></g>`;
 const tower=(x,y,s,c,w)=>`<g transform="translate(${x} ${y}) scale(${s})"><path d="M-26 300L-17-90h34L26 300z" fill="${w}"/><path d="M-19-40h38l1 22h-40zM-21 30h42l1 22h-44zM-23 100h46l1 22h-48z" fill="${c}"/><path d="M-27-90h54l-6-26h-42z" fill="${c}"/><path d="M-20-116Q-22-142 0-160 22-142 20-116z" fill="${w}"/></g>`;
 const flags=(x1,x2,y)=>[...Array(13)].map((_,i)=>{const t=i/12,x=x1+(x2-x1)*t,yy=y+Math.sin(t*Math.PI)*46;return`<path d="M${x-15} ${yy}h30l-15 28z" fill="${['#d5174b','#fffdf6','#ffc53d'][i%3]}"/>`}).join('')+`<path d="M${x1} ${y}Q${(x1+x2)/2} ${y+92} ${x2} ${y}" stroke="${INK}" stroke-width="2.5" fill="none"/>`;
 $('#view').innerHTML=`<defs><linearGradient id="sk" x2="0" y2="1"><stop stop-color="#12b3c7"/><stop offset="1" stop-color="#a9ecdf"/></linearGradient></defs><path d="M0 0h1240v560H0z" fill="url(#sk)"/><circle cx="905" cy="170" r="92" fill="#ffe27a"/><circle cx="905" cy="170" r="66" fill="#ffc53d"/>
 <g fill="#fffdf6"><path d="M90 210q6-34 44-30 20-32 56-12 34-10 40 24 26 2 22 18H84q-8 0 6 0z"/><path d="M1020 120q4-24 32-20 16-24 42-8 26-6 30 18 18 2 16 10h-124z"/></g>
 <path d="M0 400Q160 330 330 384T660 360 980 384t260-34v210H0z" fill="#63cbbf"/>${dome(250,420,.72,'#3fa9c0','#2f93ac','#cdeee2')}${dome(1040,420,.8,'#3fa9c0','#2f93ac','#cdeee2')}${tower(410,330,.95,'#1d8fb0','#ffe9b8')}${tower(868,330,.95,'#1d8fb0','#ffe9b8')}${dome(640,430,1.22,'#1d45b5','#12307f','#ffe9b8')}
 <path d="M0 500q300-34 620-18t620-6v84H0z" fill="#ffc53d"/><g class="flags">${flags(470,800,-6)}</g>`;
}

const weed=(x,h,c)=>`<path d="M${x} 210q-22-${h*.3} 0-${h*.5}t0-${h*.5}q26 ${h*.2} 10 ${h*.5}t6 ${h*.5}z" fill="${c}"/>`;
const roof=(x,s)=>`<path transform="translate(${x} 176) scale(${s})" d="M-70 40V0C-92-50-34-78 0-112 34-78 92-50 70 0v40z"/>`;
const DECO={
 qarmoq:`<path d="M0 120q150-50 320-14t360-16 300 22 220-10v108H0z" fill="#174a9d"/><path d="M0 168q200-34 420-10t400-8 380 2v58H0z" fill="#ffc53d"/>${weed(120,120,'#1f8a4c')}${weed(160,80,'#157a3b')}${weed(470,90,'#157a3b')}${weed(760,110,'#1f8a4c')}${weed(1050,130,'#1f8a4c')}${weed(1092,84,'#157a3b')}<g fill="#8fb4ff"><circle cx="560" cy="80" r="7"/><circle cx="580" cy="48" r="5"/><circle cx="690" cy="100" r="6"/></g><path d="M600 178q24-46 50 0z" fill="#ff8ba5"/><path d="M625 156v20M612 166l4 11M638 166l-4 11" stroke="#d5174b" stroke-width="3"/>`,
 seyf:`<path d="M0 150h1200v60H0z" fill="#a8610f"/><path d="M0 150h1200v16H0z" fill="#e8a13d"/>${['anor','olma','tarvuz','qovun','gilos','uzum','anor','qovun','olma','uzum'].map((k,i)=>`<svg x="${70+i*112}" y="66" width="92" height="92" viewBox="0 0 64 64">${F[k][1]}</svg>`).join('')}`,
 gildirak:`<circle cx="700" cy="52" r="34" fill="#ffe27a"/><circle cx="714" cy="44" r="30" fill="#4b1a78"/><g fill="#6a35a0">${roof(160,1)}${roof(480,.8)}${roof(900,1.05)}<path d="M320 210l8-150h24l8 150zM1060 210l8-160h24l8 160z"/></g><g fill="#341055">${roof(330,.62)}${roof(650,.95)}${roof(1120,.7)}<path d="M0 190h1200v20H0z"/></g><g fill="#ffc53d"><path d="M640 176h20v18h-20zM325 182h10v12h-10zM1114 180h12v14h-12z"/></g>`,darvoza:''};

/* ---------- bozor ---------- */
const RANK=[[0,'Yangi mehmon'],[1000,'Şogird'],[4000,'Usta'],[10000,'Bozor oqsoqoli']];
const num=n=>String(n).replace(/\B(?=(\d{3})+$)/g,' ');
function home(){
 const r=RANK.findLastIndex(x=>mem.coins>=x[0]);
 $('#coins').textContent=num(mem.coins)+' tanga';$('#rank').textContent=RANK[r][1];
 $('#stalls').innerHTML=GAMES.map(stall).join('');
 $('#ranks').innerHTML=RANK.map((x,i)=>`<li class="${i<=r?'on':''}"><b>${x[1]}</b>${i?num(x[0])+' tangadan':'boşlaniş'}</li>`).join('');
}

/* ---------- umumiy ---------- */
let run=0,G,score,lives,clean=null;
const loop=fn=>{const id=run;let last=performance.now();const f=t=>{if(id!==run)return;const dt=Math.min(.05,(t-last)/1000);last=t;if(!document.hidden&&fn(dt)===false)return;requestAnimationFrame(f)};requestAnimationFrame(f)};
const after=(ms,fn)=>{const id=run;setTimeout(()=>id===run&&fn(),ms)};
const add=n=>{score=Math.max(0,score+n);$('#score').textContent=num(score)};
const mid=t=>$('#mid').textContent=t;
const showLives=()=>$('#lives').innerHTML=[1,2,3].map(i=>`<svg class="${i>lives?'off':''}" viewBox="0 0 146 90" aria-hidden="true">${fishArt()}</svg>`).join('')+`<span class="sr">${lives} ta imkon</span>`;
const shake=el=>{el.classList.remove('shake');void el.offsetWidth;el.classList.add('shake')};
function start(g){
 run++;G=g;score=0;lives=3;clean?.();clean=null;
 $('#play').style.setProperty('--bg',g.bg);$('#title').textContent=g.name;mid('');add(0);$('#lives').innerHTML='';area.innerHTML='';
 $('#deco').innerHTML=DECO[g.id];$('#play').classList.toggle('pad',!!DECO[g.id]);
 PLAY[g.id]();
}
function finish(title,lesson,good=true,extra=''){
 run++;clean?.();clean=null;mem.coins+=score;const rec=score>(mem.best[G.id]||0);if(rec)mem.best[G.id]=score;save();
 good?win():no();
 const nx=GAMES[(GAMES.indexOf(G)+1)%4];mid('');
 area.innerHTML=`<section class="card end"><svg viewBox="-60 -74 120 120" aria-hidden="true">${cat(...G.fur,!good)}</svg><div><h3 tabindex="-1" id="fin">${title}</h3><p class="sum">+${num(score)} tanga${rec&&score?'. Yangi rekord!':`. Rekord: ${num(mem.best[G.id]||0)}`}</p><p>${lesson}</p>${extra}<div class="row"><button class="go" id="again">Yana öynaş</button><button class="go pale" id="next">${nx.name}</button></div></div></section>`;
 $('#again').onclick=()=>start(G);$('#next').onclick=()=>location.hash=nx.id;$('#fin').focus({preventScroll:true});scrollTo(0,0);
}

/* ---------- 1. qarmoq ---------- */
// p: xabar bölaklari, b: hiyla qaysi bölakda (-1: toza)
const MSG=[
 {f:'Lola Bank, SMS',p:['Kartangiz bloklandi.','Oçiş uçun','lolabank-tasdiq.xyz','saytiga kiring.'],b:2,w:'Bank sayti boşqa nomda va .xyz domenida. Kartani faqat rasmiy ilovadan yoki kartadagi raqamdan tekşir.'},
 {f:'Noma’lum raqam, Telegram',p:['Assalomu alaykum!','Töyimizga taklif qilamiz.','Taklifnoma: toy_taklifnomasi.apk','Kelişingizni kutamiz.'],b:2,w:'Taklifnoma rasm böladi. APK esa ilova: örnatsang, SMS kodlaring öğirlanadi.'},
 {f:'Lola Bank, SMS',p:['Tasdiqlaş kodi: 4471.','Kodni heç kimga aytmang,','hatto bank xodimiga ham.'],b:-1,w:'Oddiy tasdiqlaş xabari: havola yöq, hamma narsa kodni yaşirişga undaydi. Kodni özing söramagan bölsang, parolni almaştir.'},
 {f:'Dilnoza (sinfdoş)',p:['Salom, zör tanlov bor ekan.','Menga ovoz ber:','ovoz-ber.top/tg-kirish','Keyin Telegram kodini yoz.'],b:3,alt:[2],w:'Heç qanday tanlovga Telegram kodi kerak emas. Dostingning akkaunti öğirlangan bölişi mumkin, unga qönğiroq qil.'},
 {f:'Kutubxona',p:['Siz olgan kitob muddati','ertaga tugaydi.','Uni qabulxonaga qaytaring','yoki muddatni uzaytiring.'],b:-1,w:'Havola yöq, pul yoki maʼlumot söralmayapti, şoşirmayapti. Toza xabar.'},
 {f:'Tulpor poçta, SMS',p:['Posilkangiz yetib keldi.','Uni oliş uçun','karta raqami va CVV kodini','javob SMSda yuboring.'],b:2,w:'CVV kodini heç kim SMS orqali söramaydi. Bu kod bilan pulingni yeçib olişadi.'},
 {f:'Öyin dökoni, e-mail',p:['Hurmatli öyinçi!','Sizga 10 000 tanga sovğa.','Akkaunt parolingizni yozing,','tangani özimiz quyamiz.'],b:2,w:'Haqiqiy dökon parolni söramaydi. Parolni aytsang, akkauntdan ayrilasan.'},
 {f:'Oyim',p:['Uyga kelayotganda','non va sut ol.','Pul stol ustida edi,','oldingmi?'],b:-1,w:'Taniş raqam, oddiy gap. Hamma xabar ham hiyla emas.'},
 {f:'+998 00 000 00 00, SMS',p:['Oyi, bu men.','Telefonim buzildi,','şu kartaga 300 ming taşlang,','qönğiroq qilmang.'],b:3,alt:[2],w:'«Qönğiroq qilma» degan gap asosiy belgi: firibgar ovozini eşitişingni istamaydi. Albatta eski raqamga qönğiroq qil.'},
 {f:'Maktab, rasmiy kanal',p:['Ertaga 3-dars','örniga sport musobaqasi böladi.','Sport kiyimini oling.'],b:-1,w:'Rasmiy kanal, oddiy eʼlon, heç narsa bosiş yoki töldiriş kerak emas.'},
 {f:'Lola Bank, e-mail',p:['Yangi filialimiz oçildi.','Iş vaqti: 9:00 dan 18:00 gaça.','Batafsil: lolabank.uz'],b:-1,w:'Manzil bankning öz nomida, şoşiriş ham, maʼlumot söraş ham yöq. (Lola Bank bu yerda öylab topilgan.)'},
 {f:'Iş bor! Telegram',p:['Uyda ötirib kuniga 2 million.','Tajriba şart emas.','Avval 50 ming töla,','keyin iş beramiz.'],b:2,w:'Iş beruvçi pul tölaydi, söramaydi. Oldindan tölov sörasa, bu aldov.'},
 {f:'Texnik yordam, qönğiroq matni',p:['Kompyuteringizda virus topdik.','Hozir AnyDesk örnating,','ekraningizni oçib bering,','biz tuzatamiz.'],b:1,alt:[2],w:'Notanişga ekranni boşqariş huquqini berma: u bank ilovangni ham oça oladi.'},
 {f:'Sardor (dostim)',p:['Keça suratga tuşgan rasmlar','tayyor böldi.','Ertaga maktabda','fleşkada beraman.'],b:-1,w:'Havola ham, fayl ham yöq. Taniş odam, aniq gap.'}];
const PLAY={};
PLAY.qarmoq=()=>{
 const bad=mix(MSG.filter(m=>m.b>=0)).slice(0,5),ok=mix(MSG.filter(m=>m.b<0)).slice(0,3),set=mix([...bad,...ok]);
 let i=0,combo=0,right=0;showLives();
 const LIM=16;
 const next=()=>{
  if(lives<1)return finish('Baliqlar tugadi',`${set.length} xabardan ${right} tasini topding. Şoşirsa, kod yoki pul sörasa, töxta va tekşir.`,false);
  if(i>=set.length)return finish(right==set.length?'Bitta ham aldanmading!':'Kun yaxşi ötdi',`${set.length} xabardan ${right} tasini topding. Şoşirsa, kod yoki pul sörasa, töxta va tekşir.`);
  const m=set[i++];let t=0,over=false;mid(`${i} / ${set.length}`+(combo>1?`, ketma-ket ${combo}`:''));
  area.innerHTML=`<div class="sea" aria-hidden="true"><svg class="hook" viewBox="0 0 70 220"><path d="M44-300v432" stroke="#fffdf6" stroke-width="3"/><circle cx="44" cy="136" r="7" fill="none" stroke="#dfe7ee" stroke-width="5"/><path d="M44 143v36a17 17 0 0 1-34 0v-8l10 10" stroke="#dfe7ee" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 184q-6-18 8-20 14 4 8 20-8 8-16 0z" fill="#ff6b81"/></svg><svg class="fish" viewBox="-4 -6 150 100">${fishArt()}</svg></div>
  <section class="card" id="c"><div class="from">${m.f}</div><div class="msg">${m.p.map((x,k)=>`<span class="seg" role="button" tabindex="0" data-k="${k}">${x}</span>`).join(' ')}</div><div id="why" aria-live="polite"></div></section><div class="row" id="act"><button class="go calm" id="clean">Xabar toza</button><p class="ask">Hiyla bormi? Şubhali joyning özini bos.</p></div>`;
  const fish=area.querySelector('.fish'),sea=area.querySelector('.sea');
  const put=(k,flip)=>{const w=sea.clientWidth-sea.querySelector('.hook').getBoundingClientRect().width*.9-fish.clientWidth-Math.min(80,Math.max(20,sea.clientWidth*.09));fish.style.transform=`translate(${w*k}px,${Math.sin(t*5)*6}px)${flip?' scaleX(-1)':''}`};
  const end=(okay,k,late)=>{
   if(over)return;over=true;$('#c').classList.add('done');
   if(m.b>=0)area.querySelector(`[data-k="${m.b}"]`).classList.add('hit');
   let head;
   if(okay===2){combo++;right++;const pts=Math.round(100+(LIM-t)*6)+Math.min(5,combo-1)*20;add(pts);head=`Topding! +${pts}`;yes()}
   else if(okay===1){combo=0;right++;add(50);head='Hiylani sezding, lekin asosiy belgi boşqa joyda. +50';yes()}
   else{combo=0;lives--;showLives();head=late?'Baliq ilindi: vaqt tugadi.':m.b<0?'Bekorga qörqding, xabar toza edi.':'Baliq ilindi: hiyla bor edi.';no();shake($('#c'))}
   if(okay)fish.style.transition='transform .6s',put(-.4,true);else put(1);
   $('#why').innerHTML=`<div class="why ${okay?'':'no'}"><b>${head}</b><br>${m.w}</div>`;
   $('#act').innerHTML='<button class="go" id="nx">Keyingisi</button>';$('#nx').onclick=next;$('#nx').focus({preventScroll:true});$('#nx').scrollIntoView({block:'nearest'});
  };
  $('#clean').onclick=()=>end(m.b<0?2:0);
  area.querySelectorAll('.seg').forEach(s=>{const go=()=>{const k=+s.dataset.k;end(m.b<0?0:k===m.b||m.alt?.includes(k)?2:1,k)};s.onclick=go;s.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();go()}}});
  put(0);loop(dt=>{if(over)return false;t+=dt;put(t/LIM);if(t>=LIM)end(0,-1,true)});
 };
 next();
};

/* ---------- 2. meva qulfi ---------- */
PLAY.seyf=()=>{
 const K=Object.keys(F),d=new Date(),day=`${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`,daily=mem.day!==day,MAX=7;
 let code;
 if(daily){let s=[...day].reduce((a,c)=>(a*33+c.charCodeAt())>>>0,5381);const a=[...K];code=[...Array(4)].map(()=>{s=(s*1664525+1013904223)>>>0;return a.splice((s>>>8)%a.length,1)[0]})}
 else code=mix(K).slice(0,4);
 const rows=[];let cur=[];mid(daily?'Bugungi kod: hammaga bir xil':'Erkin öyin');
 const pins=(a,b)=>`<div class="pins">${'<i class="f"></i>'.repeat(a)}${'<i></i>'.repeat(b)}<br>${a||b?[a&&`${a} ta joyida`,b&&`${b} ta joyi boşqa`].filter(Boolean).join(', '):'bittasi ham yöq'}</div>`;
 const draw=()=>{
  area.innerHTML=`<p class="tip">Kod 4 xil mevadan iborat, takrorlanmaydi. ${MAX-rows.length} ta uriniş qoldi.</p><div class="safe">${rows.map(r=>`<div class="try">${r.g.map(k=>`<div class="slot">${fruit(k)}</div>`).join('')}${pins(r.a,r.b)}</div>`).join('')}<div class="try now">${[0,1,2,3].map(i=>`<div class="slot">${cur[i]?fruit(cur[i]):''}</div>`).join('')}<div class="pins">Sening koding</div></div></div>
  <div class="fruits">${K.map(k=>`<button data-k="${k}" aria-label="${F[k][0]}" ${cur.includes(k)||cur.length>3?'disabled':''}>${fruit(k)}</button>`).join('')}</div><div class="row"><button class="go gold" id="ok" ${cur.length<4?'disabled':''}>Qulfni bura</button><button class="go pale" id="del" ${cur.length?'':'disabled'}>Oxirgisini öçir</button></div>`;
  area.querySelectorAll('[data-k]').forEach(b=>b.onclick=()=>{cur.push(b.dataset.k);tick();draw()});
  $('#del').onclick=()=>{cur.pop();tick();draw()};
  $('#ok').onclick=()=>{
   const a=cur.filter((k,i)=>k===code[i]).length,b=cur.filter(k=>code.includes(k)).length-a;rows.push({g:cur,a,b});cur=[];
   const shown=`<div class="row code">${code.map(k=>`<span>${fruit(k)}</span>`).join('')}</div>`;
   if(a===4||rows.length>=MAX){if(daily)mem.day=day}
   if(a===4){add((MAX+1-rows.length)*100+(daily?200:0));return finish('Qulf oçildi!',`${rows.length} urinişda topding. Har bir javob variantlarni kamaytiradi, parolni buzuvçi dastur ham şunday işlaydi. Şuning uçun parol uzun bölsin.`,true,shown)}
   if(rows.length>=MAX)return finish('Qulf yopiq qoldi','Kod bunday edi. Maslahat: avval qaysi mevalar borligini top, joyini keyin.',false,shown);
   a+b?yes():no();draw();
  };
 };
 draw();
};

/* ---------- 3. sirli ğildirak ---------- */
const WORDS='PAROL KALIT BOZOR QOVUN MUSIQA MAKTAB DASTUR TARMOQ RAQAM KITOB OLMA TELEFON ROBOT VIRUS XABAR LIMON GILOS DENGIZ QALAM BALIQ SEYF DARVOZA EKRAN KAMERA'.split(' ');
PLAY.gildirak=()=>{
 let t=75,n=0,solved=0;const words=mix(WORDS);
 area.innerHTML='<div class="time"><i></i></div><div id="q"></div>';const bar=area.querySelector('.time i');
 const good=()=>{solved++;add(100+Math.min(100,solved*10));yes();after(350,next)};
 const over=()=>finish(solved>5?'Zör aylantirding!':'Vaqt tugadi',`${solved} ta sir oçildi. Bu Sezar şifri: harflar bir xil qadamga suriladi. Atigi 25 ta variant bor, şuning uçun hozir u sirni saqlay olmaydi.`,solved>2);
 const next=()=>{clean?.();clean=null;++n%3?wheel():lamps()};
 const wheel=()=>{
  const w=words[n%words.length],sh=3+(Math.random()*21|0),enc=[...w].map(c=>AZ[(AZ.indexOf(c)+sh)%26]).join('');let p=0,lock=false;mid('Ğildirakni aylantir');
  $('#q').innerHTML=`<div class="cip"><div class="big enc">${enc}</div><div class="big dec" id="dec" aria-live="polite"></div></div><svg class="wheel" viewBox="-180 -180 360 360" role="slider" tabindex="0" aria-label="Suriliş" aria-valuemin="0" aria-valuemax="25"><circle cy="7" r="170" fill="#2b0b4a"/><circle r="170" fill="#ffc53d"/>${ring(148,22,INK)}<circle r="124" fill="#d5174b"/><g id="in">${ring(103,20,'#fff')}<circle r="76" fill="#fffdf6"/><path d="M0-118l10 16h-20z" fill="#ffc53d"/></g><g transform="scale(1.05) translate(0 8)">${cat(...G.fur)}</g></svg><div class="row turn"><button class="go pale" id="l" aria-label="Çapga">−1</button><button class="go" id="ok">Söz tayyor</button><button class="go pale" id="r" aria-label="Öngga">+1</button></div>`;
  const wh=area.querySelector('.wheel'),inn=$('#in');
  const show=()=>{const k=((p%26)+26)%26;inn.style.transform=`rotate(${-p*360/26}deg)`;wh.setAttribute('aria-valuenow',k);$('#dec').textContent=[...enc].map(c=>AZ[(AZ.indexOf(c)-k+26)%26]).join('');return k};
  const turn=s=>{if(lock)return;p+=s;tick();show()};
  $('#l').onclick=()=>turn(-1);$('#r').onclick=()=>turn(1);
  wh.onkeydown=e=>{const s={ArrowRight:1,ArrowUp:1,ArrowLeft:-1,ArrowDown:-1}[e.key];if(s){e.preventDefault();turn(s)}};
  const ang=e=>{const b=wh.getBoundingClientRect();return Math.atan2(e.clientY-b.top-b.height/2,e.clientX-b.left-b.width/2)};
  let a0=null,acc=0;
  wh.onpointerdown=e=>{a0=ang(e);acc=0;wh.setPointerCapture(e.pointerId)};
  wh.onpointermove=e=>{if(a0===null)return;const a=ang(e);let d=a-a0;if(d>Math.PI)d-=2*Math.PI;if(d<-Math.PI)d+=2*Math.PI;a0=a;acc+=d;const st=2*Math.PI/26,k=Math.trunc(acc/st);if(k){acc-=k*st;turn(-k)}};
  wh.onpointerup=wh.onpointercancel=()=>a0=null;
  $('#ok').onclick=()=>{if(lock)return;if(show()===sh){lock=true;good()}else{t-=4;no();mid('Hali emas, −4 soniya');shake($('#dec'))}};
  show();
 };
 const lamps=()=>{
  const B=[16,8,4,2,1],need=3+(Math.random()*28|0);let on=B.map(()=>0),lock=false;mid('Çiroqlarni yoq');
  const draw=()=>{const sum=B.reduce((s,b,i)=>s+b*on[i],0);
   $('#q').innerHTML=`<div class="cip"><p class="rule">Yoniq çiroqlar yiğindisi şu songa teng bölsin. Kompyuter sonlarni şunday yozadi.</p><div class="big dec">${need}</div></div><div class="lamps">${B.map((b,i)=>`<button data-i="${i}" aria-pressed="${!!on[i]}" aria-label="${b}"><svg viewBox="0 0 80 110"><path d="M40 0v20" stroke="#fffdf6" stroke-width="4"/><path d="M28 18h24v12H28z" fill="#e88a1a"/><path d="M26 30h28q18 18 18 34a32 32 0 0 1-64 0q0-16 18-34z" fill="${on[i]?'#ffc53d':'#341055'}"/><path d="M24 42q-8 12-6 26" stroke="${on[i]?'#fffdf6':'#6a2a9c'}" stroke-width="6" fill="none" stroke-linecap="round"/></svg>${b}</button>`).join('')}</div><div class="cip"><div class="big sum2">${on.join('')} = ${sum}</div></div>`;
   area.querySelectorAll('[data-i]').forEach(b=>b.onclick=()=>{if(lock)return;const i=+b.dataset.i;on[i]^=1;tick();draw();area.querySelector(`[data-i="${i}"]`).focus({preventScroll:true})});
   if(sum===need&&!lock){lock=true;good()}};
  draw();
 };
 next();loop(dt=>{t-=dt;bar.style.transform=`scaleX(${Math.max(0,t/75)})`;if(t<=0){over();return false}});
};

/* ---------- 4. darvoza ---------- */
const OK='kuz_rasmi.jpg dars_jadvali.pdf qoshiq.mp3 insho.docx baholar.xlsx tugilgan_kun.mp4 retsept.txt xarita.png kitob.epub ovoz.ogg slayd.pptx mushuk.gif'.split(' ');
const BAD={'kuz_rasmi.jpg.exe':'Oxiri .exe: bu rasm emas, dastur','Premium_tekin.apk':'Notaniş joydan kelgan ilova','toy_taklifnomasi.apk':'Taklifnoma ilova bölmaydi','chek.pdf.scr':'.scr ham dastur, .pdf faqat niqob','yangilash.bat':'.bat buyruqlarni işga tuşiradi','oyin_hack.exe':'Hack degan dasturda köpinça virus böladi','hujjat.pdf.js':'.js skript, hujjat emas','kamera.mp4.apk':'Video emas, ilova','hisobot.docm':'.docm içida makros böladi','sovga.zip.exe':'Arxiv emas, dastur','maosh.xlsx.vbs':'.vbs skript, jadval emas'};
PLAY.darvoza=()=>{
 showLives();mid('Xavflisini bos');
 area.innerHTML=`<div class="yard" id="y"><svg viewBox="0 0 300 300" preserveAspectRatio="none" aria-hidden="true"><path d="M100 0v300M200 0v300" stroke="#ffc53d" stroke-width="3" stroke-dasharray="14 12"/></svg></div><div class="gate">Darvoza: bu yerga faqat toza fayl kirsin</div>`;
 const y=$('#y'),carts=[],wrong=new Map();let wait=.3,time=0,caught=0,lane=-1,prev='';
 const furs=GAMES.map(g=>g.fur);
 const lose=(name,why)=>{lives--;showLives();no();shake(area);wrong.set(name,why);if(lives<1)after(500,()=>finish(caught>14?'Zör qöriqçi!':'Darvoza yopildi',`${caught} ta xavfli fayl töxtatildi. Faylning oxirgi qismiga qara: asl turini öşa aytadi.`,caught>6,`<ul>${[...wrong].map(([n,w])=>`<li><b>${n}</b>: ${w}</li>`).join('')}</ul>`))};
 const spawn=()=>{
  const evil=Math.random()<.48;let name;do name=pick(evil?Object.keys(BAD):OK);while(name===prev);prev=name;
  let l;do l=Math.random()*3|0;while(l===lane);lane=l;
  const el=document.createElement('button');el.className='cart';el.innerHTML=`<svg viewBox="-60 -74 120 120" aria-hidden="true">${cat(...pick(furs))}</svg><span>${name.replace(/([._])/g,'$1<wbr>')}</span>`;y.append(el);
  const c={el,name,evil,l,y:-130,dead:false};carts.push(c);
  const hit=()=>{if(c.dead||lives<1)return;c.dead=true;el.classList.add(evil?'ok':'bad');after(260,()=>el.remove());
   if(evil){caught++;add(30+Math.min(40,caught));yes()}else lose(name,'Bu toza fayl edi, uni ötkaziş kerak edi')};
  el.onpointerdown=e=>{e.preventDefault();hit()};el.onclick=hit;
 };
 loop(dt=>{
  if(lives<1)return false;time+=dt;wait-=dt;const h=y.clientHeight,w=y.clientWidth,v=h/Math.max(2.4,6.2-time*.045);
  if(wait<=0){spawn();wait=Math.max(.75,1.9-time*.016)}
  for(const c of carts){if(c.dead)continue;c.y+=v*dt;const cw=c.el.offsetWidth;c.el.style.transform=`translate(${w*(c.l+.5)/3-cw/2}px,${c.y}px) rotate(${Math.sin(c.y/16)*3}deg)`;
   if(c.y>h-40){c.dead=true;c.el.remove();if(c.evil)lose(c.name,BAD[c.name]);else add(10)}}
  for(let i=carts.length;i--;)if(carts[i].dead)carts.splice(i,1);
 });
};

/* ---------- yöl ---------- */
function route(){
 const g=GAMES.find(x=>x.id===location.hash.slice(1));$('#home').hidden=!!g;$('#play').hidden=!g;scrollTo(0,0);
 if(g)start(g);else{run++;clean?.();clean=null;home()}
}
$('#back').onclick=()=>location.hash='bozor';
$('#mute').onclick=e=>{loud=!loud;e.target.textContent=loud?'Ovoz bor':'Ovoz yöq';e.target.setAttribute('aria-pressed',loud)};
addEventListener('hashchange',route);route();
}
