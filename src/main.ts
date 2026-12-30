import * as THREE from 'three';
import { ACHIEVEMENTS, claim, claimable, isClaimed, isUnlocked, progress, unlock } from './achievements.ts';
import { Sound } from './audio.ts';
import { makePaw } from './cat.ts';
import { MIN_PRICE, money, PRICES, PRODUCTS, returnRate, winLevel, winRate, type OddsMode, type Ticket } from './economy.ts';
import { Player } from './player.ts';
import { PrizeCheck } from './prizeCheck.ts';
import * as Q from './quick.ts';
import { ScratchView } from './scratch.ts';
import * as S from './state.ts';
import { openTicketTexture, ticketPreview, TICKET_ASPECT } from './ticketArt.ts';
import { TouchWalk } from './touch.ts';
import { World, type Interactable } from './world.ts';

const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
const canvas = $<HTMLCanvasElement>('view');
const REACH = 2.5;

let save = S.load() ?? S.newSave();
S.restock(save);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const sound = new Sound();
const world = new World();
const player = new Player(() => sound.step());
const camera = new THREE.PerspectiveCamera(68, 1, 0.03, 40);
world.scene.add(camera);
const scratch = new ScratchView(world.desk, sound, onScratched);
const prize = new PrizeCheck({ scan: onScan, count: onCount, result: onResult, done: onChecked });
world.scene.add(prize.group);

type Mode = 'title' | 'walk' | 'scratch' | 'check' | 'menu' | 'achv' | 'pick' | 'sum';
let mode: Mode = 'title';
/** 0 = 走動視角，1 = 特寫視角（刮票桌或對獎櫃台） */
let blend = 0;
let view: 'scratch' | 'check' = 'scratch';
/** 關閉成就面板後要回到哪裡 */
let achvBack: 'walk' | 'menu' | 'scratch' = 'walk';
/** 瀏覽器因 Esc 解除滑鼠鎖定的時間：同一次 Esc 不能再觸發別的動作 */
let unlockedAt = -1e9;
/** 這次玩的時候滑鼠鎖定曾經成功過 */
let lockWorked = false;
let locked = false;
let hovered: Interactable | null = null;
/** 直接刮模式進行中；null 代表在店裡 */
let quick: Q.QuickGame | null = null;
const purse = () => quick ? quick.money : save.money;

// ---------- 手上的票 ----------
const held = new THREE.Group();
held.position.set(0.17, -0.155, -0.36);
camera.add(held);
// 所有票的右下角收在貓掌裡，以那一點為軸心展開
const fan = new THREE.Group();
fan.position.set(0.045, -0.004, 0); fan.rotation.set(-0.25, -0.12, 0);
held.add(fan);
const heldGeometry = new THREE.PlaneGeometry(0.15, 0.15 / TICKET_ASPECT).translate(-0.048, 0.034, 0);
const heldTickets = Array.from({ length: S.HAND_LIMIT }, (_, i) => {
  const m = new THREE.Mesh(heldGeometry, new THREE.MeshStandardMaterial({ map: ticketPreview(100), side: THREE.DoubleSide, roughness: 0.6 }));
  m.position.z = -0.003 * i;
  fan.add(m);
  return m;
});
const heldPaw = makePaw();
heldPaw.position.set(0.02, 0.016, 0.045); heldPaw.rotation.z = 0.32; heldPaw.scale.multiplyScalar(0.8);
held.add(heldPaw);
held.traverse((o) => { o.castShadow = false; });

// ---------- 介面 ----------
let shownMoney = save.money;
function toast(text: string, gold = false) {
  const t = document.createElement('div');
  t.className = gold ? 'toast gold' : 'toast';
  t.textContent = text;
  $('toasts').append(t);
  while ($('toasts').childElementCount > 3) $('toasts').firstElementChild!.remove();
  setTimeout(() => t.remove(), gold ? 4200 : 2600);
}
function flash(amount: number) {
  const d = $('delta');
  d.textContent = (amount > 0 ? '+' : '−') + money(Math.abs(amount));
  d.style.color = amount > 0 ? '#ffd766' : '#ff9d86';
  d.classList.remove('show'); void d.offsetWidth; d.classList.add('show');
}

/** 角色頭上的對話框 */
/** at 為 null 時是從遠處傳來的聲音，固定在畫面右上 */
let speaker: { at: THREE.Vector3 | null; until: number } | null = null;
function say(who: 'clerk' | 'visitor' | 'far', text: string, seconds = 3.6) {
  const at = who === 'far' ? null : who === 'clerk' ? new THREE.Vector3(0.3, 1.72, -2.7) : world.visitor.root.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(-0.24, 0.8, 0));
  speaker = { at, until: clock + seconds };
  $('speech').textContent = text;
}
function updateSpeech() {
  const el = $('speech');
  if (speaker && clock > speaker.until) speaker = null;
  el.classList.toggle('far', !!speaker && !speaker.at);
  if (speaker && !speaker.at) {
    el.hidden = mode !== 'scratch';
    el.style.transform = `translate(${innerWidth - el.offsetWidth - 18}px, 84px)`;
    return;
  }
  const p = speaker?.at?.clone().project(camera);
  el.hidden = !p || p.z > 1 || Math.abs(p.x) > 1.3 || (mode !== 'walk' && mode !== 'check');
  if (el.hidden || !p) return;
  const want = (p.x + 1) / 2 * innerWidth, x = Math.min(innerWidth - el.offsetWidth - 12, Math.max(12, want));
  // 畫面太窄、被擠回來時往上移，不要蓋住說話的貓
  const lift = want - x > 20 ? 60 : 0;
  const y = Math.min(innerHeight - el.offsetHeight - 12, Math.max(76, (1 - p.y) / 2 * innerHeight - el.offsetHeight - lift));
  el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
}

/** 刮過的票每張長得不一樣，拿在手上時各自產生貼圖 */
const openMaps = new Map<number, THREE.Texture>();
function openMap(t: Ticket) {
  let m = openMaps.get(t.serial);
  if (!m) openMaps.set(t.serial, m = openTicketTexture(t));
  return m;
}

/** 狀態改變後呼叫：同步 3D 物件、介面與存檔 */
function sync() {
  if (S.startShift(save)) {
    toast('錢花光了！撿地上的空罐，拿去門邊回收換錢吧');
    sound.meow();
  }
  save.shelf.forEach((t, i) => world.setSlot(i, t?.serial ?? null));
  world.cans.forEach((c, i) => { c.visible = save.cansOnFloor.includes(i); });
  save.stats.maxMoney = Math.max(save.stats.maxMoney, save.money);
  world.setLitter(save.stats.trashed);
  const fresh = [...save.unpaid.map((u) => u.ticket), ...save.toScratch], opened = [...save.toRedeem, ...save.losers];
  const hand = [...fresh, ...opened].slice(0, S.HAND_LIMIT);
  heldTickets.forEach((m, i) => { m.visible = i < hand.length; if (hand[i]) m.material.map = i < fresh.length ? ticketPreview(hand[i].price) : openMap(hand[i]); });
  // 最前面一張放得最低，後面的依序往上轉，露出上緣的票名
  const spread = Math.min(0.2, 0.5 / Math.max(1, hand.length - 1));
  heldTickets.forEach((m, i) => { m.rotation.z = 0.02 + spread * ((hand.length - 1) * 0.6 - i); });
  for (const [serial, tex] of openMaps) if (!hand.some((t) => t.serial === serial)) { tex.dispose(); openMaps.delete(serial); }
  held.userData.any = hand.length > 0;
  $('putBack').hidden = !save.unpaid.length;
  $('goal').textContent = S.objective(save);
  for (const a of unlock(save)) toast(`成就達成：${a.name}（可領 ${money(a.reward)}）`, true);
  const n = claimable(save).length;
  $('badge').hidden = !n; $('badge').textContent = String(n);
  S.persist(save);
}

function renderMenu() {
  const s = save.stats, net = s.won - s.spent;
  const rows: [string, string][] = [
    ['總花費', money(s.spent)], ['已兌獎金', money(s.won)], ['刮刮樂淨賺', (net < 0 ? '−' : '') + money(Math.abs(net))],
    ['單張最大獎', money(s.best)], ['刮開張數', String(s.scratched)],
    ['中獎比例', s.scratched ? `${Math.round((s.winners / s.scratched) * 100)}%` : '—'], ['回收空罐', `${s.recycled} 個`],
  ];
  $('stats').replaceChildren(...rows.flatMap(([k, v]) => {
    const dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = k; dd.textContent = v; return [dt, dd];
  }));
  $('album').replaceChildren(...PRICES.map((p) => {
    const li = document.createElement('li'), a = save.stats.byPrice[p];
    li.className = a ? 'got' : '';
    li.textContent = `${money(p)} ${PRODUCTS[p]!.name}：` + (a ? `刮 ${a.scratched} 張，最大獎 ${money(a.best)}` : '還沒刮過');
    return li;
  }));
  const pct = (n: number) => `${(n * 100).toFixed(0)}%`;
  const o = save.settings.odds;
  $<HTMLSelectElement>('odds').value = o;
  const span = (f: (p: number) => number) => { const v = PRICES.map(f), a = pct(Math.min(...v)), b = pct(Math.max(...v)); return a === b ? a : `${a}～${b}`; };
  $('oddsNote').textContent = `中獎率 ${span((p) => winRate(o, p))}，平均回收 ${span((p) => returnRate(o, p))}。切換後，架上的票會全部換新。`;
  $<HTMLInputElement>('volume').value = String(save.settings.volume);
  $<HTMLInputElement>('sens').value = String(save.settings.sensitivity);
  $<HTMLInputElement>('walk').value = String(save.settings.walk);
  $('walkNow').textContent = `${save.settings.walk.toFixed(1)} 倍`;
}

function el(tag: string, cls = '', text = '') { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e; }
function renderAchievements() {
  const ready = claimable(save), box = $('achv'), top = box.scrollTop;
  $('achvSummary').textContent = `已達成 ${save.achievements.length} / ${ACHIEVEMENTS.length}，累計領取 ${money(save.stats.rewards)}`;
  const all = $<HTMLButtonElement>('claimAll');
  all.disabled = !ready.length;
  all.textContent = ready.length ? `全部領取（${money(ready.reduce((a, x) => a + x.reward, 0))}）` : '沒有可領的獎勵';
  box.replaceChildren(...[...new Set(ACHIEVEMENTS.map((a) => a.group))].flatMap((group) => {
    const grid = el('div', 'achvgrid');
    grid.append(...ACHIEVEMENTS.filter((a) => a.group === group).map((a) => {
      const done = isClaimed(save, a), can = isUnlocked(save, a) && !done, p = progress(save, a);
      const card = el('div', `ach${done ? ' done' : can ? ' ready' : ''}`), side = el('div', 'side'), bar = el('div', 'bar');
      if (can) {
        const b = el('button', 'primary', `領取 ${money(a.reward)}`);
        b.onclick = () => collect([a.id]);
        side.append(b);
      } else side.textContent = done ? '已領取' : `獎勵 ${money(a.reward)}`;
      const meter = document.createElement('progress'); meter.max = 1; meter.value = p.ratio; meter.setAttribute('aria-label', `${a.name}的進度`);
      bar.append(meter, el('span', '', p.text));
      card.append(el('b', '', a.name), el('div', 'desc', a.desc), side, bar);
      return card;
    }));
    return [el('h3', '', group), grid];
  }));
  box.scrollTop = top;
}
function collect(ids: string[]) {
  const sum = ids.reduce((n, id) => n + claim(save, id), 0);
  if (!sum) return;
  sound.register(); flash(sum);
  sync(); renderAchievements();
}
function openAchievements() {
  if (mode !== 'walk' && mode !== 'menu' && mode !== 'scratch') return;
  achvBack = mode;
  scratch.pointer('up', new THREE.Vector2(), camera);
  setMode('achv');
  $('achv').scrollTop = 0;
}
function closeAchievements(viaEsc = false) {
  if (achvBack === 'walk') enterWalk(viaEsc); else setMode(achvBack);
}

function setMode(m: Mode) {
  mode = m;
  $('hud').hidden = m === 'title';
  $('title').hidden = m !== 'title';
  $('menu').hidden = m !== 'menu';
  $('scratchbar').hidden = m !== 'scratch';
  $('checkbar').hidden = m !== 'check';
  $('achvPanel').hidden = m !== 'achv';
  $('picker').hidden = m !== 'pick';
  $('summary').hidden = m !== 'sum';
  $('hudBtns').hidden = m === 'check';
  $('goQuick').hidden = m !== 'walk';
  $('goShop').hidden = !quick;
  $('openAchv').hidden = !!quick;
  if (m !== 'walk') touch.reset();
  if (m === 'scratch' || m === 'check') view = m;
  if (m === 'pick') view = 'scratch';
  document.body.classList.toggle('focus-mode', m === 'scratch' || m === 'check' || !!quick);
  // 手機刮票時字很小，把解析度調高一點
  setSharpness();
  canvas.classList.toggle('scratching', m === 'scratch');
  if (m === 'menu') renderMenu();
  if (m === 'achv') renderAchievements();
  if (m !== 'walk') setHover(null);
  // 對獎時不需要游標，維持鎖定，結束後就能直接走動
  if (m !== 'walk' && m !== 'check' && document.pointerLockElement) document.exitPointerLock();
}

function lockMouse() {
  if (touching) { player.dragLook = true; return; }
  if (mode !== 'walk' || document.pointerLockElement) return;
  player.dragLook = false;
  try { void Promise.resolve(canvas.requestPointerLock()).catch(lockFailed); } catch { lockFailed(); }
}
/** 瀏覽器暫時不給鎖定（例如剛按過 Esc）：先用拖曳轉視角，點一下畫面會再試 */
function lockFailed() {
  if (player.dragLook) return;
  player.dragLook = true;
  if (lockWorked && mode === 'walk') toast('點一下畫面，就能繼續用滑鼠轉視角');
}
function enterWalk(viaEsc = false) {
  sound.unlock();
  setMode('walk');
  (document.activeElement as HTMLElement | null)?.blur();
  canvas.focus();
  // Esc 還按著的時候鎖定，會立刻又被瀏覽器解除，所以等放開再鎖
  if (viaEsc) addEventListener('keyup', lockMouse, { once: true }); else lockMouse();
}

// ---------- 互動 ----------
// 櫃台後方的隱形感應區：準心落在麻糬旁邊也算對著店員
const staffArea = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.1, 0.3), new THREE.MeshBasicMaterial({ visible: false }));
staffArea.position.set(0, 1.5, -3.1); world.scene.add(staffArea);
const things: Interactable[] = [
  { object: staffArea, label: counterLabel, action: useCounter },
  ...world.slots.map((object, i): Interactable => ({
    object,
    label: () => save.shelf[i] ? `拿 No.${String(save.shelf[i]!.serial).padStart(4, '0')}（${money(save.shelf[i]!.price)}）` : null,
    action: () => {
      const r = S.takeFromShelf(save, i);
      if (r.ok) sound.paper(); else { sound.deny(); toast(r.why); }
    },
  })),
  { object: world.counter, label: counterLabel, action: useCounter },
  { object: world.clerk.root, label: counterLabel, action: useCounter },
  {
    object: world.desk,
    label: () => save.toScratch.length ? `坐下來刮（${save.toScratch.length} 張）` : save.unpaid.length ? '要先結帳才能刮' : '刮票桌（還沒有票）',
    action: () => { if (save.toScratch.length) sit(); else { sound.deny(); toast(save.unpaid.length ? '先到櫃台結帳喵！' : '先去架上挑一張吧'); } },
  },
  {
    object: world.bin,
    label: () => save.cansInBag ? `回收 ${save.cansInBag} 個空罐（+${money(save.cansInBag * S.CAN_REWARD)}）` : '空罐回收桶',
    action: () => { const n = S.recycle(save); if (n) { sound.can(); sound.coin(0.1); flash(n); } },
  },
  {
    object: world.trash,
    label: () => save.losers.length ? `丟掉 ${save.losers.length} 張沒中的票` : '廢票垃圾桶',
    action: () => {
      const n = S.dropLosers(save, 'trashed');
      if (!n) { toast('沒中的票可以丟在這裡'); return; }
      world.toss(held.getWorldPosition(new THREE.Vector3()), n, () => sound.paper());
      toast(`丟掉了 ${n} 張票，下次會更好！`);
    },
  },
  { object: world.loaf.root, label: () => '摸摸睡著的黑貓', action: () => { world.loaf.pet(); save.stats.petted++; sound.meow(true); } },
  { object: world.visitor.root, label: () => '跟虎斑貓打招呼', action: () => { world.visitor.cheer(0.9); save.stats.chatted++; sound.meow(); say('visitor', pick(['我都憑直覺挑。', '麻糬今天心情很好。', '昨天有貓中了 500 元！', '沒中的票記得丟垃圾桶喔。'])); } },
  { object: world.clock, label: () => save.settings.night ? '調成白天' : '調成夜晚', action: () => { save.settings.night = !save.settings.night; sound.reveal(); } },
  ...world.cans.map((object, i): Interactable => ({ object, label: () => '撿起空罐', action: () => { if (S.pickCan(save, i)) sound.can(); } })),
];
const pick = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)]!;
const owner = new Map<THREE.Object3D, Interactable>();
for (const t of things) t.object.traverse((o) => owner.set(o, t));
// 刮票用的物件掛在桌子底下，不該擋住視線
scratch.group.traverse((o) => owner.delete(o));

function counterLabel() {
  if (save.toRedeem.length) return `請麻糬對獎（${save.toRedeem.length} 張）`;
  if (save.unpaid.length) return `結帳 ${save.unpaid.length} 張，共 ${money(S.unpaidTotal(save))}`;
  if (save.losers.length) return `把 ${save.losers.length} 張沒中的票還給麻糬`;
  return '跟店員麻糬打招呼';
}
const LINES = ['歡迎光臨喵～', '今天的銀漆特別亮喵！', '刮慢一點，比較緊張喵。', '每張票的結果上架時就決定了喵，憑直覺挑吧！', '小賭怡情，記得留錢買罐罐喵。'];
const SORRY = ['真是可惜，再買一張如何？', '哎呀，差一點點！下一張說不定就中了喵。', '沒關係，我幫你收好。要不要換一款試試手氣？', '可惜可惜～摸摸黑貓再挑一張吧，聽說很靈喵。'];
const CONGRATS = ['恭喜恭喜！要不要趁手氣正旺再來一張？', '獎金收好喵，記得買罐罐！', '好厲害！我也沾沾你的好運。'];
function useCounter() {
  if (save.toRedeem.length) {
    setMode('check');
    checkTotal = 0;
    prize.start(save.toRedeem);
  } else if (save.unpaid.length) {
    const cost = S.pay(save);
    if (!cost) { sound.deny(); say('clerk', touching ? '錢不夠喵，點左上的「放回票」可以把票放回架上。' : '錢不夠喵，按 Q 可以把票放回架上。'); return; }
    flash(-cost); sound.register(); say('clerk', '謝謝惠顧！到窗邊的桌子慢慢刮喵。');
  } else if (save.losers.length) {
    S.dropLosers(save, 'returned');
    sound.paper(); sound.meow();
    say('clerk', save.money < MIN_PRICE ? '真是可惜……撿空罐回收可以換錢，再來試試喵。' : pick(SORRY), 4.5);
  } else { sound.meow(true); save.stats.greeted++; world.clerk.cheer(1.5, 'beckon'); say('clerk', pick(LINES)); }
}

// ---------- 對獎 ----------
/** 按 Esc 一次兌完時，累計金額與最大獎，最後只播一次音效 */
let rush: { sum: number; best: Ticket } | null = null;
/** 這一輪對獎的累計金額 */
let checkTotal = 0;
function onScan(t: Ticket, i: number, n: number) {
  $('checkTitle').textContent = `第 ${i + 1} / ${n} 張　${PRODUCTS[t.price]!.name} No.${String(t.serial).padStart(4, '0')}`;
  $('checkResult').textContent = checkTotal ? `目前累計 ${money(checkTotal)}` : '對獎中…'; $('checkResult').className = '';
  sound.paper();
  if (n > 1 && i === n - 1) say('clerk', '最後這張……我看看喔……', 2);
  else if (!i) say('clerk', n > 1 ? `${n} 張啊，我一張一張對喔！` : '我來幫你對獎，看看喔……', 2);
}
function onCount(value: number, k: number) {
  $('checkResult').textContent = money(value);
  sound.tick(k);
}
function onResult(t: Ticket, quick: boolean) {
  checkTotal += S.redeem(save, t);
  S.persist(save);
  if (rush) { rush.sum += t.prize; if (t.prize / t.price > rush.best.prize / rush.best.price) rush.best = t; return; }
  if (quick) {
    flash(t.prize); sound.coin();
    $('checkResult').textContent = `目前累計 ${money(checkTotal)}`;
    return;
  }
  celebrate(t, t.prize);
  if (checkTotal > t.prize) $('checkTitle').textContent = `目前總共 ${money(checkTotal)}`;
  $('checkResult').textContent = `中獎 ${money(t.prize)}！`; $('checkResult').className = 'win';
  say('clerk', `中了 ${money(t.prize)}，恭喜喵！`, 2.4);
}
function celebrate(t: Ticket, sum: number) {
  const level = winLevel(t.prize, t.price);
  flash(sum); sound.register();
  if (level === 'none') return;
  sound.win(level);
  world.clerk.cheer({ small: 1.6, medium: 2.6, big: 4, jackpot: 9 }[level]);
  if (level === 'jackpot') world.goldenTime(9);
}
function onChecked() {
  if (!rush) { say('clerk', pick(CONGRATS)); enterWalk(); }
  sync();
}
function finishCheck() {
  if (!prize.active) return;
  rush = { sum: 0, best: save.toRedeem[0] ?? { prize: 0, price: 1 } as Ticket };
  prize.finishAll();
  if (rush.sum) { celebrate(rush.best, rush.sum); prize.burst(rush.best); }
  toast(`全部兌完，拿到 ${money(checkTotal)}！`, true);
  rush = null;
  say('clerk', pick(CONGRATS));
  enterWalk(true);
}

const ray = new THREE.Raycaster();
ray.far = REACH;
function setHover(t: Interactable | null) {
  hovered = t;
  const text = t?.label() ?? '';
  const p = $('prompt'), next = text && (touching ? text : `[E] ${text}`);
  if (p.textContent !== next) p.textContent = next;
  $('cross').classList.toggle('on', !!text);
}
/** 找出螢幕上某一點對著的東西 */
function pick3d(at: THREE.Vector2, far: number) {
  ray.far = far;
  ray.setFromCamera(at, camera);
  for (const h of ray.intersectObjects(world.scene.children, true)) {
    let vis = true, inHand = false;
    for (let o: THREE.Object3D | null = h.object; o; o = o.parent) { vis &&= o.visible; inHand ||= o === camera || o === scratch.group; }
    if (!vis || inHand) continue;
    const t = owner.get(h.object);
    return t && t.label() ? { thing: t, distance: h.distance } : null;
  }
  return null;
}
const CENTER = new THREE.Vector2();
const updateHover = () => setHover(pick3d(CENTER, REACH)?.thing ?? null);
function interact() {
  if (mode !== 'walk' || !hovered) return;
  hovered.action();
  sync();
}

// ---------- 刮票 ----------
function sit() {
  openTicket(save.toScratch[0]!);
}
function openTicket(t: Ticket) {
  scratch.start(t);
  setMode('scratch');
  scratchFinger = -1; pinch.clear();
  if (touching) {
    scratch.rest();
    if (!hintedZoom) { hintedZoom = true; toast('兩指可以放大，或按「放大」跟著刮'); }
  }
  $('result').textContent = ''; $('result').className = '';
  updateScratchButtons();
}
function updateScratchButtons() {
  $('revealAll').hidden = $('zoom').hidden = scratch.finished;
  updateZoom();
  $('leaveText').textContent = quick ? '換面額' : '離開座位';
  $('leave').hidden = !!quick && !scratch.finished;
  if (quick) {
    const price = scratch.ticket!.price, over = Q.quickOver(quick);
    $('next').hidden = !scratch.finished || (!over && quick.money < price);
    $('next').textContent = over ? '錢花完了，看結算' : `再刮一張 ${money(price)}`;
    $('leave').hidden ||= over;
    $('discard').hidden = true;
    return;
  }
  $('next').hidden = !scratch.finished || !save.toScratch.length;
  $('next').textContent = `刮下一張（剩 ${save.toScratch.length} 張）`;
  $('discard').hidden = !currentLoser();
}
function updateZoom() {
  const on = scratch.guided || scratch.zoom > 1.05;
  $('zoom').textContent = on ? '看整張' : '放大'; $('zoom').setAttribute('aria-pressed', String(on));
}
/** 桌上這張已刮完、沒中、而且還沒丟 */
const currentLoser = () => scratch.finished ? save.losers.find((t) => t.serial === scratch.ticket?.serial) : undefined;
function discard() {
  const t = currentLoser();
  if (!t) return;
  S.dropLosers(save, 'trashed', t);
  world.toss(scratch.takeSheet(), 1, () => sound.paper());
  $('result').textContent = save.toScratch.length ? '丟掉了，換下一張！' : '丟掉了，下次會更好！';
  sync(); updateScratchButtons();
}
function onScratched(t: Ticket) {
  if (quick) { onQuickDone(t); return; }
  S.finishScratch(save);
  const level = winLevel(t.prize, t.price), r = $('result');
  if (level === 'none') { r.textContent = '沒中，真可惜！'; r.className = ''; sound.lose(); }
  else {
    // 桌上只給提示；金額與慶祝留給櫃台對獎
    r.textContent = '好像中了！拿去給麻糬對獎'; r.className = 'win';
    sound.ding();
    if (level === 'big' || level === 'jackpot') { scratch.tremble(3); sound.heartbeat(); say('far', '麻糬：咦？', 3); }
  }
  sync();
  updateScratchButtons();
}
function leaveDesk(viaEsc = false) {
  scratch.stop();
  // 起身時面向店內
  player.pos.x = -1.5; player.pos.z = 2.05; player.yaw = 0.25; player.pitch = -0.06;
  enterWalk(viaEsc);
  sync();
}

// ---------- 直接刮 ----------
function showQuick() {
  if (!quick) return;
  $('goal').textContent = `直接刮：已刮 ${quick.scratched} 張`;
  Q.persistQuick(quick);
}
function enterQuick() {
  if (mode !== 'walk' && mode !== 'title') return;
  sound.unlock();
  quick = Q.loadQuick();
  shownMoney = quick.money;
  showQuick();
  // 上次付了錢還沒刮完的票，接著刮
  if (quick.ticket) openTicket(quick.ticket); else if (Q.quickOver(quick)) openSummary(); else openPicker();
}
function openPicker() {
  if (!quick) return;
  scratch.stop();
  setMode('pick');
  $('pickTitle').textContent = quick.scratched ? '下一張刮哪一種？' : '想刮哪一種？';
  $('settle').hidden = !quick.scratched;
  $('pickList').replaceChildren(...PRICES.map((p) => {
    const b = el('button', 'pick') as HTMLButtonElement;
    b.disabled = quick!.money < p;
    const pic = document.createElement('canvas'); pic.width = 350; pic.height = 250;
    pic.getContext('2d')!.drawImage(ticketPreview(p).image as HTMLCanvasElement, 0, 0, 350, 250);
    b.append(pic, el('b', '', money(p)), el('span', '', PRODUCTS[p]!.name));
    b.onclick = () => buyQuick(p);
    return b;
  }));
}
function buyQuick(price: number) {
  const t = quick && Q.buyQuick(quick, price, save.settings.odds);
  if (!t) { sound.deny(); return; }
  flash(-price); sound.paper(); showQuick();
  openTicket(t);
}
function onQuickDone(t: Ticket) {
  const prize = Q.settleQuick(quick!), level = winLevel(prize, t.price), r = $('result');
  if (level === 'none') { r.textContent = '沒中，真可惜！'; r.className = ''; sound.lose(); }
  else {
    r.textContent = `中獎 ${money(prize)}！`; r.className = 'win';
    flash(prize); sound.win(level); scratch.celebrate(t);
    if (level === 'big' || level === 'jackpot') scratch.tremble(3);
  }
  showQuick(); updateScratchButtons();
}
function quickNext() {
  if (!quick || mode !== 'scratch' || !scratch.finished) return;
  if (Q.quickOver(quick)) openSummary();
  else if (quick.money >= scratch.ticket!.price) buyQuick(scratch.ticket!.price);
  else openPicker();
}
function openSummary() {
  if (!quick) return;
  const q = quick, net = q.money - Q.QUICK_MONEY;
  scratch.stop();
  setMode('sum');
  $('sumTitle').textContent = Q.quickOver(q) ? '錢花完了，結算！' : '結算';
  $('sumNet').textContent = net > 0 ? `帶走 ${money(q.money)}，賺了 ${money(net)}！` : net ? `剩下 ${money(q.money)}，花掉 ${money(-net)} 買開心。` : '不賺不賠，剛好打平。';
  const rows: [string, string][] = [
    ['刮了', `${q.scratched} 張`], ['中獎', `${q.winners} 張`],
    ['買票總共', money(q.spent)], ['獎金總共', money(q.won)],
    ['最大獎', q.best ? `${money(q.best.prize)}（${money(q.best.price)} 的票）` : '—'],
    ['刮最多的', q.scratched ? money(PRICES.reduce((a, p) => (q.byPrice[p] ?? 0) > (q.byPrice[a] ?? 0) ? p : a, PRICES[0] as number)) : '—'],
  ];
  $('sumList').replaceChildren(...rows.flatMap(([k, v]) => [el('dt', '', k), el('dd', '', v)]));
}
/** 結算後重新開始一輪 */
function restartQuick() { quick = Q.newQuick(); shownMoney = quick.money; showQuick(); openPicker(); }
function exitQuick(viaEsc = false) {
  if (!quick) return;
  // 看過結算才算結束這一輪，不然下次接著玩
  if (mode === 'sum') quick = Q.newQuick();
  Q.persistQuick(quick);
  quick = null; shownMoney = save.money;
  $('delta').classList.remove('show');
  scratch.stop();
  enterWalk(viaEsc);
  sync();
}

// ---------- 觸控 ----------
/** 目前用手指操作；接滑鼠的平板或觸控筆電會自動切換 */
let touching = false;
const touch = new TouchWalk($('stick'), {
  move: (x, y) => player.stick.set(x, y),
  look: (dx, dy) => player.look(dx * 2.6, dy * 2.6),
  tap: (x, y) => {
    // 手指沒有滑鼠準：沒點中時，往四周一點點的地方再找
    let hit = pick3d(toNdc(x, y), 9);
    for (let i = 0; !hit && i < 8; i++) hit = pick3d(toNdc(x + Math.cos(i * Math.PI / 4) * 18, y + Math.sin(i * Math.PI / 4) * 18), 9);
    if (!hit) return;
    if (hit.distance > REACH) { toast('再走近一點'); return; }
    hit.thing.action();
    sync();
  },
});
function setSharpness() {
  const r = Math.min(devicePixelRatio, touching && mode !== 'scratch' ? 1.5 : 2);
  if (renderer.getPixelRatio() !== r) renderer.setPixelRatio(r);
}
function setTouching(on: boolean) {
  touching = on;
  document.body.classList.toggle('touch', on);
  if (on && document.pointerLockElement) document.exitPointerLock();
  // 手機螢幕像素很密，稍微降低解析度換取流暢
  setSharpness();
  resize();
}
addEventListener('pointerdown', (e) => {
  sound.wake();
  if ((e.pointerType === 'touch') !== touching) setTouching(e.pointerType === 'touch');
}, true);
/** 正在刮票的手指；其他手指不影響 */
let scratchFinger = -1;
let hintedZoom = false;
/** 刮票時放在畫面上的手指；兩根以上就是縮放，不刮 */
const pinch = new Map<number, { x: number; y: number }>();
let pinching = false;
function movePinch(e: PointerEvent) {
  const f = pinch.get(e.pointerId);
  if (!f) return;
  const other = [...pinch].find(([id]) => id !== e.pointerId)?.[1];
  if (other) {
    const h = innerHeight, d0 = Math.hypot(f.x - other.x, f.y - other.y), d1 = Math.hypot(e.clientX - other.x, e.clientY - other.y);
    const mx = (e.clientX + other.x) / 2, my = (e.clientY + other.y) / 2;
    scratch.zoomBy(d1 / Math.max(20, d0), (mx - innerWidth / 2) / h, my / h - 0.5, (e.clientX - f.x) / 2 / h, (e.clientY - f.y) / 2 / h);
    updateZoom();
  }
  f.x = e.clientX; f.y = e.clientY;
}

const toNdc = (x: number, y: number) => new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2);
const ndc = (e: PointerEvent) => toNdc(e.clientX, e.clientY);
let dragging = false, dragDist = 0;
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  if (mode === 'scratch') {
    if (touching) {
      if (pinch.size >= 2) return;
      pinch.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch.size === 2) { pinching = true; scratchFinger = -1; scratch.pointer('up', new THREE.Vector2(), camera); scratch.rest(); }
      if (pinching || scratchFinger >= 0) return;
    }
    scratchFinger = e.pointerId;
    scratch.pointer('down', ndc(e), camera);
    // 滑鼠鎖定還沒完全解除時會丟錯；抓不到也不影響刮票
    try { canvas.setPointerCapture(e.pointerId); } catch { /* 沒抓到 */ }
    return;
  }
  if (mode === 'check') { prize.advance(); return; }
  if (mode !== 'walk') return;
  if (touching) { touch.down(e); return; }
  if (document.pointerLockElement) interact();
  else { dragging = true; dragDist = 0; }
});
addEventListener('pointermove', (e) => {
  if (mode === 'scratch' && touching && pinching) { movePinch(e); return; }
  if (pinch.has(e.pointerId)) pinch.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (mode === 'scratch' && touching && e.pointerId !== scratchFinger) return;
  if (mode === 'scratch') {
    // 按下的事件萬一漏掉，只要左鍵還按著就照樣能刮
    if (!touching && (e.buttons & 1) && !scratch.pressed && e.target === canvas) scratch.pointer('down', ndc(e), camera);
    for (const c of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) scratch.pointer('move', ndc(c), camera);
    return;
  }
  if (mode !== 'walk') return;
  if (touching) { touch.move(e); return; }
  if (document.pointerLockElement) player.look(e.movementX, e.movementY);
  else if (dragging) { dragDist += Math.hypot(e.movementX, e.movementY); player.look(-e.movementX * 1.6, -e.movementY * 1.6); }
});
canvas.addEventListener('wheel', (e) => {
  if (mode !== 'scratch') return;
  e.preventDefault();
  scratch.zoomBy(Math.exp(-THREE.MathUtils.clamp(e.deltaY, -120, 120) * 0.002), (e.clientX - innerWidth / 2) / innerHeight, e.clientY / innerHeight - 0.5);
  updateZoom();
}, { passive: false });
function liftScratch(e: PointerEvent) {
  // 縮放完要全部手指離開才能再刮，免得誤刮
  pinch.delete(e.pointerId);
  if (!pinch.size) pinching = false;
  if (touching && e.pointerId !== scratchFinger) return;
  scratchFinger = -1;
  scratch.pointer('up', new THREE.Vector2(), camera);
  if (touching) scratch.rest();
}
const release = (e: PointerEvent) => {
  liftScratch(e);
  if (touching) { touch.up(e); return; }
  if (dragging && dragDist < 5) {
    interact();
    lockMouse();
  }
  dragging = false;
};
addEventListener('pointerup', release);
addEventListener('pointercancel', (e) => { dragging = false; liftScratch(e); touch.up(e, true); });
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement) {
    player.dragLook = false; lockWorked = locked = true;
    // 鎖定太晚才生效、人已經坐下了：馬上放開，否則游標不會動
    if (mode !== 'walk' && mode !== 'check') document.exitPointerLock();
    return;
  }
  // 瀏覽器拒絕鎖定時也會送出這個事件；沒有真的鎖定過，就不是玩家按 Esc
  if (!locked) { lockFailed(); return; }
  locked = false;
  // 走動或對獎時失去鎖定，代表玩家按了 Esc（或切換視窗）
  if (mode !== 'walk' && mode !== 'check') return;
  unlockedAt = performance.now();
  if (mode === 'check') finishCheck(); else setMode('menu');
});
document.addEventListener('pointerlockerror', lockFailed);

addEventListener('keydown', (e) => {
  const inField = e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement;
  if (e.code === 'Tab' && mode === 'walk') { e.preventDefault(); setMode('menu'); return; }
  if (e.repeat || inField) return;
  if (e.code === 'Escape') {
    if (performance.now() - unlockedAt < 300) return;
    if (quick) { if (mode === 'scratch' && scratch.finished) { if (Q.quickOver(quick)) openSummary(); else openPicker(); } else exitQuick(true); }
    else if (mode === 'scratch') leaveDesk(true);
    else if (mode === 'check') finishCheck();
    else if (mode === 'achv') closeAchievements(true);
    else if (mode === 'menu') enterWalk(true);
    else if (mode === 'walk') setMode('menu');
  } else if (mode === 'pick') {
    const p = PRICES[+e.key - 1];
    if (p) buyQuick(p);
  } else if (quick) {
    if (e.code === 'KeyE') quickNext();
  } else if (e.code === 'KeyF' && mode === 'walk') enterQuick();
  else if (e.code === 'KeyC') {
    if (mode === 'achv') closeAchievements(); else openAchievements();
  } else if (mode === 'check') {
    if (e.code === 'KeyE') prize.advance();
  } else if (mode === 'walk') {
    if (e.code === 'KeyE') interact();
    if (e.code === 'KeyQ') putBack();
  } else if (mode === 'scratch' && e.code === 'KeyQ') discard();
  else if (mode === 'scratch' && e.code === 'KeyE' && scratch.finished) {
    if (save.toScratch.length) sit(); else leaveDesk();
  }
});

function putBack() {
  if (!save.unpaid.length) return;
  S.returnAll(save); sound.paper(); toast('票都放回架上了'); sync();
}
$('prompt').onclick = interact;
$('putBack').onclick = () => { if (mode === 'walk') putBack(); };
$('openMenu').onclick = () => { if (mode === 'walk') setMode('menu'); };
$('checkAll').onclick = finishCheck;
$('start').onclick = () => enterWalk();
$('resume').onclick = () => enterWalk();
$('openAchv').onclick = $('menuAchv').onclick = openAchievements;
$('closeAchv').onclick = () => closeAchievements();
$('claimAll').onclick = () => collect(claimable(save).map((a) => a.id));
$('discard').onclick = discard;
$('revealAll').onclick = () => scratch.revealAll();
$('zoom').onclick = () => { scratch.setGuided(!(scratch.guided || scratch.zoom > 1.05)); updateZoom(); };
$('next').onclick = () => { if (quick) quickNext(); else sit(); };
$('leave').onclick = () => { if (quick) openPicker(); else leaveDesk(); };
$('startQuick').onclick = $('goQuick').onclick = enterQuick;
$('goShop').onclick = $('sumBack').onclick = () => exitQuick();
$('settle').onclick = openSummary;
$('again').onclick = restartQuick;
const odds = $<HTMLSelectElement>('odds');
odds.append(new Option('歡樂機率', 'fun'), new Option('真實機率', 'real'));
odds.onchange = () => { S.setOdds(save, odds.value as OddsMode); sync(); renderMenu(); };
$<HTMLInputElement>('volume').oninput = (e) => { save.settings.volume = +(e.target as HTMLInputElement).value; sound.setVolume(save.settings.volume); S.persist(save); };
$<HTMLInputElement>('sens').oninput = (e) => { save.settings.sensitivity = player.sensitivity = +(e.target as HTMLInputElement).value; S.persist(save); };
$<HTMLInputElement>('walk').oninput = (e) => {
  save.settings.walk = player.pace = +(e.target as HTMLInputElement).value;
  $('walkNow').textContent = `${save.settings.walk.toFixed(1)} 倍`; S.persist(save);
};
$('reset').onclick = () => {
  if (!confirm('要清除目前的金額、紀錄與成就，重新開始嗎？')) return;
  const settings = save.settings;
  save = S.newSave(settings.odds); save.settings = settings;
  shownMoney = save.money;
  player.pos.set(0, player.pos.y, 2.2); player.yaw = 0;
  sync(); renderMenu();
};

// ---------- 主迴圈 ----------
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
}
addEventListener('resize', resize);
/** 直拿時加大垂直視角，左右才不會太窄 */
const walkFov = () => THREE.MathUtils.clamp(2 * THREE.MathUtils.radToDeg(Math.atan(Math.tan(THREE.MathUtils.degToRad(25)) / camera.aspect)), 68, 88);

const walkQ = new THREE.Quaternion(), deskQ = new THREE.Quaternion(), helper = new THREE.PerspectiveCamera();
const timer = new THREE.Timer();
timer.connect(document);
let clock = 0;
function frame(now?: number) {
  timer.update(now);
  const dt = THREE.MathUtils.clamp(timer.getDelta(), 0, 0.05);
  clock += dt;
  if (mode === 'walk') player.update(dt, world.blocks);
  if (mode === 'title') player.yaw = Math.sin(clock * 0.25) * 0.25;
  blend = THREE.MathUtils.clamp(blend + (mode === 'scratch' || mode === 'check' || quick || (mode === 'achv' && achvBack === 'scratch') ? dt : -dt) * 1.7, 0, 1);

  const k = blend * blend * (3 - 2 * blend);
  walkQ.setFromEuler(new THREE.Euler(player.pitch, player.yaw, 0, 'YXZ'));
  camera.position.copy(player.pos);
  camera.quaternion.copy(walkQ);
  const wide = walkFov();
  let fov = wide;
  if (k > 0) {
    const pose = view === 'check' ? prize.cameraPose() : scratch.cameraPose(camera.aspect, touching && innerHeight <= 480 ? 0.055 : 0);
    helper.up.set(0, 1, 0); helper.position.copy(pose.pos); helper.lookAt(pose.look);
    deskQ.copy(helper.quaternion);
    camera.position.lerp(pose.pos, k); camera.quaternion.slerp(deskQ, k);
    fov = THREE.MathUtils.lerp(wide, view === 'check' ? prize.fov : scratch.fov, k);
  }
  camera.fov = fov; camera.updateProjectionMatrix(); camera.updateMatrixWorld();

  held.visible = !!held.userData.any && blend < 0.15 && mode !== 'title';
  // 視窗較窄時往中間靠，手才不會跑出畫面
  const half = 0.36 * Math.tan(THREE.MathUtils.degToRad(wide / 2));
  held.position.x = Math.min(0.17, half * camera.aspect * 0.55);
  held.position.y = -0.638 * half + Math.sin(clock * 1.8) * 0.002;
  world.slots.forEach((m, i) => {
    const on = hovered?.object === m ? 0.07 : 0;
    const home = m.userData.home as THREE.Vector3;
    m.position.z += (home.z + on - m.position.z) * Math.min(1, dt * 14);
    m.position.y += (home.y + on * 0.3 - m.position.y) * Math.min(1, dt * 14);
    if (!save.shelf[i]) m.position.copy(home);
  });
  world.clerk.reading = prize.reading;
  world.update(dt, save.settings.night, mode === 'check' ? camera.position : player.pos);
  scratch.update(dt);
  prize.update(dt);
  updateSpeech();
  if (mode === 'walk') updateHover();

  const cash = purse();
  shownMoney += (cash - shownMoney) * Math.min(1, dt * 9);
  if (Math.abs(cash - shownMoney) < 1) shownMoney = cash;
  const label = money(Math.round(shownMoney));
  if ($('money').textContent !== label) $('money').textContent = label;
  renderer.render(world.scene, camera);
}

setTouching(matchMedia('(pointer: coarse)').matches);
sound.setVolume(save.settings.volume);
player.sensitivity = save.settings.sensitivity;
player.pace = save.settings.walk;
sync();
setMode('title');
renderer.setAnimationLoop(frame);

if (import.meta.env.DEV) Object.assign(window, { __game: { get save() { return save; }, set save(v) { save = v; sync(); }, player, world, scratch, prize, camera, renderer, sync, frame, get mode() { return mode; }, get quick() { return quick; } } });
