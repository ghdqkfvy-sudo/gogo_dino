// ================================================================ 공부모드 (숫자 / 한글 / 영어)
// 흐름: (1) 글자 보여주기+발음 듣기 → (2) 쓰는 법 데모(애니메이션, 다시보기 가능) →
// (3) 안내선 따라쓰기(마이크로 "말하기" 확인 후, 총 3번) → (4) 칭찬 → 다음 글자.
// 정해진 개수를 다 끝내면 보상으로 고고다이노 영상을 하나 보여줍니다.
// 원래 숫자 전용이었던 흐름을 "과목(subject)" 단위로 일반화해서 한글(자음)과 영어(대문자)도
// 같은 화면/같은 흐름으로 배웁니다.
const NS_STORAGE_KEY = 'gogodino_numstudy_v1';
const NS_RECORDS_KEY = 'gogodino_study_records_v1';
// 0은 전통적인 순우리말 수사가 없어서(하나/둘/셋...은 1부터) 비워둡니다 - 화면에는 한자어(영)만 나옵니다.
const NS_NATIVE_NAMES = ['', '하나','둘','셋','넷','다섯','여섯','일곱','여덟','아홉','열','열하나','열둘','열셋','열넷','열다섯','열여섯','열일곱','열여덟','열아홉','스물'];
const NS_SINO_NAMES   = ['영','일','이','삼','사','오','육','칠','팔','구','십','십일','십이','십삼','십사','십오','십육','십칠','십팔','십구','이십'];
const NS_NUMBER_MAX = 20;
const NS_TRACE_REPEATS = 3;          // 글자 하나당 따라쓰기 반복 횟수
const NS_TRACE_COVERAGE_PASS = 0.5;  // 안내선의 이 비율 이상을 덧그려야 통과
const NS_TRACE_PRECISION_PASS = 0.55; // 그린 선 중 이 비율 이상이 안내선 근처여야 통과(마구 문지르기 방지)
// 보호자가 전달해준 "고고다이노 공룡탐험대 시즌5" 실제 에피소드 10개 (YouTube 공식 embed - 재배포 아님)
const REWARD_VIDEOS = ['gH2z4FE1Jao','-8C64eTSXVs','8wkmZsa8_ho','ekyj8kBMv_E','LMnGbfgxgRA','_12NwGgyL58','YHcvKaIs7lg','NEb0NQP6eA0','NcrKF2bm0ng','1ScmgfmYKqA'];
// 보호자가 전달해준 고고다이노 YouTube 재생목록(26편). 영상 ID를 하나하나 적지 않고 재생목록을 통째로
// 넘긴 뒤 "몇 번째 편"만 무작위로 고릅니다 - 재생목록에 편이 추가돼도 코드를 고칠 필요가 없습니다.
const REWARD_PLAYLIST = { id:'PLweHyEHJTEBUMqlsD48NWJNGeAurKX5y-', count:26 };
const REWARD_LAST_KEY = 'gogodino_reward_last_v1';
// 보상 후보 = 위 영상 10편 + 재생목록 26편. 그중 하나를 무작위로 고르되, 바로 직전에 본 편은 피합니다.
function nsPickReward(){
  const total = REWARD_VIDEOS.length + REWARD_PLAYLIST.count;
  let last = null;
  try{ last = localStorage.getItem(REWARD_LAST_KEY); }catch(e){}
  let pick, key;
  for(let tries=0; tries<5; tries++){
    const r = Math.floor(Math.random()*total);
    pick = r < REWARD_VIDEOS.length ? { videoId: REWARD_VIDEOS[r] } : { list: REWARD_PLAYLIST.id, index: r - REWARD_VIDEOS.length };
    key = pick.videoId || ('pl:' + pick.index);
    if(key !== last) break;
  }
  try{ localStorage.setItem(REWARD_LAST_KEY, key); }catch(e){}
  return pick;
}

// ---------------- 숫자 획순 데이터 (캔버스 실제 좌표계 300x420, 숫자 하나당 획 1~2개) ----------------
// 실제로 펜이 지나가는 순서대로 좌표를 찍어두고, Catmull-Rom 스플라인으로 부드럽게 이어서
// "왼쪽에서 오른쪽으로 밀려나오는" 게 아니라 진짜 손으로 쓰듯 획 순서대로 그려지게 합니다.
// 2026-09-13: 예전엔 이 좌표를 100x140짜리 별도 "작업 공간"에 손으로 어림잡아 찍어두고
// SCALE/OFFY로 캔버스에 맞게 변환해서 썼는데, 그러다 보니 실제 따라쓰기 안내선(진짜 'Jua'
// 폰트로 그린 숫자 모양)과 이 획순 좌표의 모양이 서로 잘 안 맞는다는 피드백을 받았습니다.
// 그래서 이번엔 별도 작업 공간 없이, nsRenderGlyphGuide가 그리는 것과 똑같은 300x420 캔버스에
// Jua 폰트로 각 숫자를 실제로 렌더링해서 그 실루엣의 중심선(medial axis/skeleton)을 추출한 뒤,
// 그 중심선을 사람이 쓰는 순서대로 따라가며 좌표를 찍었습니다(획을 어디서 떼는지도 그 결과를
// 보면서 자연스러운 지점으로 새로 정함). 그 결과 이 좌표를 캔버스에 그대로(스케일 변환 없이)
// 그리면 실제 숫자 도안과 정확히 겹치도록 만들었습니다.
const NS_DIGIT_STROKES = {
  // 0: 맨 위에서 시작해 왼쪽으로 내려가며 한 바퀴(시계 반대 방향) - 아이들이 실제로 0을 쓰는 방향.
  0: [[[150,100],[116,113.2],[91.1,149.2],[82,198.5],[91.1,247.8],[116,283.8],[150,297],[184,283.8],[208.9,247.7],[218,198.5],[208.9,149.2],[184,113.2],[150,100]]],
  1: [[[106,114],[162,96],[162,150],[162,220],[162,303]]],
  2: [[[86,141],[109,110],[143,100],[177,104],[205,131],[207,164],[196,198],[164,230],[130,257],[118,290],[147,300],[181,300],[215,301]]],
  // 3: 위쪽 반달을 그린 뒤 펜을 떼고, 가운데 오목한 지점에서 다시 시작해 아래쪽 반달을 씁니다.
  // 2026-09-13: 이 좌표를 처음 뽑을 때 뼈대(skeleton) 추출 알고리즘이 위쪽 반달의 통통한
  // 곡선 부분을 "지름길"로 잘못 가로질러서, 실제로 재생해보면 3이 아니라 꼭 5처럼 보이는
  // 좌표가 나왔었습니다(획이 곡선을 못 그리고 평평하게 잘림). 실제 렌더링 이미지를 보면서
  // 다시 손으로 곡선을 따라가며 좌표를 새로 찍었고, 재생 애니메이션으로 완성된 모양이 진짜
  // 숫자 3과 같은지 확인했습니다.
  3: [
    [[98,143],[78,118],[72,95],[88,78],[145,72],[195,78],[218,100],[223,122],[213,145],[192,165],[172,182],[152,193]],
    [[148,192],[162,200],[179,205],[196,216],[203,233],[205,249],[201,266],[192,283],[175,294],[159,297],[142,299],[125,296],[108,291],[91,279]],
  ],
  // 4: 대각선을 내려긋다가 방향을 꺾어 가로선을 오른쪽까지 긋고(한 획), 펜을 뗀 뒤
  // 세로선을 위에서 아래로 곧게 긋습니다(다른 한 획) - 실제 폰트 도안 그대로.
  4: [
    [[178,132],[158,139],[138,151],[122,172],[109,192],[100,213],[94,234],[75,242],[104,244],[135,244],[165,244],[196,245],[227,245]],
    [[184,100],[185,140],[185,180],[185,220],[185,260],[184,300]],
  ],
  // 5: 2026-09-13: 몸통 곡선을 먼저 쓰고, 펜을 뗀 뒤 위쪽 가로줄을 나중에 긋도록 순서를
  // 바꿨습니다(피드백 반영 - 이전엔 가로줄을 먼저 그렸음).
  5: [
    [[98,112],[96,149],[100,185],[137,184],[173,187],[206,212],[211,249],[194,286],[157,299],[120,299],[83,278]],
    [[202,97],[166,97],[129,98]],
  ],
  6: [[[213,117],[179,101],[145,100],[111,115],[88,149],[83,183],[82,217],[87,251],[100,285],[134,302],[168,302],[202,287],[217,253],[215,219],[187,193],[153,189],[119,196],[84,205]]],
  7: [[[82,98],[108,98],[134,98],[161,98],[187,98],[202,113],[196,140],[185,166],[171,192],[156,219],[143,245],[129,271],[113,298]]],
  // 8: 위쪽 동그라미를 먼저 다 그린 뒤 펜을 떼고, 아래쪽 동그라미를 이어서 씁니다 -
  // 실제로 아이들에게 8을 가르칠 때 흔히 쓰는, 두 개의 원을 겹쳐 그리는 방식입니다.
  // 2026-09-13: 아래쪽 원의 좌표가 뼈대 추출 과정에서 원을 다 닫지 못하고 중간에 끊겨서,
  // 재생해보면 8을 끝까지 못 그리고 멈추는 문제가 있었습니다. 아래쪽 원도 위쪽 원과 같은
  // 방식(타원을 따라 12등분한 좌표)으로 다시 만들어서 항상 완전히 닫히도록 고쳤습니다.
  8: [
    [[150,95],[128,98],[106,108],[96,131],[95,153],[104,176],[117,198],[140,200],[162,200],[185,198],[200,176],[209,153],[208,131],[196,108],[174,97],[151,95]],
    [[149,200],[180.5,206.9],[203.6,225.8],[212,251.5],[203.6,277.2],[180.5,296.1],[149,303],[117.5,296.1],[94.4,277.2],[86,251.5],[94.4,225.8],[117.5,206.9],[149,200]],
  ],
  // 9: 위쪽 동그라미를 한 바퀴 그린 뒤 펜을 떼고, 이어서 오른쪽 아래로 내려오는 꼬리를 씁니다.
  9: [
    [[148,98],[126,101],[104,110],[89,132],[85,154],[87,176],[98,199],[120,211],[142,215],[164,212],[186,210],[208,203],[212,181],[209,159],[206,137],[194,115],[172,102],[149,97]],
    [[208,203],[211,223],[205,256],[185,289],[152,302],[119,300],[87,281]],
  ],
  // 10: 숫자 두 개(1, 0)를 나란히 배치했을 때 폰트가 자동으로 살짝 작아진 실제 렌더링 결과의
  // 중심선을 그대로 따라간 좌표(두 자리 숫자라 별도 폭 변환이 필요 없음).
  10: [
    [[43,140],[82,127],[82,180],[82,230],[83,274]],
    [[200.5,131],[224.8,140.4],[242.5,166.2],[249,201.5],[242.5,236.8],[224.8,262.6],[200.5,272],[176.2,262.6],[158.5,236.8],[152,201.5],[158.5,166.2],[176.2,140.4],[200.5,131]],
  ],
};

// 11~20: 한 자리 숫자 획 두 개를 작게 줄여 나란히 놓아 만듭니다. 이 숫자들은 글꼴 대신 이 획을
// 굵게 그려 안내선으로 쓰므로(한글/영어와 같은 방식) 안내선과 쓰는 법이 항상 정확히 겹칩니다.
function nsTwoDigitStrokes(n){
  const place = (digit, dx)=> NS_DIGIT_STROKES[digit].map(st=> st.map(([x,y])=>[150 + (x-150)*0.62 + dx, 200 + (y-200)*0.62]));
  return place(Math.floor(n/10), -58).concat(place(n%10, 58));
}

// ---------------- 한글/영어 획순 데이터 (같은 300x420 캔버스 좌표계) ----------------
// 숫자는 실제 글꼴(Jua) 모양을 따라 쓰지만, 한글 자음/영어 대문자는 아이들이 처음 배우는
// "또박또박 블록체" 모양을 직접 획으로 정의하고, 안내선도 이 획을 굵게 그려서 만듭니다.
// 그래서 안내선 모양과 쓰는 법 애니메이션이 항상 정확히 겹칩니다.
// 획 표기: L(...점) = 직선으로 잇는 획(꺾이는 모서리 유지), S(...점) = 부드러운 곡선 획,
//          ARC(cx,cy,rx,ry,시작각,끝각) = 타원 호(각도는 도 단위, 화면 기준 시계방향이 +).
function L(...pts){ return { kind:'line', pts }; }
function S(...pts){ return { kind:'smooth', pts }; }
function ARC(cx, cy, rx, ry, a0, a1, tail){
  const pts = [];
  const n = Math.max(12, Math.round(Math.abs(a1-a0)/8));
  for(let i=0;i<=n;i++){
    const a = (a0 + (a1-a0)*i/n) * Math.PI/180;
    pts.push([cx + Math.cos(a)*rx, cy + Math.sin(a)*ry]);
  }
  return { kind:'line', pts: tail ? pts.concat(tail) : pts };
}
const HANGUL_ITEMS = [
  { glyph:'ㄱ', name:'기역', word:'기린', emoji:'🦒', strokes:[ L([80,110],[220,110],[220,330]) ] },
  { glyph:'ㄴ', name:'니은', word:'나비', emoji:'🦋', strokes:[ L([85,100],[85,320],[225,320]) ] },
  { glyph:'ㄷ', name:'디귿', word:'다람쥐', emoji:'🐿️', strokes:[ L([85,110],[220,110]), L([85,110],[85,320],[225,320]) ] },
  { glyph:'ㄹ', name:'리을', word:'라면', emoji:'🍜', strokes:[ L([80,100],[220,100],[220,210]), L([80,210],[220,210]), L([80,210],[80,320],[225,320]) ] },
  { glyph:'ㅁ', name:'미음', word:'모자', emoji:'🧢', strokes:[ L([85,110],[85,320]), L([85,110],[215,110],[215,320]), L([85,320],[215,320]) ] },
  { glyph:'ㅂ', name:'비읍', word:'바나나', emoji:'🍌', strokes:[ L([85,100],[85,320]), L([215,100],[215,320]), L([85,205],[215,205]), L([85,320],[215,320]) ] },
  { glyph:'ㅅ', name:'시옷', word:'사자', emoji:'🦁', strokes:[ S([150,100],[140,180],[112,260],[75,322]), S([146,195],[185,262],[226,322]) ] },
  { glyph:'ㅇ', name:'이응', word:'오리', emoji:'🦆', strokes:[ ARC(150,212,82,105,-90,-450) ] },
  { glyph:'ㅈ', name:'지읒', word:'자동차', emoji:'🚗', strokes:[ L([85,110],[212,110],[160,200],[115,268],[75,322]), S([160,205],[195,265],[230,322]) ] },
  { glyph:'ㅊ', name:'치읓', word:'치즈', emoji:'🧀', strokes:[ L([150,72],[150,104]), L([85,132],[212,132],[160,215],[115,278],[75,332]), S([160,220],[195,278],[230,332]) ] },
  { glyph:'ㅋ', name:'키읔', word:'코끼리', emoji:'🐘', strokes:[ L([80,110],[220,110],[220,330]), L([80,215],[220,215]) ] },
  { glyph:'ㅌ', name:'티읕', word:'토끼', emoji:'🐰', strokes:[ L([85,105],[220,105]), L([85,210],[215,210]), L([85,105],[85,320],[225,320]) ] },
  { glyph:'ㅍ', name:'피읖', word:'포도', emoji:'🍇', strokes:[ L([75,110],[225,110]), L([115,110],[115,310]), L([185,110],[185,310]), L([70,310],[230,310]) ] },
  { glyph:'ㅎ', name:'히읗', word:'하마', emoji:'🦛', strokes:[ L([150,72],[150,104]), L([82,132],[218,132]), ARC(150,245,70,72,-90,-450) ] },
];
const ENGLISH_ITEMS = [
  { glyph:'A', strokes:[ L([150,95],[80,325]), L([150,95],[220,325]), L([105,245],[195,245]) ] },
  { glyph:'B', strokes:[ L([90,95],[90,325]), S([90,95],[165,95],[203,118],[205,172],[170,205],[90,205]), S([90,205],[180,205],[220,235],[220,295],[180,325],[90,325]) ] },
  { glyph:'C', strokes:[ ARC(160,210,95,115,-40,-320) ] },
  { glyph:'D', strokes:[ L([90,95],[90,325]), S([90,95],[150,95],[210,140],[225,210],[210,280],[150,325],[90,325]) ] },
  { glyph:'E', strokes:[ L([90,95],[90,325]), L([90,95],[215,95]), L([90,210],[195,210]), L([90,325],[215,325]) ] },
  { glyph:'F', strokes:[ L([90,95],[90,325]), L([90,95],[215,95]), L([90,210],[195,210]) ] },
  { glyph:'G', strokes:[ ARC(155,210,90,115,-40,-340,[[240,215],[165,215]]) ] },
  { glyph:'H', strokes:[ L([85,95],[85,325]), L([215,95],[215,325]), L([85,210],[215,210]) ] },
  { glyph:'I', strokes:[ L([150,95],[150,325]), L([105,95],[195,95]), L([105,325],[195,325]) ] },
  { glyph:'J', strokes:[ S([200,95],[200,270],[185,315],[150,328],[115,315],[98,282]) ] },
  { glyph:'K', strokes:[ L([90,95],[90,325]), L([215,95],[90,222]), L([135,178],[220,325]) ] },
  { glyph:'L', strokes:[ L([90,95],[90,325],[215,325]) ] },
  { glyph:'M', strokes:[ L([75,325],[75,95]), L([75,95],[150,255],[225,95]), L([225,95],[225,325]) ] },
  { glyph:'N', strokes:[ L([85,325],[85,95]), L([85,95],[215,325]), L([215,325],[215,95]) ] },
  { glyph:'O', strokes:[ ARC(150,210,90,115,-90,-450) ] },
  { glyph:'P', strokes:[ L([90,95],[90,325]), S([90,95],[170,95],[210,125],[210,185],[170,215],[90,215]) ] },
  { glyph:'Q', strokes:[ ARC(150,205,90,112,-90,-450), L([165,262],[228,335]) ] },
  { glyph:'R', strokes:[ L([90,95],[90,325]), S([90,95],[170,95],[210,125],[210,185],[170,215],[90,215]), L([150,215],[220,325]) ] },
  { glyph:'S', strokes:[ S([210,130],[185,100],[150,92],[110,102],[90,135],[105,175],[150,200],[195,225],[212,265],[195,310],[150,328],[105,318],[85,290]) ] },
  { glyph:'T', strokes:[ L([75,95],[225,95]), L([150,95],[150,325]) ] },
  { glyph:'U', strokes:[ S([85,95],[85,250],[100,300],[150,328],[200,300],[215,250],[215,95]) ] },
  { glyph:'V', strokes:[ L([75,95],[150,325],[225,95]) ] },
  { glyph:'W', strokes:[ L([60,95],[105,325],[150,160],[195,325],[240,95]) ] },
  { glyph:'X', strokes:[ L([80,95],[220,325]), L([220,95],[80,325]) ] },
  { glyph:'Y', strokes:[ L([80,95],[150,210]), L([220,95],[150,210],[150,325]) ] },
  { glyph:'Z', strokes:[ L([80,95],[220,95],[80,325],[220,325]) ] },
];

// 영어 소문자: 기준선 y=325, 작은 글자 윗선 y=185, 긴 글자 윗선 y=95, 아래로 내려가는 꼬리는 y=400까지.
const ENGLISH_LOWER_STROKES = {
  a:[ ARC(142,255,58,70,-20,-380), L([200,185],[200,325]) ],
  b:[ L([95,95],[95,325]), ARC(153,255,58,70,180,540) ],
  c:[ ARC(155,255,62,70,-40,-320) ],
  d:[ ARC(142,255,58,70,-20,-380), L([200,95],[200,325]) ],
  e:[ L([92,255],[208,255]), ARC(150,255,58,70,0,-320) ],
  f:[ S([205,115],[180,95],[155,105],[145,140],[145,325]), L([105,185],[190,185]) ],
  g:[ ARC(142,255,58,70,-20,-380), S([200,185],[200,360],[180,395],[145,402],[105,385]) ],
  h:[ L([95,95],[95,325]), S([95,235],[120,195],[160,185],[195,205],[200,245],[200,325]) ],
  i:[ L([150,185],[150,325]), L([150,128],[150,136]) ],
  j:[ S([165,185],[165,360],[150,395],[120,400],[95,385]), L([165,128],[165,136]) ],
  k:[ L([100,95],[100,325]), L([195,185],[100,265]), L([135,238],[200,325]) ],
  l:[ L([150,95],[150,325]) ],
  m:[ L([70,185],[70,325]), S([70,225],[90,192],[125,188],[148,215],[150,325]), S([150,225],[170,192],[205,188],[228,215],[230,325]) ],
  n:[ L([95,185],[95,325]), S([95,235],[120,195],[160,185],[195,205],[200,245],[200,325]) ],
  o:[ ARC(150,255,60,70,-90,-450) ],
  p:[ L([95,185],[95,400]), ARC(153,255,58,70,180,540) ],
  q:[ ARC(142,255,58,70,-20,-380), L([200,185],[200,400]) ],
  r:[ L([105,185],[105,325]), S([105,235],[125,200],[160,185],[195,195]) ],
  s:[ S([190,210],[170,188],[140,185],[112,200],[115,235],[150,255],[185,275],[190,308],[160,326],[125,322],[105,300]) ],
  t:[ S([145,115],[145,290],[160,322],[195,318]), L([105,185],[190,185]) ],
  u:[ S([95,185],[95,280],[115,320],[150,325],[185,305],[200,270]), L([200,185],[200,325]) ],
  v:[ L([90,185],[150,325],[210,185]) ],
  w:[ L([65,185],[108,325],[150,215],[192,325],[235,185]) ],
  x:[ L([95,185],[205,325]), L([205,185],[95,325]) ],
  y:[ L([95,185],[150,315]), L([210,185],[150,315],[115,400]) ],
  z:[ L([95,185],[205,185],[95,325],[205,325]) ],
};
function nsEnglishLower(){ return ns.settings.englishSet === 'lower'; }

// 한글 "가나다라" 버전: 자음 획을 왼쪽에 조금 작게 옮겨 그린 뒤 ㅏ(세로획 → 오른쪽 짧은 가로획)를
// 붙여서 만듭니다. 자음 획 순서는 위의 자음 데이터를 그대로 따릅니다.
function nsSyllableStrokes(consonantStrokes, vowel){
  vowel = vowel || 'a';
  // ㅏ/ㅓ: 자음을 왼쪽에 작게, ㅗ/ㅜ: 자음을 위쪽에 납작하게 옮긴 뒤 모음 획을 붙입니다.
  const side = (st)=>({ kind: st.kind, pts: st.pts.map(([x,y])=>[40 + (x-70)*0.78, 110 + (y-90)*0.8]) });
  const top = (st)=>({ kind: st.kind, pts: st.pts.map(([x,y])=>[150 + (x-150)*0.8, 60 + (y-72)*0.5]) });
  if(vowel === 'eo') return consonantStrokes.map(side).concat([ L([174,212],[224,212]), L([224,90],[224,335]) ]);   // ㅓ: 짧은 가로획 → 세로획
  if(vowel === 'o')  return consonantStrokes.map(top).concat([ L([150,208],[150,268]), L([55,268],[245,268]) ]);     // ㅗ: 짧은 세로획 → 긴 가로획
  if(vowel === 'u')  return consonantStrokes.map(top).concat([ L([55,228],[245,228]), L([150,228],[150,335]) ]);     // ㅜ: 긴 가로획 → 세로획
  return consonantStrokes.map(side).concat([ L([215,90],[215,335]), L([215,212],[262,212]) ]);                       // ㅏ: 세로획 → 짧은 가로획
}
const HANGUL_SYLLABLE_WORDS = [
  ['가방','🎒'], ['나비','🦋'], ['다람쥐','🐿️'], ['라면','🍜'], ['마늘','🧄'], ['바나나','🍌'], ['사과','🍎'],
  ['아기','👶'], ['자동차','🚗'], ['차','🚙'], ['카메라','📷'], ['타요 버스','🚌'], ['파인애플','🍍'], ['하마','🦛'],
];
const HANGUL_INITIAL_INDEX = [0,2,3,5,6,7,9,11,12,14,15,16,17,18];
const HANGUL_SYLLABLE_ITEMS = HANGUL_ITEMS.map((c, i)=>({
  glyph: String.fromCharCode(0xAC00 + HANGUL_INITIAL_INDEX[i] * 588),
  word: HANGUL_SYLLABLE_WORDS[i][0], emoji: HANGUL_SYLLABLE_WORDS[i][1],
  strokes: nsSyllableStrokes(c.strokes),
}));
// 거너더 / 고노도 / 구누두: 같은 자음 14개에 모음만 바꾼 묶음(유니코드 중성 번호 ㅓ=4, ㅗ=8, ㅜ=13).
const HANGUL_VOWEL_SETS = {
  syl_eo: { vowel:'eo', medial:4,  label:'거 너 더 러' },
  syl_o:  { vowel:'o',  medial:8,  label:'고 노 도 로' },
  syl_u:  { vowel:'u',  medial:13, label:'구 누 두 루' },
};
const HANGUL_VARIANT_ITEMS = {};
Object.entries(HANGUL_VOWEL_SETS).forEach(([key, v])=>{
  HANGUL_VARIANT_ITEMS[key] = HANGUL_ITEMS.map((c, i)=>({
    glyph: String.fromCharCode(0xAC00 + HANGUL_INITIAL_INDEX[i] * 588 + v.medial * 28),
    strokes: nsSyllableStrokes(c.strokes, v.vowel),
  }));
});
// 이름 쓰기: 미리 정해 둔 이름(김율·김온)과, 보호자가 설정에 적는 "내 이름"(받침 있는 글자도 가능).
const NS_PRESET_NAMES = { name_yul: '김율', name_on: '김온' };
function nsNameText(set){
  set = set || ns.settings.hangulSet;
  return NS_PRESET_NAMES[set] || (set === 'name' ? String(ns.settings.childName || '') : '');
}
function nsNameChars(set){
  return Array.from(nsNameText(set)).filter(ch=>{ const c = ch.charCodeAt(0); return c >= 0xAC00 && c <= 0xD7A3; }).slice(0, 5);
}
function nsIsNameSet(set){ return set === 'name' || !!NS_PRESET_NAMES[set]; }
// 한글 모음 10개(ㅏ~ㅣ). 획순은 국어 교과서 순서: 세로획 모음(ㅏ ㅑ ㅣ)은 세로획 먼저,
// ㅓ ㅕ는 짧은 가로획 먼저, ㅗ ㅛ는 짧은 세로획 먼저 긋고 긴 가로획, ㅜ ㅠ는 긴 가로획 먼저.
const HANGUL_VOWEL_ITEMS = [
  { glyph:'ㅏ', name:'아', word:'아기', emoji:'👶', strokes:[ L([140,90],[140,330]), L([140,210],[215,210]) ] },
  { glyph:'ㅑ', name:'야', word:'야구', emoji:'⚾', strokes:[ L([140,90],[140,330]), L([140,170],[215,170]), L([140,250],[215,250]) ] },
  { glyph:'ㅓ', name:'어', word:'어부', emoji:'🎣', strokes:[ L([85,210],[160,210]), L([160,90],[160,330]) ] },
  { glyph:'ㅕ', name:'여', word:'여우', emoji:'🦊', strokes:[ L([85,170],[160,170]), L([85,250],[160,250]), L([160,90],[160,330]) ] },
  { glyph:'ㅗ', name:'오', word:'오리', emoji:'🦆', strokes:[ L([150,130],[150,250]), L([65,250],[235,250]) ] },
  { glyph:'ㅛ', name:'요', word:'요리', emoji:'🍳', strokes:[ L([115,140],[115,250]), L([185,140],[185,250]), L([65,250],[235,250]) ] },
  { glyph:'ㅜ', name:'우', word:'우유', emoji:'🥛', strokes:[ L([65,170],[235,170]), L([150,170],[150,300]) ] },
  { glyph:'ㅠ', name:'유', word:'유령', emoji:'👻', strokes:[ L([65,170],[235,170]), L([115,170],[115,300]), L([185,170],[185,300]) ] },
  { glyph:'ㅡ', name:'으', word:'으르렁', emoji:'🐯', strokes:[ L([65,210],[235,210]) ] },
  { glyph:'ㅣ', name:'이', word:'이빨', emoji:'🦷', strokes:[ L([150,90],[150,330]) ] },
];

// ---- 받침 있는 글자의 획순 만들기 ----
// 완성형 글자(예: 김)를 초성·중성·종성(ㄱ+ㅣ+ㅁ)으로 나눈 뒤, 이미 있는 자모 획 데이터를 글자 안의
// 각 자리(왼쪽 위/오른쪽/아래 등)에 맞게 줄여 배치합니다. 쓰는 순서는 초성 → 중성 → 종성입니다.
// 겹자음(ㄲ·ㄳ 등)이나 겹모음(ㅐ·ㅘ 등)처럼 획 데이터가 없는 글자는 null → 글꼴 안내선으로 대신합니다.
const NS_CHOSEONG = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const NS_JUNGSEONG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const NS_JONGSEONG = ' ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ';
const NS_VERTICAL_VOWELS = 'ㅏㅑㅓㅕㅣ', NS_HORIZONTAL_VOWELS = 'ㅗㅛㅜㅠㅡ';
// 글자 안 자리(300x420 캔버스 기준 [왼쪽, 위, 오른쪽, 아래])
const NS_SYLLABLE_BOXES = {
  vertical:        { initial:[45, 90, 170, 330], vowel:[185, 70, 265, 350] },
  verticalFinal:   { initial:[45, 62, 165, 212], vowel:[182, 52, 258, 238], final:[70, 258, 232, 368] },
  horizontal:      { initial:[85, 62, 215, 200], vowel:[45, 215, 255, 322] },
  horizontalFinal: { initial:[95, 46, 205, 140], vowel:[45, 152, 255, 238], final:[75, 258, 225, 368] },
};
function nsJamoStrokes(ch){
  const c = HANGUL_ITEMS.find(it=> it.glyph === ch) || HANGUL_VOWEL_ITEMS.find(it=> it.glyph === ch);
  return c ? c.strokes : null;
}
// 자모 획들을 상자 안에 맞춰 옮깁니다(가로나 세로 폭이 0인 획, 예: ㅣ·ㅡ는 상자 가운데에 둠).
function nsFitStrokes(strokes, box){
  const pts = strokes.flatMap(st=> st.pts);
  const xs = pts.map(p=>p[0]), ys = pts.map(p=>p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const [bx0, by0, bx1, by1] = box;
  const mapX = x1 - x0 < 1 ? ()=> (bx0 + bx1) / 2 : (x)=> bx0 + (x - x0) / (x1 - x0) * (bx1 - bx0);
  const mapY = y1 - y0 < 1 ? ()=> (by0 + by1) / 2 : (y)=> by0 + (y - y0) / (y1 - y0) * (by1 - by0);
  return strokes.map(st=> ({ kind: st.kind, pts: st.pts.map(([x, y])=> [mapX(x), mapY(y)]) }));
}
function nsComposeSyllableStrokes(ch){
  const code = ch.charCodeAt(0) - 0xAC00;
  if(code < 0 || code > 11171) return null;
  const ini = NS_CHOSEONG[Math.floor(code / 588)], med = NS_JUNGSEONG[Math.floor((code % 588) / 28)], fin = NS_JONGSEONG[code % 28].trim();
  const vertical = NS_VERTICAL_VOWELS.includes(med), horizontal = NS_HORIZONTAL_VOWELS.includes(med);
  if(!vertical && !horizontal) return null;
  const iniS = nsJamoStrokes(ini), medS = nsJamoStrokes(med), finS = fin ? nsJamoStrokes(fin) : [];
  if(!iniS || !medS || !finS) return null;
  const boxes = NS_SYLLABLE_BOXES[(vertical ? 'vertical' : 'horizontal') + (fin ? 'Final' : '')];
  return nsFitStrokes(iniS, boxes.initial).concat(nsFitStrokes(medS, boxes.vowel), fin ? nsFitStrokes(finS, boxes.final) : []);
}

// 한글공부에서 배울 글자 묶음: syllable(가나다라, 기본) / consonant(ㄱㄴㄷ) / vowel(ㅏㅑㅓ) / 이름(김율·김온·내 이름)
function nsHangulSet(){
  const v = ns.settings.hangulSet;
  if(v === 'consonant' || v === 'vowel' || HANGUL_VOWEL_SETS[v]) return v;
  if(nsIsNameSet(v) && nsNameChars(v).length) return v;
  return 'syllable';
}
function nsHangulJamoItems(){ return nsHangulSet() === 'vowel' ? HANGUL_VOWEL_ITEMS : HANGUL_ITEMS; }
// 학습 기록/획 캐시 키 - 묶음마다 따로 기록합니다(예전 ㄱㄴㄷ 기록은 'hangul' 그대로 유지).
function nsRecordKey(){
  if(ns.subject === 'english') return nsEnglishLower() ? 'english_lower' : 'english';
  if(ns.subject !== 'hangul') return ns.subject;
  const set = nsHangulSet();
  if(set === 'consonant') return 'hangul';
  if(set === 'vowel') return 'hangul_vowel';
  if(set === 'name') return 'hangul_name';
  if(NS_PRESET_NAMES[set]) return 'hangul_' + set;
  return set === 'syllable' ? 'hangul_syllable' : 'hangul_' + set;
}

// 공부모드 보상은 과목과 상관없이 같은 화면·같은 영상을 씁니다.
const NS_REWARD_TITLE = '🎉 오늘 공부 다 했어요! 🎉';

// 과목별 정보. items(key 목록)와 item(key) → {glyph, chips, speakText, speakLang, prompt, strokes}
const STUDY_SUBJECTS = {
  number: {
    title:'🔢 숫자공부',
    keys(){ const out=[]; for(let i=ns.settings.rangeMin;i<=ns.settings.rangeMax;i++) out.push(i); return out.length?out:[0]; },
    // 범위 안의 숫자를 한 번씩은 다 배우도록 목표 개수를 범위 크기에 맞춥니다(너무 적으면 최소 5번).
    target(){ return Math.max(5, this.keys().length); },
    item(n){
      const native = NS_NATIVE_NAMES[n], sino = NS_SINO_NAMES[n];
      if(n > 10){
        return {
          glyph: String(n), count: n,
          chips: [`<span class="ns-name-chip">${native}</span>`, `<span class="ns-name-chip alt">${sino}</span>`],
          speakText: `숫자 ${native}, 또는 ${sino}${nsCopula(sino)}.`, speakLang:'ko-KR',
          promptWord: nsPickPromptWord(n), accept: [native, sino, String(n)].concat(n === 0 ? ['공'] : []).filter(Boolean), quizSay: native,
          strokes: nsTwoDigitStrokes(n), demoWidth: 8, guideWidth: 24,
        };
      }
      return {
        glyph: String(n), useFontGuide: true, count: n, quizSay: native || sino,
        chips: [native ? `<span class="ns-name-chip">${native}</span>` : '', `<span class="ns-name-chip alt">${sino}</span>`],
        // 숫자 자체는 읽지 않고(기기 TTS가 "2."를 제멋대로 읽는 문제) 이름만 읽어줍니다.
        speakText: native ? `숫자 ${native}, 또는 ${sino}${nsCopula(sino)}.` : `숫자 ${sino}${nsCopula(sino)}.`, speakLang:'ko-KR',
        promptWord: nsPickPromptWord(n),
        strokes: NS_DIGIT_STROKES[n] || NS_DIGIT_STROKES[0], strokeKind:'smooth',
        demoWidth: n === 10 ? 7 : 10,
      };
    },
  },
  hangul: {
    title:'가나다 한글공부',
    keys(){
      const set = nsHangulSet();
      if(nsIsNameSet(set)) return nsNameChars().map((_,i)=>i);
      return (set === 'vowel' ? HANGUL_VOWEL_ITEMS : HANGUL_ITEMS).map((_,i)=>i);
    },
    // 묶음을 두 번에 나눠 배움(가나다/자음 14개 → 7개씩, 모음 10개 → 5개씩. 순서 모드는 다음에 이어서)
    target(){ return nsIsNameSet(nsHangulSet()) ? this.keys().length : Math.ceil(this.keys().length / 2); },
    item(i){
      const set = nsHangulSet();
      if(nsIsNameSet(set)){
        // 이름 글자: 자모 획을 조합해 획순(쓰는 법 애니메이션)을 만듭니다. 조합할 수 없는 글자
        // (겹자음·겹모음)만 글꼴 모양을 안내선으로 쓰고 쓰는 법 애니메이션은 건너뜁니다.
        const chars = nsNameChars(), ch = chars[i] || chars[0], full = chars.join('');
        const composed = nsComposeSyllableStrokes(ch);
        const who = NS_PRESET_NAMES[set] ? full.slice(1) : '';   // 김율 → "율이", 김온 → "온이"
        const base = {
          glyph: ch,
          chips: [`<span class="ns-name-chip">${escapeHtml(ch)}</span>`, `<span class="ns-name-chip alt">✍️ ${escapeHtml(full)}</span>`],
          speakText: who ? `${ch}. ${who}${nsHasBatchim(who) ? '이' : ''} 이름 ${full}의 ${ch}${nsCopula(ch)}.` : `${ch}. 내 이름 ${full}의 ${ch}${nsCopula(ch)}.`,
          speakLang:'ko-KR', promptWord: ch,
        };
        return composed ? Object.assign(base, { strokes: composed, demoWidth: 9, guideWidth: 24 })
                        : Object.assign(base, { useFontGuide: true, noDemo: true, strokes: [] });
      }
      if(HANGUL_VOWEL_SETS[set]){
        const sy = HANGUL_VARIANT_ITEMS[set][i];
        return {
          glyph: sy.glyph,
          chips: [`<span class="ns-name-chip">${sy.glyph}</span>`],
          speakText: `${sy.glyph}.`, speakLang:'ko-KR',
          promptWord: sy.glyph,
          strokes: sy.strokes, demoWidth: 12,
        };
      }
      if(set === 'syllable'){
        const sy = HANGUL_SYLLABLE_ITEMS[i];
        return {
          glyph: sy.glyph,
          chips: [`<span class="ns-name-chip">${sy.glyph}</span>`, `<span class="ns-name-chip alt">${sy.emoji} ${sy.word}</span>`],
          speakText: `${sy.glyph}. ${sy.word} 할 때 ${sy.glyph}${nsCopula(sy.glyph)}.`, speakLang:'ko-KR',
          promptWord: sy.glyph,
          strokes: sy.strokes, demoWidth: 12,
        };
      }
      const it = nsHangulJamoItems()[i];
      return {
        glyph: it.glyph,
        chips: [`<span class="ns-name-chip">${it.name}</span>`, `<span class="ns-name-chip alt">${it.emoji} ${it.word}</span>`],
        speakText: `${it.name}. ${it.word} 할 때 ${it.name}${nsCopula(it.name)}.`, speakLang:'ko-KR',
        promptWord: it.name,
        strokes: it.strokes, demoWidth: 12,
      };
    },
  },
  english: {
    title:'🔤 영어공부',
    keys(){ return ENGLISH_ITEMS.map((_,i)=>i); },
    target(){ return 7; },
    item(i){
      // 글자 이름만 미국식 발음(en-US)으로 들려줍니다. 낱말(D → Dog)은 화면에도 소리에도 나오지 않습니다.
      const it = ENGLISH_ITEMS[i], lower = nsEnglishLower(), lo = it.glyph.toLowerCase();
      return {
        glyph: lower ? lo : it.glyph, quizSay: it.glyph, quizLang:'en-US',
        chips: [`<span class="ns-name-chip">${it.glyph} ${lo}</span>`],
        speakText: it.glyph, speakLang:'en-US',
        promptWord: it.glyph, promptLang:'en-US', accept: nsLetterAccept(it.glyph),
        strokes: lower ? ENGLISH_LOWER_STROKES[lo] : it.strokes, demoWidth: 12,
      };
    },
  },
};

// Catmull-Rom 스플라인으로 waypoint 사이를 촘촘한 점들로 채웁니다(직선 연결이 아니라 곡선으로 이어짐).
function nsCatmullRomSample(points, samplesPerSeg){
  samplesPerSeg = samplesPerSeg || 14;
  if(points.length < 2) return points.slice();
  const out = [];
  const n = points.length;
  for(let i=0; i<n-1; i++){
    const p0 = points[i-1] || points[i];
    const p1 = points[i];
    const p2 = points[i+1];
    const p3 = points[i+2] || p2;
    for(let s=0; s<samplesPerSeg; s++){
      const t = s/samplesPerSeg, t2 = t*t, t3 = t2*t;
      const x = 0.5*((2*p1[0]) + (-p0[0]+p2[0])*t + (2*p0[0]-5*p1[0]+4*p2[0]-p3[0])*t2 + (-p0[0]+3*p1[0]-3*p2[0]+p3[0])*t3);
      const y = 0.5*((2*p1[1]) + (-p0[1]+p2[1])*t + (2*p0[1]-5*p1[1]+4*p2[1]-p3[1])*t2 + (-p0[1]+3*p1[1]-3*p2[1]+p3[1])*t3);
      out.push([x,y]);
    }
  }
  out.push(points[n-1]);
  return out;
}
// 직선 획은 모서리(꺾이는 곳)가 둥글게 뭉개지지 않도록 구간마다 일정 간격으로 점을 채웁니다.
function nsLinearSample(points, spacing){
  spacing = spacing || 6;
  const out = [];
  for(let i=0;i<points.length-1;i++){
    const a = points[i], b = points[i+1];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0]-a[0], b[1]-a[1]) / spacing));
    for(let k=0;k<n;k++) out.push([a[0]+(b[0]-a[0])*k/n, a[1]+(b[1]-a[1])*k/n]);
  }
  out.push(points[points.length-1]);
  return out;
}
function nsStrokeLength(points){
  let len = 0;
  for(let i=1;i<points.length;i++) len += Math.hypot(points[i][0]-points[i-1][0], points[i][1]-points[i-1][1]);
  return len;
}
const nsStrokePathCache = new Map();
function nsGetStrokes(){
  const cacheKey = nsRecordKey() + ':' + ns.current;
  if(nsStrokePathCache.has(cacheKey)) return nsStrokePathCache.get(cacheKey);
  const it = nsItem();
  const dense = it.strokes.map(st=>{
    if(Array.isArray(st)) return nsCatmullRomSample(st, 14); // 숫자 데이터(점 배열)는 곡선 획
    return st.kind === 'line' ? nsLinearSample(st.pts) : nsCatmullRomSample(st.pts, 14);
  });
  nsStrokePathCache.set(cacheKey, dense);
  return dense;
}

let ns = {
  subject: 'number',
  settings: { rangeMin:0, rangeMax:10, micMode:'every', mode:'sequential', hangulSet:'syllable', englishSet:'upper', childName:'', quiz:true, judge:true },
  session: { completed:0 },
  current: null,
  stage: 'reveal',
  traceRound: 0,
  _traceMask: null,
  _drawCtx: null,
  _micOpen: null,    // 열려 있는(또는 여는 중인) 마이크 스트림 Promise
  _micCtx: null,
  _recogCancel: null,
  _micRAF: null,
  _micRun: 0,        // 마이크 사용 순번: 멈추거나 다시 시작하면 올라가서, 늦게 도착한 예전 결과를 버립니다
  _speakTries: 0,    // 이번 따라쓰기에서 발음이 안 맞은 횟수
};
function nsSubject(){ return STUDY_SUBJECTS[ns.subject] || STUDY_SUBJECTS.number; }
function nsItem(){ return nsSubject().item(ns.current); }
function nsSessionTarget(){ return nsSubject().target(); }

function nsLoadSettings(){
  try{
    const raw = localStorage.getItem(NS_STORAGE_KEY);
    if(!raw) return;
    const p = JSON.parse(raw);
    if(p && p.settings){
      Object.assign(ns.settings, p.settings);
      // 예전 설정(micGateOn: true/false)을 새 3단계 설정으로 옮깁니다.
      if(typeof p.settings.micGateOn === 'boolean' && !p.settings.micMode) ns.settings.micMode = p.settings.micGateOn ? 'every' : 'off';
      delete ns.settings.micGateOn;
    }
  }catch(e){ /* 손상된 설정은 무시하고 기본값으로 시작 */ }
}
function nsSaveSettings(){
  try{ localStorage.setItem(NS_STORAGE_KEY, JSON.stringify({settings: ns.settings})); }catch(e){}
}

// ---- 학습 기록: 과목별로 글자마다 몇 번 끝냈는지 + 마지막으로 배운 글자(순서 모드 이어하기) ----
let nsRecords = { number:{}, hangul:{}, hangul_syllable:{}, hangul_vowel:{}, english:{}, last:{} };  // 다른 묶음(hangul_syl_eo, english_lower 등)은 처음 배울 때 만들어집니다
function nsLoadRecords(){
  try{
    const p = JSON.parse(localStorage.getItem(NS_RECORDS_KEY) || 'null');
    if(p) nsRecords = Object.assign({ number:{}, hangul:{}, hangul_syllable:{}, hangul_vowel:{}, english:{}, last:{} }, p);
  }catch(e){}
}
function nsSaveRecords(){
  try{ localStorage.setItem(NS_RECORDS_KEY, JSON.stringify(nsRecords)); }catch(e){}
}
function nsMarkLearned(){
  const key = nsRecordKey();
  const rec = nsRecords[key] || (nsRecords[key] = {});
  rec[ns.current] = (rec[ns.current] || 0) + 1;
  nsRecords.last[key] = ns.current;
  nsSaveRecords();
}
function renderNsStickers(){
  const row = document.getElementById('nsStickerRow');
  if(!row) return;
  const subj = nsSubject();
  const rec = nsRecords[nsRecordKey()] || {};
  row.innerHTML = subj.keys().map(k=>{
    const glyph = subj.item(k).glyph;
    const cnt = rec[k] || 0;
    return `<span class="ns-sticker${cnt?' done':''}" title="${cnt}번 완료">${glyph}</span>`;
  }).join('');
}

// 한글공부 화면의 바로가기: 가나다 / 김율 / 김온 이름 쓰기를 설정 창 없이 바로 바꿉니다.
const NS_QUICK_SETS = [ ['syllable', '가나다'], ['name_yul', '✍️ 김율'], ['name_on', '✍️ 김온'] ];
function renderNsQuickSets(){
  const row = document.getElementById('nsQuickSets');
  if(!row) return;
  if(ns.subject !== 'hangul'){ row.hidden = true; row.innerHTML = ''; return; }
  row.hidden = false;
  const cur = nsHangulSet();
  row.innerHTML = NS_QUICK_SETS.map(([k, label])=> `<button class="ns-quick-btn${cur === k ? ' active' : ''}" data-set="${k}" aria-pressed="${cur === k}">${label}</button>`).join('');
  row.querySelectorAll('.ns-quick-btn').forEach(b=> b.addEventListener('click', ()=> nsSwitchHangulSet(b.dataset.set)));
}
function nsSwitchHangulSet(set){
  if(nsHangulSet() === set) return;
  ns.settings.hangulSet = set;
  nsSaveSettings();
  nsStrokePathCache.clear();
  const last = nsRecords.last[nsRecordKey()];
  ns.current = (last === undefined) ? null : last;
  ns.session = { completed:0 };
  playChime('pop');
  if(NS_PRESET_NAMES[set]) speak(`${NS_PRESET_NAMES[set]} 이름 쓰기`);
  else speak('가나다 글자 쓰기');
  updateNsProgress();
  renderNsStickers();
  renderNsQuickSets();
  nsNextNumber();
}
function openStudy(subject){
  ns.subject = STUDY_SUBJECTS[subject] ? subject : 'number';
  ns.session = { completed:0 };
  // 순서 모드는 지난번에 배운 다음 글자부터 이어서 시작합니다("항상 처음부터"면 첫 글자부터).
  const last = nsRecords.last[nsRecordKey()];
  ns.current = (last === undefined || ns.settings.mode === 'sequential_fresh') ? null : last;
  nsRollPromptMajority(); // 이번 세션에서 "하나/둘..."과 "일/이..." 중 어느 쪽을 더 자주 들려줄지 무작위로 정함
  document.getElementById('nsTitle').textContent = nsSubject().title;
  updateNsProgress();
  renderNsStickers();
  renderNsQuickSets();
  go('screen-numstudy');
  nsNextNumber();
}
function exitNumberStudy(){
  nsStopMic();
  nsDemoRunId++;
  const nativeTTS = nsNativeTTS();
  if(nativeTTS){ try{ nativeTTS.stop().catch(()=>{}); }catch(e){} }
  try{ speechSynthesis.cancel(); }catch(e){}
  clearTimeout(nsCelebrateTimer);
  go('screen-home');
}
function nsIsActive(){
  const el = document.getElementById('screen-numstudy');
  return !!(el && el.classList.contains('active'));
}

function updateNsProgress(){
  const fill = document.getElementById('nsProgressFill');
  const label = document.getElementById('nsProgressLabel');
  const target = nsSessionTarget();
  const pct = Math.min(100, (ns.session.completed / target) * 100);
  if(fill) fill.style.width = pct + '%';
  if(label) label.textContent = `${ns.session.completed} / ${target}`;
}

function nsPickNumber(){
  const keys = nsSubject().keys();
  if(ns.settings.mode === 'sequential' || ns.settings.mode === 'sequential_fresh'){
    // 순서 모드: 차례로 나오고, 끝까지 가면 다시 처음부터.
    const idx = keys.indexOf(ns.current);
    if(idx < 0 || idx >= keys.length-1) return keys[0];
    return keys[idx+1];
  }
  const choices = keys.filter(k=>k!==ns.current);
  const list = choices.length ? choices : keys;
  return list[Math.floor(Math.random()*list.length)];
}

function nsNextNumber(){
  if(!nsIsActive()) return;
  if(ns.session.completed >= nsSessionTarget()){ showNumberReward(); return; }
  ns.current = nsPickNumber();
  ns.traceRound = 0;
  nsGoStage('reveal');
}

function nsGoStage(stage){
  ns.stage = stage;
  nsDemoRunId++; // 다른 단계로 넘어가면 데모 애니메이션이 남아있던 캔버스에 계속 그리지 않도록 확실히 멈춤
  nsStopMic();
  const card = document.getElementById('nsStageCard');
  if(!card) return;
  card.dataset.stage = stage;
  if(stage==='reveal') card.innerHTML = nsRenderRevealStage();
  else if(stage==='demo') card.innerHTML = nsRenderDemoStage();
  else if(stage==='trace') card.innerHTML = nsRenderTraceStage();
  else if(stage==='quiz') card.innerHTML = nsRenderQuizStage();
  else if(stage==='celebrate') card.innerHTML = nsRenderCelebrateStage();
  nsWireStage(stage);
}

// ---------------- 1단계: 글자 보여주기 + 발음 듣기 ----------------
function nsRenderRevealStage(){
  const it = nsItem();
  return `
    <div class="ns-number-display">${it.glyph}</div>
    <div class="ns-number-names">${it.chips.join('')}</div>
    ${it.count ? `<div class="ns-count-row" aria-label="${it.count}개">${Array.from({length:it.count}, (_,k)=>`<span style="animation-delay:${k*70}ms">🥚</span>`).join('')}</div>` : ''}
    <button class="pill alt ns-big-btn" id="nsPlaySound">🔊 소리 듣기 (다시 듣기)</button>
    <button class="pill ns-big-btn" id="nsToDemo">${it.noDemo ? '다음: 써보기 ✍️' : '다음: 쓰는 법 보기 ✏️'}</button>
  `;
}
// 음성 이름으로 성별을 짐작합니다(기기마다 이름 규칙이 달라서, 알아볼 수 있는 이름만 맞춤).
// 안드로이드는 음성 구분 이름(voiceURI)으로 짐작합니다: 구글 TTS ko-kr-x-ism·kob = 여성, koc·kod = 남성,
// 삼성 TTS SMTf = 여성, SMTm = 남성. (기기·버전마다 다를 수 있어 어디까지나 '짐작'입니다)
const NS_FEMALE_VOICE_RE = /female|여성|여자|yuna|heami|sunhi|seoyeon|sora|jimin|yujin|x-ism|x-kob|smtf/i;
const NS_MALE_VOICE_RE = /(^|[^e])male|남성|남자|injoon|hyunsu|minsu|jihun|x-koc|x-kod|smtm/i;
function nsMatchGender(list, gender, nameOf){
  if(!gender) return null;
  const re = gender === 'female' ? NS_FEMALE_VOICE_RE : NS_MALE_VOICE_RE;
  return list.find(v => re.test(nameOf(v) || '')) || null;
}
// 영어는 미국 음성만 씁니다. 예전엔 "en"으로 시작하는 첫 음성을 골라서 호주·인도·영국식 음성이 걸리기도 했습니다.
// 미국 음성이 목록에 없으면 음성을 지정하지 않고 언어(en-US)만 넘겨 기기 기본 미국 음성에 맡깁니다.
const NS_ENGLISH_VOICE = { pitch:1, rate:1 };
const NS_US_VOICE_ORDER = [/x-tpf|x-sfg|samantha|google us english|aria|jenny|ava/i, /x-iob|x-iog|x-tpc|smtf/i];
function nsLangMatches(voiceLang, lang){
  const v = String(voiceLang || '').toLowerCase().replace('_', '-'), want = (lang || 'ko-KR').toLowerCase();
  return want.startsWith('en') ? v.startsWith(want) : v.startsWith(want.slice(0,2));
}
function nsSortUS(list, lang){
  if(!/^en/i.test(lang || '')) return list;
  const score = v => {
    const i = NS_US_VOICE_ORDER.findIndex(re => re.test((v.voiceURI || '') + ' ' + (v.name || '')));
    return (v.localService === false ? 10 : 0) + (i < 0 ? NS_US_VOICE_ORDER.length : i);
  };
  return list.slice().sort((a, b)=> score(a) - score(b));
}
function nsPickVoice(lang, gender, variant){
  try{
    const voices = nsSortUS((speechSynthesis.getVoices() || []).filter(v => nsLangMatches(v.lang, lang)), lang);
    if(!voices.length) return null;
    // 여성 친구는 여성 음성들 중에서, 나머지는 전체 음성 중에서 variant 번째를 써서 친구마다 목소리가 달라지게 합니다.
    const gendered = gender ? voices.filter(v => (gender === 'female' ? NS_FEMALE_VOICE_RE : NS_MALE_VOICE_RE).test(v.name + ' ' + v.voiceURI)) : [];
    const list = gendered.length ? gendered : voices;
    return list[(variant || 0) % list.length];
  }catch(e){ return null; }
}
// 안드로이드 웹뷰는 Web Speech API(speechSynthesis)가 아예 없거나 음성 목록이 비어 소리가 안
// 나는 경우가 흔해서, 앱(APK)으로 실행 중일 땐 안드로이드 시스템 TTS 네이티브 플러그인
// (@capacitor-community/text-to-speech)을 우선 쓰고, 일반 브라우저에서만 Web Speech API로 대체합니다.
function nsNativeTTS(){
  try{ return (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform() && window.Capacitor.Plugins && window.Capacitor.Plugins.TextToSpeech) || null; }
  catch(e){ return null; }
}
// 기기에 같은 언어 음성이 여러 개면 친구마다 다른 음성을 고릅니다. 목록 조회는 한 번만 하고 캐시합니다.
// 예전엔 인터넷 기반 음성(localService:false)을 우선 골랐는데, 와이파이가 약하거나 그 음성 데이터가
// 아직 기기에 없으면 말하다가 오류가 나서 끊겼습니다. 이제는 기기에 설치된(local) 음성을 우선 쓰고,
// 한 번 오류가 난 음성은 이번 실행 동안 다시 쓰지 않습니다.
let nsNativeVoicesPromise = null;
const nsBadNativeVoices = new Set();
function nsLoadNativeVoices(nativeTTS){
  if(!nsNativeVoicesPromise){
    nsNativeVoicesPromise = nativeTTS.getSupportedVoices()
      .then(res => (res && res.voices) || [])
      .catch(() => []);
  }
  return nsNativeVoicesPromise;
}
// 한 언어의 음성 후보: 같은 목소리의 local/network 쌍은 하나로 합치고(local 우선), 오류 난 음성은 뺍니다.
function nsNativeVoicePool(voices, lang){
  const byBase = new Map();
  voices.forEach((v, idx)=>{
    if(!nsLangMatches(v.lang, lang) || nsBadNativeVoices.has(idx)) return;
    const base = String(v.voiceURI || idx).replace(/-(local|network)$/i, '');
    const cur = byBase.get(base);
    if(!cur || (cur.localService === false && v.localService !== false)) byBase.set(base, Object.assign({}, v, { idx }));
  });
  return nsSortUS(Array.from(byBase.values()), lang);
}
function nsPickFromPool(pool, gender, variant){
  if(!pool.length) return undefined;
  const nameOf = v => (v.voiceURI || '') + ' ' + (v.name || '');
  const gendered = gender ? pool.filter(v => (gender === 'female' ? NS_FEMALE_VOICE_RE : NS_MALE_VOICE_RE).test(nameOf(v))) : [];
  const list = gendered.length ? gendered : pool;
  return list[(variant || 0) % list.length].idx;
}
function nsGetPreferredNativeVoiceIndex(nativeTTS, lang, gender, variant){
  return nsLoadNativeVoices(nativeTTS).then(voices => nsPickFromPool(nsNativeVoicePool(voices, lang), gender, variant));
}
// 모바일 브라우저(특히 iOS Safari, 안드로이드 크롬)에서 소리가 안 나던 원인들:
//  ① 음성 목록이 늦게 채워질 때 setTimeout으로 기다렸다가 말해서, "터치한 그 순간"에 말하지 않아
//     브라우저가 소리를 막음 → 이제 목록을 기다리지 않고 즉시 말합니다(언어만 지정하면 기본 음성 사용).
//  ② cancel() 직후 바로 speak()하면 안드로이드 크롬이 새 문장까지 같이 취소해버림
//     (카드 이름 안내 → 곧바로 숫자 발음처럼 연달아 말할 때) → 말하는 중일 때만 취소하고 잠깐 뒤에 말합니다.
//  ③ 문장(utterance) 객체가 말하는 도중 메모리에서 정리되면 소리가 끊김 → 끝날 때까지 붙잡아 둡니다.
//  ④ iOS는 첫 소리를 반드시 터치 안에서 내야 이후에도 소리가 남 → 첫 터치 때 무음 문장으로 "잠금 해제".
let nsActiveUtterance = null;
let nsNoVoiceWarned = false;
// voice: 캐릭터별 목소리 {pitch, rate, gender} (없으면 기본 안내 목소리)
// 기기 음성의 높낮이(pitch)를 크게 바꾸면 사람 목소리가 아니라 떨리는 기계음처럼 들립니다.
// 그래서 캐릭터 설정값(CHARACTER_VOICES)이 극단적이어도 1.0 쪽으로 당겨서 자연스러운 범위
// (0.82~1.32)에 두고, 친구마다의 차이는 음성 종류(variant)와 말하는 속도(rate)로 더 크게 줍니다.
function nsVoiceParams(voice){
  const rate = 0.85 * ((voice && voice.rate) || 1);
  const pitch = 1 + (((voice && voice.pitch) || 1.05) - 1) * 0.55;
  return {
    rate: Math.max(0.66, Math.min(1.2, rate)),
    pitch: Math.max(0.82, Math.min(1.32, pitch)),
  };
}
function nsWebSpeakNow(text, lang, charVoice, onEnd){
  const u = new SpeechSynthesisUtterance(text);
  const voice = nsPickVoice(lang, charVoice && charVoice.gender, charVoice && charVoice.variant);
  if(voice) u.voice = voice;
  const vp = nsVoiceParams(charVoice);
  u.lang = lang; u.rate = vp.rate; u.pitch = vp.pitch;
  u.onend = ()=>{ if(nsActiveUtterance === u) nsActiveUtterance = null; if(onEnd) onEnd(); };
  u.onerror = (e)=>{
    if(nsActiveUtterance === u) nsActiveUtterance = null;
    const reason = e && e.error;
    if(reason === 'interrupted' || reason === 'canceled') return; // 다음 문장으로 넘어가며 끊긴 것은 정상
    if(reason === 'not-allowed') toast('화면을 한 번 누른 뒤 🔊 버튼을 눌러주세요');
    else if(!voice && !nsNoVoiceWarned){ nsNoVoiceWarned = true; toast('이 기기에 해당 언어 음성이 설치되어 있지 않은 것 같아요 🔇'); } // 화면마다 반복하지 않고 한 번만 안내
  };
  nsActiveUtterance = u;
  speechSynthesis.speak(u);
  // 일부 안드로이드 브라우저는 speak() 직후 멈춰있는 상태로 남는 버그가 있어 한 번 깨워줍니다.
  setTimeout(()=>{ try{ if(speechSynthesis.paused) speechSynthesis.resume(); }catch(e){} }, 150);
}
function nsWebSpeak(text, lang, charVoice, onEnd){
  if(!('speechSynthesis' in window)){
    toast('이 기기에서는 소리를 들려줄 수 없어요 🔇');
    return;
  }
  try{
    if(speechSynthesis.paused) speechSynthesis.resume();
    if(speechSynthesis.speaking || speechSynthesis.pending){
      speechSynthesis.cancel();
      setTimeout(()=>{ try{ nsWebSpeakNow(text, lang, charVoice, onEnd); }catch(e){} }, 120);
    } else {
      nsWebSpeakNow(text, lang, charVoice, onEnd);
    }
  }catch(e){ toast('소리 재생에 문제가 있었어요 🔇'); }
}
function nsUnlockWebSpeech(){
  try{
    if(!('speechSynthesis' in window) || nsNativeTTS()) return;
    speechSynthesis.getVoices(); // 음성 목록 미리 불러오기
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    speechSynthesis.speak(u);
  }catch(e){}
}
document.addEventListener('pointerdown', nsUnlockWebSpeech, { once:true, capture:true });
try{ if('speechSynthesis' in window) speechSynthesis.getVoices(); }catch(e){}

// 말하기 순번: 새 말을 시작할 때마다 1씩 올라갑니다. 늦게 끝난(또는 실패한) 예전 말이 지금 말을 방해하지 않게 합니다.
let nsSpeechSeq = 0;
const NS_RETRY_WINDOW_MS = 700;   // 이 시간 안에 실패했을 때만(=아직 거의 말하지 않았을 때만) 다른 음성으로 한 번 더 말함
// onEnd: 말이 끝까지 나왔을 때 한 번 불립니다(중간에 끊기거나 실패하면 불리지 않을 수 있음).
function nsSpeak(text, lang, charVoice, onEnd){
  lang = lang || 'ko-KR';
  if(!charVoice && lang === 'en-US') charVoice = NS_ENGLISH_VOICE;
  const seq = ++nsSpeechSeq;
  const nativeTTS = nsNativeTTS();
  if(nativeTTS){
    try{
      nativeTTS.stop().catch(()=>{});
      nsGetPreferredNativeVoiceIndex(nativeTTS, lang, charVoice && charVoice.gender, charVoice && charVoice.variant).then(voiceIdx=>{
        if(seq !== nsSpeechSeq) return;   // 음성 목록을 기다리는 사이 다른 말이 시작됐으면 이 말은 버림
        const vp = nsVoiceParams(charVoice || { pitch:1.1 });
        const opts = { text, lang, rate:vp.rate, pitch:vp.pitch, volume:1.0, category:'ambient' };
        if(voiceIdx !== undefined) opts.voice = voiceIdx;
        const t0 = Date.now();
        // 예전엔 말하다 실패하면(설치 안 된 음성, 끊긴 인터넷 음성 등) 같은 문장을 기본 음성으로 무조건 다시 말해서,
        // 다른 목소리가 잠깐 끼어들었다가 다음 말에 끊기는 "이상한 소리"가 났습니다. 이제는
        //  ① 그 사이 다른 말이 시작됐으면 다시 말하지 않고, ② 이미 한참 말하던 중이었으면 반복하지 않으며,
        //  ③ 실패한 음성은 이번 실행 동안 다시 고르지 않습니다.
        nativeTTS.speak(opts).then(()=>{ if(onEnd && seq === nsSpeechSeq) onEnd(); }, ()=>{
          if(opts.voice !== undefined) nsBadNativeVoices.add(opts.voice);
          if(seq !== nsSpeechSeq || Date.now() - t0 > NS_RETRY_WINDOW_MS) return;
          delete opts.voice;
          return nativeTTS.speak(opts).catch(()=>{
            if(seq !== nsSpeechSeq) return;
            if('speechSynthesis' in window) nsWebSpeak(text, lang, charVoice); else toast('소리 재생에 문제가 있었어요 🔇');
          });
        });
      });
    }catch(e){ nsWebSpeak(text, lang, charVoice, onEnd); }
    return;
  }
  nsWebSpeak(text, lang, charVoice, onEnd);
}
// 말하고 있던 소리를 멈춥니다(마이크를 켜기 전 등).
function nsStopSpeech(){
  nsSpeechSeq++;
  const nativeTTS = nsNativeTTS();
  if(nativeTTS){ try{ nativeTTS.stop().catch(()=>{}); }catch(e){} }
  try{ if('speechSynthesis' in window) speechSynthesis.cancel(); }catch(e){}
}
// 앱 곳곳의 음성 안내(카드 이름, 캐릭터 이름, 필드 이름 등). 아직 글을 못 읽는 아이를 위한
// 기능이라 기본으로 켜져 있고, 보호자 설정에서 끌 수 있습니다. 공부모드 발음은 항상 나옵니다.
const VOICE_GUIDE_KEY = 'gogodino_voice_guide_v1';
let voiceGuideOn = true;
try{ voiceGuideOn = localStorage.getItem(VOICE_GUIDE_KEY) !== '0'; }catch(e){}
// charVoice를 넘기면 그 캐릭터 목소리로 말합니다(voiceFor(캐릭터 id) 참고).
function speak(text, charVoice){
  if(!voiceGuideOn || !text) return;
  try{ nsSpeak(text, 'ko-KR', charVoice); }catch(e){}
}
// 한국어 조사 "이에요"/"예요"는 앞 낱말이 받침으로 끝나는지에 따라 달라집니다. 이걸 구분 안
// 하고 무조건 "이에요"를 붙이면 "오이에요", "구이에요"처럼 다른 낱말로 들려서, 마지막 글자의
// 받침 유무를 유니코드 계산으로 가려서 맞는 조사를 골라 붙입니다.
function nsHasBatchim(word){
  const ch = word[word.length - 1];
  const code = ch.charCodeAt(0);
  if(code < 0xAC00 || code > 0xD7A3) return true; // 한글 완성형 글자가 아니면 안전한 기본값
  return (code - 0xAC00) % 28 !== 0;
}
function nsCopula(word){
  return nsHasBatchim(word) ? '이에요' : '예요';
}
function nsSpeakNumber(){
  const it = nsItem();
  nsSpeak(it.speakText, it.speakLang);
}
// 마이크 단계 안내 음성 — 아이가 화면 글자를 아직 못 읽어도 무엇을 해야 하는지 귀로 알 수 있도록,
// 이 단계에 들어가면 자동으로 한 번 들려주고 "다시 듣기" 버튼으로 몇 번이든 다시 들을 수 있게 합니다.
// 숫자는 "하나/둘"(순우리말)과 "일/이"(한자어)를 대략 2:1로 섞어서 들려주는데, 어느 쪽이 더 자주
// 나올지는 세션을 시작할 때 한 번 무작위로 정해서 한 세션 안에서는 일관되게 씁니다.
let nsPromptMajority = 'native';
function nsRollPromptMajority(){
  nsPromptMajority = Math.random() < 0.5 ? 'native' : 'sino';
}
function nsPickPromptSystem(){
  const majorityWins = Math.random() < (2/3);
  return majorityWins ? nsPromptMajority : (nsPromptMajority === 'native' ? 'sino' : 'native');
}
function nsPickPromptWord(n){
  const native = NS_NATIVE_NAMES[n];
  const sino = NS_SINO_NAMES[n];
  let system = nsPickPromptSystem();
  if(system === 'native' && !native) system = 'sino'; // 0처럼 순우리말 이름이 없으면 한자어로 대체
  return system === 'native' ? native : sino;
}
function nsPromptLang(){ return nsItem().promptLang || 'ko-KR'; }
function nsTracePromptText(){
  return nsPromptLang() === 'en-US' ? `Say, ${ns._promptWord}!` : `${ns._promptWord}! 소리 내어 말해볼까요?`;
}
function nsSpeakTracePrompt(){
  // 안내가 끝나면 마이크를 미리 열어둬서, "말하기 시작"을 누르는 즉시 들을 수 있게 합니다.
  nsSpeak(nsTracePromptText(), nsPromptLang(), null, nsWarmMic);
}

// ---------------- 2단계: 쓰는 법 데모(애니메이션, 다시보기 가능) ----------------
const NS_DEMO_CANVAS_W = 300, NS_DEMO_CANVAS_H = 420;
// 쓰는 법 애니메이션의 연필. 예전엔 ✏️ 이모지를 돌려서 썼는데, 이모지는 기기마다 모양이 다르고
// 심 끝 위치를 알 수 없어서 선이 그려지는 곳과 연필 끝이 어긋났습니다. 심 끝이 정확히 (3,43)에
// 오도록 직접 그린 연필을 쓰고, CSS에서 그만큼 당겨서 심 끝 = 지금 그리는 점이 되게 합니다.
const NS_PENCIL_SVG = `<svg viewBox="0 0 46 46" aria-hidden="true"><g transform="translate(3,43) rotate(-45)">
  <polygon points="0,0 13,-6.5 13,6.5" fill="#f3c999"/>
  <polygon points="0,0 4.5,-2.3 4.5,2.3" fill="#2e2350"/>
  <rect x="13" y="-6.5" width="30" height="13" fill="#ffc53d"/>
  <rect x="13" y="-6.5" width="30" height="4.3" fill="#ffd970"/>
  <rect x="43" y="-6.5" width="4" height="13" fill="#b9b9c4"/>
  <rect x="47" y="-6.5" width="7" height="13" rx="2.5" fill="#ff8fab"/>
</g></svg>`;
function nsRenderDemoStage(){
  return `
    <div class="ns-demo-wrap">
      <canvas id="nsDemoCanvas" width="${NS_DEMO_CANVAS_W}" height="${NS_DEMO_CANVAS_H}"></canvas>
      <div class="ns-pencil" id="nsPencil">${NS_PENCIL_SVG}</div>
    </div>
    <button class="pill ghost ns-big-btn" id="nsReplayDemo">🔁 다시 보기</button>
    <button class="pill ns-big-btn" id="nsToTrace">나도 써볼래요! ✍️</button>
  `;
}
// 실제 획 순서 좌표를 따라 연필이 움직이면서 한 획씩 그려지고, 획이 끝나면 펜을 살짝 들었다가
// 다음 획 시작점에 내려놓는 것처럼 보이게 합니다.
let nsDemoRunId = 0;
function nsPlayStrokeAnim(canvasId, pencilId, opts){
  opts = opts || {};
  const canvas = document.getElementById(canvasId);
  if(!canvas) return;
  const runId = ++nsDemoRunId; // 다시보기를 연타해도 예전 애니메이션이 계속 겹쳐 그려지지 않도록
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const pencil = document.getElementById(pencilId);
  const strokes = nsGetStrokes();
  const lens = strokes.map(nsStrokeLength);
  const totalLen = lens.reduce((a,b)=>a+b,0) || 1;
  const totalDur = opts.totalDur || 1700;
  const strokeDurs = lens.map(l => Math.max(260, totalDur * (l/totalLen)));

  ctx.clearRect(0,0,W,H);
  // 데모 캔버스에는 연한 안내선을 먼저 깔아서 "어디에 쓰는지"가 함께 보이게 합니다.
  if(opts.withGuide) nsDrawGuide(ctx, W, H);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = opts.color || '#2e2350';
  ctx.lineWidth = nsItem().demoWidth || 10;
  if(pencil) pencil.style.opacity = '1';

  function placePencil(cx, cy){
    if(!pencil) return;
    const rect = canvas.getBoundingClientRect();
    const rw = rect.width || W, rh = rect.height || H;
    // 캔버스가 감싸는 상자 안에서 놓인 위치(offsetLeft/Top)까지 더해서, 연필 심 끝이 정확히
    // 지금 그리고 있는 점 위에 오게 합니다(예전엔 위로 20px 임의로 띄워 둬서 어긋났음).
    pencil.style.left = (canvas.offsetLeft + rw * (cx/W)) + 'px';
    pencil.style.top = (canvas.offsetTop + rh * (cy/H)) + 'px';
  }

  function playStroke(idx){
    if(runId !== nsDemoRunId || !nsIsActive()) return;
    if(idx >= strokes.length){
      if(pencil) setTimeout(()=>{ if(runId===nsDemoRunId) pencil.style.opacity = '0'; }, 300);
      if(runId === nsDemoRunId && opts.onDone) opts.onDone();
      return;
    }
    const pts = strokes[idx];
    if(!pts || pts.length === 0){ playStroke(idx+1); return; }
    const dur = strokeDurs[idx];
    placePencil(pts[0][0], pts[0][1]);
    const t0 = performance.now();
    function frame(t){
      if(runId !== nsDemoRunId || !nsIsActive()) return;
      // rAF가 넘겨주는 t가 첫 프레임에서 t0보다 이를 수 있어 음수 진행률이 되지 않게 0으로 고정합니다.
      const p = Math.max(0, Math.min(1, (t - t0) / dur));
      const idxF = p * (pts.length - 1);
      const i0 = Math.floor(idxF);
      const frac = idxF - i0;
      const cur = pts[Math.min(i0, pts.length-1)];
      const nxt = pts[Math.min(i0+1, pts.length-1)];
      const curX = cur[0] + (nxt[0]-cur[0])*frac;
      const curY = cur[1] + (nxt[1]-cur[1])*frac;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for(let k=1;k<=i0;k++) ctx.lineTo(pts[k][0], pts[k][1]);
      ctx.lineTo(curX, curY);
      ctx.stroke();
      placePencil(curX, curY);
      if(p < 1) requestAnimationFrame(frame);
      else setTimeout(()=> playStroke(idx+1), 180); // 획 사이에 펜을 살짝 드는 느낌의 짧은 정지
    }
    requestAnimationFrame(frame);
  }
  playStroke(0);
}
function nsPlayDemo(){
  nsEnsureGuideFont().then(()=> nsPlayStrokeAnim('nsDemoCanvas', 'nsPencil', { withGuide: !nsItem().useFontGuide }));
}
// 따라쓰기 화면에서 "쓰는법 다시보기"를 누르면, 안내선/그림 위에 겹쳐진 투명 캔버스에
// 잠깐 획순 애니메이션을 보여준 뒤 다시 지워서 원래 안내선+그린 그림이 보이게 합니다.
function nsPlayTraceDemo(){
  const overlay = document.getElementById('nsTraceDemoCanvas');
  if(!overlay) return;
  overlay.style.opacity = '1';
  nsPlayStrokeAnim('nsTraceDemoCanvas', 'nsTracePencil', {
    color: '#ff8f3c',
    onDone: ()=>{
      setTimeout(()=>{
        const c = document.getElementById('nsTraceDemoCanvas');
        if(c){ c.getContext('2d').clearRect(0,0,c.width,c.height); c.style.opacity = '0'; }
      }, 300);
    }
  });
}

// ---------------- 3단계: 안내선 따라쓰기 ----------------
// 마이크 확인 설정: every(매번) / once(글자마다 첫 번째에만) / off(끔)
function nsMicGateActive(){
  const m = ns.settings.micMode;
  if(m === 'off') return false;
  if(m === 'once') return ns.traceRound === 0;
  return true;
}
function nsRenderTraceStage(){
  const gateOn = nsMicGateActive();
  // 이번 회차에 화면/음성에서 쓸 낱말을 한 번만 뽑아둡니다(둘이 서로 다른 낱말을 말하면 안 되므로).
  ns._promptWord = nsItem().promptWord;
  ns._speakTries = 0;
  return `
    <div class="ns-trace-head">
      <div class="ns-trace-round">✍️ 따라쓰기 ${ns.traceRound+1} / ${NS_TRACE_REPEATS}</div>
      ${nsItem().noDemo ? '' : '<button class="pill ghost ns-mini-btn" id="nsTraceReplayDemo">🔁 쓰는법 보기</button>'}
    </div>
    ${gateOn ? `
    <div class="ns-mic-gate" id="nsMicGate">
      <div style="display:flex; align-items:center; gap:8px; justify-content:center;">
        <span>🎤 "${ns._promptWord}" 소리내어 말해볼까요?</span>
        <button class="pill ghost" id="nsRepeatPrompt" title="다시 듣기" aria-label="다시 듣기" style="padding:10px 14px; font-size:18px; line-height:1;">🔁</button>
      </div>
      <button class="pill alt ns-big-btn" id="nsMicBtn">🎙️ 말하기 시작</button>
      <div class="ns-mic-hint" id="nsMicHint"></div>
    </div>` : ''}
    <div class="ns-trace-wrap${gateOn ? ' gated' : ''}" id="nsTraceWrap">
      ${gateOn ? '<div class="ns-gate-cover" id="nsGateCover" role="button" aria-label="먼저 말하기를 눌러요"><span>🎙️ 먼저 말하기를 눌러요</span></div>' : ''}
      <canvas id="nsGuideCanvas" width="${NS_DEMO_CANVAS_W}" height="${NS_DEMO_CANVAS_H}"></canvas>
      <canvas id="nsDrawCanvas" width="${NS_DEMO_CANVAS_W}" height="${NS_DEMO_CANVAS_H}"></canvas>
      <canvas id="nsTraceDemoCanvas" width="${NS_DEMO_CANVAS_W}" height="${NS_DEMO_CANVAS_H}" style="position:absolute; top:0; left:0; opacity:0; pointer-events:none; transition:opacity .2s;"></canvas>
      <div class="ns-pencil" id="nsTracePencil">${NS_PENCIL_SVG}</div>
    </div>
    <div class="action-row ns-trace-actions">
      <button class="pill ghost ns-action-btn" id="nsClearTrace">↩️ 지우고 다시</button>
      <button class="pill alt ns-action-btn" id="nsCheckTrace">✅ 다 썼어요!</button>
    </div>
  `;
}
// 숫자 안내선은 진짜 글꼴(Jua)로 그리는데, 예전엔 글꼴이 다 받아지기 전에 그려서(첫 진입/오프라인)
// 기본 글꼴 모양이 나와 쓰는 법 애니메이션과 어긋날 수 있었습니다. 글꼴이 준비될 때까지
// (최대 2.5초) 기다린 뒤 그립니다.
function nsEnsureGuideFont(){
  if(!nsItem().useFontGuide || !document.fonts || !document.fonts.load) return Promise.resolve();
  return Promise.race([
    document.fonts.load(`bold 300px 'Jua'`, nsItem().glyph).catch(()=>{}),
    new Promise(r=> setTimeout(r, 2500)),
  ]);
}
function nsRenderGlyphGuide(ctx, W, H, text){
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let size = Math.floor(H * 0.82);
  ctx.font = `bold ${size}px 'Jua', sans-serif`;
  while(ctx.measureText(text).width > W * 0.86 && size > 40){
    size -= 6;
    ctx.font = `bold ${size}px 'Jua', sans-serif`;
  }
  ctx.fillStyle = 'rgba(46,35,80,.24)';
  ctx.fillText(text, W/2, H/2 + size*0.03);
  ctx.restore();
}
// 한글/영어 안내선: 획 데이터를 굵게 그려서 만듭니다(데모 애니메이션과 정확히 같은 모양).
function nsRenderStrokeGuide(ctx){
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(46,35,80,.2)';
  ctx.lineWidth = nsItem().guideWidth || 34;
  nsGetStrokes().forEach(pts=>{
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    for(let i=1;i<pts.length;i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
  });
  ctx.restore();
}
function nsDrawGuide(ctx, W, H){
  if(nsItem().useFontGuide) nsRenderGlyphGuide(ctx, W, H, nsItem().glyph);
  else nsRenderStrokeGuide(ctx);
}
async function nsSetupTraceCanvases(){
  await nsEnsureGuideFont();
  const guide = document.getElementById('nsGuideCanvas');
  const draw = document.getElementById('nsDrawCanvas');
  if(!guide || !draw) return;
  const W = guide.width, H = guide.height;

  const gctx = guide.getContext('2d');
  gctx.clearRect(0,0,W,H);
  nsDrawGuide(gctx, W, H);

  // 채점용 마스크: 방금 그린 안내선의 픽셀(알파값이 있는 칸)을 성글게 스캔해서 사용합니다.
  const maskPixels = [];
  const STEP = 6;
  const gdata = gctx.getImageData(0,0,W,H).data;
  for(let y=0; y<H; y+=STEP){
    for(let x=0; x<W; x+=STEP){
      if(gdata[(y*W+x)*4+3] > 15) maskPixels.push([x,y]);
    }
  }
  ns._traceMask = maskPixels;
  // "안내선 근처" 판정용: 안내선을 사방으로 조금씩 밀어 여러 번 겹쳐 그려서(팽창) 약 18px
  // 여유를 둔 영역을 만듭니다. 그린 선이 이 영역 밖에 많으면 마구 문지른 것으로 봅니다.
  const nearCanvas = document.createElement('canvas');
  nearCanvas.width = W; nearCanvas.height = H;
  const nctx = nearCanvas.getContext('2d');
  [6, 12, 18].forEach(r=>{
    for(let k=0; k<16; k++){
      const a = k * Math.PI / 8;
      nctx.drawImage(guide, Math.cos(a)*r, Math.sin(a)*r);
    }
  });
  nctx.drawImage(guide, 0, 0);
  const ndata = nctx.getImageData(0,0,W,H).data;
  const near = new Uint8Array(W*H);
  for(let i=0;i<W*H;i++) near[i] = ndata[i*4+3] > 8 ? 1 : 0;
  ns._traceNear = near;

  const dctx = draw.getContext('2d');
  dctx.clearRect(0,0,W,H);
  dctx.lineCap = 'round'; dctx.lineJoin = 'round';
  dctx.strokeStyle = '#ff6b81';
  dctx.lineWidth = 16;
  ns._drawCtx = dctx;

  // 예전엔 단계마다 window에 pointerup 리스너를 새로 붙이고 떼지 않아 계속 쌓였습니다.
  // 이제는 캔버스 자체에 포인터를 붙잡아(setPointerCapture) 캔버스 핸들러만으로 처리합니다.
  let drawing = false;
  function toLocal(e){
    const rect = draw.getBoundingClientRect();
    return [ (e.clientX-rect.left) * (W/rect.width), (e.clientY-rect.top) * (H/rect.height) ];
  }
  draw.onpointerdown = (e)=>{
    e.preventDefault(); drawing = true;
    try{ draw.setPointerCapture(e.pointerId); }catch(err){}
    const [x,y] = toLocal(e);
    dctx.beginPath(); dctx.moveTo(x,y); dctx.lineTo(x+0.1,y+0.1); dctx.stroke();
  };
  draw.onpointermove = (e)=>{
    if(!drawing) return; e.preventDefault();
    const [x,y] = toLocal(e);
    dctx.lineTo(x,y); dctx.stroke();
  };
  draw.onpointerup = draw.onpointercancel = ()=>{ drawing = false; };
}
// 채점: (1) 안내선을 얼마나 덮었는지(coverage)와 (2) 그린 선이 얼마나 안내선 근처에 있는지
// (precision)를 함께 봅니다. 예전엔 (1)만 봐서 캔버스 전체를 마구 문질러도 100%로 통과됐습니다.
function nsCheckTrace(){
  const draw = document.getElementById('nsDrawCanvas');
  if(!draw || !ns._traceMask || !ns._traceMask.length) return { coverage:0, precision:0 };
  const W = draw.width, H = draw.height;
  const data = draw.getContext('2d').getImageData(0,0,W,H).data;
  const RADIUS = 10;
  let hit = 0;
  ns._traceMask.forEach(([mx,my])=>{
    let found = false;
    for(let dy=-RADIUS; dy<=RADIUS && !found; dy+=6){
      for(let dx=-RADIUS; dx<=RADIUS && !found; dx+=6){
        const x = mx+dx, y = my+dy;
        if(x<0||y<0||x>=W||y>=H) continue;
        if(data[(Math.floor(y)*W+Math.floor(x))*4+3] > 40) found = true;
      }
    }
    if(found) hit++;
  });
  let ink = 0, inkNear = 0;
  for(let y=0; y<H; y+=4){
    for(let x=0; x<W; x+=4){
      if(data[(y*W+x)*4+3] > 40){
        ink++;
        if(ns._traceNear && ns._traceNear[y*W+x]) inkNear++;
      }
    }
  }
  return { coverage: hit / ns._traceMask.length, precision: ink ? inkNear/ink : 0 };
}
function nsWireTraceStage(){
  nsSetupTraceCanvases();
  const replayBtn = document.getElementById('nsTraceReplayDemo');
  if(replayBtn) replayBtn.addEventListener('click', nsPlayTraceDemo);
  if(nsMicGateActive()){
    const micBtn = document.getElementById('nsMicBtn');
    if(micBtn) micBtn.addEventListener('click', nsStartMicCheck);
    // 잠긴(흐린) 쓰기 칸을 누르면 왜 안 써지는지 알려주고 마이크 버튼을 통통 튀게 합니다.
    const cover = document.getElementById('nsGateCover');
    if(cover) cover.addEventListener('pointerdown', (e)=>{
      e.preventDefault();
      const mb = document.getElementById('nsMicBtn');
      if(mb){ mb.classList.remove('nudge'); void mb.offsetWidth; mb.classList.add('nudge'); }
      cover.classList.remove('nudge'); void cover.offsetWidth; cover.classList.add('nudge');
      speak('먼저 말하기 버튼을 눌러요');
    });
    const repeatBtn = document.getElementById('nsRepeatPrompt');
    if(repeatBtn) repeatBtn.addEventListener('click', ()=>{ nsStopMic(); nsMicIdle(); nsSpeakTracePrompt(); });
    // 글을 못 읽는 아이를 위해 이 단계에 들어오면 안내 음성을 자동으로 한 번 들려줍니다.
    nsSpeakTracePrompt();
  }
  document.getElementById('nsClearTrace').addEventListener('click', ()=>{
    const draw = document.getElementById('nsDrawCanvas');
    if(draw && ns._drawCtx) ns._drawCtx.clearRect(0,0,draw.width,draw.height);
  });
  document.getElementById('nsCheckTrace').addEventListener('click', ()=>{
    const { coverage, precision } = nsCheckTrace();
    if(coverage >= NS_TRACE_COVERAGE_PASS && precision >= NS_TRACE_PRECISION_PASS){
      ns.traceRound++;
      playChime('pop');
      if(ns.traceRound >= NS_TRACE_REPEATS){
        ns.session.completed++;
        nsMarkLearned();
        updateNsProgress();
        renderNsStickers();
        nsGoStage(nsQuizAvailable() ? 'quiz' : 'celebrate');
      } else {
        toast(`좋아요! (${Math.round(coverage*100)}%) 한 번 더 써볼까요!`);
        nsGoStage('trace');
      }
    } else if(coverage >= NS_TRACE_COVERAGE_PASS){
      toast('선 밖으로 너무 많이 나갔어요. 안내선을 따라 천천히 써볼까요?');
      nsSpeak('선을 따라 천천히 써볼까요?', 'ko-KR');
    } else {
      toast(`조금 더 진하게 따라 그려볼까요? (${Math.round(coverage*100)}%)`);
    }
  });
}

// ---------------- 말하기 확인 ----------------
// 음성 인식을 쓸 수 있으면(브라우저, 또는 GogoSpeech가 들어 있는 새 APK) 실제로 무슨 말을 했는지 판독하고,
// 쓸 수 없으면 마이크 음량이 문턱값을 넘는지("소리를 냈는지")만 확인합니다.
// 유아 발음은 인식기가 자주 놓치므로, 몇 번 안 맞아도 막히지 않도록 항상 통과 경로를 둡니다.
const NS_SPEAK_MAX_TRIES = 2;   // 한 번 안 맞으면 다시 들려주고, 두 번째엔 그냥 통과
// 글자 이름만 짧게 말하면 인식기는 비슷한 소리의 낱말로 적어주는 일이 많아서(D → "dee", C → "see") 함께 인정합니다.
const NS_LETTER_SOUNDS = {
  A:['a','ay','eh','hey'], B:['b','be','bee'], C:['c','see','sea','si'], D:['d','dee','di','the'], E:['e','ee'], F:['f','ef','eff'],
  G:['g','gee','jee','ji'], H:['h','aitch','age'], I:['i','eye','aye'], J:['j','jay'], K:['k','kay'], L:['l','el','ell','elle'],
  M:['m','em'], N:['n','en'], O:['o','oh','owe'], P:['p','pee','pea'], Q:['q','cue','queue','kew'], R:['r','are','ar'],
  S:['s','es','ess'], T:['t','tea','tee','ti'], U:['u','you','yu','ewe'], V:['v','vee'], W:['w','doubleu','doubleyou'],
  X:['x','ex'], Y:['y','why'], Z:['z','zee','zi'],
};
// 아이들이 흔히 섞어 내는(또는 인식기가 자주 헷갈리는) 비슷한 소리의 글자도 맞는 것으로 봅니다.
const NS_LETTER_NEAR = { B:'PVD', C:'SZ', D:'TBG', F:'S', G:'JDZ', J:'GZ', K:'J', L:'R', M:'N', N:'M', P:'BT', Q:'U', R:'L', S:'FXC', T:'DP', V:'B', X:'S', Z:'GCJ' };
function nsLetterAccept(g){ return [g].concat(Array.from(NS_LETTER_NEAR[g] || '')).flatMap(l=> NS_LETTER_SOUNDS[l]); }
// 한글 비교용: 유아가 구분해 내기 어려운 소리(가/까/카, 어/오, 으/우, 에/애 등)를 하나로 모아 느슨하게 비교합니다.
const NS_ONSET_FOLD = { 1:0, 15:0, 4:3, 16:3, 8:7, 17:7, 10:9, 13:12, 14:12 };   // ㄲㅋ→ㄱ ㄸㅌ→ㄷ ㅃㅍ→ㅂ ㅆ→ㅅ ㅉㅊ→ㅈ
const NS_VOWEL_FOLD = { 5:1, 7:3, 10:15, 11:15, 4:8, 6:12, 18:13 };               // ㅔ→ㅐ ㅖ→ㅒ ㅙㅚ→ㅞ ㅓ→ㅗ ㅕ→ㅛ ㅡ→ㅜ
function nsFoldHangul(str){
  return Array.from(str).map(ch=>{
    const c = ch.charCodeAt(0) - 0xAC00;
    if(c < 0 || c > 11171) return ch;
    const on = Math.floor(c / 588), vo = Math.floor((c % 588) / 28), co = c % 28;
    return String.fromCharCode(0xAC00 + (NS_ONSET_FOLD[on] ?? on) * 588 + (NS_VOWEL_FOLD[vo] ?? vo) * 28 + co);
  }).join('');
}
function nsDropCoda(str){   // 받침을 뺀 소리(둘 → 두)
  return Array.from(str).map(ch=>{ const c = ch.charCodeAt(0) - 0xAC00; return c < 0 || c > 11171 ? ch : String.fromCharCode(0xAC00 + c - c % 28); }).join('');
}
// 인식 결과 후보들 중 하나라도 목표 낱말과 비슷하게 들렸는지. 되풀이한 말("디 디 디"), 다른 말이 섞인 것,
// 받침을 빼먹은 것("두" → 둘)도 맞는 것으로 봅니다.
function nsSpeechMatches(matches, accept){
  const targets = Array.from(new Set(accept.flatMap(a=>{ const t = nsFoldHangul(String(a).toLowerCase()); return [t, nsDropCoda(t)]; })));
  const isRepeat = s => targets.some(t=> s.length % t.length === 0 && t.repeat(s.length / t.length) === s);
  return (matches || []).some(m=>{
    const words = String(m).toLowerCase().replace(/[^0-9a-z가-힣\s]/g, ' ').split(/\s+/).filter(Boolean);
    if(!words.length) return false;
    const read = words.map(w=> nsFoldHangul(w));
    // 인식기는 "오"를 "5"로 적기도 하므로, 숫자는 읽는 소리로 바꾼 것도 비교합니다.
    const spoken = words.map(w=> nsFoldHangul(/^\d+$/.test(w) ? (NS_SINO_NAMES[+w] || w) : w));
    if([read, spoken].some(ws=> ws.some(isRepeat) || isRepeat(ws.join('')))) return true;
    // 한글은 그 소리로 시작하는 말("가방" → 가)이나, 두 글자 이상이면 문장 속에 들어 있는 것("하나요" → 하나)도 인정.
    return targets.some(t=> /^[가-힣]+$/.test(t) && (spoken.some(w=> w.startsWith(t)) || (t.length >= 2 && spoken.join('').includes(t))));
  });
}

let nsRecogBroken = false;   // 인식 서비스가 안 되는 것을 확인하면 이번 실행 동안은 소리 크기 확인으로 대신합니다
let nsSpeechPlugin = null;
let nsMicGranted = false;    // 이번 실행에서 마이크를 연 적이 있음(웹뷰는 권한 조회가 정확하지 않아 따로 기억)
function nsRecognizerKind(){
  if(nsRecogBroken) return null;
  const cap = window.Capacitor;
  if(cap && cap.isNativePlatform && cap.isNativePlatform()){
    // 웹뷰에는 webkitSpeechRecognition이 있어도 동작하지 않으므로, 앱에서는 네이티브 플러그인만 씁니다.
    return cap.isPluginAvailable && cap.isPluginAvailable('GogoSpeech') ? 'native' : null;
  }
  return (window.SpeechRecognition || window.webkitSpeechRecognition) ? 'web' : null;
}
// 한 번 듣기. cb = { ready(), partial(후보들), done(후보들, 오류이름|null) }. 돌려주는 함수를 부르면 조용히 취소됩니다.
function nsRecognize(kind, lang, cb){
  let over = false;
  const call = (name, ...args)=>{ if(!over){ if(name === 'done') over = true; cb[name](...args); } };
  if(kind === 'native'){
    const plugin = nsSpeechPlugin || (nsSpeechPlugin = window.Capacitor.Plugins.GogoSpeech || window.Capacitor.registerPlugin('GogoSpeech'));
    const subs = [ plugin.addListener('ready', ()=> call('ready')), plugin.addListener('partial', r=> call('partial', r.matches)) ];
    const drop = ()=> subs.forEach(s=> Promise.resolve(s).then(h=> h.remove()).catch(()=>{}));
    plugin.listen({ lang }).then(r=>{ drop(); call('done', r.matches || [], r.error || null); }, ()=>{ drop(); call('done', [], 'unavailable'); });
    return ()=>{ if(over) return; over = true; plugin.cancel().catch(()=>{}); };
  }
  const rec = new (window.SpeechRecognition || window.webkitSpeechRecognition)();
  rec.lang = lang; rec.interimResults = true; rec.maxAlternatives = 5;
  rec.onaudiostart = ()=> call('ready');
  rec.onresult = (e)=>{
    const r = e.results[e.results.length - 1], list = Array.from(r).map(a=> a.transcript);
    if(r.isFinal) call('done', list, null); else call('partial', list);
  };
  rec.onerror = (e)=> call('done', [], e.error || 'error');
  rec.onend = ()=> call('done', [], 'no-speech');
  try{ rec.start(); }catch(e){ setTimeout(()=> call('done', [], 'unavailable'), 0); }
  return ()=>{ over = true; try{ rec.abort(); }catch(e){} };
}

function nsMicHint(text){ const h = document.getElementById('nsMicHint'); if(h) h.textContent = text; }
function nsMicIdle(){
  const b = document.getElementById('nsMicBtn');
  if(b){ b.disabled = false; b.classList.remove('listening'); b.textContent = '🎙️ 말하기 시작'; }
}
function nsMicListening(){
  const b = document.getElementById('nsMicBtn');
  if(b){ b.classList.add('listening'); b.textContent = '👂 지금 말해요!'; }
  nsMicHint('🎤 듣고 있어요');
}
function nsMicPass(text){
  nsMicHint(text);
  nsStopMic();
  playChime('pop');
  nsUnlockTrace();
}
function nsStartMicCheck(){
  const micBtn = document.getElementById('nsMicBtn');
  if(micBtn) micBtn.disabled = true;
  nsStopSpeech();   // 안내 음성이 마이크에 섞이지 않게 먼저 멈춤
  const kind = ns.settings.judge !== false ? nsRecognizerKind() : null;
  if(kind) nsStartSpeechJudge(kind); else nsStartVolumeCheck();
}

// ---- 실제 발음 판독 ----
function nsStartSpeechJudge(kind){
  nsStopMic();   // 미리 열어둔 마이크가 있으면 인식기에 양보
  const run = ns._micRun, it = nsItem(), accept = it.accept || [ns._promptWord];
  const alive = ()=> run === ns._micRun && nsIsActive();
  let ready = false, watchdog = null;
  nsMicHint('🎤 마이크를 켜고 있어요');
  // 인식기가 응답 없이 멈추면: 아예 시작을 못 했으면 음량 확인으로, 듣던 중이었으면 "못 들었어요"로 처리
  const arm = (ms)=>{ clearTimeout(watchdog); watchdog = setTimeout(()=>{ if(alive()) finish([], ready ? 'no-speech' : 'unavailable'); }, ms); };
  const finish = (matches, error)=>{
    clearTimeout(watchdog);
    if(!alive()) return;
    if(ns._recogCancel){ const c = ns._recogCancel; ns._recogCancel = null; c(); }
    if(nsSpeechMatches(matches, accept)){ nsMicPass('아주 잘했어요! 👍'); return; }
    if(error === 'not-allowed'){
      toast('마이크 권한이 꺼져 있어요! 그냥 써볼까요?');
      nsUnlockTrace();
      return;
    }
    if(error && error !== 'no-speech'){
      // 인터넷이 없거나 인식 서비스가 없는 기기: 이번엔 바로 음량 확인으로 이어서 진행
      // (취소됨·인식기가 잠깐 바쁨은 일시적인 것이라 다음번엔 다시 인식을 시도)
      if(!/^(aborted|error-5|error-8)$/.test(error)) nsRecogBroken = true;
      nsStartVolumeCheck();
      return;
    }
    ns._speakTries++;
    if(ns._speakTries >= NS_SPEAK_MAX_TRIES){ nsMicPass('괜찮아요, 이제 써볼까요!'); return; }
    nsMicIdle();
    const heard = matches && matches[0];
    nsMicHint(heard ? `"${heard}"(으)로 들렸어요. 잘 듣고 한 번 더 말해봐요!` : '잘 안 들렸어요. 한 번 더 말해봐요!');
    nsSpeakTracePrompt();
  };
  arm(kind === 'native' ? 20000 : 15000);   // 처음엔 권한 창에 답하는 시간까지 기다림
  ns._recogCancel = nsRecognize(kind, nsPromptLang(), {
    ready(){ if(!alive()) return; ready = true; nsMicListening(); arm(8000); },
    partial(m){ if(alive() && nsSpeechMatches(m, accept)) finish(m, null); },   // 말하는 도중에 맞으면 끝까지 안 기다림
    done: finish,
  });
}

// ---- 소리 크기만 확인 ----
// 에코 제거·잡음 제거를 켜면 안드로이드가 소리를 통화용 경로로 바꾸느라 마이크가 늦게 켜지고 안내 음성도 이상하게 들려서 모두 끕니다.
const NS_MIC_AUDIO = { echoCancellation:false, noiseSuppression:false, autoGainControl:false };
function nsOpenMic(){
  if(!ns._micOpen) ns._micOpen = navigator.mediaDevices.getUserMedia({ audio: NS_MIC_AUDIO });
  return ns._micOpen;
}
// 이미 허용한 기기에서만 미리 엽니다(누르지도 않았는데 권한 창이 뜨지 않게). 쓰기로 넘어가거나 화면을 나가면 꺼집니다.
function nsWarmMic(){
  if(ns.stage !== 'trace' || !document.getElementById('nsGateCover')) return;
  if(ns.settings.judge !== false && nsRecognizerKind()) return;
  if(!navigator.mediaDevices) return;
  const run = ns._micRun;
  const granted = nsMicGranted ? Promise.resolve(true)
    : navigator.permissions ? navigator.permissions.query({ name:'microphone' }).then(p=> p.state === 'granted') : Promise.resolve(false);
  granted.then(ok=>{
    if(!ok || run !== ns._micRun || !nsIsActive()) return;
    const open = nsOpenMic();
    open.catch(()=>{ if(ns._micOpen === open) ns._micOpen = null; });
  }).catch(()=>{});
}
function nsStartVolumeCheck(){
  if(!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia){
    toast('이 화면에서는 마이크를 쓸 수 없어요, 그냥 써볼까요!');
    nsUnlockTrace();
    return;
  }
  nsMicHint('🎤 마이크를 켜고 있어요');
  const run = ns._micRun, askedAt = performance.now();
  nsOpenMic().then(stream=>{
    nsMicGranted = true;
    if(run !== ns._micRun) return;   // 여는 사이 다른 단계로 넘어감(스트림은 nsStopMic이 정리)
    if(!nsIsActive()){ nsStopMic(); return; }
    let actx;
    try{ actx = ns._micCtx = new (window.AudioContext||window.webkitAudioContext)(); }
    catch(e){ nsStopMic(); toast('마이크를 쓸 수 없어요, 그냥 써볼까요!'); nsUnlockTrace(); return; }
    if(actx.state === 'suspended') actx.resume().catch(()=>{});
    const analyser = actx.createAnalyser();
    analyser.fftSize = 512;
    actx.createMediaStreamSource(stream).connect(analyser);
    const data = new Float32Array(analyser.fftSize);
    // 따로 "조용히" 재는 시간 없이 바로 듣습니다. 바닥소음은 듣는 동안 조용할 땐 빨리, 시끄러울 땐 천천히 따라갑니다.
    const startedAt = performance.now();
    let floor = 0.012, loudSince = null;
    nsMicListening();
    (function tick(){
      if(run !== ns._micRun) return;
      if(!nsIsActive()){ nsStopMic(); return; }
      const now = performance.now();
      analyser.getFloatTimeDomainData(data);
      let sum = 0;
      for(let i=0;i<data.length;i++) sum += data[i]*data[i];
      const rms = Math.sqrt(sum/data.length);
      const loud = rms > Math.max(floor * 2.6, 0.04);
      floor += (rms - floor) * (rms < floor ? 0.2 : 0.01);
      if(!loud) loudSince = null; else if(loudSince === null) loudSince = now;
      // 0.12초 이상 이어져야 "말했다"로 인정(딸깍 소리, 방금 멈춘 안내 음성의 끝소리 제외)
      if(loudSince !== null && now - loudSince > 120){ nsMicPass('아주 잘 들렸어요! 👍'); return; }
      if(now - startedAt > 5000){ nsMicPass('괜찮아요, 그냥 써볼까요!'); return; }
      ns._micRAF = requestAnimationFrame(tick);
    })();
  }).catch(()=>{
    if(run !== ns._micRun) return;
    ns._micOpen = null;
    // 아주 빨리 실패했다면(권한 팝업이 뜰 새도 없이) 앱의 마이크 권한이 꺼져 있을 가능성이 큽니다.
    const tooFast = (performance.now() - askedAt) < 250;
    toast(tooFast ? '마이크 권한이 꺼져 있어요! (앱을 새로 설치했다면 다시 열 때 허용해주세요)' : '마이크를 쓸 수 없어요, 그냥 써볼까요!');
    nsUnlockTrace();
  });
}
function nsUnlockTrace(){
  const wrap = document.getElementById('nsTraceWrap');
  const gate = document.getElementById('nsMicGate');
  if(wrap){ wrap.classList.remove('gated'); wrap.style.opacity = ''; wrap.style.pointerEvents = ''; }
  const cover = document.getElementById('nsGateCover');
  if(cover) cover.remove();
  if(gate){ gate.style.display = 'none'; }
}
function nsStopMic(){
  ns._micRun++;
  if(ns._micRAF){ cancelAnimationFrame(ns._micRAF); ns._micRAF = null; }
  if(ns._micOpen){ ns._micOpen.then(st=> st.getTracks().forEach(t=>t.stop()), ()=>{}); ns._micOpen = null; }
  if(ns._micCtx){ try{ ns._micCtx.close(); }catch(e){} ns._micCtx = null; }
  if(ns._recogCancel){ const c = ns._recogCancel; ns._recogCancel = null; c(); }
}

// ---------------- 듣고 고르기 퀴즈: 방금 배운 글자를 소리로 듣고 셋 중에서 고릅니다 ----------------
function nsQuizAvailable(){
  return ns.settings.quiz !== false && nsSubject().keys().length >= 3;
}
function nsQuizSpeak(){
  const it = nsItem();
  if(it.quizLang === 'en-US'){ nsSpeak(it.quizSay, 'en-US'); return; }
  const word = it.quizSay || it.promptWord || it.glyph;
  nsSpeak(`${word}! 어느 것일까요?`, 'ko-KR');
}
function nsRenderQuizStage(){
  const subj = nsSubject();
  const others = subj.keys().filter(k=> k !== ns.current && subj.item(k).glyph !== nsItem().glyph);
  const picks = [];
  while(picks.length < 2 && others.length) picks.push(others.splice(Math.floor(Math.random()*others.length), 1)[0]);
  const choices = picks.concat([ns.current]).sort(()=> Math.random() - 0.5);
  return `
    <div class="ns-trace-round">👂 잘 듣고 골라봐요</div>
    <button class="pill alt ns-big-btn" id="nsQuizListen">🔊 다시 듣기</button>
    <div class="ns-quiz-row">
      ${choices.map(k=>`<button class="ns-quiz-btn" data-key="${k}">${escapeHtml(subj.item(k).glyph)}</button>`).join('')}
    </div>`;
}
function nsWireQuizStage(){
  document.getElementById('nsQuizListen').addEventListener('click', nsQuizSpeak);
  document.querySelectorAll('.ns-quiz-btn').forEach(b=> b.addEventListener('click', ()=>{
    if(String(ns.current) === b.dataset.key){
      b.classList.add('right');
      playChime('coin');
      document.querySelectorAll('.ns-quiz-btn').forEach(x=>{ x.disabled = true; });
      setTimeout(()=>{ if(nsIsActive() && ns.stage === 'quiz') nsGoStage('celebrate'); }, 650);
    } else {
      b.classList.add('wrong'); b.disabled = true;
      playChime('pop');
      nsQuizSpeak();
    }
  }));
  nsQuizSpeak();
}

// ---------------- 4단계: 칭찬 → 다음 글자 ----------------
const NS_PRAISES = ['참 잘했어요!', '최고예요!', '멋져요!', '대단해요!'];
let nsCelebrateTimer = null;
function nsRenderCelebrateStage(){
  ns._praise = NS_PRAISES[Math.floor(Math.random()*NS_PRAISES.length)];
  return `
    <div class="ns-celebrate-emoji">🎉</div>
    <b style="font-family:'Jua'; font-size:24px;">${ns._praise}</b>
    <div class="sub" style="margin:0;">${escapeHtml(nsItem().glyph)} 완성! ⭐ 스티커와 🥚 알 하나를 받았어요</div>
  `;
}

function nsWireStage(stage){
  if(stage==='reveal'){
    document.getElementById('nsPlaySound').addEventListener('click', nsSpeakNumber);
    document.getElementById('nsToDemo').addEventListener('click', ()=>{ if(nsItem().noDemo){ ns.traceRound = 0; nsGoStage('trace'); } else nsGoStage('demo'); });
    nsSpeakNumber();
  } else if(stage==='demo'){
    document.getElementById('nsReplayDemo').addEventListener('click', nsPlayDemo);
    document.getElementById('nsToTrace').addEventListener('click', ()=>{ ns.traceRound = 0; nsGoStage('trace'); });
    nsPlayDemo();
  } else if(stage==='trace'){
    nsWireTraceStage();
  } else if(stage==='quiz'){
    nsWireQuizStage();
  } else if(stage==='celebrate'){
    celebrate();
    addEggs(1);
    nsSpeak(ns._praise, 'ko-KR');
    clearTimeout(nsCelebrateTimer);
    nsCelebrateTimer = setTimeout(()=> nsNextNumber(), 1900);
  }
}

// ---------------- 설정(범위 · 순서 · 마이크 확인) ----------------
// 지금 과목(묶음)을 첫 글자부터 다시 시작합니다. clearStickers면 별 스티커(배운 기록)도 지웁니다.
function nsRestartFromBeginning(clearStickers){
  const key = nsRecordKey();
  delete nsRecords.last[key];
  if(clearStickers) nsRecords[key] = {};
  nsSaveRecords();
  nsStrokePathCache.clear();
  ns.current = null;
  ns.session = { completed:0 };
  updateNsProgress();
  renderNsStickers();
  playChime('pop');
  speak('처음부터 다시 해요');
  nsNextNumber();
}
function openNumStudySettings(){
  const rangeOptions = (selected)=> Array.from({length:NS_NUMBER_MAX+1},(_,i)=>`<option value="${i}" ${i===selected?'selected':''}>${i}</option>`).join('');
  const mode = ['random','sequential_fresh'].includes(ns.settings.mode) ? ns.settings.mode : 'sequential';
  const prevRange = [ns.settings.rangeMin, ns.settings.rangeMax];
  const mic = ['every','once','off'].includes(ns.settings.micMode) ? ns.settings.micMode : 'every';
  const isNumber = ns.subject === 'number';
  const isHangul = ns.subject === 'hangul';
  const isEnglish = ns.subject === 'english';
  const prevKey = nsRecordKey();
  const hset = nsHangulSet();
  const dlg = showChoiceDialog(`
      <div>⚙️ ${nsSubject().title.replace(/^\S+\s/,'')} 설정</div>
      <div class="ns-restart-row">
        <button class="pill alt" id="nsRestartBtn" type="button">🔁 처음부터 다시</button>
        <button class="pill ghost" id="nsClearStickersBtn" type="button">🧹 별 스티커 지우기</button>
      </div>
      ${isNumber ? `
      <div class="ns-settings-row" style="margin-top:12px;">
        <label>범위</label>
        <select id="nsMin">${rangeOptions(ns.settings.rangeMin)}</select>
        <span>~</span>
        <select id="nsMax">${rangeOptions(ns.settings.rangeMax)}</select>
      </div>
      <div class="ns-settings-note">※ 0~20까지 배울 수 있어요. 11부터는 두 자리 숫자예요.</div>` : ''}
      ${isHangul ? `
      <div class="ns-settings-row" style="flex-direction:column; align-items:flex-start; gap:8px; margin-top:12px;">
        <label style="font-weight:700;">배울 글자</label>
        <label class="ns-settings-toggle"><input type="radio" name="nsHangulSet" value="syllable" ${hset==='syllable'?'checked':''}> 가 나 다 라 (글자)</label>
        <label class="ns-settings-toggle"><input type="radio" name="nsHangulSet" value="consonant" ${hset==='consonant'?'checked':''}> ㄱ ㄴ ㄷ ㄹ (자음)</label>
        <label class="ns-settings-toggle"><input type="radio" name="nsHangulSet" value="vowel" ${hset==='vowel'?'checked':''}> ㅏ ㅑ ㅓ ㅕ (모음)</label>
        ${Object.entries(HANGUL_VOWEL_SETS).map(([k,v])=>`<label class="ns-settings-toggle"><input type="radio" name="nsHangulSet" value="${k}" ${hset===k?'checked':''}> ${v.label} (글자)</label>`).join('')}
        ${Object.entries(NS_PRESET_NAMES).map(([k, nm])=>`<label class="ns-settings-toggle"><input type="radio" name="nsHangulSet" value="${k}" ${hset===k?'checked':''}> ✍️ ${nm} 이름 쓰기</label>`).join('')}
        <label class="ns-settings-toggle"><input type="radio" name="nsHangulSet" value="name" ${hset==='name'?'checked':''}> 다른 이름 쓰기</label>
        <input type="text" id="nsChildName" class="ns-name-input" maxlength="5" placeholder="아이 이름 (한글)" value="${escapeHtml(ns.settings.childName || '')}" aria-label="아이 이름">
      </div>` : ''}
      ${isEnglish ? `
      <div class="ns-settings-row" style="flex-direction:column; align-items:flex-start; gap:8px; margin-top:12px;">
        <label style="font-weight:700;">배울 글자</label>
        <label class="ns-settings-toggle"><input type="radio" name="nsEnglishSet" value="upper" ${!nsEnglishLower()?'checked':''}> A B C (대문자)</label>
        <label class="ns-settings-toggle"><input type="radio" name="nsEnglishSet" value="lower" ${nsEnglishLower()?'checked':''}> a b c (소문자)</label>
      </div>` : ''}
      <div class="ns-settings-row" style="flex-direction:column; align-items:flex-start; gap:8px; margin-top:12px;">
        <label style="font-weight:700;">순서</label>
        <label class="ns-settings-toggle"><input type="radio" name="nsMode" value="sequential" ${mode==='sequential'?'checked':''}> 순서대로 (지난번 다음부터)</label>
        <label class="ns-settings-toggle"><input type="radio" name="nsMode" value="sequential_fresh" ${mode==='sequential_fresh'?'checked':''}> 순서대로 (항상 처음부터)</label>
        <label class="ns-settings-toggle"><input type="radio" name="nsMode" value="random" ${mode==='random'?'checked':''}> 무작위</label>
      </div>
      <div class="ns-settings-row" style="flex-direction:column; align-items:flex-start; gap:8px; margin-top:12px;">
        <label style="font-weight:700;">말하고 나서 쓰기 (마이크 확인)</label>
        <label class="ns-settings-toggle"><input type="radio" name="nsMic" value="every" ${mic==='every'?'checked':''}> 매번</label>
        <label class="ns-settings-toggle"><input type="radio" name="nsMic" value="once" ${mic==='once'?'checked':''}> 글자마다 한 번만</label>
        <label class="ns-settings-toggle"><input type="radio" name="nsMic" value="off" ${mic==='off'?'checked':''}> 끄기</label>
        <label class="ns-settings-toggle"><input type="checkbox" id="nsJudgeToggle" ${ns.settings.judge!==false?'checked':''}> 🗣️ 실제 발음 확인 (음성 인식)</label>
        <div class="ns-settings-note">${nsRecognizerKind()
          ? '※ 말소리는 기기의 음성 인식 서비스(구글 등)로 보내질 수 있어요. 끄면 소리를 냈는지만 확인해요.'
          : '※ 지금은 음성 인식을 쓸 수 없어서 소리를 냈는지만 확인해요. (설치한 앱이라면 새 버전이 필요해요)'}</div>
      </div>
      <div class="ns-settings-row" style="justify-content:flex-start; margin-top:12px;">
        <label class="ns-settings-toggle"><input type="checkbox" id="nsQuizToggle" ${ns.settings.quiz!==false?'checked':''}> 👂 듣고 고르기 퀴즈</label>
      </div>`,
    [{ label:'닫기', cls:'ghost', value:false }, { label:'저장', cls:'alt', value:true }],
    (v)=>{
      if(!v) return;
      if(isNumber){
        let mn = parseInt(document.getElementById('nsMin').value, 10);
        let mx = parseInt(document.getElementById('nsMax').value, 10);
        if(mn > mx){ const t = mn; mn = mx; mx = t; }
        ns.settings.rangeMin = mn; ns.settings.rangeMax = mx;
      }
      const modeInput = document.querySelector('input[name="nsMode"]:checked');
      ns.settings.mode = modeInput ? modeInput.value : 'sequential';
      const micInput = document.querySelector('input[name="nsMic"]:checked');
      ns.settings.micMode = micInput ? micInput.value : 'every';
      const judgeInput = document.getElementById('nsJudgeToggle');
      ns.settings.judge = judgeInput ? judgeInput.checked : true;
      if(isHangul){
        const nameInput = document.getElementById('nsChildName');
        if(nameInput) ns.settings.childName = nameInput.value.trim().slice(0, 5);
        const setInput = document.querySelector('input[name="nsHangulSet"]:checked');
        ns.settings.hangulSet = setInput ? setInput.value : 'syllable';
        if(ns.settings.hangulSet === 'name' && !nsNameChars().length){
          ns.settings.hangulSet = 'syllable';
          toast('이름을 한글로 적어주세요.');
        }
      }
      if(isEnglish){
        const eInput = document.querySelector('input[name="nsEnglishSet"]:checked');
        ns.settings.englishSet = eInput && eInput.value === 'lower' ? 'lower' : 'upper';
      }
      const quizInput = document.getElementById('nsQuizToggle');
      ns.settings.quiz = quizInput ? quizInput.checked : true;
      nsSaveSettings();
      const nameEdited = isHangul && nsHangulSet() === 'name';   // 직접 적는 이름은 바뀌었을 수 있으니 처음부터
      // 숫자 범위를 바꾸면 새 범위의 첫 숫자부터 다시 시작합니다(예전엔 범위를 바꿔도 지난번 다음 숫자부터 이어졌음).
      const rangeChanged = isNumber && (ns.settings.rangeMin !== prevRange[0] || ns.settings.rangeMax !== prevRange[1]);
      if(rangeChanged){ delete nsRecords.last[nsRecordKey()]; nsSaveRecords(); }
      if(nsRecordKey() !== prevKey || nameEdited || rangeChanged){
        // 글자 묶음을 바꾸면 그 묶음에서 지난번에 배운 다음 글자부터 새로 시작합니다.
        nsStrokePathCache.clear();
        const last = nsRecords.last[nsRecordKey()];
        ns.current = (last === undefined || nameEdited || rangeChanged || ns.settings.mode === 'sequential_fresh') ? null : last;
        ns.session = { completed:0 };
        nsNextNumber();
      }
      updateNsProgress();
      renderNsStickers();
      renderNsQuickSets();
      toast('설정을 저장했어요!');
    },
    { wide:true, vertical:false }
  );
  // 설정 창 안의 즉시 실행 버튼(누르면 바로 적용하고 창을 닫음)
  dlg.querySelector('#nsRestartBtn').addEventListener('click', ()=>{ closeDialog(); nsRestartFromBeginning(false); toast('🔁 처음부터 다시 시작해요!'); });
  dlg.querySelector('#nsClearStickersBtn').addEventListener('click', ()=>{
    closeDialog();
    setTimeout(()=> showConfirmDialog('<div>별 스티커를<br>모두 지울까요?</div><small>이 과목(묶음)의 배운 기록이 지워지고 처음부터 시작해요.</small>', ()=>{
      nsRestartFromBeginning(true); toast('🧹 별 스티커를 지웠어요.');
    }, '네, 지울래요'), 220);
  });
}

// ---------------- 보상: 목표 개수 완주 시 고고다이노 영상 ----------------
// YouTube IFrame Player API로 (1) 재생 준비가 되면 재생시키고 전체화면 진입도 시도하고,
// (2) 영상이 끝나면(ENDED) 자동으로 정리하고 홈으로 돌아갑니다.
// 아이가 영상 속 링크/추천 영상/광고를 눌러 다른 곳으로 가지 않도록 영상 위에 투명한 막을
// 덮고(탭하면 재생/일시정지만 됨), 중간에 나가는 ✕ 버튼에는 간단한 보호자 확인을 겁니다.
let nsYTPlayer = null;
let nsYTApiLoading = false;
function nsLoadYouTubeAPI(cb){
  if(window.YT && window.YT.Player){ cb(); return; }
  const prevReady = window.onYouTubeIframeAPIReady;
  window.onYouTubeIframeAPIReady = ()=>{
    if(prevReady){ try{ prevReady(); }catch(e){} }
    cb();
  };
  if(!nsYTApiLoading && !document.getElementById('nsYtApiScript')){
    nsYTApiLoading = true;
    const tag = document.createElement('script');
    tag.id = 'nsYtApiScript';
    tag.src = 'https://www.youtube.com/iframe_api';
    tag.onerror = ()=>{ nsYTApiLoading = false; tag.remove(); if(nsIsRewardActive()) showRewardFallback(); };
    document.head.appendChild(tag);
  }
}
function nsTryFullscreen(el){
  if(!el) return;
  try{
    const req = el.requestFullscreen || el.webkitRequestFullscreen || el.webkitEnterFullscreen || el.mozRequestFullScreen;
    if(req) Promise.resolve(req.call(el)).catch(()=>{}); // 실패해도 조용히 무시(영상은 이미 화면을 꽉 채움)
  }catch(e){}
}
// 전체화면 전환은 조금 뒤에 끝나므로, 그 사이 보상 화면을 이미 닫았거나 대체 보상으로 바뀌었다면
// (숨겨진 화면이 전체화면을 차지해 터치가 먹지 않는 일이 없도록) 곧바로 전체화면을 끕니다.
document.addEventListener('fullscreenchange', ()=>{
  if(document.fullscreenElement && (!nsIsRewardActive() || nsRewardFallback)){
    try{ Promise.resolve(document.exitFullscreen()).catch(()=>{}); }catch(e){}
  }
});
function nsSetRewardPaused(paused){
  const tap = document.getElementById('nsRewardTap');
  if(tap) tap.classList.toggle('paused', !!paused);
}
// ---- 대체 보상: 영상을 틀 수 없을 때(오프라인, 영상 삭제/차단, 응답 없음) ----
// 예전엔 토스트만 뜨고 검은 화면에 갇혀서, 보호자 덧셈 문제를 풀어야만 나갈 수 있었습니다.
// 이제는 영상 대신 공룡알 선물 + 친구들의 축하 춤을 보여주고, 버튼 하나로(또는 잠시 뒤 자동으로)
// 홈으로 돌아갑니다.
const NS_FALLBACK_EGGS = 5;
let nsRewardFallback = false;
let nsRewardWatchdog = null, nsRewardAutoClose = null;
function showRewardFallback(){
  if(nsRewardFallback || !nsIsRewardActive()) return;
  nsRewardFallback = true;
  clearTimeout(nsRewardWatchdog);
  if(nsYTPlayer){ try{ nsYTPlayer.destroy(); }catch(e){} nsYTPlayer = null; }
  if(document.fullscreenElement){ try{ document.exitFullscreen(); }catch(e){} }
  closeDialog();
  const host = document.getElementById('nsRewardVideoHost');
  if(!host) return;
  const friends = savedCharacters.slice(-5).map(s=>s.image);
  const dancers = friends.length
    ? friends.map((src,i)=>`<img src="${src}" alt="" style="animation-delay:${i*0.15}s">`).join('')
    : ['🦖','🦕','🚓','🚒','🚁'].map((e,i)=>`<span style="animation-delay:${i*0.15}s">${e}</span>`).join('');
  document.getElementById('nsRewardTitle').textContent = '🎁 선물이 도착했어요!';
  host.innerHTML = `
    <div class="ns-gift">
      <div class="ns-gift-eggs">${'🥚'.repeat(NS_FALLBACK_EGGS)}</div>
      <b>공룡알 ${NS_FALLBACK_EGGS}개를 받았어요!</b>
      <div class="ns-gift-dance">${dancers}</div>
      <small>지금은 영상을 볼 수 없어서 선물을 대신 준비했어요.</small>
      <button class="pill alt ns-big-btn" id="nsGiftHome">🏠 홈으로</button>
    </div>`;
  document.getElementById('nsGiftHome').addEventListener('click', closeNumberReward);
  addEggs(NS_FALLBACK_EGGS);
  celebrate({count:70});
  nsSpeak('참 잘했어요! 공룡알 선물을 받았어요!', 'ko-KR');
  nsRewardAutoClose = setTimeout(()=>{ if(nsIsRewardActive() && nsRewardFallback) closeNumberReward(); }, 15000);
}
function nsHideCaptions(player){
  try{
    if(player.unloadModule){ player.unloadModule('captions'); player.unloadModule('cc'); }
    if(player.setOption) player.setOption('captions', 'track', {});
  }catch(e){}
}
function showNumberReward(){
  const pick = nsPickReward();
  const host = document.getElementById('nsRewardVideoHost');
  if(!host) return;
  nsRewardFallback = false;
  clearTimeout(nsRewardWatchdog); clearTimeout(nsRewardAutoClose);
  document.getElementById('nsRewardTitle').textContent = NS_REWARD_TITLE;
  host.innerHTML = '<div id="nsYtPlayerEl"></div><button class="ns-reward-tap paused" id="nsRewardTap" aria-label="재생/일시정지"></button>';
  document.getElementById('nsRewardTap').addEventListener('click', ()=>{
    if(!nsYTPlayer || !nsYTPlayer.getPlayerState) return;
    const st = nsYTPlayer.getPlayerState();
    if(st === YT.PlayerState.PLAYING) nsYTPlayer.pauseVideo(); else nsYTPlayer.playVideo();
  });
  go('screen-numreward');
  celebrate({count:60});
  // 인터넷이 끊겨 있으면 기다리지 않고 바로, 연결돼 있어도 12초 안에 플레이어가 준비되지 않으면 대체 보상.
  if(navigator.onLine === false){ showRewardFallback(); return; }
  nsRewardWatchdog = setTimeout(showRewardFallback, 12000);
  nsLoadYouTubeAPI(()=>{
    if(!nsIsRewardActive()) return; // API 로딩 중에 이미 닫았으면 재생하지 않음
    try{
      if(nsYTPlayer){ try{ nsYTPlayer.destroy(); }catch(e){} nsYTPlayer = null; }
      // 재생목록에서 고른 편은 그 편이 끝나면 다음 편으로 자동으로 넘어가 버리므로, 처음 재생된 편의
      // 순서(index)를 기억해 뒀다가 다른 편으로 바뀌는 순간에도 보상을 끝냅니다(한 번에 한 편만).
      let startedIndex = null;
      const playerOpts = {
        // 자막: 퍼가기(embed) 플레이어는 YouTube 앱의 자막 설정을 따르지 않고 자동 자막을 켤 때가 있어서,
        // cc_load_policy:0(기본으로 켜지 않음) + 재생이 시작될 때마다 자막 모듈을 내려서 확실히 끕니다.
        playerVars: { autoplay:1, rel:0, playsinline:1, modestbranding:1, controls:0, disablekb:1, fs:0, iv_load_policy:3, cc_load_policy:0, hl:'ko' },
        events: {
          onReady: (e)=>{
            clearTimeout(nsRewardWatchdog);
            nsHideCaptions(e.target);
            if(pick.list) e.target.loadPlaylist({ list: pick.list, listType:'playlist', index: pick.index });
            else e.target.playVideo();
            // 영상 칸만 전체화면으로 만들면 ✕ 버튼이 가려져서, ✕ 버튼까지 포함한 바깥 상자를 전체화면으로 만듭니다.
            nsTryFullscreen(host.closest('.ns-reward-wrap') || host);
          },
          // 영상이 삭제됐거나 퍼가기가 막혀 재생할 수 없는 경우
          onError: ()=> showRewardFallback(),
          onStateChange: (e)=>{
            if(e.data === YT.PlayerState.ENDED){ closeNumberReward(); return; }
            if(pick.list && e.data === YT.PlayerState.PLAYING && e.target.getPlaylistIndex){
              const idx = e.target.getPlaylistIndex();
              if(startedIndex === null) startedIndex = idx;
              else if(idx !== startedIndex){ closeNumberReward(); return; }
            }
            if(e.data === YT.PlayerState.PLAYING) nsHideCaptions(e.target);   // 재생목록 편이 바뀌거나 다시 재생될 때도 자막을 끔
            nsSetRewardPaused(e.data !== YT.PlayerState.PLAYING && e.data !== YT.PlayerState.BUFFERING);
          }
        }
      };
      if(pick.videoId) playerOpts.videoId = pick.videoId;
      nsYTPlayer = new YT.Player('nsYtPlayerEl', playerOpts);
    }catch(e){
      showRewardFallback();
    }
  });
}
function nsIsRewardActive(){
  const el = document.getElementById('screen-numreward');
  return !!(el && el.classList.contains('active'));
}
// 보호자 확인: 간단한 덧셈 문제를 맞혀야 영상 중간에 나갈 수 있습니다.
function parentGate(onPass, reason){
  const a = 2 + Math.floor(Math.random()*7), b = 2 + Math.floor(Math.random()*7);
  const el = showChoiceDialog(`
      <div>👨‍👩‍👧 보호자 확인</div>
      <small>${reason || '계속하려면 보호자가 답을 입력해주세요.'}</small>
      <div class="parent-gate-q" style="margin-top:10px;">${a} + ${b} = ?</div>
      <input class="parent-gate-input" id="parentGateInput" type="number" inputmode="numeric" aria-label="답">`,
    [{ label:'취소', cls:'ghost', value:false }, { label:'확인', cls:'alt', value:true }],
    (v)=>{
      if(!v) return;
      const ans = parseInt((document.getElementById('parentGateInput')||{}).value, 10);
      if(ans === a + b) onPass();
      else toast('답이 달라요.');
    }, { vertical:false, modal:true });
  setTimeout(()=>{ const i = el.querySelector('#parentGateInput'); if(i) i.focus(); }, 80);
}
function requestCloseReward(){
  if(nsRewardFallback){ closeNumberReward(); return; }   // 대체 보상 화면은 보호자 확인 없이 바로 닫힘
  if(isDialogOpen()) return;
  parentGate(closeNumberReward, '영상을 끝까지 보면 자동으로 홈으로 돌아가요. 지금 나가려면 답을 입력해주세요.');
}
function closeNumberReward(){
  clearTimeout(nsRewardWatchdog); clearTimeout(nsRewardAutoClose);
  nsRewardFallback = false;
  if(nsYTPlayer){ try{ nsYTPlayer.destroy(); }catch(e){} nsYTPlayer = null; }
  if(document.fullscreenElement){ try{ document.exitFullscreen(); }catch(e){} }
  closeDialog();
  const host = document.getElementById('nsRewardVideoHost');
  if(host) host.innerHTML = '';
  ns.session = { completed:0 };
  go('screen-home');
}

// ---------------------------------------------------------------- 보호자 안내 / 설정
function openParentHelp(){
  const est = (navigator.storage && navigator.storage.estimate) ? navigator.storage.estimate() : Promise.resolve(null);
  est.catch(()=>null).then(info=>{
    const usage = info && info.usage ? `${(info.usage/1024/1024).toFixed(1)}MB 사용 중` : '확인할 수 없음';
    showChoiceDialog(`
      <div>👨‍👩‍👧 보호자 안내</div>
      <div class="help-list">
        <div>🖍️ <b>크레용</b>은 문지른 자리만, <b>채우기</b>는 누른 부위 전체를 칠해요. 어느 쪽이든 선 밖으로는 번지지 않아요. ↶/↷로 되돌릴 수 있어요.</div>
        <div>🎨 <b>문양</b>도 색과 똑같이 칠해지고, 작은 무늬가 반복돼 원단처럼 보여요.</div>
        <div>🔄 고고다이노(중장비팀 포함)·로보카폴리 친구들은 모두 <b>변신</b> 도안이 있어요. 변신 도안을 칠해서 저장한 친구는 트랙 모드에서 달릴 수 있어요. 🌈 새 친구들은 변신 없이 색칠만 해요.</div>
        <div>🗺️ 필드는 숲속·바닷속·사막·우주·눈나라·공룡섬 6곳이에요.</div>
        <div>🌲 필드의 친구를 톡 누르면 인사하고, 끌어서 옮긴 자리는 기억돼요. 하늘로 올리면 둥실 날아다녀요. 🎀 소품은 톡 누르면 움직이고(공 차기·로켓 발사·알 부화 등) 꾹 누르면 빠져요. 🌙로 밤낮을 바꾸고 📸로 사진을 찍어요.</div>
        <div>🥚 트랙에서 모은 알과 공부로 받은 알은 홈 화면 🥚 알 가게에서 특별한 붓·소품을 여는 데 써요.</div>
        <div>🏁 트랙은 깃발까지 가는 코스(별 1~3개)와 끝없이 달리기를 고를 수 있어요.</div>
        <div>📷 색칠하기 맨 아래 "내 그림 불러오기"로 직접 그린 선 그림이나 도안 사진을 넣을 수 있어요.</div>
        <div>📚 공부모드는 정해진 개수를 끝내면 고고다이노 영상이 나와요(영상을 볼 수 없으면 알 선물). ⚙️ 설정에서 숫자 0~20, 거·고·구 글자, 영어 소문자, 이름 쓰기, 퀴즈를 고를 수 있어요. 한글공부 화면 위의 ✍️ 김율 / ✍️ 김온 버튼으로 이름 쓰기를 바로 시작해요.</div>
        <div>💾 그림은 이 기기 안에만 저장돼요 (${usage}). 📤 버튼으로 사진/공유로 내보낼 수 있어요.</div>
      </div>
      <div style="display:flex; flex-direction:column; gap:6px; margin-top:12px; font-size:14px;">
        <label class="ns-settings-toggle" style="justify-content:flex-start;"><input type="checkbox" id="voiceGuideToggle" ${voiceGuideOn?'checked':''}> 음성 안내 (버튼·이름 읽어주기)</label>
        <label class="ns-settings-toggle" style="justify-content:flex-start;"><input type="checkbox" id="bgmToggle" ${!bgmMuted?'checked':''}> 배경음악·효과음</label>
      </div>
      <div class="voice-check" id="voiceCheck">
        <div><b>🔊 친구 목소리</b> <span id="voiceCount">확인 중…</span></div>
        <div class="voice-check-btns">
          <button class="pill ghost" id="voiceDemoBtn" type="button">친구 목소리 들어보기</button>
          <button class="pill ghost" id="voiceInstallBtn" type="button" hidden>음성 데이터 설치</button>
        </div>
        <small>한국어 음성이 여러 개 설치돼 있을수록 친구마다 목소리가 달라져요.</small>
      </div>`,
      [{ label:'닫기', cls:'alt', value:true }],
      ()=>{
        const vg = document.getElementById('voiceGuideToggle');
        if(vg){ voiceGuideOn = vg.checked; try{ localStorage.setItem(VOICE_GUIDE_KEY, voiceGuideOn?'1':'0'); }catch(e){} }
        const bg = document.getElementById('bgmToggle');
        if(bg && bg.checked === bgmMuted) toggleBgmMute();
      }, { wide:true });
    wireVoiceCheck();
  });
}

// ---- 목소리 점검(보호자 안내 화면) ----
// 기기에 설치된 한국어 음성 개수를 보여주고, 친구들 목소리를 차례로 들려주고, 음성 데이터 설치 화면을 엽니다.
async function nsKoreanVoiceList(){
  const nativeTTS = nsNativeTTS();
  if(nativeTTS){
    const voices = await nsLoadNativeVoices(nativeTTS);
    return nsNativeVoicePool(voices, 'ko-KR').map(v => (v.voiceURI || '') + (v.localService === false ? ' (인터넷)' : ''));
  }
  try{ return (speechSynthesis.getVoices() || []).filter(v => (v.lang || '').toLowerCase().startsWith('ko')).map(v => v.name); }
  catch(e){ return []; }
}
const VOICE_DEMO_IDS = ['default-kid-1', 'default-kid-2', 'rex', 'vicky', 'poli', 'amber', 'anki', 'peri'];
let voiceDemoTimer = null;
function playVoiceDemo(i){
  clearTimeout(voiceDemoTimer);
  if(i >= VOICE_DEMO_IDS.length || !isDialogOpen()) return;
  const id = VOICE_DEMO_IDS[i];
  const def = getDef(id) || DEFAULT_FIELD_FRIENDS.find(f=>f.uid===id);
  const name = def ? def.name : id;
  nsSpeak(`안녕! 나는 ${name}${koYa(name)}`, 'ko-KR', voiceFor(id));
  voiceDemoTimer = setTimeout(()=> playVoiceDemo(i + 1), 2300);
}
function wireVoiceCheck(){
  const countEl = document.getElementById('voiceCount');
  nsKoreanVoiceList().then(list=>{
    if(!countEl) return;
    countEl.textContent = list.length ? `한국어 음성 ${list.length}개` : '한국어 음성을 찾지 못했어요';
    countEl.title = list.join(', ');
    countEl.classList.toggle('warn', list.length < 2);
  });
  const demo = document.getElementById('voiceDemoBtn');
  if(demo) demo.addEventListener('click', ()=> playVoiceDemo(0));
  const install = document.getElementById('voiceInstallBtn');
  const nativeTTS = nsNativeTTS();
  if(install && nativeTTS && nativeTTS.openInstall){
    install.hidden = false;
    install.addEventListener('click', ()=>{ try{ nativeTTS.openInstall().catch(()=>{}); }catch(e){} });
  }
}
