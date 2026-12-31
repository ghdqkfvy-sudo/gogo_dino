/* =========================================================================
   고고 컬러링 스튜디오
   스크립트는 화면별로 나뉘어 있고 index.html에서 아래 순서대로 불러옵니다
   (모두 일반 스크립트라 전역 함수/변수를 서로 공유합니다):
     common.js   - 토스트·확인창·축하 연출, 캐릭터/프랜차이즈 목록, 배경음악, 팔레트·문양
     coloring.js - 도안 분석(영역 자동 분리), 색칠 엔진, 화면 이동/뒤로가기, 저장·내보내기
     field.js    - 필드(숲/바다/사막) 장면과 갤러리, 저장소(IndexedDB)
     track.js    - 트랙 모드(Matter.js 물리 레이싱)
     study.js    - 공부모드(숫자/한글/영어), 음성 안내, 보상 영상, 보호자 안내
     main.js     - 앱 시작
   ========================================================================= */

// 전체화면(보상 영상) 중에는 전체화면이 된 요소 "안"에 있는 것만 보입니다. 확인창/토스트를
// 본문(body)에만 붙이면 영상에 가려 보이지 않으므로, 전체화면 요소가 있으면 그 안으로 옮깁니다.
function overlayParent(el){
  const parent = document.fullscreenElement || document.body;
  if(el.parentNode !== parent) parent.appendChild(el);
}
document.addEventListener('fullscreenchange', ()=>{
  ['confirmOverlayEl','toastHost'].forEach(id=>{ const el = document.getElementById(id); if(el) overlayParent(el); });
});

// 필드(장소) 목록 — 새 필드를 만들 때는 여기와 FIELD_TITLES/FIELD_DECOR(field.js, fields_extra.js)에 추가하면 됩니다.
const FIELD_IDS = ['forest', 'ocean', 'desert', 'space', 'snow', 'island'];
const newFieldMap = (make)=> FIELD_IDS.reduce((o, id)=>{ o[id] = make(); return o; }, {});

// ---------------------------------------------------------------- 토스트 알림
function toast(msg){
  let host = document.getElementById('toastHost');
  if(!host){
    host = document.createElement('div');
    host.id = 'toastHost';
    document.body.appendChild(host);
  }
  overlayParent(host);
  const bubble = document.createElement('div');
  bubble.className = 'toast-bubble';
  bubble.textContent = msg;
  host.appendChild(bubble);
  requestAnimationFrame(()=>{ bubble.style.opacity = '1'; bubble.style.transform = 'translateY(0)'; });
  setTimeout(()=>{
    bubble.style.opacity = '0'; bubble.style.transform = 'translateY(8px)';
    setTimeout(()=> bubble.remove(), 320);
  }, 1700);
}

// 저장 버튼을 눌렀을 때는 화면 아래 작은 토스트보다 눈에 잘 띄도록, 화면 가운데에 크게
// "저장 완료!" 팝업을 잠깐 띄웁니다.
function showSaveConfirm(name, isUpdate){
  let el = document.getElementById('saveConfirmEl');
  if(!el){
    el = document.createElement('div');
    el.id = 'saveConfirmEl';
    el.className = 'save-confirm';
    document.body.appendChild(el);
  }
  el.innerHTML = `<div class="icon">✅</div><b>${escapeHtml(name)} ${isUpdate ? '수정 완료!' : '저장 완료!'}</b>`;
  el.classList.remove('show');
  void el.offsetWidth; // 재생 위해 강제 리플로우
  el.classList.add('show');
  clearTimeout(el._hideT);
  el._hideT = setTimeout(()=> el.classList.remove('show'), 1450);
}

// 공용 선택창: buttons = [{label, cls, value}] - 누른 버튼의 value로 onPick(value) 호출.
// 바깥(어두운 배경)을 누르면 닫히고 onPick(null)이 호출됩니다. message는 HTML로 그대로 들어가므로
// 직접 만든 문구만 넘깁니다(저장된 이름 등은 escapeHtml을 거친 값만).
function showChoiceDialog(message, buttons, onPick, opts){
  opts = opts || {};
  let el = document.getElementById('confirmOverlayEl');
  if(!el){
    el = document.createElement('div');
    el.id = 'confirmOverlayEl';
    document.body.appendChild(el);
  }
  el.className = 'confirm-overlay';
  overlayParent(el);
  if(el._handler){ el.removeEventListener('click', el._handler); el._handler = null; }
  const vertical = opts.vertical || buttons.length > 2;
  el.innerHTML = `
    <div class="confirm-card${opts.wide?' wide':''}" role="dialog" aria-modal="true">
      <div class="msg">${message}</div>
      <div class="${vertical?'sheet-actions':'confirm-btn-row'}">
        ${buttons.map((b,i)=>`<button class="pill ${b.cls||'ghost'}" style="flex:1" data-idx="${i}">${b.label}</button>`).join('')}
      </div>
    </div>`;
  // 창을 띄우자마자 닫는 경우(rAF 전에 닫힘) 나중에 다시 나타나 화면을 가로막지 않도록 열림 번호를 확인합니다.
  const openId = el._openId = (el._openId || 0) + 1;
  el._open = true;
  requestAnimationFrame(()=>{ if(el._open && el._openId === openId) el.classList.add('show'); });
  const close = (val)=>{
    el._open = false;
    el.classList.remove('show');
    el.removeEventListener('click', handler);
    el._handler = null;
    if(onPick) onPick(val);
  };
  const handler = (e)=>{
    const btn = e.target.closest('button[data-idx]');
    if(btn){ close(buttons[+btn.dataset.idx].value); return; }
    if(e.target === el && !opts.modal) close(null);
  };
  el._handler = handler;
  el.addEventListener('click', handler);
  const first = el.querySelector('button[data-idx]');
  if(first) setTimeout(()=>{ try{ first.focus({preventScroll:true}); }catch(e){} }, 50);
  return el;
}
function isDialogOpen(){
  const el = document.getElementById('confirmOverlayEl');
  return !!(el && el._open);
}
function closeDialog(){
  const el = document.getElementById('confirmOverlayEl');
  if(!el || !el._open) return;
  el._open = false;
  if(el._handler){ el.removeEventListener('click', el._handler); el._handler = null; }
  el.classList.remove('show');
}

// 삭제처럼 되돌릴 수 없는 동작 전에 "정말 할까요?" 한 번 더 물어보는 공용 확인창.
function showConfirmDialog(message, onYes, yesLabel){
  showChoiceDialog(message, [
    { label:'아니요', cls:'ghost', value:false },
    { label: yesLabel || '네, 삭제', cls:'danger', value:true },
  ], (v)=>{ if(v) onYes(); }, { vertical:false });
}

function escapeHtml(str){
  return String(str == null ? '' : str).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

// ---------------------------------------------------------------- 축하 연출(색종이 + 효과음)
// 효과음은 파일 없이 Web Audio로 짧게 합성합니다(저작권 걱정 없음, 오프라인에서도 동작).
let sfxCtx = null;
function sfxAudioCtx(){
  if(sfxCtx) return sfxCtx;
  try{ sfxCtx = new (window.AudioContext||window.webkitAudioContext)(); }catch(e){ sfxCtx = null; }
  return sfxCtx;
}
function playChime(kind){
  if(bgmMuted) return;
  const ctx = sfxAudioCtx();
  if(!ctx) return;
  try{
    if(ctx.state === 'suspended') ctx.resume();
    const notes = kind === 'coin' ? [988, 1319] : kind === 'pop' ? [660] : [523, 659, 784, 1047];
    const gap = kind === 'coin' ? 0.07 : 0.11;
    notes.forEach((freq, i)=>{
      const t = ctx.currentTime + i*gap;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = kind === 'coin' ? 'square' : 'triangle';
      osc.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(kind === 'coin' ? 0.08 : 0.22, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (kind === 'coin' ? 0.16 : 0.42));
      osc.connect(g).connect(ctx.destination);
      osc.start(t); osc.stop(t + 0.5);
    });
  }catch(e){}
}
function celebrate(opts){
  opts = opts || {};
  playChime('fanfare');
  if(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const layer = document.createElement('div');
  layer.className = 'confetti-layer';
  const colors = ['#ff5c7a','#ffd54f','#8be24a','#4a7bf7','#a855f7','#2fb8cf','#f0a53d'];
  const n = opts.count || 46;
  for(let i=0;i<n;i++){
    const b = document.createElement('i');
    b.className = 'confetti-bit';
    b.style.left = (Math.random()*100) + 'vw';
    b.style.background = colors[i % colors.length];
    b.style.setProperty('--dx', ((Math.random()-0.5)*160) + 'px');
    b.style.setProperty('--rot', (Math.random()*720-360) + 'deg');
    b.style.animationDelay = (Math.random()*0.35) + 's';
    b.style.animationDuration = (1.2 + Math.random()*0.9) + 's';
    layer.appendChild(b);
  }
  document.body.appendChild(layer);
  setTimeout(()=> layer.remove(), 2600);
}


// ---------------------------------------------------------------- 공룡알 지갑 / 알 가게
// 트랙에서 모은 알, 공부모드에서 글자를 끝낼 때 받는 알이 한 지갑에 쌓이고, 그 알로 특별한 붓과
// 필드 꾸미기 소품을 엽니다(세 모드를 하나로 잇는 수집 요소). 이 기기에만 저장됩니다.
const WALLET_KEY = 'gogodino_wallet_v1';
let wallet = { eggs:0, unlocked:{} };
try{
  const w = JSON.parse(localStorage.getItem(WALLET_KEY) || 'null');
  if(w){ wallet.eggs = Math.max(0, parseInt(w.eggs,10) || 0); wallet.unlocked = w.unlocked || {}; }
}catch(e){}
function saveWallet(){ try{ localStorage.setItem(WALLET_KEY, JSON.stringify(wallet)); }catch(e){} }
function updateEggBadges(){
  document.querySelectorAll('.egg-count').forEach(el=>{ el.textContent = wallet.eggs; });
}
function addEggs(n){
  if(!n) return;
  wallet.eggs = Math.max(0, wallet.eggs + n);
  saveWallet();
  updateEggBadges();
}
// cost가 0이면 처음부터 열려 있는 기본 아이템입니다.
const SHOP_ITEMS = [
  { id:'brush-glitter', kind:'brush', emoji:'✨', label:'반짝이 붓', cost:5 },
  { id:'brush-spray',   kind:'brush', emoji:'💨', label:'스프레이', cost:5 },
  { id:'brush-stamp',   kind:'brush', emoji:'⭐', label:'별 도장', cost:5 },
  { id:'prop-flower',   kind:'prop', emoji:'🌸', label:'꽃', cost:0 },
  { id:'prop-ball',     kind:'prop', emoji:'⚽', label:'공', cost:0 },
  { id:'prop-mushroom', kind:'prop', emoji:'🍄', label:'버섯', cost:3 },
  { id:'prop-house',    kind:'prop', emoji:'🏠', label:'집', cost:8 },
  { id:'prop-balloon',  kind:'prop', emoji:'🎈', label:'풍선', cost:3 },
  { id:'prop-rainbow',  kind:'prop', emoji:'🌈', label:'무지개', cost:8 },
  { id:'prop-shell',    kind:'prop', emoji:'🐚', label:'소라', cost:3 },
  { id:'prop-palm',     kind:'prop', emoji:'🌴', label:'야자수', cost:5 },
  { id:'prop-star',     kind:'prop', emoji:'🌟', label:'별', cost:3 },
  { id:'prop-rocket',   kind:'prop', emoji:'🚀', label:'로켓', cost:8 },
  { id:'prop-ufo',      kind:'prop', emoji:'🛸', label:'우주선', cost:8 },
  { id:'prop-snowman',  kind:'prop', emoji:'⛄', label:'눈사람', cost:3 },
  { id:'prop-xtree',    kind:'prop', emoji:'🎄', label:'트리', cost:5 },
  { id:'prop-egg',      kind:'prop', emoji:'🥚', label:'공룡알', cost:3 },
  { id:'prop-bone',     kind:'prop', emoji:'🦴', label:'뼈다귀', cost:3 },
  { id:'prop-tent',     kind:'prop', emoji:'⛺', label:'텐트', cost:8 },
];
function shopItem(id){ return SHOP_ITEMS.find(i=>i.id===id); }
function isUnlocked(id){
  const it = shopItem(id);
  return !it || it.cost === 0 || !!wallet.unlocked[id];
}
// 잠긴 아이템을 누르면: 알이 충분하면 "열까요?" 물어보고, 모자라면 얼마나 더 필요한지 알려줍니다.
function tryUnlock(id, onDone){
  const it = shopItem(id);
  if(!it || isUnlocked(id)){ if(onDone) onDone(); return; }
  if(wallet.eggs < it.cost){
    toast(`🥚 알이 ${it.cost - wallet.eggs}개 더 필요해요! 트랙이나 공부에서 모아봐요.`);
    speak('알이 더 필요해요');
    return;
  }
  showChoiceDialog(`<div style="font-size:44px;line-height:1.2;">${it.emoji}</div><div>${it.label}</div><small>🥚 ${it.cost}개로 열까요? (지금 ${wallet.eggs}개)</small>`, [
    { label:'아니요', cls:'ghost', value:false },
    { label:`🥚 ${it.cost}개로 열기`, cls:'alt', value:true },
  ], (v)=>{
    if(!v) return;
    wallet.unlocked[id] = 1;
    addEggs(-it.cost);
    celebrate({count:24});
    speak(it.label + ' 열었어요!');
    if(onDone) onDone();
  }, { vertical:false });
}
function openEggShop(){
  const cell = (it)=>{
    const open = isUnlocked(it.id);
    return `<button class="shop-cell${open?' open':''}" data-shop="${it.id}" aria-label="${it.label}${open?' (열림)':` 알 ${it.cost}개`}">
      <span class="em">${it.emoji}</span><span class="nm">${it.label}</span>
      <span class="ct">${open ? '✔ 열림' : '🥚 ' + it.cost}</span></button>`;
  };
  const el = showChoiceDialog(`
    <div>🥚 알 가게 <span class="egg-pill">🥚 <b class="egg-count">${wallet.eggs}</b></span></div>
    <small>트랙에서 알을 모으거나 공부를 하면 알이 생겨요.</small>
    <div class="shop-head">🖍️ 특별한 붓</div>
    <div class="shop-grid">${SHOP_ITEMS.filter(i=>i.kind==='brush').map(cell).join('')}</div>
    <div class="shop-head">🎀 필드 꾸미기</div>
    <div class="shop-grid">${SHOP_ITEMS.filter(i=>i.kind==='prop').map(cell).join('')}</div>`,
    [{ label:'닫기', cls:'alt', value:true }], null, { wide:true });
  el.querySelectorAll('[data-shop]').forEach(b=> b.addEventListener('click', ()=>{
    if(isUnlocked(b.dataset.shop)){ speak(shopItem(b.dataset.shop).label); return; }
    tryUnlock(b.dataset.shop, ()=> setTimeout(openEggShop, 250));
  }));
}

// ---------------------------------------------------------------- 캐릭터 카탈로그
// prunnnn.com / saegchil.co.kr 에서 받은 실제 고고다이노 도안(로봇 모드).
// 변신(차량) 모드 도안이 확보되면 vehicleSrc를 추가하면 자동으로 변신 버튼이 켜집니다.
const CHARACTERS = [
  {id:'rex',   name:'렉스',  src:'characters/rex.jpg',   vehicleSrc:'characters/rex_v.jpg',  franchise:'gogodino'},
  {id:'tomo',  name:'토모',  src:'characters/tomo.jpg',  vehicleSrc:'characters/tomo_v.jpg', franchise:'gogodino'},
  {id:'vicky', name:'비키',  src:'characters/vicky.jpg', vehicleSrc:'characters/vicky_v.jpg', franchise:'gogodino'},
  {id:'ping',  name:'핑',    src:'characters/ping.jpg',  vehicleSrc:'characters/ping_v.jpg', franchise:'gogodino'},
  {id:'loki',  name:'로키',  src:'characters/loki.jpg',  vehicleSrc:'characters/loki_v.jpg', franchise:'gogodino'},
  {id:'poki',  name:'포키',  src:'characters/poki.jpg',  vehicleSrc:'characters/poki_v.jpg', franchise:'gogodino'},
  {id:'anki',  name:'안키',  src:'characters/anki.jpg',  vehicleSrc:'characters/anki_v.jpg', franchise:'gogodino'},
  {id:'storm', name:'스톰',  src:'characters/storm.jpg', vehicleSrc:'characters/storm_v.jpg', franchise:'gogodino'},
  {id:'peri',  name:'페리',  src:'characters/peri.jpg',  vehicleSrc:'characters/peri_v.jpg',  franchise:'gogodino'},
  // 고고다이노 중장비팀(2026-12-12 보호자가 준 도안, 회색 배경은 tools/clean_bg.py로 흰색 처리)
  {id:'lucky',   name:'럭키',   src:'characters/lucky.jpg',   vehicleSrc:'characters/lucky_v.jpg',   franchise:'gogodino', team:'heavy'},
  {id:'dorothy', name:'도로시', src:'characters/dorothy.jpg', vehicleSrc:'characters/dorothy_v.jpg', franchise:'gogodino', team:'heavy'},
  {id:'connie',  name:'코니',   src:'characters/connie.jpg',  vehicleSrc:'characters/connie_v.jpg',  franchise:'gogodino', team:'heavy'},  // 믹서트럭
  {id:'trixie',  name:'트릭시', src:'characters/trixie.jpg',  vehicleSrc:'characters/trixie_v.jpg',  franchise:'gogodino', team:'heavy'},  // 덤프트럭
  {id:'punch',   name:'펀치',   src:'characters/punch.jpg',   vehicleSrc:'characters/punch_v.jpg',   franchise:'gogodino', team:'heavy'},  // 롤러
  // 경찰팀 헬리(헬리콥터). 로보카폴리의 헬리(id:'helly')와는 다른 캐릭터라 id를 따로 씁니다.
  {id:'police_helly', name:'헬리', src:'characters/police_helly.jpg', vehicleSrc:'characters/police_helly_v.jpg', franchise:'gogodino', team:'police'},
  {id:'velly',   name:'벨리',   src:'characters/velly.jpg',   vehicleSrc:'characters/velly_v.jpg',   franchise:'gogodino', team:'police'},  // 경찰 오토바이
  {id:'dani',    name:'다니',   src:'characters/dani.jpg',    vehicleSrc:'characters/dani_v.jpg',    franchise:'gogodino', team:'police'},  // 경찰차
  {id:'juni',    name:'주니',   src:'characters/juni.jpg',    vehicleSrc:'characters/juni_v.jpg',    franchise:'gogodino', team:'police'},  // 경찰 트럭
  // 로보카폴리 4종 - 2026-11-16 보호자가 준 새 기본 모습 도안으로 교체(ver:2), 헬리 변신 도안 추가.
  // ver: 기본 모습 도안을 바꾸면 숫자를 올립니다. 예전 도안으로 칠하던 그림은 선이 어긋나므로 "이어서 칠하기" 대신 새로 칠합니다.
  // src 뒤의 ?v= 는 기기/브라우저에 남은 예전 그림 파일 대신 새 파일을 받게 하려는 표시입니다.
  {id:'poli',  name:'폴리',  src:'characters/poli.jpg?v=2',  vehicleSrc:'characters/poli_v.jpg',  franchise:'robocarpoli', ver:2},
  {id:'roy',   name:'로이',  src:'characters/roy.jpg?v=2',   vehicleSrc:'characters/roy_v.jpg',   franchise:'robocarpoli', ver:2},
  {id:'amber', name:'엠버',  src:'characters/amber.jpg?v=2', vehicleSrc:'characters/amber_v.jpg', franchise:'robocarpoli', ver:2},
  {id:'helly', name:'헬리',  src:'characters/helly.jpg?v=2', vehicleSrc:'characters/helly_v.jpg', franchise:'robocarpoli', ver:2},
  // 새 친구들 - 이 앱을 위해 직접 그린 오리지널 도안(공룡·탈것·동물). 변신 도안은 없습니다.
  {id:'titi',      name:'티티',    src:'characters/friend_titi.png',      franchise:'friends'},
  {id:'ppul',      name:'뿔뿔이',  src:'characters/friend_ppul.png',      franchise:'friends'},
  {id:'deung',     name:'등등이',  src:'characters/friend_deung.png',     franchise:'friends'},
  {id:'fire',      name:'부릉이',  src:'characters/friend_fire.png',      franchise:'friends'},
  {id:'police',    name:'삐뽀',    src:'characters/friend_police.png',    franchise:'friends'},
  {id:'plane',     name:'슝슝이',  src:'characters/friend_plane.png',     franchise:'friends'},
  {id:'rocket',    name:'로케',    src:'characters/friend_rocket.png',    franchise:'friends'},
  {id:'butterfly', name:'나풀이',  src:'characters/friend_butterfly.png', franchise:'friends'},
  {id:'fish',      name:'퐁퐁이',  src:'characters/friend_fish.png',      franchise:'friends'},
  {id:'bear',      name:'곰곰이',  src:'characters/friend_bear.png',      franchise:'friends'},
];

// 2026-09-12: 사용자가 직접 준 사진 두 장을 "항상 모든 필드(숲/바다/사막)에 기본으로 있는
// 친구"로 넣습니다. savedCharacters/fieldFriends(사용자가 색칠해서 저장한 캐릭터 목록)에는
// 안 들어가고 renderScene에서 매번 따로 더해서 보여주기만 하므로, 갤러리에 나타나지도
// 않고 "빼기/삭제" 버튼으로 지워지지도 않습니다(요청하신 대로 항상 고정 배치).
// aspectRatio(=가로/세로)를 넣어두면, 저장된 캐릭터들처럼 정사각형 틀에 억지로 끼워
// 넣지 않고 원본 사진 비율 그대로(옆으로 눌리지 않게) 자리 배치됩니다.
const DEFAULT_FIELD_FRIENDS = [
  { uid: 'default-kid-1', name: '율', image: 'characters/default_kid1.webp', aspectRatio: 229/495 },
  { uid: 'default-kid-2', name: '온', image: 'characters/default_kid2.webp', aspectRatio: 558/900 },
];
// 내 그림 도안: 보호자가 사진/그림 파일을 불러와 등록한 색칠 도안 (기기 안에만 저장, field.js의 저장소 참고)
let customTemplates = [];   // {id, name, src(dataURL)}
// 한 만화 안의 팀(섹션 안 소제목). 캐릭터에 team이 있으면 그 팀 줄에 따로 모아 보여줍니다.
const TEAMS = {
  heavy: { label:'중장비팀', emoji:'🚧' },
  police: { label:'경찰팀', emoji:'🚓' },
};
function getDef(id){
  const c = CHARACTERS.find(c=>c.id===id);
  if(c) return c;
  const t = customTemplates.find(t=>t.id===id);
  return t ? { id:t.id, name:t.name, src:t.src, franchise:'custom', custom:true } : undefined;
}

// 캐릭터별 목소리: 같은 기기 음성이라도 높낮이(pitch)와 빠르기(rate)를 다르게 줘서 친구마다
// 다른 목소리처럼 들리게 합니다(덩치 큰 친구는 낮고 느리게, 작은 친구는 높고 빠르게).
// gender:'female'인 친구(비키, 엠버)는 기기에 여성 음성이 따로 있으면 그 음성을 고릅니다.
// pitch/rate 기준값은 1.0(보통 목소리)입니다.
// variant: 기기에 한국어 음성이 여러 개 설치돼 있으면 친구마다 "몇 번째 음성"을 쓸지 정합니다.
// 옆에 나란히 서는 친구끼리 겹치지 않게 0~3을 섞어 두었습니다(음성이 2개뿐이면 0/2, 1/3이 같은 음성).
// gender:'female' 친구는 여성 음성들 중에서 variant 번째를 고릅니다. pitch/rate 기준은 1.0입니다.
const CHARACTER_VOICES = {
  rex:   { pitch:0.8,  rate:0.9,  variant:2 },                   // 렉스 - 듬직한 대장
  tomo:  { pitch:1.1,  rate:1.05, variant:3 },                   // 토모 - 씩씩하고 빠르게
  vicky: { pitch:1.35, rate:0.95, variant:0, gender:'female' },  // 비키 - 여성 캐릭터
  ping:  { pitch:1.35, rate:1.1,  variant:1 },                   // 핑 - 작고 귀엽게
  loki:  { pitch:0.95, rate:0.95, variant:0 },
  poki:  { pitch:1.2,  rate:1.0,  variant:1 },
  anki:  { pitch:0.7,  rate:0.8,  variant:3 },                   // 안키 - 덩치 큰 안킬로사우루스
  storm: { pitch:0.85, rate:1.1,  variant:2 },
  peri:  { pitch:1.45, rate:0.95, variant:2, gender:'female' },  // 페리 - 여성 캐릭터
  lucky: { pitch:0.85, rate:0.95, variant:1 },                   // 럭키 - 중장비팀(크레인)
  dorothy:{ pitch:1.4, rate:1.0,  variant:3, gender:'female' },  // 도로시 - 중장비팀(불도저), 여성 캐릭터
  connie:{ pitch:0.95, rate:1.05, variant:2 },                   // 코니 - 중장비팀(믹서트럭)
  trixie:{ pitch:1.5,  rate:1.05, variant:0, gender:'female' },  // 트릭시 - 중장비팀(덤프트럭), 여성 캐릭터
  punch: { pitch:0.75, rate:0.9,  variant:3 },                   // 펀치 - 중장비팀(롤러), 듬직하게
  police_helly:{ pitch:1.1, rate:1.05, variant:0 },              // 헬리 - 경찰팀(헬리콥터)
  velly: { pitch:1.35, rate:1.1,  variant:1, gender:'female' },  // 벨리 - 경찰팀(오토바이), 여성 캐릭터
  dani:  { pitch:1.5,  rate:1.0,  variant:2, gender:'female' },  // 다니 - 경찰팀(경찰차), 여성 캐릭터
  juni:  { pitch:0.85, rate:0.95, variant:3 },                   // 주니 - 경찰팀(트럭), 듬직하게
  poli:  { pitch:1.0,  rate:0.95, variant:0 },
  roy:   { pitch:0.7,  rate:0.85, variant:3 },                   // 로이 - 큰 소방차
  amber: { pitch:1.5,  rate:0.9,  variant:1, gender:'female' },  // 엠버 - 여성 캐릭터
  helly: { pitch:1.3,  rate:1.1,  variant:1 },
  titi:  { pitch:1.2,  rate:1.05, variant:1 }, ppul:  { pitch:0.9,  rate:0.9,  variant:2 }, deung: { pitch:0.8,  rate:0.85, variant:3 },
  fire:  { pitch:0.85, rate:0.95, variant:2 }, police:{ pitch:1.0,  rate:1.1,  variant:0 }, plane: { pitch:1.15, rate:1.1,  variant:1 },
  rocket:{ pitch:1.25, rate:1.15, variant:3 }, butterfly:{ pitch:1.5, rate:1.0, variant:0, gender:'female' },
  fish:  { pitch:1.4,  rate:1.05, variant:0 }, bear:  { pitch:0.75, rate:0.85, variant:2 },
  // 율과 온: 서로 다른 음성 + 또렷한 빠르기 차이
  'default-kid-1': { pitch:1.5,  rate:1.15, variant:0 },  // 율 - 또랑또랑하고 조금 빠르게
  'default-kid-2': { pitch:1.0,  rate:0.9,  variant:1 },  // 온 - 차분하고 조금 천천히(다른 음성)
};
function voiceFor(id){ return CHARACTER_VOICES[id] || null; }

// 캐릭터별 대사: 필드에서 친구를 톡 누를 때마다 돌아가며 말합니다. 첫 번째 줄은 항상 자기소개입니다.
// (koYa: 필드 스크립트의 받침에 따라 "야/이야"를 고르는 함수 — 실제로 말할 때 불러서 씁니다)
const CHARACTER_LINES = {
  'default-kid-1': ['안녕! 나는 율이야', '같이 놀자!', '나 달리기 엄청 빨라!', '우와, 신난다!', '친구야, 나 좀 봐! 폴짝!', '오늘은 뭐 하고 놀까?'],
  'default-kid-2': ['안녕, 나는 온이야', '나랑 같이 구경할래?', '천천히 같이 걸어가자', '오늘은 기분이 아주 좋아', '여기 꽃이 정말 예쁘다', '같이 놀면 더 재미있어'],
  poli:  ['안녕! 나는 폴리야', '출동! 안전이 제일 중요해', '도움이 필요하면 불러줘', '우리 모두 안전하게 놀자', '순찰 중이야, 이상 없음!'],
  roy:   ['안녕! 나는 로이야', '불이 나면 내가 출동할게', '삐뽀삐뽀! 소방차 출동!', '걱정 마, 내가 있잖아', '불조심, 꼭 해야 해!'],
  amber: ['안녕! 나는 엠버야', '다친 친구는 없니?', '구급차가 달려갑니다', '모두 건강하게 지내자', '아프면 꼭 말해줘'],
  lucky:   ['안녕! 나는 럭키야', '중장비팀 출동!', '크레인으로 번쩍 들어 올려 줄게!', '무거운 것도 문제없어!', '영차영차, 힘을 모으자!'],
  connie:  ['안녕! 나는 코니야', '중장비팀 출동!', '빙글빙글 시멘트를 섞어 줄게!', '튼튼한 집을 같이 지어 보자!', '척척 날개를 펼쳐라!'],
  trixie:  ['안녕! 나는 트릭시야', '중장비팀 출동!', '흙이랑 돌을 가득 실어 나를게!', '와르르! 짐 내리기 끝!', '무거운 짐도 내가 다 옮길게!'],
  punch:   ['안녕! 나는 펀치야', '중장비팀 출동!', '롤러로 꾹꾹 눌러서 길을 평평하게!', '울퉁불퉁한 길은 나한테 맡겨!', '쿵쿵, 힘이 넘친다!'],
  police_helly: ['안녕! 나는 헬리야', '경찰팀 출동!', '두두두두, 하늘로 날아오른다!', '하늘에서 순찰 중이야!', '도움이 필요하면 바로 날아갈게!'],
  velly:   ['안녕! 나는 벨리야', '부릉부릉, 오토바이 출동!', '좁은 길도 쌩쌩 달려갈게!', '헬멧은 꼭 써야 해!', '내가 제일 빨리 도착할 거야!'],
  dani:    ['안녕! 나는 다니야', '삐뽀삐뽀! 경찰차가 나가신다!', '찡긋! 나만 믿어!', '횡단보도에서는 손을 번쩍!', '길을 잃으면 내가 도와줄게!'],
  juni:    ['안녕! 나는 주니야', '튼튼한 경찰 트럭 출동!', '친구들, 모두 내 뒤에 타!', '무거운 것도 척척 실어 줄게!', '안전은 내가 지킬게!'],
  dorothy: ['안녕! 나는 도로시야', '중장비팀 출동!', '불도저로 길을 만들어 줄게!', '울퉁불퉁한 길도 내가 평평하게!', '같이 치우면 금방이야!'],
  peri:  ['안녕! 나는 페리야', '다친 친구는 내가 도와줄게', '같이 놀자!', '삐뽀삐뽀, 페리 출동!', '모두 건강하게 지내자'],
  helly: ['안녕! 나는 헬리야', '프로펠러가 빙글빙글!', '하늘에서 내려다볼까?', '높이높이 날아가자', '위에서 보면 다 보여!'],
};
// 대사가 따로 없는 친구(고고다이노 친구들, 새 친구들, 내 그림)는 이름을 넣은 공통 대사를 씁니다.
function genericLines(name){
  const ya = (typeof koYa === 'function') ? koYa(name) : '야';
  return [`안녕! 나는 ${name}${ya}`, '같이 놀자!', `${name}${ya}, 오늘도 힘내자!`, '신나게 달려 볼까?', '우리 다 같이 친구야!', '와, 오늘 날씨가 참 좋다'];
}
function linesFor(id, name){ return CHARACTER_LINES[id] || genericLines(name); }

// 만화(프랜차이즈)별 구분용 메타데이터 - 실제 방송사 로고를 그대로 쓰는 대신, 저작권 문제 없이
// 한눈에 구분되는 색상 배지+이모지 조합을 씁니다. 나중에 진짜 엠블럼 이미지를 갖고 계시면
// emblemSrc를 추가해서 이모지 대신 그 이미지를 쓰도록 renderCharGrid 쪽만 살짝 바꾸면 됩니다.
const FRANCHISES = {
  gogodino:    { label:'고고다이노', emoji:'🦖', color:'#2f9e6f', tint:'#eafaf1' },
  robocarpoli: { label:'로보카폴리', emoji:'🚓', color:'#2f7fd1', tint:'#eaf3fc' },
  friends:     { label:'새 친구들', emoji:'🌈', color:'#e8750c', tint:'#fff1e0' },
  custom:      { label:'내 그림', emoji:'📷', color:'#a855f7', tint:'#f5edff' },
};

// ---- 배경음악(BGM) / 효과음(SFX) ----
// 화면별로 곡을 매핑합니다. color/track의 실제 mp3는 사용자가 소장한 정식 음원(OST)을
// 받아서 넣었고, field(숲/바다/사막)와 track의 엔진음·점프음은 저작권 걱정 없는
// 자체 제작(합성) 사운드입니다. audio/ 폴더에 실제 파일이 있어야 재생됩니다.
const BGM_SOURCES = {
  color: { gogodino: 'audio/gogodino_ost.mp3', robocarpoli: 'audio/poli_ost.mp3', friends: 'audio/forest_ost.mp3', custom: 'audio/forest_ost.mp3' },
  field: { forest: 'audio/forest_ost.mp3', ocean: 'audio/ocean_ost.mp3', desert: 'audio/desert_ost.mp3', space: 'audio/space_ost.mp3', snow: 'audio/snow_ost.mp3', island: 'audio/island_ost.mp3' },
  track: { race: 'audio/track_ost.mp3' },
};
const BGM_SCREENS = new Set(['screen-color','screen-field','screen-track']);
const BGM_STORAGE_KEY = 'gogodino_bgm_muted_v1';
let bgmMuted = false;
try{ bgmMuted = localStorage.getItem(BGM_STORAGE_KEY) === '1'; }catch(e){}
let bgmFadeTimer = null;
let bgmCurrentPath = null;

function bgmEl(){ return document.getElementById('bgmPlayer'); }
function engineEl(){ return document.getElementById('enginePlayer'); }

function bgmClearFade(){ if(bgmFadeTimer){ clearInterval(bgmFadeTimer); bgmFadeTimer = null; } }

function bgmFadeTo(target, ms, thenPause){
  const el = bgmEl();
  if(!el) return;
  bgmClearFade();
  const start = el.volume;
  const steps = Math.max(1, Math.round(ms/40));
  let i = 0;
  bgmFadeTimer = setInterval(()=>{
    i++;
    el.volume = Math.max(0, Math.min(1, start + (target-start) * (i/steps)));
    if(i >= steps){
      bgmClearFade();
      el.volume = target;
      if(thenPause && target === 0){ el.pause(); }
    }
  }, 40);
}

// 같은 곡(path)이 이미 재생 중이면 그대로 이어가고(처음부터 다시 재생하지 않음),
// 다른 곡으로 바뀔 때만 페이드 아웃 없이 부드럽게 전환합니다.
function playBGM(path, vol){
  const el = bgmEl();
  if(!el || !path) return;
  vol = vol == null ? 0.32 : vol;
  if(bgmCurrentPath === path && !el.paused){ bgmClearFade(); bgmFadeTo(bgmMuted?0:vol, 200); return; }
  bgmCurrentPath = path;
  bgmClearFade();
  el.pause();
  el.src = path;
  el.currentTime = 0;
  el.loop = true;
  el.volume = 0;
  if(!bgmMuted){
    el.play().then(()=> bgmFadeTo(vol, 500)).catch(()=>{ /* 자동재생이 막혔다면 음소거 버튼으로 다시 시도 가능 */ });
  }
}

function playFranchiseBGM(franchise){ playBGM(BGM_SOURCES.color[franchise], 0.35); }
function playFieldBGM(field){ playBGM(BGM_SOURCES.field[field], 0.28); }
function playTrackBGM(){ playBGM(BGM_SOURCES.track.race, 0.3); }

function stopBGM(){
  const el = bgmEl();
  if(!el) return;
  bgmCurrentPath = null;
  bgmFadeTo(0, 400, true);
}

function toggleBgmMute(){
  bgmMuted = !bgmMuted;
  try{ localStorage.setItem(BGM_STORAGE_KEY, bgmMuted ? '1' : '0'); }catch(e){}
  updateBgmButtons();
  const el = bgmEl();
  if(el){
    if(bgmMuted){ bgmFadeTo(0, 250); }
    else if(bgmCurrentPath){
      if(el.paused){ el.volume = 0; el.play().then(()=>bgmFadeTo(0.32,300)).catch(()=>{}); }
      else bgmFadeTo(0.32, 300);
    }
  }
  const eEl = engineEl();
  if(eEl && bgmMuted) eEl.volume = 0;
}

function updateBgmButtons(){
  document.querySelectorAll('.bgm-toggle-btn').forEach(b=>{ b.textContent = bgmMuted ? '🔇' : '🔊'; });
}

document.addEventListener('visibilitychange', ()=>{
  const el = bgmEl();
  const eEl = engineEl();
  if(document.hidden){
    if(el && bgmCurrentPath) el.pause();
    if(eEl) eEl.pause();
  }else{
    if(!bgmMuted){
      if(el && bgmCurrentPath) el.play().catch(()=>{});
      if(eEl && track) eEl.play().catch(()=>{});
    }
  }
});

// ---- 트랙 모드 전용: 엔진 루프음 + 점프 효과음 (전부 자체 제작 합성 사운드) ----
const SFX_JUMP = 'audio/jump.mp3';
const ENGINE_LOOP_SRC = 'audio/engine_loop.mp3';

function playEngineLoop(){
  const el = engineEl();
  if(!el) return;
  el.src = ENGINE_LOOP_SRC;
  el.loop = true;
  el.currentTime = 0;
  el.playbackRate = 0.75;
  el.volume = bgmMuted ? 0 : 0.12;
  if(!bgmMuted) el.play().catch(()=>{});
}

function stopEngineLoop(){
  const el = engineEl();
  if(!el) return;
  el.pause();
  el.currentTime = 0;
}

// trackTick()에서 매 프레임 호출 - 차 속도에 맞춰 엔진음 피치/음량을 부드럽게 변화시킵니다.
function updateEngineSound(){
  if(!track) return;
  const el = engineEl();
  if(!el) return;
  const speed = Math.hypot(track.car.chassis.velocity.x, track.car.chassis.velocity.y);
  const n = Math.max(0, Math.min(1, speed/9));
  el.playbackRate = 0.75 + n*1.15;
  const target = bgmMuted ? 0 : (0.12 + n*0.28);
  el.volume += (target - el.volume) * 0.2;
}

// 짧은 효과음은 겹쳐 재생될 수 있어(연속 점프 등) 매번 새 Audio를 만들어 재생합니다.
function playSfx(path, vol){
  if(bgmMuted) return;
  try{
    const a = new Audio(path);
    a.volume = vol == null ? 0.6 : vol;
    a.play().catch(()=>{});
  }catch(e){}
}

const PALETTE = [
  '#ff2d55','#ff5c7a','#ff8fab','#ffb3c6',           // 빨강·핑크
  '#ff9f43','#ffb347','#ffd58a',                     // 주황
  '#ffe15a','#fff2a8','#f7d64c',                     // 노랑
  '#8be24a','#5fbf5f','#2f9e56','#bff0a0',           // 초록
  '#3ec6e0','#7fe0d0','#00c896',                     // 청록·민트
  '#4a7bf7','#7aa8ff','#2453c4',                     // 파랑
  '#a855f7','#c99bff','#7b3fb0',                     // 보라
  '#7a5230','#c08552',                               // 갈색
  '#2e2350','#6b6285',                                // 네이비
  '#ffffff','#e6e6e6','#c0c0c0','#4a4a4a','#111111', // 무채색
];

// 문양: 이제 "작은 타일 하나"를 그려서 반복(repeat)되는 진짜 무늬 원단처럼 만듭니다.
// 예전에는 영역의 가로세로 크기에 맞춰 하나의 그림을 늘려서 탭 한 번에 영역 전체를 채웠는데,
// 그러면 영역 크기마다 무늬가 다르게 늘어나 보여 부자연스러웠습니다. 지금은 색칠과 완전히 같은
// 크레용 붓질 방식으로 동작합니다 — 실제로 문지른 자리에만 무늬가 나타나고, 무늬 자체는
// 항상 같은 간격으로 반복되는 자그마한 프린트 패턴이라 자연스럽게 이어집니다.
function drawStarShape(ctx, cx, cy, outerR, innerR, points){
  ctx.beginPath();
  for(let i=0;i<points*2;i++){
    const r = i%2===0 ? outerR : innerR;
    const ang = i*Math.PI/points - Math.PI/2;
    const x = cx + Math.cos(ang)*r, y = cy + Math.sin(ang)*r;
    if(i===0) ctx.moveTo(x,y); else ctx.lineTo(x,y);
  }
  ctx.closePath(); ctx.fill();
}
const PATTERNS = [
  {id:'pat-pinkheart', label:'핑크하트', bg:'#ffd1e6', fg:'#e63950',
   draw(ctx,s){ ctx.fillStyle=this.bg; ctx.fillRect(0,0,s,s);
     const cx=s*0.5, topY=s*0.36;
     ctx.fillStyle=this.fg; ctx.beginPath(); ctx.moveTo(cx, s*0.76);
     ctx.bezierCurveTo(cx-s*0.32, s*0.5, cx-s*0.32, topY, cx, topY+s*0.1);
     ctx.bezierCurveTo(cx+s*0.32, topY, cx+s*0.32, s*0.5, cx, s*0.76);
     ctx.closePath(); ctx.fill(); }},
  {id:'pat-skystar', label:'하늘별', bg:'#cdeaff', fg:'#ffcf3a',
   draw(ctx,s){ ctx.fillStyle=this.bg; ctx.fillRect(0,0,s,s);
     ctx.fillStyle=this.fg; drawStarShape(ctx, s*0.5, s*0.5, s*0.32, s*0.14, 5); }},
  {id:'pat-mintleaf', label:'민트잎', bg:'#c7f5df', fg:'#2fae6e',
   draw(ctx,s){ ctx.fillStyle=this.bg; ctx.fillRect(0,0,s,s);
     ctx.fillStyle=this.fg; ctx.save(); ctx.translate(s*0.5,s*0.5); ctx.rotate(-0.5);
     ctx.beginPath(); ctx.moveTo(0,-s*0.34);
     ctx.bezierCurveTo(s*0.3,-s*0.1, s*0.3,s*0.22, 0,s*0.34);
     ctx.bezierCurveTo(-s*0.3,s*0.22, -s*0.3,-s*0.1, 0,-s*0.34);
     ctx.closePath(); ctx.fill(); ctx.restore(); }},
  {id:'pat-dot', label:'물방울', bg:'#fff2c2', fg:'#ff9f43',
   draw(ctx,s){ ctx.fillStyle=this.bg; ctx.fillRect(0,0,s,s);
     ctx.fillStyle=this.fg; ctx.beginPath(); ctx.arc(s*0.5,s*0.5,s*0.22,0,Math.PI*2); ctx.fill(); }},
  {id:'pat-stripe', label:'줄무늬', bg:'#e7f3ff', fg:'#4a7bf7',
   draw(ctx,s){ ctx.fillStyle=this.bg; ctx.fillRect(0,0,s,s);
     ctx.strokeStyle=this.fg; ctx.lineWidth=s*0.26; ctx.lineCap='butt';
     for(let off=-s; off<=s*2; off+=s*0.5){
       ctx.beginPath(); ctx.moveTo(off,-s*0.5); ctx.lineTo(off+s*1.5,s*1.5); ctx.stroke();
     } }},
  {id:'pat-check', label:'체크무늬', bg:'#fff2e0', fg:'#f0a53d',
   draw(ctx,s){ const h=s/2; ctx.fillStyle=this.bg; ctx.fillRect(0,0,s,s);
     ctx.fillStyle=this.fg; ctx.fillRect(0,0,h,h); ctx.fillRect(h,h,h,h); }},
  {id:'pat-flower', label:'꽃무늬', bg:'#fff0f6', fg:'#ff8fb3',
   draw(ctx,s){ ctx.fillStyle=this.bg; ctx.fillRect(0,0,s,s);
     const cx=s*0.5, cy=s*0.5, pr=s*0.15, dist=s*0.17;
     ctx.fillStyle=this.fg;
     for(let i=0;i<5;i++){ const ang=i*(Math.PI*2/5)-Math.PI/2;
       ctx.beginPath(); ctx.arc(cx+Math.cos(ang)*dist, cy+Math.sin(ang)*dist, pr, 0, Math.PI*2); ctx.fill(); }
     ctx.fillStyle='#ffe15a'; ctx.beginPath(); ctx.arc(cx,cy,pr*0.75,0,Math.PI*2); ctx.fill(); }},
  {id:'pat-night', label:'별밤', bg:'#2b2a5c', fg:'#ffe9a8',
   draw(ctx,s){ ctx.fillStyle=this.bg; ctx.fillRect(0,0,s,s);
     ctx.fillStyle=this.fg;
     drawStarShape(ctx, s*0.26, s*0.28, s*0.09, s*0.04, 4);
     drawStarShape(ctx, s*0.76, s*0.7, s*0.07, s*0.03, 4);
     ctx.save();
     ctx.beginPath(); ctx.arc(s*0.7, s*0.26, s*0.16, 0, Math.PI*2); ctx.fill();
     ctx.globalCompositeOperation='destination-out';
     ctx.beginPath(); ctx.arc(s*0.77, s*0.21, s*0.14, 0, Math.PI*2); ctx.fill();
     ctx.restore(); }},
  {id:'pat-rainbow', label:'무지개', bg:'#eaf6ff', fg:'#4a7bf7',
   draw(ctx,s){ ctx.fillStyle=this.bg; ctx.fillRect(0,0,s,s);
     const cx=s*0.5, cy=s*0.92;
     [['#ff5c7a',s*0.36],['#ffd54f',s*0.27],['#5fbf5f',s*0.18]].forEach(([color,r])=>{
       ctx.strokeStyle=color; ctx.lineWidth=s*0.08; ctx.beginPath(); ctx.arc(cx,cy,r,Math.PI,0); ctx.stroke();
     }); }},
  {id:'pat-zigzag', label:'지그재그', bg:'#fff6e0', fg:'#f0a53d',
   draw(ctx,s){ ctx.fillStyle=this.bg; ctx.fillRect(0,0,s,s);
     ctx.strokeStyle=this.fg; ctx.lineWidth=s*0.11; ctx.lineJoin='miter'; ctx.lineCap='round';
     const step=s/4;
     ctx.beginPath(); ctx.moveTo(-step, s*0.62);
     for(let x=-step, k=0; x<=s+step; x+=step, k++){ ctx.lineTo(x, k%2===0 ? s*0.38 : s*0.62); }
     ctx.stroke(); }},
  {id:'pat-paw', label:'발자국', bg:'#f3e3c8', fg:'#8a5a32',
   draw(ctx,s){ ctx.fillStyle=this.bg; ctx.fillRect(0,0,s,s);
     ctx.fillStyle=this.fg;
     ctx.beginPath(); ctx.ellipse(s*0.5,s*0.62,s*0.19,s*0.15,0,0,Math.PI*2); ctx.fill();
     [[-0.17,-0.18],[0,-0.26],[0.17,-0.18]].forEach(([dx,dy])=>{
       ctx.beginPath(); ctx.arc(s*0.5+dx*s, s*0.5+dy*s, s*0.075, 0, Math.PI*2); ctx.fill(); }); }},
  {id:'pat-argyle', label:'다이아무늬', bg:'#eef0ff', fg:'#7b3fb0',
   draw(ctx,s){ ctx.fillStyle=this.bg; ctx.fillRect(0,0,s,s);
     ctx.fillStyle=this.fg; ctx.save(); ctx.translate(s*0.5,s*0.5); ctx.rotate(Math.PI/4);
     ctx.fillRect(-s*0.22,-s*0.22,s*0.44,s*0.44); ctx.restore(); }},
  {id:'pat-honeycomb', label:'벌집무늬', bg:'#fff4d6', fg:'#e0a53d',
   draw(ctx,s){ ctx.fillStyle=this.bg; ctx.fillRect(0,0,s,s);
     ctx.strokeStyle=this.fg; ctx.lineWidth=s*0.06;
     ctx.beginPath();
     for(let i=0;i<6;i++){ const ang=i*Math.PI/3-Math.PI/2; const x=s*0.5+Math.cos(ang)*s*0.3, y=s*0.5+Math.sin(ang)*s*0.3;
       i===0?ctx.moveTo(x,y):ctx.lineTo(x,y); }
     ctx.closePath(); ctx.stroke(); }},
  {id:'pat-space', label:'우주별', bg:'#241f4d', fg:'#ffe9a8',
   draw(ctx,s){ ctx.fillStyle=this.bg; ctx.fillRect(0,0,s,s);
     ctx.fillStyle='#8ec9ff'; ctx.beginPath(); ctx.arc(s*0.3,s*0.34,s*0.14,0,Math.PI*2); ctx.fill();
     ctx.strokeStyle='#ffd58a'; ctx.lineWidth=s*0.035; ctx.save(); ctx.translate(s*0.3,s*0.34); ctx.rotate(-0.3);
     ctx.beginPath(); ctx.ellipse(0,0,s*0.24,s*0.07,0,0,Math.PI*2); ctx.stroke(); ctx.restore();
     ctx.fillStyle=this.fg;
     drawStarShape(ctx, s*0.76, s*0.68, s*0.06, s*0.025, 4);
     drawStarShape(ctx, s*0.82, s*0.22, s*0.05, s*0.02, 4); }},
  {id:'pat-melon', label:'수박씨', bg:'#ffc2d1', fg:'#2e2350',
   draw(ctx,s){ ctx.fillStyle=this.bg; ctx.fillRect(0,0,s,s);
     ctx.fillStyle=this.fg;
     [[0.3,0.3],[0.68,0.42],[0.42,0.68],[0.75,0.78]].forEach(([fx,fy],i)=>{
       ctx.save(); ctx.translate(s*fx,s*fy); ctx.rotate(fx*3);
       ctx.beginPath(); ctx.ellipse(0,0,s*0.045,s*0.09,0,0,Math.PI*2); ctx.fill();
       ctx.restore(); }); }},
  {id:'pat-confetti', label:'색종이', bg:'#fffaf0', fg:'#ff5c7a',
   draw(ctx,s){ ctx.fillStyle=this.bg; ctx.fillRect(0,0,s,s);
     const colors=['#ff5c7a','#4a7bf7','#ffd54f','#8be24a','#a855f7'];
     [[0.2,0.25],[0.62,0.18],[0.8,0.55],[0.3,0.7],[0.55,0.85]].forEach((p,i)=>{
       ctx.fillStyle=colors[i%colors.length]; ctx.save(); ctx.translate(s*p[0], s*p[1]); ctx.rotate(i*0.9);
       ctx.fillRect(-s*0.05,-s*0.03,s*0.1,s*0.06); ctx.restore(); }); }},
  {id:'pat-flame', label:'화염', bg:'#ffe1c9', fg:'#ff6b35',
   draw(ctx,s){ ctx.fillStyle=this.bg; ctx.fillRect(0,0,s,s);
     const cx=s*0.5;
     ctx.fillStyle=this.fg;
     ctx.beginPath(); ctx.moveTo(cx, s*0.86);
     ctx.bezierCurveTo(cx-s*0.28, s*0.62, cx-s*0.16, s*0.34, cx, s*0.1);
     ctx.bezierCurveTo(cx+s*0.2, s*0.34, cx+s*0.26, s*0.6, cx, s*0.86);
     ctx.closePath(); ctx.fill();
     ctx.fillStyle='#ffd23f';
     ctx.beginPath(); ctx.moveTo(cx, s*0.8);
     ctx.bezierCurveTo(cx-s*0.13, s*0.6, cx-s*0.06, s*0.42, cx, s*0.3);
     ctx.bezierCurveTo(cx+s*0.09, s*0.42, cx+s*0.13, s*0.6, cx, s*0.8);
     ctx.closePath(); ctx.fill(); }},
  {id:'pat-ice', label:'얼음', bg:'#e2f6ff', fg:'#3fb8e8',
   draw(ctx,s){ ctx.fillStyle=this.bg; ctx.fillRect(0,0,s,s);
     const cx=s*0.5, cy=s*0.5, r=s*0.34;
     ctx.fillStyle=this.fg;
     ctx.beginPath();
     for(let i=0;i<6;i++){ const ang=i*Math.PI/3-Math.PI/2; const x=cx+Math.cos(ang)*r, y=cy+Math.sin(ang)*r;
       i===0?ctx.moveTo(x,y):ctx.lineTo(x,y); }
     ctx.closePath(); ctx.fill();
     ctx.strokeStyle='#d8f4ff'; ctx.lineWidth=s*0.035; ctx.lineCap='round';
     for(let i=0;i<3;i++){ const ang=i*Math.PI/3-Math.PI/2;
       ctx.beginPath(); ctx.moveTo(cx,cy); ctx.lineTo(cx+Math.cos(ang)*r*0.8, cy+Math.sin(ang)*r*0.8); ctx.stroke(); }
     ctx.fillStyle='#ffffff'; ctx.globalAlpha=0.55;
     ctx.beginPath(); ctx.ellipse(cx-r*0.28, cy-r*0.3, r*0.22, r*0.12, -0.6, 0, Math.PI*2); ctx.fill();
     ctx.globalAlpha=1; }},
  {id:'pat-citrus', label:'오렌지속살', bg:'#fff0d6', fg:'#ff9a3c',
   draw(ctx,s){ ctx.fillStyle=this.bg; ctx.fillRect(0,0,s,s);
     const cx=s*0.5, cy=s*0.5, r=s*0.38, n=8;
     for(let i=0;i<n;i++){
       const a0=i*(Math.PI*2/n), a1=a0+Math.PI*2/n*0.82;
       ctx.fillStyle = i%2===0 ? this.fg : '#ffb266';
       ctx.beginPath(); ctx.moveTo(cx,cy); ctx.arc(cx,cy,r,a0,a1); ctx.closePath(); ctx.fill();
     }
     ctx.fillStyle='#fff6e8'; ctx.beginPath(); ctx.arc(cx,cy,r*0.14,0,Math.PI*2); ctx.fill(); }},
  {id:'pat-kiwi', label:'키위속살', bg:'#eafbd0', fg:'#7fbf3f',
   draw(ctx,s){ ctx.fillStyle=this.bg; ctx.fillRect(0,0,s,s);
     const cx=s*0.5, cy=s*0.5;
     ctx.fillStyle=this.fg; ctx.beginPath(); ctx.arc(cx,cy,s*0.36,0,Math.PI*2); ctx.fill();
     ctx.fillStyle='#f7fbe0'; ctx.beginPath(); ctx.arc(cx,cy,s*0.16,0,Math.PI*2); ctx.fill();
     ctx.fillStyle='#3a2b1a';
     const n=9, r=s*0.255;
     for(let i=0;i<n;i++){ const ang=i*(Math.PI*2/n);
       ctx.save(); ctx.translate(cx+Math.cos(ang)*r, cy+Math.sin(ang)*r); ctx.rotate(ang+Math.PI/2);
       ctx.beginPath(); ctx.ellipse(0,0,s*0.016,s*0.038,0,0,Math.PI*2); ctx.fill(); ctx.restore(); } }},
  {id:'pat-strawberry', label:'딸기씨', bg:'#ff8fa3', fg:'#ffd93a',
   draw(ctx,s){ ctx.fillStyle=this.bg; ctx.fillRect(0,0,s,s);
     ctx.fillStyle=this.fg;
     [[0.22,0.24],[0.62,0.18],[0.42,0.42],[0.78,0.4],[0.3,0.62],[0.6,0.68],[0.85,0.78],[0.16,0.85]].forEach(([fx,fy],i)=>{
       ctx.save(); ctx.translate(s*fx,s*fy); ctx.rotate(i*0.9);
       ctx.beginPath(); ctx.ellipse(0,0,s*0.028,s*0.055,0,0,Math.PI*2); ctx.fill();
       ctx.restore(); }); }},
];
function findPattern(id){ return PATTERNS.find(p=>p.id===id); }

const PATTERN_TILE_SIZE = 40; // 문양 타일 한 칸 크기(분석 해상도 px 기준) — 어느 영역에서든 같은 간격으로 반복됩니다.
const patternTileCache = new Map();
function getPatternTile(patternId){
  if(patternTileCache.has(patternId)) return patternTileCache.get(patternId);
  const pat = findPattern(patternId);
  const tile = document.createElement('canvas');
  tile.width = PATTERN_TILE_SIZE; tile.height = PATTERN_TILE_SIZE;
  pat.draw(tile.getContext('2d'), PATTERN_TILE_SIZE);
  const entry = { canvas: tile, dataURL: tile.toDataURL('image/png') };
  patternTileCache.set(patternId, entry);
  return entry;
}
