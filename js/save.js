// 물줄때 마을 · 진행 저장 / 이어하기
// 게임하는 동안 몇 초마다 이 브라우저(localStorage)에 저장해요. 다시 들어오면 시작 화면에 '이어서 키우기'가 생겨요.
// 저장: 이름·요정·씨앗, 성장 단계, 땀땀이에게 준 물·양분, 가방 속 물건, 진행 표시(가방·양동이·사다리…), 다 키운 씨앗, 서 있던 위치
const SAVE = (() => {
  const KEY = 'mjsave:v1';
  const FLAGS = ['bag', 'bucket', 'ladder', 'ladderPlaced', 'askedLadder', 'sawHill', 'hillTip', 'rockTip', 'gotCrystal'];
  let acc = 0, lastJson = '';

  function snapshot() {
    const f = {}; for (const k of FLAGS) if (G.flags[k]) f[k] = true;
    return {
      v: 1, t: Date.now(), name: G.name, charId: G.charId, seedId: G.seedId,
      stage: G.stage | 0, reqIdx: G.reqIdx | 0, given: { w: G.given.w | 0, n: G.given.n | 0 },
      inv: { apple: G.inv.apple | 0, water: G.inv.water | 0, crystal: G.inv.crystal | 0, nutrient: G.inv.nutrient | 0 },
      flags: f, completed: [...(G.completed || [])],
      x: +G.pos.x.toFixed(2), z: +G.pos.z.toFixed(2),
    };
  }
  function write(o) {
    const j = JSON.stringify(o); if (j === lastJson) return;
    try { localStorage.setItem(KEY, j); lastJson = j; } catch (e) { }
  }
  // 마을에서 게임 중이고, 하던 동작이 끝난(안정된) 상태일 때만 저장해요
  function canSave() { return G.player && G.seedId && G.charId && G.name && !G.inPlaza && !G.onHill && !G.sunHold && ((G.mode === 'play' && !G.busy) || G.mode === 'complete'); }
  function tick(dt) { acc += dt; if (acc < 3) return; acc = 0; if (canSave()) write(snapshot()); }
  function now() { if (canSave()) write(snapshot()); }
  function load() {
    try {
      const o = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!o || o.v !== 1 || !CHAR_BY_ID[o.charId] || !SEED_BY_ID[o.seedId] || !o.name) return null;
      return o;
    } catch (e) { return null; }
  }

  // 시작 화면 '이어서 키우기' 버튼
  function initTitle() {
    const s = load(), b = $('#titleContinue'); if (!b) return;
    if (!s) { b.hidden = true; return; }
    const seed = SEED_BY_ID[s.seedId], step = s.stage >= 3 ? '완성!' : s.stage >= 1 ? '새싹' : '씨앗';
    b.querySelector('small').textContent = `${s.name} · ${plantShort(seed)} ${step}`;
    b.hidden = false;
    b.onclick = () => { SFX.init(); resume(s); };
  }

  async function resume(s) {
    SFX.play('click');
    $('#title').classList.add('hide');
    G.name = s.name; G.charId = s.charId; G.seedId = s.seedId;
    G.flags = Object.assign({}, G.flags, s.flags || {});
    G.inv = Object.assign({ apple: 0, water: 0, crystal: 0, nutrient: 0 }, s.inv || {});
    G.completed = new Set(s.completed || []);
    G.stage = Math.min(3, s.stage | 0); G.reqIdx = s.reqIdx | 0; G.given = { w: 0, n: 0 }; G.requestActive = false;
    G.onHill = false; G.posY = 0; G.sunHold = false; G.seenHelp = true;
    for (const p of G.pickups) W.scene.remove(p.mesh); G.pickups = [];
    setTtamiPlant(G.ttami, G.seedId, G.stage, PLANT_SCALE_BIG); setTtamiDrop(G.ttami, 0, true); G.floatDrop.visible = false;
    spawnPlayer(); buildNPCs();
    for (const n of G.npcs) if (n.tag) { n.tag.remove(); n.tag = null; }
    $$('.nameTag').forEach(e => e.remove());
    // 마을에 남은 흔적: 가져간 가방, 이미 놓은 사다리
    const tr = W.refs.appleTree; if (G.flags.bag && tr && tr.bag && tr.bag.parent) tr.bag.parent.remove(tr.bag);
    const h = W.refs.hill;
    if (G.flags.ladderPlaced && h && !h.ladder) { const lad = makeLadderMesh(h.ladderLen); lad.position.copy(h.base); lad.quaternion.copy(h.ladderQuat); W.scene.add(lad); h.ladder = lad; }
    // 서 있던 자리 (마을 안일 때만)
    if (Number.isFinite(s.x) && Number.isFinite(s.z) && Math.hypot(s.x, s.z) < W.BOUND) { G.pos.set(s.x, 0, s.z); G.yaw = Math.PI; }
    G.cam.pos.set(G.pos.x, 12, G.pos.z + 16); camFollow();
    $('#hud').classList.add('show');
    refreshInventory(); if (G.flags.bag) showInventory(); else $('#inventory').classList.remove('show');
    if (G.stage >= 3) { G.completed.add(G.seedId); G.mode = 'play'; G.busy = false; refreshObjective(); showComplete(); return; }
    G.mode = 'play'; G.busy = true;
    toast(`다시 왔구나! ${plantShort(SEED_BY_ID[G.seedId])} 키우던 거 이어서 해요`);
    await wait(500);
    await raiseRequest();
    G.given = { w: s.given ? s.given.w | 0 : 0, n: s.given ? s.given.n | 0 : 0 };
    updateReqBubble(true);
    G.busy = false; refreshObjective(); now();
  }

  window.addEventListener('pagehide', now);
  document.addEventListener('visibilitychange', () => { if (document.hidden) now(); });
  return { tick, now, load, initTitle, resume };
})();
