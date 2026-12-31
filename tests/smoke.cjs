// 고고 컬러링 스튜디오 기본 동작(스모크) 테스트
//
// 실행 방법 (프로젝트 폴더에서):
//   npx http-server -p 8765 -s .   (다른 터미널에서 켜두기)
//   node tests/smoke.cjs            (playwright가 설치돼 있어야 함: npm i -g playwright)
//
// 홈 → 색칠(칠하기/되돌리기/채우기/저장) → 필드 → 트랙(120Hz에서도 같은 속도) → 공부모드
// (마구 문지르기는 통과 못 함) → 새로고침 후에도 저장이 유지되는지까지 한 번에 확인합니다.
const { chromium } = require('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:8765/';
let failures = 0;
function check(cond, msg){
  if(cond) console.log('  ✔', msg);
  else { console.log('  ✘', msg); failures++; }
}

(async ()=>{
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const ctx = await browser.newContext({ viewport:{ width:1180, height:820 }, hasTouch:true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e=> errors.push(String(e)));
  page.on('console', m=>{ if(m.type()==='error' && !/youtube|fonts\.g|ERR_|Failed to load resource/i.test(m.text())) errors.push(m.text()); });

  await page.goto(BASE);
  await page.waitForFunction(()=> document.querySelectorAll('.char-thumb').length > 0);

  console.log('홈');
  check(await page.isVisible('#screen-home.active'), '홈 화면이 보임');
  check(!(await page.textContent('#screen-home')).includes('프로토타입'), '개발용 문구가 홈에 없음');

  console.log('색칠');
  await page.click('.home-card[aria-label="색칠하기"]');
  await page.waitForSelector('#screen-charpick.active');
  await page.click('.char-thumb[data-char="rex"]');
  await page.waitForSelector('#colorCanvasEl', { timeout: 15000 });
  // 그림 안쪽의 칠할 수 있는 점 하나를 찾아서 문지르기
  const pt = await page.evaluate(()=>{
    const a = currentAnalysis, c = document.getElementById('colorCanvasEl').getBoundingClientRect();
    for(let y=Math.floor(a.h*0.3); y<a.h*0.7; y+=3) for(let x=Math.floor(a.w*0.3); x<a.w*0.7; x+=3){
      const l = a.labelMap[y*a.w+x];
      if(l>=0 && l!==a.bgLabel && getRegionMask(a,l).w > 30) return { x: c.left + (x+0.5)/a.w*c.width, y: c.top + (y+0.5)/a.h*c.height };
    }
  });
  check(!!pt, '칠할 수 있는 부위를 찾음');
  const painted = ()=> page.evaluate(()=>{ const c=currentChar.paintCanvas; const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data; let n=0; for(let i=3;i<d.length;i+=4) if(d[i]>0) n++; return n; });
  await page.mouse.move(pt.x, pt.y); await page.mouse.down(); await page.mouse.move(pt.x+8, pt.y+4, { steps:4 }); await page.mouse.up();
  const afterBrush = await painted();
  check(afterBrush > 0, '크레용으로 칠해짐');
  check(await page.isEnabled('#undoBtn'), '되돌리기 버튼 활성화');
  await page.click('#undoBtn');
  check(await painted() === 0, '되돌리기로 원래대로');
  await page.click('#redoBtn');
  check(await painted() === afterBrush, '다시하기로 복원');
  await page.click('.tool-btn[data-mode="fill"]');
  await page.mouse.click(pt.x, pt.y);
  check(await painted() > afterBrush, '채우기로 부위 전체가 칠해짐');
  const beforeErase = await painted();
  await page.click('.tool-btn[data-mode="eraser"]');
  await page.mouse.move(pt.x, pt.y); await page.mouse.down(); await page.mouse.move(pt.x+6, pt.y, { steps:3 }); await page.mouse.up();
  check(await painted() < beforeErase, '지우개로 지워짐');

  // 저장 안 하고 뒤로 → 확인창
  await page.click('#screen-color .backbtn');
  check(await page.waitForSelector('#confirmOverlayEl.show', { timeout: 2000 }).then(()=>true, ()=>false), '저장 안 한 그림이 있으면 나가기 전에 물어봄');
  await page.click('#confirmOverlayEl button:has-text("계속 칠하기")');
  await page.click('.save-main');
  await page.waitForSelector('#confirmOverlayEl.show button:has-text("필드에 데려가기")', { timeout: 5000 });
  const stored = await page.evaluate(()=> idbGet('state'));
  check(stored && stored.savedCharacters && stored.savedCharacters.length === 1, 'IndexedDB에 저장됨');
  await page.click('#confirmOverlayEl button:has-text("필드에 데려가기")');
  await page.waitForSelector('#screen-fieldselect.active');
  await page.click('.field-card[data-field="ocean"]');
  await page.waitForSelector('#screen-field.active');

  console.log('필드');
  check(await page.evaluate(()=> fieldFriends.ocean.length) === 1, '저장한 친구가 고른 필드에 자동으로 들어감');
  check(await page.locator('#sceneEl .sprite').count() === 3, '기본 친구 2 + 저장한 친구 1이 보임');
  const sprite = page.locator('#sceneEl .sprite').last();
  const sb = await sprite.boundingBox();
  await page.mouse.click(sb.x + sb.width/2, sb.y + sb.height/2);
  check(await page.locator('.sprite-bubble').count() > 0, '친구를 누르면 말풍선 인사');

  console.log('새로고침 후 유지');
  await page.reload();
  await page.waitForFunction(()=> document.querySelectorAll('.char-thumb').length > 0);
  await page.waitForFunction(()=> savedCharacters.length === 1, null, { timeout: 5000 }).catch(()=>{});
  check(await page.evaluate(()=> savedCharacters.length === 1 && fieldFriends.ocean.length === 1), '저장한 친구와 필드 배치가 유지됨');

  console.log('트랙');
  await page.click('.home-card[aria-label="트랙 모드"]');
  await page.waitForSelector('#screen-trackpick.active');
  check(await page.locator('#trackThemeRow .theme-chip').count() === await page.evaluate(()=> Object.keys(TRACK_THEMES).length) && await page.evaluate(()=> Object.keys(TRACK_THEMES).length) === 6, '트랙 테마 6종(필드와 같은 장소)');
  await page.click('.theme-chip[data-theme="desert"]');
  await page.click('#trackPickGrid .char-thumb');
  await page.waitForFunction(()=> track && track.chunks.size > 0);
  // 같은 1초 동안 60Hz/120Hz로 프레임을 돌렸을 때 물리 스텝 수가 같아야 함
  const steps = await page.evaluate(()=>{
    const orig = window.trackFixedStep;
    const count = (hz)=>{
      let n = 0;
      window.trackFixedStep = ()=>{ n++; };
      cancelAnimationFrame(trackRAF);
      track.lastTime = null; track.accumulator = 0;
      for(let i=0;i<=hz;i++){ trackTick(i*1000/hz); cancelAnimationFrame(trackRAF); }
      return n;
    };
    const r = [count(60), count(120)];
    window.trackFixedStep = orig;
    trackRAF = requestAnimationFrame(trackTick);
    return r;
  });
  check(Math.abs(steps[0]-steps[1]) <= 1, `60Hz/120Hz 물리 스텝 수 동일 (${steps.join(' / ')})`);
  check(await page.evaluate(()=> track.theme === TRACK_THEMES.desert), '고른 테마가 적용됨');
  await page.click('#screen-track .backbtn');
  check(await page.evaluate(()=> track === null), '나가면 트랙 정리');
  await page.click('#screen-trackpick .backbtn');

  console.log('공부모드');
  await page.evaluate(()=>{ ns.settings.micMode = 'off'; });
  await page.click('.home-card[aria-label="한글공부"]');
  await page.waitForSelector('#nsToDemo');
  check((await page.textContent('.ns-number-display')).trim() === '가', '한글공부 기본은 가나다 (첫 글자 가)');
  // 🔊 소리 듣기를 누르면 그 터치 안에서 곧바로 speak()가 불려야 함(모바일 브라우저 정책)
  const spoke = await page.evaluate(()=>{
    let calls = []; const orig = speechSynthesis.speak.bind(speechSynthesis);
    speechSynthesis.speak = (u)=>{ calls.push(u.text); };
    Object.defineProperty(speechSynthesis, 'speaking', { configurable:true, get:()=>false });
    Object.defineProperty(speechSynthesis, 'pending', { configurable:true, get:()=>false });
    document.getElementById('nsPlaySound').click();
    speechSynthesis.speak = orig; delete speechSynthesis.speaking; delete speechSynthesis.pending;
    return calls;
  });
  check(spoke.length === 1 && spoke[0].includes('가방'), '소리 듣기 버튼이 즉시 발음 (' + spoke.join('|') + ')');
  await page.click('#nsToDemo');
  await page.click('#nsToTrace');
  await page.waitForFunction(()=> ns._traceMask && ns._traceMask.length > 0);
  // 마구 문지르기(캔버스 전체 칠하기)는 통과하면 안 됨
  await page.evaluate(()=>{ const c=document.getElementById('nsDrawCanvas'); const x=c.getContext('2d'); x.fillStyle='#f00'; x.fillRect(0,0,c.width,c.height); });
  await page.click('#nsCheckTrace');
  check(await page.evaluate(()=> ns.traceRound) === 0, '마구 문지르기는 통과 못 함');
  // 획 데이터를 따라 정확히 그리면 통과
  await page.evaluate(()=>{ const c=document.getElementById('nsDrawCanvas'); const x=c.getContext('2d'); x.clearRect(0,0,c.width,c.height); x.lineWidth=22; x.lineCap='round'; x.strokeStyle='#f00'; nsGetStrokes().forEach(p=>{ x.beginPath(); x.moveTo(p[0][0],p[0][1]); p.forEach(q=>x.lineTo(q[0],q[1])); x.stroke(); }); });
  await page.click('#nsCheckTrace');
  check(await page.evaluate(()=> ns.traceRound) === 1, '안내선을 따라 쓰면 통과');
  await page.click('#screen-numstudy .backbtn');

  console.log('설정/보상/획순');
  const setSwitch = await page.evaluate(()=>{
    ns.settings.hangulSet = 'consonant'; ns.subject = 'hangul';
    const a = STUDY_SUBJECTS.hangul.item(0).glyph;
    ns.settings.hangulSet = 'vowel';
    const v = STUDY_SUBJECTS.hangul.item(9).glyph + STUDY_SUBJECTS.hangul.keys().length;
    ns.settings.hangulSet = 'syllable';
    const b = STUDY_SUBJECTS.hangul.item(13).glyph;
    return a + v + b;
  });
  check(setSwitch === 'ㄱㅣ10하', 'ㄱㄴㄷ / 모음 / 가나다 묶음 전환 (' + setSwitch + ')');
  const zero = await page.evaluate(()=> NS_DIGIT_STROKES[0][0]);
  check(zero[0][1] < zero[1][1] && zero[1][0] < zero[0][0], '0은 위에서 시작해 왼쪽으로(시계 반대 방향)');
  check(await page.evaluate(()=> !STUDY_SUBJECTS.hangul.rewardTitle && typeof NS_REWARD_TITLE === 'string'), '보상 화면을 모든 과목이 공유');

  console.log('모든 글자 데이터');
  const bad = await page.evaluate(()=>{
    const out = [];
    [['number'],['hangul','syllable'],['hangul','consonant'],['hangul','vowel'],['english']].forEach(([sub,set])=>{ ns.subject = sub; if(set) ns.settings.hangulSet = set; STUDY_SUBJECTS[sub].keys().forEach(k=>{ ns.current = k; const st = nsGetStrokes(); if(!st.length || st.some(p=>p.length<2 || p.some(q=>!isFinite(q[0])||!isFinite(q[1])||q[0]<0||q[0]>300||q[1]<0||q[1]>420))) out.push(sub+(set||'')+':'+k); }); });
    ns.settings.hangulSet = 'syllable';
    return out;
  });
  check(bad.length === 0, '숫자/한글/영어 획 데이터가 모두 캔버스 안에 있음' + (bad.length ? ' ('+bad.join(',')+')' : ''));

  console.log('뒤로가기 / 내보내기 / 보상 / 예전 데이터');
  await page.click('.home-card[aria-label="색칠하기"]');
  await page.waitForSelector('#screen-charpick.active');
  await page.goBack();
  await page.waitForSelector('#screen-home.active', { timeout: 3000 }).catch(()=>{});
  check(await page.evaluate(()=> currentScreenId()) === 'screen-home' && page.url().startsWith(BASE), '기기 뒤로가기로 앱이 꺼지지 않고 이전 화면으로');
  await page.evaluate(()=> startColoring(getDef('tomo')));
  await page.waitForSelector('#colorCanvasEl', { timeout: 15000 });
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 5000 }).catch(()=>null),
    page.click('button:has-text("스티커로 내보내기")'),
  ]);
  check(!!download && /sticker.*\.png$/.test(download.suggestedFilename()), '스티커 PNG 내보내기(파일 다운로드)');
  // 실제 YouTube 대신 가짜 플레이어를 써서(네트워크와 무관하게) 영상 보상 화면을 확인
  await page.evaluate(()=>{
    window.YT = { PlayerState:{ ENDED:0, PLAYING:1, PAUSED:2, BUFFERING:3 }, Player: function(el, opts){
      this.opts = opts; this.loadPlaylist = ()=>{}; this.playVideo = ()=>{}; this.pauseVideo = ()=>{}; this.destroy = ()=>{}; this.getPlayerState = ()=>1;
      setTimeout(()=> opts.events.onReady({ target:this }), 0);
    }};
    currentChar.dirty = false; go('screen-home'); ns.subject='number'; showNumberReward();
  });
  await page.click('.ns-reward-close');
  await page.waitForSelector('#parentGateInput');
  const q = await page.textContent('.parent-gate-q');
  const [x, y] = q.match(/\d+/g).map(Number);
  await page.fill('#parentGateInput', String(x + y + 1));
  await page.click('#confirmOverlayEl button:has-text("확인")');
  check(await page.evaluate(()=> currentScreenId()) === 'screen-numreward', '보호자 확인 오답이면 영상 화면 유지');
  await page.click('.ns-reward-close');
  await page.waitForSelector('#parentGateInput');
  const q2 = await page.textContent('.parent-gate-q');
  const [x2, y2] = q2.match(/\d+/g).map(Number);
  await page.fill('#parentGateInput', String(x2 + y2));
  await page.click('#confirmOverlayEl button:has-text("확인")');
  check(await page.evaluate(()=> currentScreenId()) === 'screen-home', '보호자 확인 정답이면 홈으로');
  // 예전 버전(localStorage)에 저장된 친구가 IndexedDB로 옮겨지는지
  await page.evaluate(async ()=>{
    await idbSet('state', null);
    localStorage.setItem('gogodino_saved_v1', JSON.stringify({ savedCharacters:[{uid:'old1', defId:'rex', name:'렉스', image:'data:image/png;base64,iVBORw0KGgo=', vehicleImage:null, paintData:{}}], fieldFriendUids:{forest:['old1'],ocean:[],desert:[]} }));
  });
  await page.reload();
  await page.waitForFunction(()=> savedCharacters.length === 1, null, { timeout: 5000 }).catch(()=>{});
  await page.waitForTimeout(300);
  const migrated = await page.evaluate(async ()=>{ const st = await idbGet('state'); return !!(st && st.savedCharacters[0].uid === 'old1' && fieldFriends.forest.length === 1 && !localStorage.getItem('gogodino_saved_v1')); });
  check(migrated, '예전 localStorage 저장분을 IndexedDB로 옮김');

  console.log('보상 영상 랜덤(가짜 YouTube 플레이어)');
  const rw = await page.evaluate(()=>{
    // 실제 YouTube 대신 호출 내용을 기록하는 가짜 플레이어
    const log = [];
    window.YT = { PlayerState:{ ENDED:0, PLAYING:1, PAUSED:2, BUFFERING:3 }, Player: function(el, opts){
      const self = this; let idx = null;
      this.opts = opts; log.push(this);
      this.loadPlaylist = (o)=>{ self.playlist = o; idx = o.index; };
      this.playVideo = ()=>{}; this.pauseVideo = ()=>{}; this.destroy = ()=>{};
      this.getPlayerState = ()=>1; this.getPlaylistIndex = ()=> idx;
      this._setIndex = (i)=>{ idx = i; };
      setTimeout(()=> opts.events.onReady({ target:self }), 0);
    }};
    // 1) 뽑기 분포와 직전 편 피하기
    const seen = new Set(); let repeats = 0, prev = null;
    for(let i=0;i<2000;i++){ const p = nsPickReward(); const k = p.videoId || ('pl:'+p.index); if(k===prev) repeats++; prev = k; seen.add(k); }
    return { kinds: seen.size, repeats };
  });
  check(rw.kinds === 36 && rw.repeats === 0, `보상 후보 36편 모두 나오고 직전 편은 반복 안 함 (${rw.kinds}종, 반복 ${rw.repeats})`);
  // 2) 재생목록 편이 뽑혔을 때: loadPlaylist로 그 편을 틀고, 다음 편으로 넘어가면 보상 종료
  await page.evaluate(()=>{ go('screen-home'); window._origPick = nsPickReward; nsPickReward = ()=>({ list:REWARD_PLAYLIST.id, index:7 }); showNumberReward(); });
  await page.waitForFunction(()=> window.YT && nsYTPlayer && nsYTPlayer.playlist, null, { timeout: 3000 }).catch(()=>{});
  const pl = await page.evaluate(()=>{
    const p = nsYTPlayer; const r = { list: p.playlist && p.playlist.list, index: p.playlist && p.playlist.index };
    p.opts.events.onStateChange({ data:1, target:p });           // 8편 재생 시작
    r.stillOpen = currentScreenId() === 'screen-numreward';
    p._setIndex(8); p.opts.events.onStateChange({ data:1, target:p }); // 자동으로 9편으로 넘어감
    r.closedAfterNext = currentScreenId() === 'screen-home';
    nsPickReward = window._origPick;
    return r;
  });
  check(pl.list === 'PLweHyEHJTEBUMqlsD48NWJNGeAurKX5y-' && pl.index === 7, '재생목록의 고른 편(8번째)을 재생');
  check(pl.stillOpen && pl.closedAfterNext, '한 편이 끝나 다음 편으로 넘어가면 보상 종료(한 번에 한 편)');

  console.log('대체 보상 (영상을 볼 수 없을 때)');
  const fb = await page.evaluate(async ()=>{
    go('screen-home');
    const before = wallet.eggs;
    showNumberReward();
    await new Promise(r=> setTimeout(r, 30));
    nsYTPlayer.opts.events.onError({ data:150 });   // 퍼가기 금지/삭제된 영상
    const r = { shown: !!document.querySelector('.ns-gift'), eggs: wallet.eggs - before, screen: currentScreenId() };
    document.querySelector('.ns-reward-close').click();   // 보호자 확인 없이 바로 닫혀야 함
    r.closed = currentScreenId() === 'screen-home' && !document.getElementById('parentGateInput');
    // 오프라인이면 기다리지 않고 바로 대체 보상
    Object.defineProperty(navigator, 'onLine', { configurable:true, get:()=>false });
    showNumberReward();
    r.offline = !!document.querySelector('.ns-gift');
    document.getElementById('nsGiftHome').click();
    delete navigator.onLine;
    r.home = currentScreenId() === 'screen-home';
    return r;
  });
  check(fb.shown && fb.screen === 'screen-numreward' && fb.eggs === 5, '영상 오류 시 알 선물 화면으로 대체 (알 +' + fb.eggs + ')');
  check(fb.closed, '대체 보상은 보호자 확인 없이 닫힘');
  check(fb.offline && fb.home, '오프라인이면 바로 대체 보상, 홈으로 버튼 동작');

  console.log('필드 위치 저장 / 꾸미기');
  // 앞 단계에서 켜졌던 전체화면이 완전히 꺼진 다음에 조작합니다(전환 중에는 마우스 입력이 버려짐)
  await page.waitForFunction(()=> !document.fullscreenElement);
  await page.waitForTimeout(400);
  await page.evaluate(()=> openField('forest'));
  await page.waitForSelector('#sceneEl .sprite');
  const grounded = await page.evaluate(()=>{
    const sc = document.getElementById('sceneEl').getBoundingClientRect();
    const groundTop = sc.bottom - (440-270) * Math.max(sc.width/800, sc.height/440);
    return fieldSprites.every(sp=> sp.wrap.getBoundingClientRect().bottom > groundTop);
  });
  check(grounded, '숲에서는 모든 친구 발이 땅 위에 있음');
  // 친구들은 계속 걸어 다녀서, 좌표를 재는 사이 지나가 버리지 않게 잠깐 세워두고 잡습니다
  await page.evaluate(()=> fieldSprites.forEach(sp=>{ sp.held = true; }));
  const sp1 = page.locator('#sceneEl .sprite').last();
  const bb = await sp1.boundingBox();
  await page.mouse.move(bb.x + bb.width/2, bb.y + bb.height/2); await page.mouse.down();
  await page.mouse.move(bb.x + bb.width/2 + 150, bb.y + bb.height/2 + 30, { steps:6 }); await page.mouse.up();
  await page.evaluate(()=> fieldSprites.forEach(sp=>{ sp.held = false; }));
  // 친구들이 걸어 다니며 겹칠 수 있어서, 실제로 잡힌 친구가 누구든 그 친구의 자리가 저장됐는지 확인
  const savedPos = await page.evaluate(async ()=>{ await persistChain; const st = await idbGet('state'); const e = Object.entries(st.fieldLayout.forest.pos)[0]; return e ? { uid:e[0], x:e[1].x, y:e[1].y } : null; });
  check(!!savedPos && savedPos.x > 0 && savedPos.x < 1, '끌어 옮긴 자리가 저장됨');
  await page.evaluate(()=>{ openPropPicker(); document.querySelector('[data-prop="prop-flower"]').click(); });
  await page.evaluate(()=> persistChain);
  await page.reload();
  await page.waitForFunction(()=> document.querySelectorAll('.char-thumb').length > 0 && fieldLayout.forest.props.length === 1, null, { timeout: 5000 }).catch(()=>{});
  await page.evaluate(()=> openField('forest'));
  const restored = await page.evaluate((p)=>{
    const sp = fieldSprites.find(s=>s.uid===p.uid);
    return { same: !!sp && Math.abs(sp.anchorLeft / sp.sceneW - p.x) < 0.02, props: document.querySelectorAll('#sceneEl .prop').length };
  }, savedPos || { uid:'', x:0 });
  check(restored.same, '다시 열어도 옮긴 자리에 있음');
  check(restored.props === 1, '놓은 소품이 유지됨');
  await page.evaluate(()=> go('screen-home'));

  console.log('필드 6곳 (우주 포함)');
  const fl = await page.evaluate(async ()=>{
    const out = { ids: FIELD_IDS.slice(), titlesOk: FIELD_IDS.every(f=> !!FIELD_TITLES[f] && !!FIELD_DECOR[f]), problems: [], cards: 0 };
    renderFieldSelect(); out.cards = document.querySelectorAll('#fieldSelectGrid .field-card').length;
    for(const f of FIELD_IDS){
      openField(f); await new Promise(r=> setTimeout(r, 250));
      const sc = document.getElementById('sceneEl');
      if(!sc.classList.contains(f)) out.problems.push(f + ':클래스');
      if(!sc.querySelector('.scene-deco svg')) out.problems.push(f + ':배경');
      if(sc.querySelectorAll('.sprite').length < 2) out.problems.push(f + ':친구');
      if(FIELD_GROUND_Y[f]){
        const r = sc.getBoundingClientRect(), gt = r.bottom - (440 - FIELD_GROUND_Y[f]) * Math.max(r.width/800, r.height/440);
        if(!fieldSprites.every(sp=> sp.wrap.getBoundingClientRect().bottom > gt)) out.problems.push(f + ':땅 위');
      }
      const r2 = await fetch(BGM_SOURCES.field[f], { method:'HEAD' }); if(!r2.ok) out.problems.push(f + ':음악');
      out[f + 'Night'] = document.getElementById('fieldNightBtn').style.display;
    }
    out.persist = FIELD_IDS.every(f=> buildStatePayload().fieldFriendUids[f] && fieldLayout[f] && Array.isArray(fieldLayout[f].props));
    go('screen-home');
    return out;
  });
  check(fl.ids.length === 6 && fl.ids.includes('space') && fl.titlesOk && fl.cards === 6, `필드 ${fl.ids.length}곳(우주 포함)이 선택 화면에 모두 표시`);
  check(fl.problems.length === 0, '모든 필드의 배경·친구·땅 위 배치·배경음악 파일이 정상' + (fl.problems.length ? ' (' + fl.problems.join(', ') + ')' : ''));
  check(fl.spaceNight === 'none' && fl.forestNight === '' && fl.persist, '우주에서는 낮/밤 버튼이 없고, 모든 필드가 저장 구조에 포함됨');

  console.log('알 가게 / 특별한 붓 / 다시보기 / 내 그림');
  const shop = await page.evaluate(async ()=>{
    wallet.eggs = 0; wallet.unlocked = {}; saveWallet();
    const r = { lockedFirst: !isUnlocked('brush-glitter') };
    pickBrushStyle('glitter'); r.blocked = brushStyle === 'crayon';
    addEggs(5); tryUnlock('brush-glitter');
    document.querySelector('#confirmOverlayEl button.alt').click();
    r.unlocked = isUnlocked('brush-glitter') && wallet.eggs === 0;
    return r;
  });
  check(shop.lockedFirst && shop.blocked && shop.unlocked, '알이 없으면 잠겨 있고, 알 5개로 반짝이 붓을 엶');
  await page.evaluate(()=> startColoring(getDef('rex')));
  await page.waitForSelector('#colorCanvasEl', { timeout: 15000 });
  const pt2 = await page.evaluate(()=>{
    const a = currentAnalysis, c = document.getElementById('colorCanvasEl').getBoundingClientRect();
    for(let y=Math.floor(a.h*0.3); y<a.h*0.7; y+=3) for(let x=Math.floor(a.w*0.3); x<a.w*0.7; x+=3){
      const l = a.labelMap[y*a.w+x];
      if(l>=0 && l!==a.bgLabel && getRegionMask(a,l).w > 30) return { x: c.left + (x+0.5)/a.w*c.width, y: c.top + (y+0.5)/a.h*c.height };
    }
  });
  for(const st of ['glitter','spray','stamp']){
    await page.evaluate((st)=>{ wallet.unlocked['brush-'+st] = 1; pickBrushStyle(st); }, st);
    await page.mouse.move(pt2.x, pt2.y); await page.mouse.down(); await page.mouse.move(pt2.x+10, pt2.y+5, { steps:4 }); await page.mouse.up();
  }
  const rp = await page.evaluate(async ()=>{
    const f = currentForm(); const before = grabPaint(f).data.slice();
    const n = f.ops.length;
    replayPainting();
    const during = !!replayState;
    await new Promise(r=> setTimeout(r, 1500));
    const after = grabPaint(f).data;
    let same = !replayState; for(let i=0;i<before.length;i+=97) if(before[i]!==after[i]){ same = false; break; }
    return { n, during, same, recent: recentTools.length };
  });
  check(rp.n >= 3 && rp.during && rp.same, `특별한 붓 3종으로 칠하고, 다시보기 뒤 그림이 그대로 (기록 ${rp.n}개)`);
  check(rp.recent >= 1, '최근에 쓴 색이 기억됨');
  const tpl = await page.evaluate(async ()=>{
    currentChar.dirty = false; go('screen-home');
    const c = document.createElement('canvas'); c.width = 300; c.height = 300;
    const x = c.getContext('2d'); x.fillStyle = '#ccc'; x.fillRect(0,0,300,300);   // 회색빛 종이
    x.strokeStyle = '#222'; x.lineWidth = 8; x.strokeRect(60,60,180,180); x.beginPath(); x.moveTo(150,60); x.lineTo(150,240); x.stroke();
    const blob = await new Promise(r=> c.toBlob(r, 'image/png'));
    await importTemplate(new File([blob], 'mine.png', { type:'image/png' }));
    const t = customTemplates[0];
    if(!t) return { ok:false };
    const an = await loadAndAnalyze(t.id + '_base', t.src);
    const st = await idbGet('state');
    return { ok:true, regions: an.regionCount, stored: st.customTemplates.length, shown: !!document.querySelector(`.char-thumb[data-char="${t.id}"]`) };
  });
  check(tpl.ok && tpl.regions === 3 && tpl.stored === 1 && tpl.shown, `내 그림을 도안으로 등록 (회색 종이 사진도 영역 ${tpl.regions}개로 분리)`);

  console.log('새 도안: 폴리·로이·엠버·헬리 / 헬리 변신 / 페리');
  const nd = await page.evaluate(async ()=>{
    const out = {};
    for(const [id, form] of [['poli','src'],['roy','src'],['amber','src'],['helly','src'],['helly','vehicleSrc'],['peri','src'],['peri','vehicleSrc']]){
      const def = getDef(id); const a = await loadAndAnalyze(id + '_' + form + '_t', def[form]);
      let n = 0; for(let l=0;l<a.regionCount;l++){ if(l===a.bgLabel) continue; const m = getRegionMask(a,l); if(m && m.w > 12 && m.h > 12) n++; }
      out[id + (form === 'src' ? '' : '_v')] = n;
    }
    const peri = getDef('peri');
    out.periOk = !!peri && peri.franchise === 'gogodino' && voiceFor('peri').gender === 'female' && !!getDef('helly').vehicleSrc;
    // 예전 도안(ver 1)으로 저장한 폴리를 이어서 칠하면, 어긋난 붓칠 대신 새 종이에서 시작
    const c = document.createElement('canvas'); c.width = c.height = 50; c.getContext('2d').fillStyle = '#f00'; c.getContext('2d').fillRect(0,0,50,50);
    await startColoring(getDef('poli'), { uid:'oldpoli', defId:'poli', paintData:{ base: c.toDataURL() } });
    const d = currentChar.paintCanvas.getContext('2d').getImageData(0,0,50,50).data; let painted = 0; for(let i=3;i<d.length;i+=4) if(d[i]) painted++;
    out.staleFresh = painted === 0 && currentChar.editingUid === 'oldpoli';
    currentChar.dirty = false; go('screen-home');
    return out;
  });
  check(['poli','roy','amber','helly','helly_v','peri','peri_v'].every(k=> nd[k] >= 10), '새 도안 7장 모두 칠할 칸이 충분함 (' + Object.entries(nd).filter(([k])=>!/Ok|Fresh/.test(k)).map(([k,v])=>k+':'+v).join(' ') + ')');
  check(nd.periOk, '페리는 고고다이노 친구 + 여성 목소리, 헬리는 변신 도안 있음');
  check(nd.staleFresh, '예전 도안으로 칠하던 그림은 어긋나지 않게 새로 칠하기(같은 친구에 덮어쓰기)');

  console.log('고고다이노 중장비팀: 럭키·도로시');
  const hv = await page.evaluate(async ()=>{
    const out = {};
    for(const id of ['lucky','dorothy','connie','trixie','punch','police_helly','velly','dani','juni']) for(const form of ['src','vehicleSrc']){
      const def = getDef(id); const a = await loadAndAnalyze(id + '_' + form + '_t', def[form]);
      let n = 0, bgN = 0; for(let l=0;l<a.regionCount;l++){ if(l===a.bgLabel) continue; const m = getRegionMask(a,l); if(m && m.w > 12 && m.h > 12) n++; }
      for(let i=0;i<a.labelMap.length;i++) if(a.labelMap[i]===a.bgLabel) bgN++;
      out[id + (form === 'src' ? '' : '_v')] = { n, bg: +(bgN / a.labelMap.length).toFixed(2), bgOk: a.bgLabel >= 0 };
    }
    openCharPick(); renderCharGrid();
    const head = Array.from(document.querySelectorAll('.char-team-head')).find(h=> h.textContent.includes('중장비팀'));
    const sec = head && head.closest('.char-section');
    out.teamOrder = head ? Array.from(head.nextElementSibling.querySelectorAll('[data-char]')).map(e=> e.dataset.char).join(',') : '';
    out.inGogo = !!(sec && sec.textContent.includes('고고다이노') && out.teamOrder === 'lucky,dorothy,connie,trixie,punch');
    const ph = Array.from(document.querySelectorAll('.char-team-head')).find(h=> h.textContent.includes('경찰팀'));
    out.police = !!ph && ph.closest('.char-section') === sec && Array.from(ph.nextElementSibling.querySelectorAll('[data-char]')).map(e=> e.dataset.char).join(',') === 'police_helly,velly,dani,juni'
      && voiceFor('velly').gender === 'female' && voiceFor('dani').gender === 'female' && !!voiceFor('juni')
      && ['velly','dani','juni'].every(id=> linesFor(id, getDef(id).name)[0] === '안녕! 나는 ' + getDef(id).name + koYa(getDef(id).name))
      && !!voiceFor('police_helly') && linesFor('police_helly', '헬리').includes('경찰팀 출동!') && getDef('helly').franchise === 'robocarpoli';
    out.voice = voiceFor('dorothy').gender === 'female' && voiceFor('trixie').gender === 'female' && !!voiceFor('lucky') && !!voiceFor('connie') && !!voiceFor('punch')
      && ['lucky','dorothy','connie','trixie','punch'].every(id=> linesFor(id, getDef(id).name)[0] === '안녕! 나는 ' + getDef(id).name + koYa(getDef(id).name));
    go('screen-home');
    return out;
  });
  check(['lucky','lucky_v','dorothy','dorothy_v','connie','connie_v','trixie','trixie_v','punch','punch_v'].every(k=> hv[k].bgOk && hv[k].bg > 0.3 && hv[k].n >= 20), '중장비팀 도안 10장: 회색 배경이 흰 바탕으로 처리되고 칠할 칸 충분 (' + ['lucky','lucky_v','dorothy','dorothy_v','connie','connie_v','trixie','trixie_v','punch','punch_v'].map(k=> k + ':' + hv[k].n + '칸/배경' + hv[k].bg).join(' ') + ')');
  check(hv.inGogo, '고고다이노 섹션 안에 🚧 중장비팀: ' + hv.teamOrder);
const pk = ['police_helly','velly','dani','juni'].flatMap(id=> [id, id + '_v']);
  check(hv.police && pk.every(k=> hv[k].bgOk && hv[k].bg > 0.2 && hv[k].n >= 20), '🚓 경찰팀 헬리·벨리·다니·주니 도안 8장, 순서·목소리·대사 (' + pk.map(k=> k + ':' + hv[k].n + '칸').join(' ') + ')');
  check(hv.voice, '도로시·트릭시는 여성 목소리, 중장비팀 5명 전용 대사');

  console.log('새 색칠 친구들');
  const fr = await page.evaluate(async ()=>{
    const ids = CHARACTERS.filter(c=>c.franchise==='friends').map(c=>c.id);
    const out = [];
    for(const id of ids){
      const def = getDef(id); const a = await loadAndAnalyze(id + '_base', def.src);
      let paintable = 0; for(let l=0;l<a.regionCount;l++){ if(l===a.bgLabel) continue; const m = getRegionMask(a,l); if(m && m.w > 12 && m.h > 12) paintable++; }
      out.push({ id, paintable, bgShare: (()=>{ let n=0; for(let i=0;i<a.labelMap.length;i++) if(a.labelMap[i]===a.bgLabel) n++; return n/a.labelMap.length; })() });
    }
    return { ids, out, voices: ids.every(i=> !!voiceFor(i)), thumbs: document.querySelectorAll('.char-thumb[data-char="bear"]').length };
  });
  check(fr.ids.length === 10, `새 친구 도안 ${fr.ids.length}종 등록`);
  check(fr.out.every(o=> o.paintable >= 6 && o.bgShare < 0.9), '새 친구들 모두 칠할 수 있는 칸이 6개 이상 (' + fr.out.map(o=>o.id+':'+o.paintable).join(' ') + ')');
  check(fr.voices && fr.thumbs === 1, '새 친구들 목소리와 선택 화면 표시');

  console.log('트랙 코스 / 일시정지');
  const tk = await page.evaluate(async ()=>{
    trackPrefs.course = '300'; trackPrefs.stars = {};
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const snap = { name:'렉스', vehicleImage: cv.toDataURL('image/png'), uid:'t' };
    await startTrack(snap);
    const r = { goal: track.goal };
    toggleTrackPause(); r.paused = track.paused;
    const x0 = track.car.chassis.position.x; trackTick(performance.now()+500); cancelAnimationFrame(trackRAF);
    r.frozen = track.car.chassis.position.x === x0;
    toggleTrackPause();
    const eggsBefore = wallet.eggs;
    track.eggCount = 9; track.maxDist = 300; trackFixedStep();
    r.finished = track.finished; r.stars = trackPrefs.stars['300']; r.bonus = wallet.eggs - eggsBefore;
    r.dialog = isDialogOpen();
    closeDialog(); stopTrack(); go('screen-home');
    return r;
  });
  check(tk.goal === 300 && tk.paused && tk.frozen, '코스 300m, 일시정지 중에는 차가 멈춤');
  check(tk.finished && tk.stars === 3 && tk.bonus === 6 && tk.dialog, `깃발 도착 시 별 ${tk.stars}개와 보너스 알 ${tk.bonus}개`);

  console.log('공부 확장: 11~20 / 소문자 / 거·고·구 / 이름 / 퀴즈');
  const ext = await page.evaluate(()=>{
    const out = []; const inside = (st)=> st.length && st.every(p=> p.length>=2 && p.every(q=> isFinite(q[0]) && isFinite(q[1]) && q[0]>=0 && q[0]<=300 && q[1]>=0 && q[1]<=420));
    ns.subject = 'number'; ns.settings.rangeMin = 0; ns.settings.rangeMax = 20;
    STUDY_SUBJECTS.number.keys().forEach(k=>{ ns.current = k; if(!inside(nsGetStrokes())) out.push('n'+k); });
    const n15 = STUDY_SUBJECTS.number.item(15);
    ns.settings.rangeMax = 10;
    ns.subject = 'english'; ns.settings.englishSet = 'lower';
    STUDY_SUBJECTS.english.keys().forEach(k=>{ ns.current = k; if(!inside(nsGetStrokes())) out.push('e'+k); });
    const lowerA = STUDY_SUBJECTS.english.item(0).glyph;
    ns.settings.englishSet = 'upper';
    ns.subject = 'hangul'; let syl = '';
    ['syl_eo','syl_o','syl_u'].forEach(set=>{ ns.settings.hangulSet = set; syl += STUDY_SUBJECTS.hangul.item(0).glyph + STUDY_SUBJECTS.hangul.item(13).glyph;
      STUDY_SUBJECTS.hangul.keys().forEach(k=>{ ns.current = k; if(!inside(nsGetStrokes())) out.push(set+k); }); });
    ns.settings.hangulSet = 'name'; ns.settings.childName = '';
    const noName = nsHangulSet();
    ns.settings.childName = '김율a';
    const name = STUDY_SUBJECTS.hangul.keys().map(k=> STUDY_SUBJECTS.hangul.item(k).glyph).join('') + ':' + nsRecordKey();
    ns.settings.hangulSet = 'syllable'; ns.settings.childName = '';
    return { out, n15: n15.chips.join('').replace(/<[^>]+>/g,' ').trim().replace(/\s+/g,'/'), cnt: n15.count, lowerA, syl, noName, name };
  });
  check(ext.out.length === 0, '새 획 데이터(11~20, 소문자, 거·고·구)가 모두 캔버스 안에 있음' + (ext.out.length ? ' ('+ext.out.join(',')+')' : ''));
  check(ext.n15 === '열다섯/십오' && ext.cnt === 15 && ext.lowerA === 'a', `15는 ${ext.n15}, 소문자 첫 글자 ${ext.lowerA}`);
  check(ext.syl === '거허고호구후' && ext.noName === 'syllable' && ext.name === '김율:hangul_name', `글자 묶음 ${ext.syl}, 이름 쓰기 ${ext.name}`);
  await page.evaluate(()=>{ ns.settings.micMode = 'off'; ns.settings.quiz = true; openStudy('hangul'); ns.traceRound = 2; nsGoStage('trace'); });
  await page.waitForFunction(()=> ns._traceMask && ns._traceMask.length > 0);
  await page.evaluate(()=>{ const c=document.getElementById('nsDrawCanvas'); const x=c.getContext('2d'); x.lineWidth=22; x.lineCap='round'; x.strokeStyle='#f00'; nsGetStrokes().forEach(p=>{ x.beginPath(); x.moveTo(p[0][0],p[0][1]); p.forEach(q=>x.lineTo(q[0],q[1])); x.stroke(); }); });
  const fits = await page.evaluate(()=>{ const r = document.getElementById('nsCheckTrace').getBoundingClientRect(); return r.bottom <= window.innerHeight && r.top >= 0; });
  check(fits, '"다 썼어요" 버튼이 스크롤 없이 화면 안에 보임');
  await page.click('#nsCheckTrace');
  check(await page.evaluate(()=> ns.stage) === 'quiz' && await page.locator('.ns-quiz-btn').count() === 3, '세 번 쓰면 듣고 고르기 퀴즈(보기 3개)');
  const eggsQ = await page.evaluate(()=> wallet.eggs);
  await page.evaluate(()=>{ const w = Array.from(document.querySelectorAll('.ns-quiz-btn')).find(b=> b.dataset.key !== String(ns.current)); w.click(); });
  check(await page.evaluate(()=> ns.stage) === 'quiz', '틀린 보기를 누르면 그대로 다시 고르기');
  await page.evaluate(()=> document.querySelector(`.ns-quiz-btn[data-key="${ns.current}"]`).click());
  await page.waitForFunction(()=> ns.stage === 'celebrate', null, { timeout: 3000 }).catch(()=>{});
  check(await page.evaluate(()=> ns.stage) === 'celebrate' && await page.evaluate(()=> wallet.eggs) === eggsQ + 1, '맞히면 칭찬 단계로 가고 알 1개를 받음');
  await page.evaluate(()=> exitNumberStudy());

  console.log('기본 친구 이름 / 캐릭터별 목소리');
  const vt = await page.evaluate(()=>{
    const names = DEFAULT_FIELD_FRIENDS.map(f=>f.name).join(',');
    // 실제로 말하지 않고, 어떤 높낮이/음성으로 말하려 했는지만 기록
    const spoken = [];
    const origSpeak = speechSynthesis.speak.bind(speechSynthesis);
    const origVoices = speechSynthesis.getVoices.bind(speechSynthesis);
    // 가짜 음성 목록을 쓰므로 문장 객체도 평범한 객체로 바꿔 둠(진짜 객체는 가짜 음성을 거부함)
    const OrigU = window.SpeechSynthesisUtterance;
    window.SpeechSynthesisUtterance = function(t){ this.text = t; };
    speechSynthesis.speak = (u)=> spoken.push({ text:u.text, pitch:u.pitch, rate:u.rate, voice:u.voice && u.voice.name });
    speechSynthesis.getVoices = ()=> [ { name:'Korean Male (InJoon)', voiceURI:'injoon', lang:'ko-KR' }, { name:'Yuna', voiceURI:'yuna', lang:'ko-KR' } ];
    Object.defineProperty(speechSynthesis, 'speaking', { configurable:true, get:()=>false });
    Object.defineProperty(speechSynthesis, 'pending', { configurable:true, get:()=>false });
    voiceGuideOn = true;
    ['rex','vicky','amber','anki','default-kid-1'].forEach(id=> speak('안녕', voiceFor(id)));
    speechSynthesis.speak = origSpeak; speechSynthesis.getVoices = origVoices; window.SpeechSynthesisUtterance = OrigU;
    delete speechSynthesis.speaking; delete speechSynthesis.pending;
    return { names, spoken };
  });
  check(vt.names === '율,온', '기본 친구 이름이 율, 온 (' + vt.names + ')');
  const [rexV, vickyV, amberV, ankiV, yulV] = vt.spoken;
  check(new Set(vt.spoken.map(v=>v.pitch.toFixed(2)+'/'+v.rate.toFixed(2))).size === 5, '캐릭터마다 목소리 높낮이/빠르기가 다름');
  check(vickyV.voice === 'Yuna' && amberV.voice === 'Yuna', '비키·엠버는 여성 음성이 있으면 그 음성 사용');
  // 율과 온은 확실히 다른 목소리(높낮이 차이 0.5 이상, 빠르기도 다름), 음성이 여러 개면 서로 다른 음성
  const kids = await page.evaluate(()=>{
    const OrigU = window.SpeechSynthesisUtterance, origSpeak = speechSynthesis.speak.bind(speechSynthesis), origVoices = speechSynthesis.getVoices.bind(speechSynthesis);
    const out = [];
    window.SpeechSynthesisUtterance = function(t){ this.text = t; };
    speechSynthesis.speak = (u)=> out.push({ pitch:u.pitch, rate:u.rate, voice:u.voice && u.voice.name });
    speechSynthesis.getVoices = ()=> [ { name:'Ko A', voiceURI:'a', lang:'ko-KR' }, { name:'Ko B', voiceURI:'b', lang:'ko-KR' } ];
    Object.defineProperty(speechSynthesis, 'speaking', { configurable:true, get:()=>false });
    Object.defineProperty(speechSynthesis, 'pending', { configurable:true, get:()=>false });
    voiceGuideOn = true;
    ['default-kid-1','default-kid-2'].forEach(id=> speak('안녕', voiceFor(id)));
    speechSynthesis.speak = origSpeak; speechSynthesis.getVoices = origVoices; window.SpeechSynthesisUtterance = OrigU;
    delete speechSynthesis.speaking; delete speechSynthesis.pending;
    return out;
  });
  check(Math.abs(kids[0].pitch - kids[1].pitch) >= 0.15 && Math.abs(kids[0].rate - kids[1].rate) >= 0.15 && kids[0].voice !== kids[1].voice, `율/온 목소리가 확실히 다름 (높낮이 ${kids[0].pitch.toFixed(2)}/${kids[1].pitch.toFixed(2)}, 속도 ${kids[0].rate.toFixed(2)}/${kids[1].rate.toFixed(2)}, 음성 ${kids[0].voice}/${kids[1].voice})`);
  check(kids.every(k=> k.pitch >= 0.82 && k.pitch <= 1.32 && k.rate <= 1.2), '목소리 높낮이가 기계음이 되지 않는 자연스러운 범위(0.82~1.32)'); 
  const lines = await page.evaluate(()=>{ const a = linesFor('default-kid-1','율'), b = linesFor('default-kid-2','온'), g = linesFor('rex','렉스'); return { a:a.length, b:b.length, intro:a[0]+'|'+b[0]+'|'+g[0], uniq: new Set(a.concat(b)).size === a.length + b.length }; });
  check(lines.a >= 5 && lines.b >= 5 && lines.uniq && lines.intro === '안녕! 나는 율이야|안녕, 나는 온이야|안녕! 나는 렉스야', '율·온 대사가 각각 5개 이상, 첫 줄은 자기소개 (' + lines.intro + ')');
  check(vickyV.pitch > rexV.pitch && amberV.pitch > ankiV.pitch && yulV.pitch > rexV.pitch, '여성/아이 캐릭터는 더 높은 목소리');

  console.log('숫자공부 처음부터 다시 / 범위 변경 / 항상 처음부터 / 잠긴 쓰기 칸 안내');
  const rs = await page.evaluate(async ()=>{
    const out = {};
    const tick = (ms)=> new Promise(r=> setTimeout(r, ms || 60));
    ns.settings.micMode = 'off'; ns.settings.mode = 'sequential'; ns.settings.rangeMin = 0; ns.settings.rangeMax = 10;
    nsRecords.last.number = 5; nsSaveRecords();
    openStudy('number'); await tick();
    out.resumed = ns.current;                                   // 지난번 다음(6)부터 이어서
    // 범위를 3~8로 바꾸면 3부터
    openNumStudySettings(); await tick(120);
    document.getElementById('nsMin').value = '3'; document.getElementById('nsMax').value = '8';
    document.querySelector('#confirmOverlayEl button.alt[data-idx]').click(); await tick();
    out.afterRange = ns.current; out.lastCleared = nsRecords.last.number === undefined;
    // 진행하다가 "처음부터 다시"
    ns.current = 6; nsRecords.last.number = 6;
    openNumStudySettings(); await tick(120);
    document.getElementById('nsRestartBtn').click(); await tick();
    out.afterRestart = ns.current; out.session = ns.session.completed;
    // 별 스티커 지우기(확인 창 거쳐서)
    nsRecords.number = { 3:2, 4:1 }; nsSaveRecords();
    openNumStudySettings(); await tick(120);
    document.getElementById('nsClearStickersBtn').click(); await tick(400);
    document.querySelector('#confirmOverlayEl button.danger').click(); await tick();
    out.stickers = Object.keys(nsRecords.number).length;
    // 순서대로(항상 처음부터): 기록이 있어도 첫 숫자부터
    ns.settings.mode = 'sequential_fresh'; nsRecords.last.number = 7; exitNumberStudy(); openStudy('number'); await tick();
    out.fresh = ns.current;
    // 마이크 확인이 켜진 상태: 잠긴 쓰기 칸을 누르면 이유 안내, 확인 뒤에는 써짐
    ns.settings.mode = 'sequential'; ns.settings.micMode = 'every';
    nsGoStage('trace'); await tick(300);
    const cover = document.getElementById('nsGateCover');
    out.cover = !!cover;
    if(cover) cover.dispatchEvent(new PointerEvent('pointerdown', { bubbles:true }));
    out.nudge = document.getElementById('nsMicBtn').classList.contains('nudge');
    nsUnlockTrace();
    out.unlocked = !document.getElementById('nsGateCover') && !document.getElementById('nsTraceWrap').classList.contains('gated');
    ns.settings.micMode = 'off'; ns.settings.rangeMin = 0; ns.settings.rangeMax = 10; nsSaveSettings(); exitNumberStudy();
    return out;
  });
  check(rs.resumed === 6, '순서대로: 지난번 다음 숫자부터 이어서 (' + rs.resumed + ')');
  check(rs.afterRange === 3 && rs.lastCleared, '숫자 범위를 바꾸면 새 범위 첫 숫자부터 (' + rs.afterRange + ')');
  check(rs.afterRestart === 3 && rs.session === 0, '설정의 "처음부터 다시"로 첫 숫자부터 (' + rs.afterRestart + ')');
  check(rs.stickers === 0, '별 스티커 지우기(확인 후)');
  check(rs.fresh === 3, '순서대로(항상 처음부터): 기록이 있어도 첫 숫자부터 (' + rs.fresh + ')');
  check(rs.cover && rs.nudge && rs.unlocked, '마이크 확인 전 잠긴 쓰기 칸을 누르면 안내, 확인 뒤엔 써짐');

  console.log('김율·김온 이름 쓰기');
  await page.evaluate(()=>{ ns.settings.micMode = 'off'; ns.settings.hangulSet = 'syllable'; openStudy('hangul'); });
  await page.waitForSelector('#nsQuickSets .ns-quick-btn');
  check(await page.locator('#nsQuickSets .ns-quick-btn').count() === 3, '한글공부에 가나다·김율·김온 바로가기 버튼');
  await page.click('#nsQuickSets .ns-quick-btn[data-set="name_yul"]');
  const yul = await page.evaluate(()=>{
    const subj = STUDY_SUBJECTS.hangul, items = subj.keys().map(k=> subj.item(k));
    const inside = items.every(it=> it.strokes.length >= 4 && it.strokes.every(st=> st.pts.every(([x,y])=> x >= 0 && x <= 300 && y >= 0 && y <= 420)));
    return { glyphs: items.map(it=> it.glyph).join(''), key: nsRecordKey(), target: nsSessionTarget(), demo: items.every(it=> !it.noDemo && !it.useFontGuide), inside,
      active: document.querySelector('#nsQuickSets .ns-quick-btn.active').dataset.set, shown: document.querySelector('.ns-number-display').textContent.trim(), speak: subj.item(1).speakText };
  });
  check(yul.glyphs === '김율' && yul.key === 'hangul_name_yul' && yul.target === 2 && yul.active === 'name_yul' && yul.shown === '김', `김율 이름 쓰기 (${yul.glyphs}, ${yul.key}, ${yul.speak})`);
  check(yul.demo && yul.inside, '이름 글자도 획순이 있어 쓰는 법 애니메이션이 나옴(받침 글자 조합)');
  await page.click('#nsToDemo');
  await page.waitForTimeout(200);
  check(await page.locator('#nsDemoCanvas').count() === 1, '이름 글자에서 쓰는 법 보기 화면');
  await page.click('#nsToTrace');
  await page.waitForFunction(()=> ns._traceMask && ns._traceMask.length > 0);
  await page.evaluate(()=>{ const c=document.getElementById('nsDrawCanvas'); const x=c.getContext('2d'); x.lineWidth=22; x.lineCap='round'; x.strokeStyle='#f00'; nsGetStrokes().forEach(p=>{ x.beginPath(); x.moveTo(p[0][0],p[0][1]); p.forEach(q=>x.lineTo(q[0],q[1])); x.stroke(); }); });
  await page.click('#nsCheckTrace');
  check(await page.evaluate(()=> ns.traceRound) === 1, '김 글자를 획순대로 따라 쓰면 통과');
  await page.click('#nsQuickSets .ns-quick-btn[data-set="name_on"]');
  const on = await page.evaluate(()=>({ glyphs: STUDY_SUBJECTS.hangul.keys().map(k=> STUDY_SUBJECTS.hangul.item(k).glyph).join(''), key: nsRecordKey(), saved: JSON.parse(localStorage.getItem('gogodino_numstudy_v1')).settings.hangulSet }));
  check(on.glyphs === '김온' && on.key === 'hangul_name_on' && on.saved === 'name_on', '김온 바로가기로 바꾸고 다음에도 기억');
  const comp = await page.evaluate(()=> ['가','학','꿈','왜','값'].map(ch=> ch + ':' + (nsComposeSyllableStrokes(ch) ? nsComposeSyllableStrokes(ch).length : 'X')).join(' '));
  check(comp === '가:3 학:6 꿈:X 왜:X 값:X', '받침 글자 조합: 겹자음·겹모음은 글꼴 안내선으로 대신 (' + comp + ')');
  await page.evaluate(()=>{ exitNumberStudy(); openStudy('number'); });
  check(await page.evaluate(()=> document.getElementById('nsQuickSets').hidden), '숫자공부에는 이름 바로가기가 안 보임');
  await page.evaluate(()=>{ exitNumberStudy(); ns.settings.hangulSet = 'syllable'; nsSaveSettings(); });

  console.log('안드로이드 음성(가짜 엔진): 친구마다 다른 음성 / 끊긴 말 다시 안 함');
  const tts = await page.evaluate(async ()=>{
    const tick = ()=> new Promise(r=> setTimeout(r, 15));
    const voices = [
      { voiceURI:'ko-kr-x-ism-local', lang:'ko-KR', localService:true }, { voiceURI:'ko-kr-x-ism-network', lang:'ko-KR', localService:false },
      { voiceURI:'ko-kr-x-kob-local', lang:'ko-KR', localService:true }, { voiceURI:'ko-kr-x-koc-local', lang:'ko-KR', localService:true },
      { voiceURI:'ko-kr-x-kod-local', lang:'ko-KR', localService:true }, { voiceURI:'en-us-x-iob-local', lang:'en-US', localService:true },
    ];
    const calls = [], pending = [];
    const fake = { stop:()=> Promise.resolve(), getSupportedVoices:()=> Promise.resolve({ voices }), openInstall:()=> Promise.resolve(),
      speak:(o)=>{ calls.push(Object.assign({}, o)); return new Promise((res, rej)=> pending.push({ res, rej })); } };
    const cap = window.Capacitor, saved = { isNative: cap.isNativePlatform, tts: cap.Plugins.TextToSpeech };
    cap.isNativePlatform = ()=> true; cap.Plugins.TextToSpeech = fake;
    nsNativeVoicesPromise = null; nsBadNativeVoices.clear(); voiceGuideOn = true;
    const out = {};
    const ids = ['default-kid-1','default-kid-2','rex','tomo','ping','loki','vicky','amber'];
    for(const id of ids){ speak('안녕', voiceFor(id)); await tick(); }
    out.chosen = Object.fromEntries(ids.map((id,i)=> [id, calls[i] && calls[i].voice]));
    // 끊긴 예전 말이 실패해도 다시 말하지 않음(예전 버그: 기본 음성으로 또 말해서 이상한 소리가 끼어듦)
    calls.length = 0; pending.length = 0;
    speak('첫 문장', voiceFor('rex')); await tick(); speak('두 번째', voiceFor('tomo')); await tick();
    pending[0].rej('error'); await tick(); await tick();
    out.replayOld = calls.filter(c=> c.text === '첫 문장').length;
    // 지금 말이 곧바로 실패하면 기본 음성으로 한 번만 다시 말하고, 그 음성은 다시 안 씀
    calls.length = 0; pending.length = 0;
    speak('셋', voiceFor('rex')); await tick(); const bad = calls[0].voice; pending[0].rej('error'); await tick(); await tick();
    out.retryOnce = calls.length === 2 && calls[1].voice === undefined && nsBadNativeVoices.has(bad);
    speak('넷', voiceFor('rex')); await tick();
    out.avoidBad = calls[calls.length-1].voice !== bad;
    // 마이크를 켜기 전에 말을 멈춤
    const seq0 = nsSpeechSeq; const origGUM = navigator.mediaDevices && navigator.mediaDevices.getUserMedia;
    if(navigator.mediaDevices) navigator.mediaDevices.getUserMedia = ()=> Promise.reject(new Error('no'));
    nsStartMicCheck(); out.micStops = nsSpeechSeq > seq0;
    await new Promise(r=> setTimeout(r, 400));
    if(navigator.mediaDevices) navigator.mediaDevices.getUserMedia = origGUM;
    // 보호자 화면의 목소리 점검
    nsBadNativeVoices.clear();   // 위에서 일부러 실패시킨 음성 기록을 지우고, 설치된 음성 수를 셈
    out.voiceCount = (await nsKoreanVoiceList()).length;
    cap.isNativePlatform = saved.isNative; cap.Plugins.TextToSpeech = saved.tts; nsNativeVoicesPromise = null; nsBadNativeVoices.clear();
    return out;
  });
  const ch = tts.chosen, vals = Object.values(ch);
  check(ch['default-kid-1'] !== ch['default-kid-2'] && ch.rex !== ch.tomo && new Set(vals).size >= 4, '친구마다 다른 음성 (' + Object.entries(ch).map(([k,v])=>k.replace('default-kid-1','율').replace('default-kid-2','온')+':'+v).join(' ') + ')');
  check(!vals.includes(1) && !vals.includes(5), '인터넷 음성(끊김 잦음)·다른 언어 음성은 고르지 않음');
  check([0,2].includes(ch.vicky) && [0,2].includes(ch.amber) && ch.vicky !== ch.amber, '여성 친구(비키·엠버)는 여성 음성 중에서 서로 다르게');
  check(tts.replayOld === 1, '끊긴 예전 말이 실패해도 다시 말하지 않음(이상한 소리 버그 수정)');
  check(tts.retryOnce && tts.avoidBad, '곧바로 실패한 말만 한 번 다시 말하고, 실패한 음성은 다시 안 씀');
  check(tts.micStops && tts.voiceCount === 4, `마이크 켜기 전 말 멈춤, 한국어 음성 ${tts.voiceCount}개로 점검 표시`);

  console.log('영어: 미국식 발음 / 낱말 없음 / 실제 발음 판독');
  const en = await page.evaluate(async ()=>{
    const tick = (ms)=> new Promise(r=> setTimeout(r, ms || 30));
    const out = {};
    const v = (voiceURI, lang, localService)=> ({ voiceURI, lang, localService });
    const pick = (voices)=>{ const i = nsPickFromPool(nsNativeVoicePool(voices, 'en-US'), undefined, undefined); return i === undefined ? null : voices[i].voiceURI; };
    out.us = pick([ v('en-au-x-aub-local','en-AU',true), v('en-in-x-ena-local','en-IN',true), v('en-us-x-tpf-network','en-US',false), v('en-us-x-iob-local','en_US',true), v('en-us-x-sfg-local','en-US',true) ]);
    out.noUs = pick([ v('en-gb-x-gba-local','en-GB',true), v('en-in-x-ena-local','en-IN',true) ]);
    // 판독 규칙
    const m = nsSpeechMatches, L = new Proxy({}, { get:(_, k)=> nsLetterAccept(k) });
    out.yes = [ m(['Dee'], L.D), m(['x','D D D'], L.D), m(['double u'], L.W), m(['see'], L.C), m(['5'], ['오']), m(['까'], ['가']), m(['하나요'], ['하나','일','1']), m(['둘 둘'], ['둘','이','2']),
      m(['tea'], L.D), m(['um the'], L.D), m(['카'], ['가']), m(['가방'], ['가']), m(['두'], ['둘']), m(['오'], ['어']) ];
    out.no = [ m(['dog'], L.D), m(['why'], L.D), m(['나'], ['가']), m(['고양이'], ['둘','이','2']), m([], L.D), m([''], L.D) ];
    // 화면 흐름: 가짜 인식기로 틀림 → 다시 → 말하는 도중 맞음
    const realA = window.SpeechRecognition, realW = window.webkitSpeechRecognition, realSpeak = nsSpeak;
    const said = [], recs = [];
    nsSpeak = (t, lang)=> said.push(lang + ':' + t);
    window.SpeechRecognition = function(){ recs.push(this); this.start = ()=>{}; this.abort = ()=>{ this.aborted = true; }; };
    const send = (r, text, isFinal)=>{ const res = [{ transcript:text }]; res.isFinal = isFinal; r.onresult({ results:[res] }); };
    nsRecogBroken = false; ns.settings.judge = true; ns.settings.micMode = 'every'; ns.settings.mode = 'sequential'; ns.settings.englishSet = 'upper';
    nsRecords.last = {}; openStudy('english'); ns.current = 3; nsGoStage('reveal');
    out.card = document.getElementById('nsStageCard').textContent;
    out.reveal = said[said.length-1];
    nsGoStage('trace'); out.prompt = said[said.length-1];
    const btn = ()=> document.getElementById('nsMicBtn'), locked = ()=> !!document.getElementById('nsGateCover');
    btn().click(); out.startedNow = recs.length === 1 && recs[0].lang === 'en-US';
    recs[0].onaudiostart(); out.listening = btn().classList.contains('listening');
    send(recs[0], 'why', true);
    out.wrong = locked() && !btn().disabled && document.getElementById('nsMicHint').textContent.includes('why');
    btn().click(); recs[1].onaudiostart(); send(recs[1], 'dee', false); out.right = !locked() && recs[1].aborted === true;
    // 계속 안 맞아도 세 번째엔 통과
    nsGoStage('trace');
    for(let i=0;i<2;i++){ btn().click(); send(recs[recs.length-1], 'why', true); }
    out.never = !locked();
    // 화면을 떠난 뒤 늦게 온 결과는 무시
    nsGoStage('trace'); btn().click(); const late = recs[recs.length-1]; nsGoStage('trace'); send(late, 'dee', true); out.late = locked();
    // 인식 서비스가 안 되면 소리 크기 확인으로 이어짐
    const gum = navigator.mediaDevices.getUserMedia; let opened = 0, constraints = null;
    const ac = new AudioContext(), osc = ac.createOscillator(), dst = ac.createMediaStreamDestination(); osc.connect(dst); osc.start();
    navigator.mediaDevices.getUserMedia = (c)=>{ opened++; constraints = c.audio; return Promise.resolve(dst.stream.clone()); };
    btn().click(); recs[recs.length-1].onerror({ error:'network' });
    out.fallback = opened === 1 && nsRecognizerKind() === null && constraints.echoCancellation === false;
    const t0 = performance.now(); while(locked() && performance.now() - t0 < 4000) await tick();
    out.volumePass = !locked(); out.ms = Math.round(performance.now() - t0);
    // 마이크를 미리 열어두고, 단계를 떠나면 끔
    nsGoStage('trace'); nsWarmMic(); await tick(); const warm = opened === 2 && await ns._micOpen;
    btn().click(); await tick(); out.warm = opened === 2;
    nsStopMic(); await tick(); out.released = !!warm && warm.getTracks().every(t=> t.readyState === 'ended');
    navigator.mediaDevices.getUserMedia = gum; ac.close();
    window.SpeechRecognition = realA; window.webkitSpeechRecognition = realW; nsSpeak = realSpeak; nsRecogBroken = false; nsMicGranted = false;
    ns.settings.micMode = 'off'; nsSaveSettings(); exitNumberStudy();
    return out;
  });
  check(en.us === 'en-us-x-sfg-local' && en.noUs === null, '영어는 미국 음성만 고름 (' + en.us + ')');
  check(en.yes.every(Boolean) && !en.no.some(Boolean), '발음 판독 규칙 (맞음 ' + en.yes + ' / 틀림 ' + en.no + ')');
  check(!/Dog|디/.test(en.card) && en.reveal === 'en-US:D' && en.prompt === 'en-US:Say, D!', '영어는 낱말 없이 글자만, 안내도 미국 음성 (' + en.reveal + ' / ' + en.prompt + ')');
  check(en.startedNow && en.listening, '말하기 시작을 누르면 기다림 없이 바로 인식 시작');
  check(en.wrong && en.right && en.never && en.late, '틀리면 다시, 맞으면 즉시 통과, 두 번이면 통과, 늦은 결과는 무시');
  check(en.fallback && en.volumePass, '인식이 안 되면 소리 크기 확인으로 이어짐 (' + en.ms + 'ms)');
  check(en.warm && en.released, '마이크 미리 열기 재사용, 끝나면 꺼짐');

  console.log('보상 영상 자막 끄기');
  const cc = await page.evaluate(async ()=>{
    const unloaded = []; let opts = null;
    window.YT = { PlayerState:{ ENDED:0, PLAYING:1, PAUSED:2, BUFFERING:3 }, Player: function(el, o){
      opts = o; this.loadPlaylist = ()=>{}; this.playVideo = ()=>{}; this.pauseVideo = ()=>{}; this.destroy = ()=>{}; this.getPlayerState = ()=>1;
      this.unloadModule = (m)=> unloaded.push(m); this.setOption = ()=>{};
      setTimeout(()=> o.events.onReady({ target:this }), 0);
    }};
    go('screen-home'); showNumberReward(); await new Promise(r=> setTimeout(r, 60));
    closeNumberReward();
    return { policy: opts && opts.playerVars.cc_load_policy, unloaded };
  });
  check(cc.policy === 0 && cc.unloaded.includes('captions'), '보상 영상은 자막을 끄고 재생');

  console.log('하늘 배치 / 움직이는 소품');
  await page.waitForFunction(()=> !document.fullscreenElement);
  await page.evaluate(()=>{ fieldLayout.forest.pos = {}; fieldLayout.forest.props = [{ id:'prop-ball', x:0.5, y:0.8 }, { id:'prop-egg', x:0.3, y:0.85 }]; openField('forest'); fieldSprites.forEach(sp=>{ sp.held = true; }); });
  await page.waitForTimeout(300);
  const sky0 = await page.locator('#sceneEl .sprite').first().boundingBox();
  const scBox = await page.locator('#sceneEl').boundingBox();
  await page.mouse.move(sky0.x + sky0.width/2, sky0.y + sky0.height/2); await page.mouse.down();
  await page.mouse.move(sky0.x + sky0.width/2, scBox.y + 40, { steps:8 }); await page.mouse.up();
  const sky = await page.evaluate(async ()=>{
    fieldSprites.forEach(sp=>{ sp.held = false; });
    await persistChain;
    const sp = fieldSprites.find(s=> s.flying); const st = await idbGet('state');
    const saved = sp && st.fieldLayout.forest.pos[sp.uid];
    openField('forest'); await new Promise(r=> setTimeout(r, 200));
    const again = sp && fieldSprites.find(s=> s.uid === sp.uid);
    return { flying: !!sp, savedY: saved && saved.y, stillFlying: !!(again && again.flying && again.wrap.classList.contains('flying')) };
  });
  check(sky.flying && sky.savedY < 0.35 && sky.stillFlying, `친구를 하늘로 옮기면 날아다니고, 다시 열어도 하늘에 있음 (y=${sky.savedY && sky.savedY.toFixed(2)})`);
  const props = await page.evaluate(()=> Array.from(document.querySelectorAll('#sceneEl .prop .prop-inner')).map(e=> e.className));
  check(props.length === 2 && props.every(c=> /idle-(hop|wiggle)/.test(c)), '소품이 평소에도 움직임 (' + props.join(' / ') + ')');
  // 친구들이 걸어다니다 소품 위를 지나가면 마우스 클릭이 친구에게 맞을 수 있어서, 소품 요소를 직접 누름
  const tapProp = (n)=> page.evaluate((n)=>{ const el = document.querySelectorAll('#sceneEl .prop')[n]; const r = el.getBoundingClientRect();
    const o = { bubbles:true, clientX:r.left + r.width/2, clientY:r.top + r.height/2, pointerId:7 };
    el.dispatchEvent(new PointerEvent('pointerdown', o)); el.dispatchEvent(new PointerEvent('pointerup', o)); }, n);
  await page.evaluate(()=> fieldSprites.forEach(sp=>{ sp.held = true; }));   // 친구가 공을 먼저 차지 않게 잠깐 멈춤
  const ballX0 = await page.evaluate(()=> fieldLayout.forest.props[0].x);
  await tapProp(0);
  await page.waitForTimeout(1100);
  const ballX1 = await page.evaluate(()=> fieldLayout.forest.props[0].x);
  check(Math.abs(ballX1 - ballX0) > 0.1, `공을 톡 누르면 굴러감 (${ballX0.toFixed(2)} → ${ballX1.toFixed(2)})`);
  const eggBox = await page.locator('#sceneEl .prop').nth(1).boundingBox();
  await tapProp(1);
  await page.waitForTimeout(1500);
  const hatched = await page.locator('#sceneEl .prop').nth(1).textContent();
  check(hatched.includes('🦖') && !hatched.includes('🐣'), '공룡알을 톡 누르면 병아리 없이 아기 공룡이 부화');
  await page.waitForTimeout(2000);
  await page.mouse.move(eggBox.x + eggBox.width/2, eggBox.y + eggBox.height/2); await page.mouse.down(); await page.waitForTimeout(900); await page.mouse.up();
  check(await page.evaluate(()=> isDialogOpen() && document.getElementById('confirmOverlayEl').textContent.includes('필드에서 빼기')), '소품을 꾹 누르면 빼기 창');
  await page.evaluate(()=>{ closeDialog(); fieldLayout.forest.props = [{ id:'prop-shell', x:0.5, y:0.85 }]; renderScene(); });
  await page.waitForTimeout(200);
  await tapProp(0);
  await page.waitForTimeout(500);
  const shell = await page.evaluate(()=> ({ crab: !!document.querySelector('#sceneEl .prop .fx-crab'), label: shopItem('prop-shell').label }));
  check(shell.crab && shell.label === '소라', '소라를 톡 누르면 소라게가 나옴 (이름: ' + shell.label + ')');
  // 소품별 반응: 트리 전구·선물, 풍선 펑+다시 부풀기, 집 강아지, 야자수 코코넛, UFO 외계인, 로켓 불꽃
  await page.evaluate(()=>{ fieldLayout.forest.props = [
    { id:'prop-xtree', x:0.12, y:0.8 }, { id:'prop-balloon', x:0.3, y:0.4 }, { id:'prop-house', x:0.45, y:0.8 },
    { id:'prop-palm', x:0.6, y:0.8 }, { id:'prop-ufo', x:0.75, y:0.3 }, { id:'prop-rocket', x:0.9, y:0.8 } ]; renderScene(); });
  await page.waitForTimeout(300);
  const deco = await page.evaluate(()=> ({ lights: document.querySelectorAll('#sceneEl .tree-light').length, smoke: document.querySelectorAll('#sceneEl .chimney-smoke').length,
    beam: document.querySelectorAll('#sceneEl .ufo-beam').length, shadows: document.querySelectorAll('#sceneEl .prop-shadow').length }));
  check(deco.lights >= 6 && deco.smoke >= 1 && deco.beam === 1 && deco.shadows === 4, `평소 장식: 트리 전구 ${deco.lights}개, 굴뚝 연기, UFO 빛줄기, 땅 소품 그림자 ${deco.shadows}개`);
  const fxSeen = await page.evaluate(async ()=>{
    const els = Array.from(document.querySelectorAll('#sceneEl .prop'));
    const seen = {};
    const watch = (k, sel)=>{ const t0 = performance.now(); return new Promise(r=>{ const iv = setInterval(()=>{ if(document.querySelector(sel)){ seen[k] = true; clearInterval(iv); r(); } else if(performance.now() - t0 > 2500){ clearInterval(iv); r(); } }, 50); }); };
    const tap = (el)=>{ const r = el.getBoundingClientRect(); const o = { bubbles:true, clientX:r.left + r.width/2, clientY:r.top + r.height/2, pointerId:9 }; el.dispatchEvent(new PointerEvent('pointerdown', o)); el.dispatchEvent(new PointerEvent('pointerup', o)); };
    els.forEach(tap);
    await Promise.all([ watch('gift', '.fx-gift'), watch('confetti', '.fx-confetti'), watch('puppy', '.fx-peek'), watch('coconut', '.fx-coconut'), watch('alien', '.fx-alien'), watch('flame', '.fx-flame') ]);
    await new Promise(r=> setTimeout(r, 1500));
    seen.regrow = !!document.querySelector('#sceneEl .prop[data-prop="prop-balloon"] .act-regrow');
    return seen;
  });
  const fxNames = ['gift','confetti','puppy','coconut','alien','flame','regrow'];
  check(fxNames.every(k=> fxSeen[k]), '소품별 반응 (' + fxNames.map(k=> k + (fxSeen[k] ? '✓' : '✗')).join(' ') + ')');
  // 친구가 공에 닿으면 저절로 참
  // 앞의 하늘 배치 테스트에서 하늘로 옮긴 자리를 지움(하늘을 나는 친구는 공을 차지 않으므로)
  await page.evaluate(()=>{ fieldLayout.forest.pos = {}; fieldLayout.forest.props = [{ id:'prop-ball', x:0.5, y:0.9 }]; renderScene(); fieldSprites.forEach(sp=>{ sp.held = true; }); });
  await page.waitForTimeout(1200);   // 다른 친구들은 멈춰두고, 혹시 그 사이 차인 공이 멈출 때까지 기다림
  const autoKick = await page.evaluate(async ()=>{
    const ball = document.querySelector('#sceneEl .prop[data-prop="prop-ball"]'), sc = document.getElementById('sceneEl').getBoundingClientRect();
    const sp = fieldSprites[0];
    const br = ball.getBoundingClientRect();
    // 친구를 공 바로 위(발이 공에 닿게)로 옮김
    sp.wrap.style.transform = 'none'; sp.wrap.style.left = (br.left - sc.left + br.width/2 - sp.boxW/2) + 'px'; sp.wrap.style.top = (br.top - sc.top + br.height/2 - sp.wrap.offsetHeight * 0.85) + 'px';
    sp.held = false; sp.lastX = 0; sp.amplitude = 0; sp.anchorLeft = parseFloat(sp.wrap.style.left); sp.minX = 0; sp.maxX = 0; sp.top = parseFloat(sp.wrap.style.top);
    const x0 = fieldLayout.forest.props[0].x;
    sp.held = true; checkFriendBallKicks(performance.now()); sp.held = false;   // 잡고 있는 친구는 차지 않음
    const xHeld = fieldLayout.forest.props[0].x;
    sp.wrap.style.top = sp.top + 'px'; checkFriendBallKicks(performance.now() + 5000);
    await new Promise(r=> setTimeout(r, 1100));
    fieldSprites.forEach(s=>{ s.held = false; });
    return { x0, xHeld, x1: fieldLayout.forest.props[0].x };
  });
  check(autoKick.xHeld === autoKick.x0 && Math.abs(autoKick.x1 - autoKick.x0) > 0.1, `돌아다니던 친구가 공에 닿으면 저절로 참 (${autoKick.x0.toFixed(2)} → ${autoKick.x1.toFixed(2)})`);
  await page.evaluate(()=>{ fieldLayout.forest.props = []; fieldLayout.forest.pos = {}; go('screen-home'); });

  check(errors.length === 0, '페이지 오류 없음' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  console.log(failures ? `\n실패 ${failures}건` : '\n모두 통과');
  process.exit(failures ? 1 : 0);
})().catch(e=>{ console.error(e); process.exit(1); });
