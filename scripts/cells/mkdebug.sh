#!/bin/bash
# 重新生成临时调试页（cells-debug.html + js/cells-debug.js），不改动仓库源码
set -e
cd /tmp/club-website
python3 - <<'PY'
import io, time
src = io.open('js/cells.js', encoding='utf-8').read()
tail = '\n})();\n'
assert src.endswith(tail)
dbg = '''  var __sprLog = [];
  var __drawSpr = drawSpr;
  drawSpr = function (set, anim, idx, ax, ay, facing, tint) { __sprLog.push([set, anim, Math.floor(idx), Math.round(ax), Math.round(ay), facing]); return __drawSpr(set, anim, idx, ax, ay, facing, tint); };
  window.__CELLS_DEBUG = { G: G, WEAPONS: WEAPONS, buf: buf, keys: keys, pressKey: function (k, v) { keys[k] = !!v; }, getStickMode: function () { return stickMode; }, setStickMode: setStickMode, toggleStickMode: toggleStickMode, getStickPos: function () { return stickPos; }, saveStickPos: saveStickPos, loadStickPrefs: loadStickPrefs, applyStickLayout: applyStickLayout, STICK_MODE_KEY: STICK_MODE_KEY, STICK_POS_KEY: STICK_POS_KEY, getCtx: function () { return ctx; }, drawSpritePlayer: drawSpritePlayer, drawHeroPlayer: drawHeroPlayer, beginRun: beginRun, getPlayer: function () { return player; }, sprCount: sprCount, SPR: SPR, isReady: function () { return SPR_READY; },
    makeEnemy: makeEnemy, makeBoss: makeBoss, drawEnemy: drawEnemy, drawEnemySpr: drawEnemySpr, draw: draw, update: update, STAGES: STAGES, GY: GY, camera: camera, W: W,
    ENEMY_SPR: ENEMY_SPR, BOSS_SPR: BOSS_SPR, ENEMY_SIGN: ENEMY_SIGN, ENEMY_SIGN_ATK: ENEMY_SIGN_ATK, ENEMY_SIGN_DRAW: ENEMY_SIGN_DRAW, ENEMY_SIGN_LINK: ENEMY_SIGN_LINK, drawBossFx: drawBossFx, drawEnemyFx: drawEnemyFx, tryStartEnemySign: tryStartEnemySign, stepEnemySign: stepEnemySign, TERRAIN_DEFS: TERRAIN_DEFS, TERRAIN_WORLDS: TERRAIN_WORLDS, terrainAt: terrainAt, groundAt: groundAt, groundOr: groundOr, groundFlatX: groundFlatX, STEP_UP: STEP_UP, PIT_FALL_Y: PIT_FALL_Y, ENEMY_BASE: ENEMY_BASE, BOSS_FRAMEWORKS: BOSS_FRAMEWORKS, BOSS_ATTACKS: BOSS_ATTACKS, BOSS_DRAW: BOSS_DRAW, BOSS_NEW_ANIM: BOSS_NEW_ANIM, SKILLS: SKILLS, critConditionMet: critConditionMet, toggleLandscape: toggleLandscape, isLandscapeOn: isLandscapeOn, applyCssLandscape: applyCssLandscape, isLandscapeCss: function () { return LANDSCAPE_CSS; }, BUFFER_ACTIONS: BUFFER_ACTIONS, PARRY_WINDOW: PARRY_WINDOW, BUFFER_TIME: BUFFER_TIME, bossSetAtk: bossSetAtk, DIFFS: DIFFS, startLobby: startLobby, enterTraining: enterTraining, lobbyAction: lobbyAction, openTrainingPanel: openTrainingPanel, startDuel: startDuel, chooseDifficulty: chooseDifficulty, chooseSwapWeapon: chooseSwapWeapon, closePanel: closePanel, findInteraction: findInteraction, handleInteract: handleInteract, startRoom: startRoom, finishRun: finishRun, quitToMenu: quitToMenu, hitEnemy: hitEnemy, hurtPlayer: hurtPlayer, killEnemy: killEnemy, maxHp: maxHp, toggleCheat: toggleCheat, DEV: DEV, devRows: devRows, devSet: devSet, openDevPanel: openDevPanel, devTool: devTool, devPick: devPick, renderDevTools: renderDevTools, playSceneTransition: playSceneTransition, drawSpr: drawSpr, sprRoot: sprRoot, heroAnimState: heroAnimState, BOSS_CFG: BOSS_CFG, TUNE: TUNE, enemyName: enemyName, sprLog: function () { return __sprLog; }, sprLogClear: function () { __sprLog.length = 0; }, sprState: function () { return SPR_STATE; }, sprSetsReady: sprSetsReady, roomSpriteSets: roomSpriteSets, duelSpriteSets: duelSpriteSets, attackSpriteSets: attackSpriteSets, preloadEnemyAtlas: preloadEnemyAtlas, chooseSkillSlot: chooseSkillSlot, skillSlotId: skillSlotId, normalizeSkillSlots: normalizeSkillSlots, handHasShield: handHasShield, handCanBlock: handCanBlock, activeBlockHand: activeBlockHand, shieldGestureDown: shieldGestureDown, shieldGestureUp: shieldGestureUp, getTouch: function () { return touch; }, getShield: function () { return { press: shieldPress, long: shieldLong, hand: shieldHand }; }, getKeys: function () { return keys; }, updateHud: updateHud, startParry: startParry, castSkill: castSkill, castNova: castNova, skillCooldown: skillCooldown, loadSave: loadSave, writeSave: writeSave, renderMenu: renderMenu, BOSS_JUDGE: BOSS_JUDGE, BOSS_LIFE: BOSS_LIFE, BOSS_ATK_FRAME: BOSS_ATK_FRAME, bossAtkPlan: bossAtkPlan,
    resetSprites: function () { Object.keys(SPR_RETRY_TIMER).forEach(function (k) { clearTimeout(SPR_RETRY_TIMER[k]); }); SPR_RETRY_TIMER = {}; SPR_STATE = {}; SPR_TRIES = {}; SPR_IMG = {}; SPR_WAITERS = []; SPR_PENDING = 0; SPR_READY = false; runPending = null; runPendingSeq++; },
    setSprTimeouts: function (imgMs, startMs) { SPR_IMG_TIMEOUT = imgMs; SPR_START_WAIT = startMs; },
    getRunPending: function () { return runPending; } };
'''
io.open('js/cells-debug.js', 'w', encoding='utf-8').write(src[:-len(tail)] + '\n' + dbg + tail)

html = io.open('cells.html', encoding='utf-8').read()
# 页面最早的报错写进标题：游戏脚本在顶层抛错时，调试钩子不会建立
html = html.replace('<meta charset="UTF-8">', '<meta charset="UTF-8">\n<script>window.addEventListener("error",function(e){var t=e.target;window.__earlyErr=(t&&t.tagName==="SCRIPT"?"SCRIPT FAIL "+t.src:(e.message||"")+" @"+(e.filename||"").split("/").pop()+":"+e.lineno+":"+e.colno);document.title="ERR "+window.__earlyErr;},true);</script>', 1)
import re
bust = int(time.time())
html, na = re.subn(r'<script src="js/cells-sprites\.min\.js\?v=[^"]+"[^>]*></script>', '<script src="js/cells-sprites.min.js?b=%d"></script>' % bust, html)
html, nb = re.subn(r'<script src="js/cells\.min\.js\?v=[^"]+" defer></script>', '<script src="js/cells-debug.js?b=%d"></script>' % bust, html)
html, nc = re.subn(r'<link rel="stylesheet" href="css/cells\.min\.css\?v=[^"]+">', '<link rel="stylesheet" href="css/cells.min.css?b=%d">' % bust, html)
assert na == 1 and nb == 1 and nc == 1, (na, nb, nc)
harness = r'''<pre id="dbg" style="position:fixed;left:4px;top:4px;z-index:9999;color:#9f9;font:11px monospace;background:rgba(0,0,0,.7);padding:2px 4px;max-width:70vw;white-space:pre-wrap">boot</pre>
<script>
(function(){
  var st=document.getElementById('dbg');
  window.addEventListener('error',function(e){ st.textContent+='\nERR '+(e.message||'')+' @'+(e.filename||'').split('/').pop()+':'+e.lineno; });
  var q={}; location.hash.slice(1).split('&').forEach(function(kv){ var p=kv.split('='); if(p[0]) q[p[0]]=p[1]; });
  var D=null,t0=0,ts=0,stage=0,done=false,lastPress=-1,gameFrame=null,frames=0;
  // 点击测试：加载完成后对「开始下潜」派发一次 click，把前后状态与报错写进标题
  if(q.mode==='clickstart'){
    done=true;
    window.addEventListener('load',function(){
      var out='';
      try{
        var D=window.__CELLS_DEBUG, btn=document.querySelector('[data-cells-action="start"]');
        out+=' D='+(typeof D)+' btn='+(!!btn)+' early='+(window.__earlyErr||'none')+' lite='+document.documentElement.dataset.lite+' sprites='+(typeof window.CELLS_SPRITES)+' save='+(typeof window.HNYZ_SAVE)+' res='+(window.performance&&performance.getEntriesByType?performance.getEntriesByType('resource').filter(function(r){return /cells-(debug|sprites)/.test(r.name);}).map(function(r){return r.name.split('/').pop()+':'+r.responseStatus+':'+r.transferSize;}).join(','):'n/a');
        if(D&&btn){
          var before=D.G.state+'/'+D.G.overlay;
          btn.click();
          out+=' before='+before+' after='+D.G.state+'/'+D.G.overlay+' stage='+(D.G.run&&D.G.run.stage)+' room='+(D.G.run&&D.G.run.room&&D.G.run.room.type)+' menuHidden='+(document.getElementById('cells-menu')||{}).hidden;
        }
      }catch(e){ out+=' EX '+e.message; }
      document.title='CLICK'+out;
    });
  }
  // 命中测试：看每个按钮中心点最上层的元素是谁（验证触屏下弹层是否盖住掌机按键）
  if(q.mode==='hit'){
    done=true;
    window.addEventListener('load',function(){
      var res=[];
      [['start','[data-cells-action="start"]'],['confirm','[data-cells-touch="confirm"]'],['attack','[data-cells-touch="attack"]'],['sound','[data-cells-sound]'],['pause','[data-cells-pause]']].forEach(function(pair){
        var el=document.querySelector(pair[1]);
        if(!el){ res.push(pair[0]+':missing'); return; }
        var r=el.getBoundingClientRect();
        var top=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
        res.push(pair[0]+':'+(top&&(top===el||el.contains(top))?'ok':(top?(top.tagName+'.'+String(top.className).split(' ')[0]):'null')));
      });
      var ov=document.querySelector('.cells-overlay:not([hidden])'), cf=document.querySelector('[data-cells-touch="confirm"]');
      var rr=function(el){ if(!el) return 'none'; var r=el.getBoundingClientRect(); return [Math.round(r.left),Math.round(r.top),Math.round(r.right),Math.round(r.bottom)].join(','); };
      var cs=ov?getComputedStyle(ov):null;
      var ctx=[]; (function(){ var el=ov&&ov.parentElement; while(el&&el!==document.documentElement){ var c=getComputedStyle(el); var why=[]; if(c.transform!=='none') why.push('transform'); if(c.filter!=='none') why.push('filter'); if(c.backdropFilter&&c.backdropFilter!=='none') why.push('backdrop'); if(c.willChange!=='auto') why.push('will-change'); if(c.isolation!=='auto') why.push('isolation'); if(c.contain!=='none') why.push('contain:'+c.contain); if(c.mixBlendMode!=='normal') why.push('blend'); if(c.position!=='static'&&c.zIndex!=='auto') why.push('z:'+c.zIndex); if(parseFloat(c.opacity)<1) why.push('opacity'); if(why.length) ctx.push(el.tagName+'.'+String(el.className).split(' ')[0]+'['+why.join(',')+']'); el=el.parentElement; } })();
      document.title='HIT '+res.join(' ')+' | ctx='+ctx.join(' > ')+' | ov pos='+(cs&&cs.position)+' pe='+(cs&&cs.pointerEvents)+' z='+(cs&&cs.zIndex)+' rect='+rr(ov)+' | confirm rect='+rr(cf)+' vh='+window.innerHeight;
    });
  }
  var press=function(code){ document.dispatchEvent(new KeyboardEvent('keydown',{code:code,bubbles:true})); document.dispatchEvent(new KeyboardEvent('keyup',{code:code,bubbles:true})); };
  // 页面在后台时 rAF 会停摆：接管 rAF，由 Worker 定时器手动推进游戏帧
  window.requestAnimationFrame=function(cb){ if(!gameFrame) gameFrame=cb; return 0; };
  var tick=function(){
    if(!gameFrame||done) return;
    ts+=1000/60; frames++;
    gameFrame(ts);
    if(done) return;
    if(!D){ D=window.__CELLS_DEBUG; if(!D){ st.textContent='no debug hook'; done=true; return; } if(q.mode==='menu'){
      st.textContent='menu mode';
      var errs=[]; window.addEventListener('error',function(e){ errs.push((e.message||'')+' @'+(e.filename||'').split('/').pop()+':'+e.lineno); });
      setTimeout(function(){
        var btn=document.querySelector('[data-cells-action="start"]');
        var before=D.G.state+'/'+D.G.overlay;
        if(q.tap){ ['pointerdown','touchstart','touchend','pointerup'].forEach(function(t){ btn.dispatchEvent(new Event(t,{bubbles:true,cancelable:true})); }); }
        else btn.click();
        var hud=document.querySelector('[data-cells-hud]');
        document.title='MENU before='+before+' after='+D.G.state+'/'+D.G.overlay+' stage='+(D.G.run&&D.G.run.stage)+' room='+(D.G.run&&D.G.run.room&&D.G.run.room.type)+' hudHidden='+(hud&&hud.hidden)+' errs='+errs.join('|');
      },1500);
      done=true; return;
    } D.beginRun(q.w||'balanced'); t0=ts; return; }
    var p=D.getPlayer(), el=(ts-t0)/1000;
    if(!p||!D.G.run) return;
    if(q.mode==='gallery'){
      if(el<0.6) return;
      // 无头 WebView 偶尔还没完成布局（画布宽高为 0）：等画布就绪再画，最多等 8 秒
      var cv0=document.querySelector('canvas');
      if((!cv0||!cv0.width||!cv0.clientWidth)&&el<8) return;
      // 敌人/Boss 图集检视：rows 用 ; 分行，每行按 types 摆一排；state 选状态；把游戏画布对应区域 1:1 贴到浮层
      var WIND={claw:0.34,combo:0.34,cone:0.46,shieldBash:0.34,spin:0.36,lunge:0.32,charge:0.45,hook:0.32,stomp:0.52,quake:0.64,shoot:0.4,burst:0.4,ring:0.4,mortar:0.4,summon:0.4,rain:0.5,beam:0.5};
      var WM={bat:'aim',totem:'charge',brute:'slam_wind'}, AM={husk:'lunge',guard:'bash',hound:'dash',bat:'dive',brute:'slam'};
      var rowsSpec=(q.rows||q.types||'husk').split(';'), state=q.state||'idle', room=D.G.run.room, x=+(q.x||24), gap=+(q.gap||78);
      var cv=document.querySelector('canvas'), dpr=window.devicePixelRatio||1;
      var x0=+(q.x0||10), x1=x0+(+(q.w||610)), y0=D.GY-(+(q.h||84)), y1=D.GY+14, k=+(q.zoom||1);
      var z=document.getElementById('dbgzoom');
      if(!z){ z=document.createElement('canvas'); z.id='dbgzoom'; z.style.cssText='position:fixed;left:0;top:0;z-index:100000;background:#000'; document.body.appendChild(z); }
      var logs=[];
      rowsSpec.forEach(function(rowStr,ri){
        var types=rowStr.split(',');
        room.enemies.length=0;
        D.camera.x=0; p.x=3000; p.vx=0;
        types.forEach(function(t0,i){
          // 类型后可带 @状态（如 husk@wind / boss:warden@volley_wind），覆盖全局 state
          var cut=t0.indexOf('@'), t=cut>=0?t0.slice(0,cut):t0, st=cut>=0?t0.slice(cut+1):state;
          var isBoss=t.indexOf('boss:')===0, e=isBoss?D.makeBoss(x+i*gap,5):D.makeEnemy(t,x+i*gap,3,false);
          if(isBoss){
            e.variant=t.slice(5); e.mode=/^(intro|phase|idle|charge_wind|charge|slam_wind|slam_air|volley_wind|ring_wind|teleport_out|teleport_in|summon|beam_wind|recover|stun)$/.test(st)?st:(q.bmode||'idle');
            e.t=+(q.bt||0.2); e.phase=+(q.phase||1); e.lastAction=q.last||'volley'; e.name='';
            if(e.mode==='stun') e.stunT=0.5;
          }
          e.facing=q.face==='l'?-1:q.face==='r'?1:(i%2?-1:1);
          var cfg=isBoss?D.BOSS_SPR[e.variant]:D.ENEMY_SPR[t];
          if(!isBoss){
            var base=cfg&&cfg.windDur!=null;
            if(st==='move') e.vx=40;
            else if(st==='wind'){ if(base){ e.mode=WM[t]||'windup'; e.t=0.15; } else { e.actionKind=e.atk||'claw'; e.actionT=0.15; } }
            else if(st==='atk'){ if(base){ e.mode=AM[t]||'recover'; e.t=0.1; } else { e.actionKind=e.atk||'claw'; e.actionT=(WIND[e.actionKind]||0.4)+0.2; } }
            else if(st==='stun') e.stunT=0.5;
            else if(st==='hit') e.hitFlash=0.12;
          }
          if(q.elite) e.elite=true;
          room.enemies.push(e);
        });
        D.sprLogClear();
        D.draw(ts/1000);
        var m=cv.getContext('2d').getTransform(), sc=m.a, ox=m.e, oy=m.f, rowH=Math.round((y1-y0)*sc*k);
        if(ri===0){
          z.width=Math.round((x1-x0)*sc*k); z.height=rowH*rowsSpec.length;
          z.style.width=(z.width/dpr)+'px'; z.style.height=(z.height/dpr)+'px';
          var g0=z.getContext('2d'); g0.imageSmoothingEnabled=false;
        }
        var g=z.getContext('2d');
        g.drawImage(cv, ox+x0*sc, oy+y0*sc, (x1-x0)*sc, (y1-y0)*sc, 0, ri*rowH, z.width, rowH);
        D.sprLog().forEach(function(l){ logs.push(l[1]+'#'+l[2]); });
      });
      D.G.hitstop=999; done=true;
      // 后台标签页会触发游戏自动暂停：调试浮层里直接去掉暂停遮罩
      Array.prototype.forEach.call(document.querySelectorAll('.cells-overlay'),function(el){ if(el.parentNode) el.parentNode.removeChild(el); });
      st.textContent='gallery ready '+logs.length+' '+logs.join(' ')+' frames='+frames;
      return;
    }
    if(stage===0&&el>0.9){ stage=1; if(q.mode==='run'){ document.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyD',bubbles:true})); } else if(q.mode!=='idle'){ press('KeyJ'); lastPress=el; } }
    if(stage!==1) return;
    var freeze=function(msg){ D.G.hitstop=999; done=true; st.textContent=msg+' ready='+D.isReady()+' frames='+frames; };
    if(q.mode==='run'){ if(el>1.3) freeze('frozen run '+D.G.run.weapon); }
    else if(q.mode==='idle'){ if(el>1.2) freeze('frozen idle '+D.G.run.weapon); }
    else {
      var want=+(q.i||0);
      if(p.attack&&p.attack.idx===want&&p.attack.t>=p.attack.hitAt+(+(q.t||0.03))){
        freeze('frozen '+D.G.run.weapon+' strike '+want+' anim '+p.attack.s.anim+' t='+p.attack.t.toFixed(3)+' hitAt='+p.attack.hitAt.toFixed(3));
      } else if(!p.attack&&p.attackCd<=0&&el>1.0&&el-lastPress>0.1){ press('KeyJ'); lastPress=el; }
      else if(el>9){ done=true; st.textContent='timeout want='+want+' atk='+(p.attack?p.attack.idx:'-')+' frames='+frames; }
    }
  };
  var w=null;
  try { w=new Worker(URL.createObjectURL(new Blob(['setInterval(function(){postMessage(0);},16);'],{type:'text/javascript'}))); } catch(err){ w=null; }
  if(w) w.onmessage=tick; else setInterval(tick,16);
})();
</script>
'''
html = html.replace('</body>', harness + '</body>')
io.open('cells-debug.html', 'w', encoding='utf-8').write(html)
print('debug files written', bust)
PY
node --check js/cells-debug.js
