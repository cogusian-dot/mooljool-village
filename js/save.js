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
    importFromHash();
    const s = load(), b = $('#titleContinue'); if (!b) return;
    if ($('#helpMove')) $('#helpMove').onclick = () => { SFX.play('click'); openShare(); };
    if ($('#titleMove')) { $('#titleMove').hidden = !s; $('#titleMove').onclick = () => { SFX.init(); SFX.play('click'); openShare(); }; }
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

  // ─── 다른 기기로 옮기기: 저장을 짧은 글자로 바꿔 링크(#mj=…)와 QR로 ───
  const b64 = (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64 = (s) => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), c => c.charCodeAt(0)); };
  function pack(o) {
    let mask = 0; FLAGS.forEach((k, i) => { if (o.flags && o.flags[k]) mask |= 1 << i; });
    const done = (o.completed || []).map(id => SEEDS.findIndex(x => x.id === id)).filter(i => i >= 0);
    const a = [1, o.name, CHARACTERS.findIndex(c => c.id === o.charId), SEEDS.findIndex(x => x.id === o.seedId), o.stage | 0, o.reqIdx | 0,
      o.given ? o.given.w | 0 : 0, o.given ? o.given.n | 0 : 0, o.inv.apple | 0, o.inv.water | 0, o.inv.crystal | 0, o.inv.nutrient | 0, mask, done, Math.round((o.x || 0) * 10), Math.round((o.z || 0) * 10)];
    return b64(new TextEncoder().encode(JSON.stringify(a)));
  }
  function unpack(str) {
    try {
      const a = JSON.parse(new TextDecoder().decode(unb64(str)));
      if (!Array.isArray(a) || a[0] !== 1) return null;
      const ch = CHARACTERS[a[2]], sd = SEEDS[a[3]]; if (!ch || !sd || typeof a[1] !== 'string') return null;
      const n = (v, hi) => Math.max(0, Math.min(hi, v | 0)), flags = {};
      FLAGS.forEach((k, i) => { if (a[12] & (1 << i)) flags[k] = true; });
      return { v: 1, t: Date.now(), name: Array.from(a[1]).slice(0, 8).join(''), charId: ch.id, seedId: sd.id, stage: n(a[4], 3), reqIdx: n(a[5], 9),
        given: { w: n(a[6], 99), n: n(a[7], 99) }, inv: { apple: n(a[8], 99), water: n(a[9], 99), crystal: n(a[10], 99), nutrient: n(a[11], 99) },
        flags, completed: (Array.isArray(a[13]) ? a[13] : []).map(i => SEEDS[i] && SEEDS[i].id).filter(Boolean), x: (a[14] | 0) / 10, z: (a[15] | 0) / 10 };
    } catch (e) { return null; }
  }
  function linkFor(o) { return location.origin + location.pathname + '#mj=' + pack(o); }
  // 링크로 들어오면 그 기록을 이 기기에 저장하고 시작 화면에 '이어서 키우기'를 띄워요
  function importFromHash() {
    const m = /[#&]mj=([A-Za-z0-9_-]+)/.exec(location.hash); if (!m) return false;
    history.replaceState(null, '', location.pathname + location.search);
    const o = unpack(m[1]); if (!o) { setTimeout(() => toast('옮기기 링크를 읽지 못했어요'), 600); return false; }
    const old = load(); if (old && old.completed) o.completed = [...new Set([...o.completed, ...old.completed])];
    try { localStorage.setItem(KEY, JSON.stringify(o)); lastJson = ''; } catch (e) { }
    setTimeout(() => toast(`${o.name}의 ${J(plantShort(SEED_BY_ID[o.seedId]), '을', '를')} 가져왔어요! '이어서 키우기'를 눌러요`), 700);
    return true;
  }
  function openShare() {
    now();
    const o = load(); if (!o) { toast('아직 옮길 기록이 없어요. 먼저 씨앗을 심어 봐요'); return; }
    const url = linkFor(o), el = $('#saveShare');
    try { const q = qrcode(0, 'M'); q.addData(url); q.make(); $('#ssQr').src = q.createDataURL(6, 2); } catch (e) { $('#ssQr').removeAttribute('src'); }
    const step = o.stage >= 3 ? '완성!' : o.stage >= 1 ? '새싹' : '씨앗';
    $('#ssInfo').textContent = `${o.name} · ${plantShort(SEED_BY_ID[o.seedId])} ${step}`;
    $('#ssCopy').onclick = async () => { SFX.play('click'); try { await navigator.clipboard.writeText(url); toast('링크를 복사했어요'); } catch (e) { prompt('이 링크를 복사해 주세요', url); } };
    $('#ssShare').style.display = navigator.share ? '' : 'none';
    $('#ssShare').onclick = () => { SFX.play('click'); navigator.share({ title: '물줄때 마을 이어하기', text: `${o.name}의 땀땀이 이어서 키우기`, url }).catch(() => { }); };
    $('#ssClose').onclick = () => { SFX.play('click'); el.classList.remove('show'); };
    el.classList.add('show'); SFX.play('open');
  }

  window.addEventListener('pagehide', now);
  document.addEventListener('visibilitychange', () => { if (document.hidden) now(); });
  return { tick, now, load, initTitle, resume, openShare, pack, unpack };
})();
