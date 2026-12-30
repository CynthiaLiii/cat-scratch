import * as THREE from 'three';
import { version } from '../package.json';
import { ACHIEVEMENTS, claim, claimable, isClaimed, isUnlocked, progress, unlock } from './achievements.ts';
import { Sound } from './audio.ts';
import { makePaw } from './cat.ts';
import { MIN_PRICE, money, PRICES, PRODUCTS, returnRate, winLevel, winRate, type OddsMode, type Ticket } from './economy.ts';
import type { SittingCat } from './cat.ts';
import { GUESTS, type GuestId } from './guests.ts';
import { canDouble, handValue, TABLES, type Round } from './blackjack.ts';
import { Lounge, LOUNGE } from './lounge.ts';
import { Marks, type Mark } from './marks.ts';
import { Player } from './player.ts';
import { PrizeCheck } from './prizeCheck.ts';
import * as Q from './quick.ts';
import { DOGS, RACE_BETS, raceOdds, SHAPES } from './race.ts';
import { COIN_PRICE, newBed, type Side, STEP } from './pusher.ts';
import { ScratchView } from './scratch.ts';
import { SLOT_BETS, SLOT_BIG, SYMBOLS, type Spin } from './slots.ts';
import * as S from './state.ts';
import { openTicketTexture, ticketPreview, TICKET_ASPECT } from './ticketArt.ts';
import { Track } from './track.ts';
import { TouchWalk } from './touch.ts';
import { World, type Interactable } from './world.ts';

const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
const canvas = $<HTMLCanvasElement>('view');
const REACH = 2.5;
/** 直接刮模式先藏起來；改成 true 就會恢復首頁和店裡的按鈕 */
const QUICK_MODE: boolean = false;
/** 贊助頁：純贊助，不影響遊戲 */
const SUPPORT_URL = 'https://cococat-game.bobaboba.me/';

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

type Mode = 'title' | 'walk' | 'scratch' | 'check' | 'menu' | 'achv' | 'pick' | 'sum' | 'talk' | 'table' | 'race' | 'slot' | 'push';
let mode: Mode = 'title';
/** 0 = 走動視角，1 = 特寫視角（刮票桌或對獎櫃台） */
let blend = 0;
let view: 'scratch' | 'check' | 'table' | 'slot' | 'push' = 'scratch';
/** 人在店裡、門後的娛樂室或賽狗場（第一次進門才建立） */
type Place = 'shop' | 'lounge' | 'track';
let place: Place = 'shop';
let lounge: Lounge | null = null;
let track: Track | null = null;
const sceneNow = () => place === 'lounge' ? lounge!.scene : place === 'track' ? track!.scene : world.scene;
/** 關閉成就面板後要回到哪裡 */
let achvBack: 'walk' | 'menu' | 'scratch' = 'walk';
/** 瀏覽器因 Esc 解除滑鼠鎖定的時間：同一次 Esc 不能再觸發別的動作 */
let unlockedAt = -1e9;
/** 滑鼠現在有沒有鎖住 */
let locked = false;
let hovered: Interactable | null = null;
/** 直接刮模式進行中；null 代表在店裡 */
let quick: Q.QuickGame | null = null;
/** 牌還沒攤開前，先不把贏的錢算進畫面，免得爆雷 */
let heldBack = 0;
const purse = () => quick ? quick.money : save.money - heldBack;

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
function say(who: 'clerk' | 'visitor' | 'loaf' | 'far' | THREE.Vector3, text: string, seconds = 3.6) {
  const at = who instanceof THREE.Vector3 ? who : who === 'far' ? null : who === 'loaf' ? new THREE.Vector3(-0.5, 1.3, -2) : who === 'clerk' ? new THREE.Vector3(0.3, 1.72, -2.7) : world.visitor.root.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(-0.24, 0.8, 0));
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

/** 隔一陣子地上會多一個空罐，只放在玩家沒看著的地方 */
let canIn = 30;
function litterCans(dt: number) {
  if ((canIn -= dt) > 0) return;
  const dropped = S.dropCan(save, (i) => {
    if (place !== 'shop') return true;
    const p = world.cans[i]!.getWorldPosition(new THREE.Vector3()).project(camera);
    return p.z > 1 || Math.abs(p.x) > 1.1 || Math.abs(p.y) > 1.1;
  });
  canIn = dropped || save.cansOnFloor.length >= S.IDLE_CANS ? 60 + Math.random() * 60 : 3;
  if (dropped) sync();
}

/** 狀態改變後呼叫：同步 3D 物件、介面與存檔 */
function sync() {
  if (S.startShift(save)) {
    toast(place !== 'shop' ? '錢花光了！回店裡撿罐子吧' : '錢花光了！撿罐子換錢吧');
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
  $('putBack').hidden = $('keyQ').hidden = !save.unpaid.length;
  if (!world.doorOpen && save.secret.open) world.doorOpen = 0.42;
  world.lure = save.secret.hinted && !save.secret.open;
  $('goal').textContent = goalText();
  for (const a of unlock(save)) toast(`成就達成：${a.name}`, true);
  const n = claimable(save).length;
  $('badge').hidden = !n; $('badge').textContent = String(n);
  S.persist(save);
}

function goalText() {
  if (place === 'shop') return S.objective(save);
  if (place === 'track') return '';
  return save.round || save.race.ticket ? S.objective(save) : save.money < TABLES[0].bets[0] ? '回店裡撿罐子換錢' : '挑個遊戲玩玩吧';
}

function renderMenu() {
  const s = save.stats, net = s.won - s.spent;
  const rows: [string, string][] = [
    ['總花費', money(s.spent)], ['已兌獎金', money(s.won)], ['刮刮樂淨賺', (net < 0 ? '−' : '') + money(Math.abs(net))],
    ['單張最大獎', money(s.best)], ['刮開張數', String(s.scratched)],
    ['中獎比例', s.scratched ? `${Math.round((s.winners / s.scratched) * 100)}%` : '—'], ['回收空罐', `${s.recycled} 個`],
    ['21 點', s.hands ? `贏 ${s.handWins} / ${s.hands} 把` : '—'],
    ['拉霸', s.spins ? `中 ${s.spinWins} / ${s.spins} 次` : '—'],
    ['推幣機', s.coins ? `投 ${s.coins} 枚，拿回 ${money(s.coinWon)}` : '—'],
    ['賽狗', s.races ? `中 ${s.raceWins} / ${s.races} 場` : '—'],
  ];
  $('stats').replaceChildren(...rows.flatMap(([k, v]) => {
    const dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = k; dd.textContent = v; return [dt, dd];
  }));
  $('album').replaceChildren(...PRICES.map((p) => {
    const li = document.createElement('li'), a = save.stats.byPrice[p];
    li.className = a ? 'got' : '';
    li.append(el('span', '', PRODUCTS[p]!.name), el('span', '', a ? `${a.scratched} 張，最高 ${money(a.best)}` : money(p)));
    return li;
  }));
  const pct = (n: number) => `${(n * 100).toFixed(0)}%`;
  const o = save.settings.odds;
  $<HTMLSelectElement>('odds').value = o;
  const span = (f: (p: number) => number) => { const v = PRICES.map(f), a = pct(Math.min(...v)), b = pct(Math.max(...v)); return a === b ? a : `${a}～${b}`; };
  $('oddsNote').textContent = `中獎率 ${span((p) => winRate(o, p))}，回收 ${span((p) => returnRate(o, p))}`;
  $<HTMLInputElement>('volume').value = String(save.settings.volume);
  $<HTMLInputElement>('sens').value = String(save.settings.sensitivity);
  $<HTMLInputElement>('walk').value = String(save.settings.walk);
  $('walkNow').textContent = `${save.settings.walk.toFixed(1)} 倍`;
}

function el(tag: string, cls = '', text = '') { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e; }
function renderAchievements() {
  const ready = claimable(save), box = $('achv'), top = box.scrollTop;
  $('achvSummary').textContent = `${save.achievements.length} / ${ACHIEVEMENTS.length}，已領 ${money(save.stats.rewards)}`;
  const all = $<HTMLButtonElement>('claimAll');
  all.disabled = !ready.length;
  all.textContent = ready.length ? `全部領取 ${money(ready.reduce((a, x) => a + x.reward, 0))}` : '沒有獎勵';
  box.replaceChildren(...[...new Set(ACHIEVEMENTS.map((a) => a.group))].flatMap((group) => {
    const grid = el('div', 'achvgrid');
    grid.append(...ACHIEVEMENTS.filter((a) => a.group === group).map((a) => {
      const done = isClaimed(save, a), can = isUnlocked(save, a) && !done, p = progress(save, a);
      const card = el('div', `ach${done ? ' done' : can ? ' ready' : ''}`), side = el('div', 'side'), bar = el('div', 'bar');
      if (can) {
        const b = el('button', 'primary', `領取 ${money(a.reward)}`);
        b.onclick = () => collect([a.id]);
        side.append(b);
      } else side.textContent = done ? '已領取' : money(a.reward);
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
  $('talk').hidden = m !== 'talk';
  $('tablebar').hidden = m !== 'table';
  $('slotbar').hidden = m !== 'slot';
  $('pushbar').hidden = m !== 'push';
  if (m !== 'race') $('racebar').hidden = $('racelive').hidden = true;
  $('goQuick').hidden = !QUICK_MODE || m !== 'walk' || place !== 'shop';
  $('goShop').hidden = !quick;
  $('support').hidden = m !== 'walk' && m !== 'menu' && m !== 'achv';
  $('openAchv').hidden = !!quick || m === 'table' || m === 'slot' || m === 'push' || m === 'talk' || m === 'race';
  if (m !== 'walk') touch.reset();
  if (m === 'scratch' || m === 'check') view = m;
  if (m === 'pick') view = 'scratch';
  if (m === 'table' || m === 'slot' || m === 'push') view = m;
  document.body.classList.toggle('focus-mode', m === 'scratch' || m === 'check' || m === 'talk' || m === 'table' || m === 'slot' || m === 'push' || m === 'race' || !!quick);
  // 手機刮票時字很小，把解析度調高一點
  setSharpness();
  updateCursor();
  if (m === 'menu') renderMenu();
  if (m === 'achv') renderAchievements();
  if (m !== 'walk') setHover(null);
  // 對獎時不需要游標，維持鎖定，結束後就能直接走動
  if (m !== 'walk' && m !== 'check' && document.pointerLockElement) document.exitPointerLock();
}

/** 走動時一律不顯示游標，免得轉視角時頭暈。刮的時候用貓掌代替；刮完貓掌會退開，要把游標還給玩家 */
function updateCursor() {
  document.body.classList.toggle('walking', mode === 'walk' && !touching);
  canvas.classList.toggle('scratching', mode === 'scratch' && !scratch.finished);
}

function lockMouse() {
  if (touching) { player.dragLook = true; return; }
  if (mode !== 'walk' || document.pointerLockElement) return;
  try { void Promise.resolve(canvas.requestPointerLock()).catch(lockFailed); } catch { lockFailed(); }
}
let lockTimer = 0, lockTries = 0;
/** 瀏覽器暫時不給鎖定（例如剛按過 Esc）：先直接跟著滑鼠轉，按移動鍵或點一下畫面會再試 */
function lockFailed() {
  player.dragLook = true;
  // 剛按過 Esc 的一秒多內瀏覽器都會拒絕，所以隔一下自動再試幾次
  clearTimeout(lockTimer);
  if (mode === 'walk' && !touching && lockTries < 8) lockTimer = window.setTimeout(() => { lockTries++; lockMouse(); }, 350);
}
function enterWalk(viaEsc = false) {
  sound.unlock();
  setMode('walk');
  lockTries = 0;
  (document.activeElement as HTMLElement | null)?.blur();
  canvas.focus();
  // Esc 還按著的時候鎖定，會立刻又被瀏覽器解除，所以等放開再鎖
  if (viaEsc) addEventListener('keyup', lockMouse, { once: true }); else lockMouse();
}

// ---------- 互動 ----------
// 櫃台後方的隱形感應區：準心落在泡芙旁邊也算對著店員
const staffArea = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.1, 0.3), new THREE.MeshBasicMaterial({ visible: false }));
staffArea.position.set(0, 1.5, -3.1); world.scene.add(staffArea);
const things: Interactable[] = [
  { object: staffArea, label: counterLabel, action: useCounter },
  ...world.slots.map((object, i): Interactable => ({
    object,
    label: () => save.shelf[i] ? `拿這張 ${money(save.shelf[i]!.price)}` : null,
    action: () => {
      const r = S.takeFromShelf(save, i);
      if (r.ok) sound.paper(); else { sound.deny(); toast(r.why); }
    },
  })),
  { object: world.counter, label: counterLabel, action: useCounter },
  { object: world.clerk.root, label: counterLabel, action: useCounter },
  {
    object: world.desk,
    label: () => save.toScratch.length ? `刮票（${save.toScratch.length} 張）` : '刮票桌',
    action: () => { if (save.toScratch.length) sit(); else { sound.deny(); toast(save.unpaid.length ? '先去櫃台結帳喵！' : '先去架上挑票吧'); } },
  },
  {
    object: world.bin,
    label: () => save.cansInBag ? `回收 +${money(save.cansInBag * S.CAN_REWARD)}` : '回收桶',
    action: () => { const n = S.recycle(save); if (n) { sound.can(); sound.coin(0.1); flash(n); } else toast('撿到空罐，可以拿來這裡換錢'); },
  },
  {
    object: world.trash,
    label: () => save.losers.length ? `丟掉 ${save.losers.length} 張票` : '垃圾桶',
    action: () => {
      const n = S.dropLosers(save, 'trashed');
      if (!n) { toast('沒中的票丟這裡'); return; }
      world.toss(held.getWorldPosition(new THREE.Vector3()), n, () => sound.paper());
      toast(`丟掉 ${n} 張，下次會更好！`);
    },
  },
  { object: world.loaf.root, label: () => '摸摸黑巧', action: () => { world.loaf.pet(); sound.meow(true); S.petLoaf(save); say('loaf', save.secret.open ? '呼嚕……今天手氣不錯……' : '呼嚕……21 點……再一張……', 4.5); } },
  { object: world.visitor.root, label: () => '跟小虎聊聊', action: () => { world.visitor.cheer(0.9); sound.meow(); const slip = S.chatTiger(save) && !save.secret.open; say('visitor', slip ? '我昨天在門後輸了……啊，沒事！' : pick(['我都憑直覺挑。', '泡芙今天心情很好。', '昨天有貓中了 500 元！', '沒中的票記得丟垃圾桶。', '有聽到牆後的歡呼聲嗎？']), slip ? 5 : undefined); } },
  guestThing(world.mochi, 'mochi'), guestThing(world.latte, 'latte'),
  { object: world.secretDoor, label: () => save.secret.open ? '進娛樂室' : '看看這扇門', action: useDoor },
  { object: world.clock, label: () => save.settings.night ? '調成白天' : '調成夜晚', action: () => { save.settings.night = !save.settings.night; sound.reveal(); } },
  ...world.cans.map((object, i): Interactable => ({ object, label: () => '撿起空罐', action: () => { if (S.pickCan(save, i)) sound.can(); } })),
];
const pick = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)]!;
/** 跟客人聊天，不會連續說同一句 */
const lastLine = new Map<GuestId, string>();
function guestThing(cat: SittingCat, id: GuestId): Interactable {
  const g = GUESTS[id];
  return {
    object: cat.root, label: () => `跟${g.name}聊聊`,
    action: () => {
      const line = pick(g.lines.filter((l) => l !== lastLine.get(id)));
      lastLine.set(id, line); cat.cheer(0.9); sound.meow();
      say(cat.root.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.86, 0)), line);
    },
  };
}
const owner = new Map<THREE.Object3D, Interactable>();
for (const t of things) t.object.traverse((o) => owner.set(o, t));
// 刮票用的物件掛在桌子底下，不該擋住視線
scratch.group.traverse((o) => owner.delete(o));

function counterLabel() {
  if (save.toRedeem.length) return `對獎（${save.toRedeem.length} 張）`;
  if (save.unpaid.length) return `結帳 ${money(S.unpaidTotal(save))}`;
  if (save.losers.length) return `還給泡芙（${save.losers.length} 張）`;
  return '跟泡芙聊聊';
}
const LINES = ['歡迎光臨喵～', '今天的銀漆特別亮喵！', '刮慢一點，比較緊張喵。', '憑直覺挑就對了喵！', '小賭怡情，留錢買罐罐喵。'];
const SORRY = ['真是可惜，再買一張如何？', '哎呀，差一點點喵！', '沒關係，換一款試試？', '可惜～摸摸黑巧轉個運？'];
const CONGRATS = ['恭喜！趁手氣好再來一張？', '獎金收好，記得買罐罐！', '好厲害，沾沾你的好運！'];
function useCounter() {
  if (save.toRedeem.length) {
    setMode('check');
    checkTotal = 0;
    prize.start(save.toRedeem);
  } else if (save.unpaid.length) {
    const cost = S.pay(save);
    if (!cost) { sound.deny(); say('clerk', '錢不夠喵，先把票放回去吧。'); return; }
    flash(-cost); sound.register(); say('clerk', '謝謝惠顧！去窗邊刮喵。');
  } else if (save.losers.length) {
    S.dropLosers(save, 'returned');
    sound.paper(); sound.meow();
    say('clerk', save.money < MIN_PRICE ? '可惜……撿空罐能換錢喵。' : pick(SORRY), 4.5);
  } else { sound.meow(true); save.stats.greeted++; world.clerk.cheer(1.5, 'beckon'); openTalk(pick(LINES)); }
}

// ---------- 聊天 ----------
/** 追問那扇門：先狡辯，再不小心提到黑巧和小虎，最後才鬆口 */
const DOOR_TALK = [
  ['那扇門後面是什麼？', '儲藏室喵！裡面只有紙箱。'],
  ['紙箱怎麼會歡呼？', '是黑巧在說夢話！別去摸牠喔。'],
  ['你是不是在瞞我？', '才沒有！也別去問小虎喔。'],
  ['拜託，告訴我嘛！', '好啦！當上常客，不然買會員卡喵。'],
] as const;
type TalkOption = [text: string, act: () => void, secret?: boolean];
function openTalk(text: string) {
  const options: TalkOption[] = [['今天手氣怎麼樣？', () => openTalk(pick(LINES))]];
  if (save.secret.open) options.push(['後面有什麼好玩的？', () => openTalk('有牌桌、機台和賽狗喵！')]);
  else {
    if (S.knowsSecret(save)) options.unshift(['我知道後面在玩什麼。', () => { unlockDoor(); openTalk('噓！門開了，別說出去喵。'); }, true]);
    const next = DOOR_TALK[save.secret.asked];
    if (next) options.push([next[0], () => { S.askDoor(save); sound.crowd(); sync(); openTalk(next[1]); }]);
    else options.push(['怎樣才算常客？', () => openTalk(`刮滿 ${S.REGULAR} 張喵，你刮了 ${save.stats.scratched} 張。`)], [`我想買會員卡（${money(S.CARD_PRICE)}）`, offerCard]);
  }
  options.push(['沒事，我隨便看看', () => enterWalk()]);
  showTalk(text, options);
}
/** 買之前再問一次，免得按錯 */
function offerCard() {
  const short = S.CARD_PRICE - save.money;
  if (short > 0) { sound.deny(); openTalk(`還差 ${money(short)} 喵，存夠再來！`); return; }
  showTalk(`一張 ${money(S.CARD_PRICE)}，門後隨你進出喵！`, [
    [`買一張（${money(S.CARD_PRICE)}）`, () => {
      if (!S.buyCard(save)) return;
      flash(-S.CARD_PRICE); sound.register(); unlockDoor(); openTalk('會員卡收好，門開了喵！');
    }, true],
    ['我再想想', () => openTalk('想好了再來找我喵。')],
  ]);
}
function showTalk(text: string, options: TalkOption[]) {
  speaker = null;
  setMode('talk');
  $('talkText').textContent = text;
  $('talkList').replaceChildren(...options.map(([label, act, secret]) => {
    const b = el('button', secret ? 'secret' : '', label);
    b.onclick = () => { sound.reveal(); act(); };
    return b;
  }));
}
function unlockDoor() {
  save.secret.open = true;
  world.clerk.cheer(2, 'beckon'); sound.door(); sound.crowd();
  sync();
}
/** 刮滿張數或現金夠多時，泡芙主動開門；刮到一半先讓門後傳出聲音 */
function maybeInvite() {
  if (place !== 'shop' || quick || blend > 0 || speaker || traveling) return;
  if (S.invited(save)) {
    unlockDoor(); sound.meow(true);
    say('clerk', S.isRegular(save) ? '你是常客了，進來玩喵！' : '貴客，要不要到後面坐坐？', 7);
    toast('櫃台旁邊的門開了！', true);
  } else if (S.hintDue(save)) {
    save.secret.hinted = true;
    world.tease = 6; sound.door(); sound.crowd();
    say('clerk', '沒、沒什麼聲音喵！', 5);
    toast('櫃台旁的門後有歡呼聲……');
    sync();
  }
}

// ---------- 門後的娛樂室 ----------
let traveling = false;
function useDoor() {
  if (S.invited(save)) { speaker = null; maybeInvite(); return; }
  if (!save.secret.open) {
    sound.deny(); sound.crowd();
    say('clerk', '那、那裡不能進去喵！', 4);
    toast('門後好熱鬧……去問問泡芙吧');
    return;
  }
  if (save.unpaid.length) { sound.deny(); toast('手上的票要先結帳喵！'); return; }
  travel('lounge');
}
function travel(to: Place) {
  if (traveling) return;
  traveling = true; sound.door();
  const from = place;
  if (to === 'lounge') world.doorOpen = 1.5;
  $('fade').classList.add('on');
  setTimeout(() => {
    if (to === 'lounge' && !lounge) buildLounge();
    if (to === 'lounge') lounge!.pusher.bed = save.pusher ??= newBed();
    if (to === 'track' && !track) track = new Track({ go: () => { sound.whistle(); renderLive(); }, stride: () => sound.gallop(), near: () => sound.crowd(), cross: () => sound.crowd(), done: onRaceDone });
    place = to; blend = 0; speaker = null;
    sceneNow().add(camera);
    camera.near = to === 'track' ? 0.1 : 0.03; camera.far = to === 'track' ? 130 : 40;
    if (to === 'track') openRace();
    else if (from === 'track') { player.pos.set(0, player.pos.y, -2.4); player.yaw = Math.PI; }
    else if (to === 'lounge') { player.pos.set(0, player.pos.y, 4.1); player.yaw = 0; save.stats.visits++; sound.crowd(); }
    else { player.pos.set(2.72, player.pos.y, -2.75); player.yaw = Math.PI; world.doorOpen = 0.42; }
    player.pitch = -0.06;
    renderer.compile(sceneNow(), camera);
    if (mode === 'walk') setMode('walk');
    sync();
    $('fade').classList.remove('on'); traveling = false;
  }, 340);
}
function buildLounge() {
  const l = (lounge = new Lounge(() => sound.paper(), onReel));
  const list: Interactable[] = [
    { object: l.exit, label: () => '回到店裡', action: () => travel('shop') },
    { object: l.track, label: () => save.race.ticket ? '繼續看比賽' : '去看賽狗', action: enterTrack },
    ...l.tables.map((t, i): Interactable => ({
      object: t.group,
      label: () => save.round?.table === i ? '繼續這一把' : `玩 21 點（${money(TABLES[i]!.bets[0])} 起）`,
      action: () => sitTable(i),
    })),
    { object: l.slot.group, label: () => `玩拉霸（${money(SLOT_BETS[0])} 起）`, action: openSlot },
    { object: l.pusher.group, label: () => `玩推幣機（一枚 ${money(COIN_PRICE)}）`, action: openPusher },
    guestThing(l.nian, 'nian'), guestThing(l.chestnut, 'chestnut'),
  ];
  for (const t of list) t.object.traverse((o) => owner.set(o, t));
  loungeMarks = [
    { at: v3(0.5, 1.1, 4.8), tap: () => travel('shop'), text: () => '回店裡' },
    { at: v3(0, 1.3, -4.7), tap: enterTrack, text: () => '看賽狗' },
    { at: l.slot.group.position.clone().add(v3(-0.2, 1.1, 0.42)), tap: openSlot, text: () => '拉霸' },
    { at: l.pusher.group.position.clone().add(v3(0.2, 1.05, 0.5)), tap: openPusher, text: () => '推幣機' },
    ...[l.nian, l.chestnut].map((c): Mark => ({ at: c.root.getWorldPosition(v3(0, 0, 0)).add(v3(-Math.sign(c.root.getWorldPosition(v3(0, 0, 0)).x) * 0.3, 0.35, 0)), tap: () => act(c.root), text: () => '聊天' })),
    ...l.tables.map((t, i): Mark => ({ at: v3(t.group.position.x + 0.42, 1.0, 1.0), tap: () => sitTable(i), text: () => save.round?.table === i ? '繼續' : '21 點' })),
  ];
}

// ---------- 21 點 ----------
/** 每桌記住上次押多少 */
const bets = TABLES.map((t) => t.bets[0] as number);
/** 桌上正在顯示的牌局；結束後留著給玩家看 */
let hand: Round | null = null;
let handOpen = false;
function sitTable(i: number) {
  if (save.round && save.round.table !== i) { sound.deny(); toast(`先把${TABLES[save.round.table]!.dealer}那桌玩完！`); return; }
  if (!save.round && save.money < TABLES[i]!.bets[0]) { sound.deny(); toast(`這桌 ${money(TABLES[i]!.bets[0])} 起，錢不夠喵`); return; }
  lounge!.seat = i;
  lounge!.table.clear(); hand = null;
  setMode('table');
  if (save.round) showHand(save.round); else { lounge!.table.dealer.cheer(1.3, 'beckon'); renderTable(); }
}
function showHand(r: Round) {
  hand = r; handOpen = false;
  heldBack = r.result ? r.payout : 0;
  S.persist(save);
  renderTable();
  lounge!.table.show(r, () => { handOpen = true; if (r.result) finishHand(r); renderTable(); });
}
const RESULT = { blackjack: 'Blackjack！', win: '你贏了！', push: '平手', lose: '莊家贏了', bust: '爆牌了！' };
function finishHand(r: Round) {
  heldBack = 0;
  const gain = r.payout - r.bet, dealer = lounge!.table.dealer;
  if (r.payout) flash(r.payout);
  if (gain > 0) { sound.win(r.result === 'blackjack' ? 'medium' : 'small'); dealer.cheer(r.result === 'blackjack' ? 2.8 : 1.6, r.result === 'blackjack' ? 'banzai' : 'clap'); }
  else if (gain < 0) sound.lose(); else sound.coin();
  sync();
}
function renderTable() {
  if (mode !== 'table') return;
  const info = TABLES[lounge!.seat]!, r = hand, playing = !!r && !r.result, waiting = !!r && !handOpen;
  const you = r ? handValue(r.player) : null, foe = r ? handValue(r.result && handOpen ? r.dealer : [r.dealer[0]!]) : null;
  const box = $('handInfo'); box.replaceChildren();
  if (r && you && foe && !waiting) box.append('莊家', el('b', '', String(foe.total) + (r.result ? '' : '＋？')), '　你', el('b', '', (you.soft && you.total < 21 && !r.result ? `${you.total - 10}／` : '') + you.total), `　押 ${money(r.bet)}`);
  else box.append(waiting ? '發牌中…' : `${info.dealer}：押多少？`);
  const out = $('handResult'), gain = r ? r.payout - r.bet : 0;
  out.textContent = r?.result && handOpen ? RESULT[r.result] + (gain ? ` ${gain > 0 ? '+' : '−'}${money(Math.abs(gain))}` : '') : '';
  out.className = gain > 0 ? 'win' : '';
  const betting = !playing && !waiting;
  $('chips').hidden = !betting;
  if (bets[lounge!.seat]! > save.money) bets[lounge!.seat] = [...info.bets].reverse().find((b) => b <= save.money) ?? info.bets[0];
  $('chips').replaceChildren(...info.bets.map((b) => {
    const c = el('button', '', money(b)) as HTMLButtonElement;
    c.disabled = b > save.money; c.setAttribute('aria-pressed', String(b === bets[lounge!.seat]));
    c.onclick = () => { bets[lounge!.seat] = b; sound.coin(); renderTable(); };
    return c;
  }));
  const deal = $<HTMLButtonElement>('dealBtn');
  deal.hidden = !betting; deal.disabled = save.money < info.bets[0]; deal.textContent = r ? '再一把' : '發牌';
  for (const id of ['hitBtn', 'standBtn', 'doubleBtn']) $(id).hidden = !playing || waiting;
  $<HTMLButtonElement>('doubleBtn').disabled = !r || !canDouble(r) || save.money < r.bet;
  $('leaveTable').hidden = !betting;
}
function dealHand() {
  if (mode !== 'table' || (hand && (!hand.result || !handOpen))) return;
  const r = S.placeBet(save, lounge!.seat, bets[lounge!.seat]!);
  if (!r) { sound.deny(); toast('錢不夠喵'); return; }
  lounge!.table.clear(); sound.coin(); flash(-r.bet);
  showHand(r);
}
function actHand(act: 'hit' | 'stand' | 'double') {
  if (mode !== 'table' || !hand || hand.result || !handOpen) return;
  const before = hand.bet, r = S.playHand(save, act);
  if (!r) { sound.deny(); toast(canDouble(hand) ? '錢不夠加倍喵' : '拿過牌就不能加倍了'); return; }
  if (r.bet > before) { flash(-before); sound.coin(); }
  showHand(r);
}
function leaveTable(viaEsc = false) {
  if (hand && (!hand.result || !handOpen)) { toast('這一把還沒結束喵！'); return; }
  const at = lounge!.table.group.position;
  player.pos.x = at.x; player.pos.z = at.z + 1.75; player.yaw = 0; player.pitch = -0.12;
  lounge!.table.clear(); hand = null;
  enterWalk(viaEsc); sync();
}

// ---------- 拉霸 ----------
let slotBet: number = SLOT_BETS[0];
/** 這次拉的結果；停好後留著給玩家看 */
let pull: Spin | null = null;
function openSlot() {
  if (save.money < SLOT_BETS[0]) { sound.deny(); toast(`${money(SLOT_BETS[0])} 起，錢不夠喵`); return; }
  pull = null;
  setMode('slot'); lounge!.slot.cat.cheer(1.6, 'beckon');
  renderSlot();
}
function renderSlot() {
  if (mode !== 'slot') return;
  const busy = lounge!.slot.busy, r = busy ? null : pull;
  if (!busy && slotBet > save.money) slotBet = [...SLOT_BETS].reverse().find((b) => b <= save.money) ?? SLOT_BETS[0];
  const out = $('slotResult');
  out.textContent = busy ? '轉呀轉……' : !r ? '三個一樣就贏！' : r.mult ? `${SYMBOLS[r.faces[0]]!.name} ${r.mult} 倍！+${money(r.payout)}` : `沒中 −${money(r.bet)}`;
  out.className = r?.mult ? 'win' : '';
  $('slotChips').replaceChildren(...SLOT_BETS.map((b) => {
    const c = el('button', '', money(b)) as HTMLButtonElement;
    c.disabled = busy || b > save.money; c.setAttribute('aria-pressed', String(b === slotBet));
    c.onclick = () => { slotBet = b; sound.coin(); renderSlot(); };
    return c;
  }));
  $<HTMLButtonElement>('slotGo').disabled = busy || save.money < SLOT_BETS[0];
  $<HTMLButtonElement>('leaveSlot').disabled = busy;
}
function pullSlot() {
  if (mode !== 'slot' || lounge!.slot.busy) return;
  const r = S.pullLever(save, slotBet);
  if (!r) { sound.deny(); toast('錢不夠喵'); return; }
  pull = r; heldBack = r.payout;
  sound.coin(); sound.lever(); flash(-r.bet);
  S.persist(save);
  lounge!.slot.spin(r.faces, () => {
    heldBack = 0;
    if (r.mult) { flash(r.payout); sound.win(r.mult >= 100 ? 'jackpot' : r.mult >= SLOT_BIG ? 'big' : r.mult >= 5 ? 'medium' : 'small'); lounge!.slot.celebrate(r.mult); }
    else sound.lose();
    sync(); renderSlot();
  });
  renderSlot();
}
function onReel(i: number) {
  sound.reel(i);
  if (lounge!.slot.suspense) sound.heartbeat();
}
function leaveSlot(viaEsc = false) {
  if (lounge!.slot.busy) { toast('還在轉喵！'); return; }
  const at = lounge!.slot.group.position;
  player.pos.x = at.x; player.pos.z = at.z + 1.9; player.yaw = 0; player.pitch = -0.08;
  enterWalk(viaEsc); sync();
}

// ---------- 推幣機 ----------
/** 這次坐下來投了多少、拿回多少 */
const pushed = { paid: 0, back: 0 };
/** 剛按下、還沒投出去的那一枚（左 0、右 1），以及離下一枚的秒數 */
let pushQueue: Side[] = [], pushWait = 0;
/** 不足一步的時間；剛掉下來還沒顯示的錢 */
let pushTime = 0, pushGain = 0, pushShow = 0;
function openPusher() {
  if (save.money < COIN_PRICE) { sound.deny(); toast(`一枚 ${money(COIN_PRICE)}，錢不夠喵`); return; }
  pushed.paid = pushed.back = pushWait = pushGain = 0; pushQueue = [];
  setMode('push'); renderPush();
}
function renderPush() {
  if (mode !== 'push') return;
  const out = $('pushResult');
  out.replaceChildren(...(pushed.paid ? [`投入 ${money(pushed.paid)}`, `拿回 ${money(pushed.back)}`] : ['看準時機再投！']).map((t) => el('span', '', t)));
  for (const id of ['pushLeft', 'pushRight']) $<HTMLButtonElement>(id).disabled = save.money < COIN_PRICE;
}
/** 按一下投一枚 */
function pushCoin(side: Side) {
  if (mode !== 'push') return;
  if (save.money < COIN_PRICE * (pushQueue.length + 1)) { sound.deny(); toast('錢不夠喵'); return; }
  if (!pushQueue.length) pushQueue.push(side);
}
function playPusher(dt: number) {
  const m = lounge!.pusher;
  pushWait -= dt;
  if (pushQueue.length && pushWait <= 0) {
    const side = pushQueue.shift()!;
    pushWait = 0.16;
    if (S.insertCoin(save, side)) { m.spit(side); pushed.paid += COIN_PRICE; sound.insert(); flash(-COIN_PRICE); S.persist(save); } else pushQueue = [];
    renderPush();
  }
  for (pushTime += dt; pushTime >= STEP; pushTime -= STEP) {
    const r = S.runPusher(save);
    m.tumble(r.won, true); m.tumble(r.lost, false);
    if (r.lost.length) sound.reel(-1);
    if (r.won.some((c) => c.kind)) sound.win(r.won.some((c) => c.kind === 2) ? 'big' : 'medium');
    if (r.toppled) { m.topple(r.toppled); sound.win('big'); toast('幣塔倒了！'); }
    if (r.built) { sound.win('small'); toast('新的幣塔蓋好了'); }
    pushGain += r.gain;
  }
  // 連續掉下來的合在一起顯示，才不會一直閃
  if ((pushShow -= dt) <= 0 && pushGain) { pushShow = 0.4; showPushGain(); }
}
function showPushGain() {
  pushed.back += pushGain; flash(pushGain); sound.coin(); pushGain = 0;
  sync(); renderPush();
}
function leavePusher(viaEsc = false) {
  if (pushGain) showPushGain();
  pushQueue = [];
  const at = lounge!.pusher.group.position;
  player.pos.x = at.x; player.pos.z = at.z + 1.7; player.yaw = 0; player.pitch = -0.16;
  enterWalk(viaEsc); sync();
}

// ---------- 賽狗場 ----------
/** bet 下注中、live 比賽中、result 看結果 */
let raceView: 'bet' | 'live' | 'result' = 'bet';
let raceNo = 1;
let raceDog = 0;
let raceBet: number = RACE_BETS[0];
function enterTrack() {
  if (!save.race.ticket && save.money < RACE_BETS[0]) { sound.deny(); toast(`${money(RACE_BETS[0])} 起，錢不夠喵`); return; }
  travel('track');
}
function openRace() {
  setMode('race');
  // 上次下注後沒看完：同一場從頭播
  if (save.race.ticket) startRace(); else openBets();
}
function openBets() {
  raceView = 'bet'; raceNo = save.race.no;
  track!.reset(); track!.choose(raceDog);
  $('goal').textContent = goalText();
  renderRace();
}
const dogTag = (i: number) => {
  const b = el('b'), n = el('i', 'num', String(i + 1));
  n.style.background = DOGS[i]!.color;
  b.append(n, el('span', 'nm', DOGS[i]!.name));
  return b;
};
function renderRace() {
  if (mode !== 'race') return;
  const betting = raceView === 'bet';
  $('racebar').hidden = raceView === 'live'; $('racelive').hidden = raceView !== 'live';
  $('dogList').hidden = $('raceChips').hidden = !betting;
  if (raceView === 'live') { renderLive(); return; }
  const go = $<HTMLButtonElement>('raceGo');
  go.disabled = save.money < RACE_BETS[0];
  if (!betting) { $('raceGoText').textContent = '下一場'; return; }
  $('raceResult').textContent = '';
  const odds = raceOdds(save.race);
  if (raceBet > save.money) raceBet = [...RACE_BETS].reverse().find((b) => b <= save.money) ?? RACE_BETS[0];
  $('raceTitle').textContent = `第 ${raceNo} 場　押中拿回 ${money(Math.round(raceBet * odds[raceDog]!))}`;
  $('dogList').replaceChildren(...DOGS.map((d, i) => {
    const b = el('button', 'dog') as HTMLButtonElement, shape = SHAPES[save.race.shapes[i]!]!;
    b.append(dogTag(i), el('span', '', d.kind), el('span', '', shape.name), el('span', 'odds', `${odds[i]!.toFixed(1)} 倍`));
    b.setAttribute('aria-pressed', String(i === raceDog));
    b.onclick = () => { raceDog = i; sound.reveal(); track!.choose(i); renderRace(); };
    return b;
  }));
  $('raceChips').replaceChildren(...RACE_BETS.map((n) => {
    const b = el('button', '', money(n)) as HTMLButtonElement;
    b.disabled = n > save.money; b.setAttribute('aria-pressed', String(n === raceBet));
    b.onclick = () => { raceBet = n; sound.coin(); renderRace(); };
    return b;
  }));
  $('raceGoText').textContent = '開跑';
}
let liveKey = '';
/** 比賽中的名次；有變才重畫 */
function renderLive() {
  const t = save.race.ticket;
  if (raceView !== 'live' || !t || !track) return;
  const ready = track.phase === 'ready', order = ready ? DOGS.map((_, i) => i) : track.ranking(), key = order.join();
  if (key !== liveKey) {
    liveKey = key;
    $('rank').replaceChildren(...order.map((i) => { const li = el('li', i === t.dog ? 'own' : ''); li.append(dogTag(i)); return li; }));
  }
  const note = ready ? '預備……' : track.left ? `剩 ${track.left} 公尺` : '衝線！';
  if ($('raceNote').textContent !== note) $('raceNote').textContent = note;
}
function startRace() {
  raceView = 'live'; raceNo = save.race.no; liveKey = '';
  track!.start(save.race.ticket!);
  raceDog = save.race.ticket!.dog;
  $('raceFast').setAttribute('aria-pressed', 'false');
  $('goal').textContent = goalText();
  renderRace();
}
function goRace() {
  if (mode !== 'race' || traveling || raceView === 'live') return;
  if (raceView === 'result') { if (save.money >= RACE_BETS[0]) openBets(); return; }
  if (!S.betRace(save, raceDog, raceBet)) { sound.deny(); toast('錢不夠喵'); return; }
  sound.coin(); flash(-raceBet);
  S.persist(save);
  startRace();
}
function fastRace() {
  if (raceView !== 'live' || !track) return;
  track.rate = track.rate > 1 ? 1 : 3;
  $('raceFast').setAttribute('aria-pressed', String(track.rate > 1));
}
function onRaceDone() {
  const r = S.finishRace(save);
  if (!r) return;
  raceView = 'result';
  const win = r.payout > 0, first = r.order[0]!;
  $('raceTitle').textContent = `前三名　${r.order.slice(0, 3).map((i) => DOGS[i]!.name).join('、')}`;
  $('raceResult').textContent = win ? `${DOGS[first]!.name}贏了！+${money(r.payout)}` : `${DOGS[r.dog]!.name}第 ${r.order.indexOf(r.dog) + 1} 名 −${money(r.bet)}`;
  $('raceResult').className = win ? 'win' : '';
  if (win) { flash(r.payout); sound.win(r.odds >= 8 ? 'big' : 'medium'); track!.celebrate(r.odds >= 8); } else sound.lose();
  sync(); renderRace();
}
function leaveRace(viaEsc = false) {
  if (traveling) return;
  if (raceView === 'live') { toast('比賽還沒結束喵！'); return; }
  enterWalk(viaEsc);
  travel('lounge');
}

// ---------- 對獎 ----------
/** 按 Esc 一次兌完時，累計金額與最大獎，最後只播一次音效 */
let rush: { sum: number; best: Ticket } | null = null;
/** 這一輪對獎的累計金額 */
let checkTotal = 0;
function onScan(t: Ticket, i: number, n: number) {
  $('checkTitle').textContent = `${PRODUCTS[t.price]!.name}（${i + 1} / ${n}）`;
  $('checkResult').textContent = checkTotal ? `目前累計 ${money(checkTotal)}` : '對獎中…'; $('checkResult').className = '';
  sound.paper();
  if (n > 1 && i === n - 1) say('clerk', '最後一張……', 2);
  else if (!i) say('clerk', n > 1 ? `${n} 張啊，我慢慢對喔！` : '我來對對看……', 2);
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
  toast(`總共拿到 ${money(checkTotal)}！`, true);
  rush = null;
  say('clerk', pick(CONGRATS));
  enterWalk(true);
}

const ray = new THREE.Raycaster();
ray.far = REACH;
function setHover(t: Interactable | null) {
  hovered = t;
  const text = t?.label() ?? '';
  const p = $('prompt'), next = text && `[E] ${text}`;
  if (p.textContent !== next) p.textContent = next;
  $('cross').classList.toggle('on', !!text);
}
/** 找出螢幕上某一點對著的東西 */
function pick3d(at: THREE.Vector2, far: number) {
  ray.far = far;
  ray.setFromCamera(at, camera);
  for (const h of ray.intersectObjects(sceneNow().children, true)) {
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
  if (traveling) return;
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
    if (!hintedZoom) { hintedZoom = true; toast('兩指可以放大'); }
  }
  $('result').textContent = ''; $('result').className = '';
  updateScratchButtons();
}
function updateScratchButtons() {
  $('revealAll').hidden = $('zoom').hidden = scratch.finished;
  updateCursor(); updateZoom();
  $('leaveText').textContent = quick ? '換面額' : '離開';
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
  $('next').textContent = `下一張（剩 ${save.toScratch.length}）`;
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
  $('result').textContent = save.toScratch.length ? '換下一張！' : '下次會更好！';
  sync(); updateScratchButtons();
}
function onScratched(t: Ticket) {
  if (quick) { onQuickDone(t); return; }
  S.finishScratch(save);
  const level = winLevel(t.prize, t.price), r = $('result');
  if (level === 'none') { r.textContent = '沒中，真可惜！'; r.className = ''; sound.lose(); }
  else {
    // 桌上只給提示；金額與慶祝留給櫃台對獎
    r.textContent = '好像中了！找泡芙對獎'; r.className = 'win';
    sound.ding();
    if (level === 'big' || level === 'jackpot') { scratch.tremble(3); sound.heartbeat(); say('far', '泡芙：咦？', 3); }
  }
  sync();
  updateScratchButtons();
}
function leaveDesk(viaEsc = false) {
  scratch.stop();
  // 起身時面向店內；門後有動靜時面向那扇門
  player.pos.x = -1.5; player.pos.z = 2.05; player.yaw = S.invited(save) || S.hintDue(save) ? -0.52 : 0.25; player.pitch = -0.06;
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
  if (!QUICK_MODE || (mode !== 'walk' && mode !== 'title') || place !== 'shop' || traveling) return;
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
/** 開場的操作示意：做過一次就收起來 */
const guided = { walk: false, look: false };
function learned(k: 'walk' | 'look') {
  if (guided[k]) return;
  guided[k] = true;
  $(k === 'walk' ? 'guideWalk' : 'guideLook').classList.add('done');
}
const marks = new Marks($('marks'));
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const spot = (o: THREE.Object3D, x = 0, y = 0, z = 0) => { world.scene.updateMatrixWorld(); return o.getWorldPosition(v3(0, 0, 0)).add(v3(x, y, z)); };
const shopMarks: Mark[] = [
  { at: v3(-0.36, 1.5, -2.6), left: true, tap: useCounter, text: () => save.toRedeem.length ? '對獎' : save.unpaid.length ? '結帳' : save.losers.length ? '退票' : '聊天' },
  { at: spot(world.loaf.root, -0.28, 0.2, 0.1), left: true, tap: () => act(world.loaf.root), text: () => '摸摸' },
  { at: spot(world.visitor.root, 0.4, 0.5, -0.15), left: true, tap: () => act(world.visitor.root), text: () => '聊天' },
  { at: spot(world.mochi.root, 0.32, 0.35, 0.15), tap: () => act(world.mochi.root), text: () => '聊天' },
  { at: spot(world.latte.root, -0.3, 0.35, -0.1), tap: () => act(world.latte.root), text: () => '聊天' },
  { at: v3(2.72, 1.25, -3.75), tap: useDoor, text: () => save.secret.open ? '進去' : '看看' },
  { at: spot(world.desk, 0, 0.95, 0), tap: () => act(world.desk), text: () => save.toScratch.length ? '刮票' : null },
  { at: spot(world.bin, 0, 1.0, 0), tap: () => act(world.bin), text: () => save.cansInBag ? '回收' : '看看' },
  { at: spot(world.trash, 0, 0.75, 0), tap: () => act(world.trash), text: () => save.losers.length ? '丟票' : null },
  { at: spot(world.clock, -0.3, -0.25, -0.05), tap: () => act(world.clock), text: () => save.settings.night ? '白天' : '夜晚' },
  ...world.cans.map((c, i): Mark => ({ at: spot(c, 0, 0.2, 0), tap: () => act(c), text: () => save.cansOnFloor.includes(i) ? '撿' : null })),
  // 每個票架一個，提示直接點想要的那張
  ...PRICES.map((_, r): Mark => {
    const mine = world.slots.slice(r * S.SLOTS_PER_RACK, (r + 1) * S.SLOTS_PER_RACK), mid = v3(0, 0, 0);
    for (const m of mine) mid.addScaledVector(spot(m), 1 / mine.length);
    mid.x -= Math.sign(mid.x) * 0.1; mid.y -= 0.22;
    return { at: mid, text: () => save.unpaid.length ? null : '點票來拿' };
  }),
];
let loungeMarks: Mark[] = [];
const act = (o: THREE.Object3D) => owner.get(o)?.action();
const touch = new TouchWalk($('stick'), {
  move: (x, y) => { player.stick.set(x, y); if (x || y) learned('walk'); },
  look: (dx, dy) => { player.look(dx * 2.6, dy * 2.6); learned('look'); },
  tap: (x, y) => {
    const m = marks.hit(x, y);
    if (m) {
      if (traveling) return;
      if (!m.near) { toast('再走近一點'); return; }
      m.mark.tap!(); sync();
      return;
    }
    // 手指沒有滑鼠準：沒點中時，往四周一點點的地方再找
    let hit = pick3d(toNdc(x, y), 9);
    for (let i = 0; !hit && i < 8; i++) hit = pick3d(toNdc(x + Math.cos(i * Math.PI / 4) * 18, y + Math.sin(i * Math.PI / 4) * 18), 9);
    if (!hit) return;
    if (hit.distance > REACH) { toast('再走近一點'); return; }
    if (traveling) return;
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
  updateCursor();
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
/** 滑鼠沒鎖住時，鼠標靠到畫面左右邊緣就慢慢繼續轉；-1（左）到 1（右） */
let edgeTurn = 0;
const EDGE_ZONE = 0.12;
function trackEdge(x: number) {
  const w = innerWidth * EDGE_ZONE, past = x < w ? x / w - 1 : x > innerWidth - w ? 1 - (innerWidth - x) / w : 0;
  edgeTurn = THREE.MathUtils.clamp(past, -1, 1);
}
document.addEventListener('pointerleave', () => { edgeTurn = 0; });
addEventListener('blur', () => { edgeTurn = 0; });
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
  else { dragging = true; dragDist = 0; lockMouse(); }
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
  else {
    // 沒鎖住時照樣跟著滑鼠轉；游標從別處跳回來的一大步不算
    const far = Math.hypot(e.movementX, e.movementY);
    if (dragging) dragDist += far;
    if (far < 200) player.look(e.movementX, e.movementY);
    trackEdge(e.clientX);
  }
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
  }
  dragging = false;
};
addEventListener('pointerup', release);
addEventListener('pointercancel', (e) => { dragging = false; liftScratch(e); touch.up(e, true); });
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement) {
    player.dragLook = false; locked = true; lockTries = 0; edgeTurn = 0;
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
  // 滑鼠還沒鎖住就趁按鍵再試一次，瀏覽器才會答應
  if (mode === 'walk' && !touching && e.code !== 'Escape') { lockTries = 0; lockMouse(); }
  if (e.code === 'Escape') {
    if (performance.now() - unlockedAt < 300) return;
    if (quick) { if (mode === 'scratch' && scratch.finished) { if (Q.quickOver(quick)) openSummary(); else openPicker(); } else exitQuick(true); }
    else if (mode === 'table') leaveTable(true);
    else if (mode === 'slot') leaveSlot(true);
    else if (mode === 'push') leavePusher(true);
    else if (mode === 'race') leaveRace(true);
    else if (mode === 'talk') enterWalk(true);
    else if (mode === 'scratch') leaveDesk(true);
    else if (mode === 'check') finishCheck();
    else if (mode === 'achv') closeAchievements(true);
    else if (mode === 'menu') enterWalk(true);
    else if (mode === 'walk') setMode('menu');
  } else if (mode === 'talk') {
    ($('talkList').children[+e.key - 1] as HTMLButtonElement | undefined)?.click();
  } else if (mode === 'table') {
    if (e.code === 'KeyH') actHand('hit');
    else if (e.code === 'KeyS') actHand('stand');
    else if (e.code === 'KeyD') actHand('double');
    else if (e.code === 'KeyE') dealHand();
    else if (!$('chips').hidden) ($('chips').children[+e.key - 1] as HTMLButtonElement | undefined)?.click();
  } else if (mode === 'slot') {
    if (e.code === 'KeyE') pullSlot();
    else ($('slotChips').children[+e.key - 1] as HTMLButtonElement | undefined)?.click();
  } else if (mode === 'push') {
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') pushCoin(0);
    else if (e.code === 'KeyD' || e.code === 'ArrowRight') pushCoin(1);
  } else if (mode === 'race') {
    if (e.code === 'KeyE') goRace();
    else if (e.code === 'KeyF') fastRace();
    else if (raceView === 'bet') ($('dogList').children[+e.key - 1] as HTMLButtonElement | undefined)?.click();
  } else if (mode === 'pick') {
    const p = PRICES[+e.key - 1];
    if (p) buyQuick(p);
  } else if (quick) {
    if (e.code === 'KeyE') quickNext();
  } else if (e.code === 'KeyF' && mode === 'walk') enterQuick();
  else if (e.code === 'KeyG' && mode === 'walk') openSupport();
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
$('dealBtn').onclick = dealHand;
$('hitBtn').onclick = () => actHand('hit');
$('standBtn').onclick = () => actHand('stand');
$('doubleBtn').onclick = () => actHand('double');
$('leaveTable').onclick = () => leaveTable();
$('slotGo').onclick = pullSlot;
$('leaveSlot').onclick = () => leaveSlot();
$('pushLeft').onclick = () => pushCoin(0);
$('pushRight').onclick = () => pushCoin(1);
$('leavePush').onclick = () => leavePusher();
$('raceGo').onclick = goRace;
$('raceFast').onclick = fastRace;
$('leaveRace').onclick = () => leaveRace();
$('prompt').onclick = interact;
$('putBack').onclick = () => { if (mode === 'walk') putBack(); };
$('openMenu').onclick = () => { if (mode === 'walk') setMode('menu'); };
$('checkAll').onclick = finishCheck;
$('start').onclick = () => enterWalk();
$('resume').onclick = () => enterWalk();
$('version').textContent = `v${version}`;
$('openAchv').onclick = $('menuAchv').onclick = openAchievements;
const openSupport = () => { window.open(SUPPORT_URL, '_blank', 'noopener,noreferrer'); };
$('support').onclick = openSupport;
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
  place = 'shop'; world.scene.add(camera); world.doorOpen = 0; blend = 0; heldBack = 0;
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
/** 手機省電：影子的解析度，以及隔幾秒才重算一次 */
const TOUCH_SHADOW = 1024, SHADOW_EVERY = 0.1;
let shadowAge = 0, shadowScene: THREE.Scene | null = null, shadowTouch = false;
/** 手機用小一點的影子，也不必每次重畫都重算；電腦維持原樣 */
function updateShadows(dt: number) {
  const scene = sceneNow();
  shadowAge += dt;
  if (scene !== shadowScene || touching !== shadowTouch) {
    shadowScene = scene; shadowTouch = touching; shadowAge = SHADOW_EVERY;
    const size = touching ? TOUCH_SHADOW : 2048;
    scene.traverse((o) => {
      if (!(o instanceof THREE.DirectionalLight) || !o.castShadow || o.shadow.mapSize.x === size) return;
      o.shadow.mapSize.set(size, size); o.shadow.dispose(); o.shadow.map = null;
    });
  }
  // 狗跑得很快，賽狗場的影子每次都要跟上
  renderer.shadowMap.autoUpdate = !touching || place === 'track';
  if (shadowAge >= SHADOW_EVERY - 0.001) { shadowAge = 0; renderer.shadowMap.needsUpdate = true; }
}
/** 手機每秒最多畫 30 次，避免發熱；刮票要跟手，不限制。留 4 毫秒給時間誤差 */
const TOUCH_GAP = 1000 / 30 - 4;
let drawnAt = -Infinity;
function tick(now: number) {
  if (touching && mode !== 'scratch' && now - drawnAt < TOUCH_GAP) return;
  drawnAt = now;
  frame(now);
}
function frame(now?: number) {
  timer.update(now);
  const dt = THREE.MathUtils.clamp(timer.getDelta(), 0, 0.05);
  clock += dt;
  if (mode !== 'walk' || touching) edgeTurn = 0;
  else if (edgeTurn && !document.pointerLockElement) player.yaw -= edgeTurn * Math.abs(edgeTurn) * 1.6 * dt;
  if (mode === 'walk' && place !== 'track') {
    if (place === 'lounge') player.update(dt, lounge!.blocks, LOUNGE); else player.update(dt, world.blocks);
    maybeInvite();
    if (!quick) litterCans(dt);
  }
  if (mode === 'title') player.yaw = Math.sin(clock * 0.25) * 0.25;
  blend = THREE.MathUtils.clamp(blend + (mode === 'scratch' || mode === 'check' || mode === 'table' || mode === 'slot' || mode === 'push' || quick || (mode === 'achv' && achvBack === 'scratch') ? dt : -dt) * 1.7, 0, 1);

  const k = blend * blend * (3 - 2 * blend);
  walkQ.setFromEuler(new THREE.Euler(player.pitch, player.yaw, 0, 'YXZ'));
  camera.position.copy(player.pos);
  camera.quaternion.copy(walkQ);
  const wide = walkFov();
  let fov = wide;
  if (k > 0) {
    const seat = view === 'table' ? lounge!.cameraPose(camera.aspect) : view === 'slot' ? lounge!.slot.cameraPose(camera.aspect) : view === 'push' ? lounge!.pusher.cameraPose(camera.aspect) : null;
    const pose = seat ?? (view === 'check' ? prize.cameraPose() : scratch.cameraPose(camera.aspect, touching && innerHeight <= 480 ? 0.055 : 0));
    helper.up.set(0, 1, 0); helper.position.copy(pose.pos); helper.lookAt(pose.look);
    deskQ.copy(helper.quaternion);
    camera.position.lerp(pose.pos, k); camera.quaternion.slerp(deskQ, k);
    fov = THREE.MathUtils.lerp(wide, seat ? seat.fov : view === 'check' ? prize.fov : scratch.fov, k);
  }
  camera.fov = fov; camera.updateProjectionMatrix(); camera.updateMatrixWorld();

  held.visible = !!held.userData.any && blend < 0.15 && mode !== 'title' && place === 'shop';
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
  if (place === 'track') {
    track!.update(dt, camera.aspect);
    const p = track!.pose();
    camera.position.copy(p.pos); camera.lookAt(p.look); camera.fov = p.fov;
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    renderLive();
  } else if (place === 'lounge') {
    if (mode === 'push') playPusher(dt);
    lounge!.update(dt, camera.position);
  }
  else {
    world.clerk.reading = prize.reading;
    world.update(dt, save.settings.night, mode === 'check' ? camera.position : player.pos);
  }
  scratch.update(dt);
  prize.update(dt);
  updateSpeech();
  if (mode === 'walk' && !touching) updateHover();
  $('guide').hidden = mode !== 'walk' || guided.walk && guided.look;
  if (touching && mode === 'walk' && !traveling && place !== 'track') marks.update(place === 'lounge' ? loungeMarks : shopMarks, camera); else marks.hide();

  const cash = purse();
  shownMoney += (cash - shownMoney) * Math.min(1, dt * 9);
  if (Math.abs(cash - shownMoney) < 1) shownMoney = cash;
  const label = money(Math.round(shownMoney));
  if ($('money').textContent !== label) $('money').textContent = label;
  updateShadows(dt);
  renderer.render(sceneNow(), camera);
}

setTouching(matchMedia('(pointer: coarse)').matches);
sound.setVolume(save.settings.volume);
player.sensitivity = save.settings.sensitivity;
player.pace = save.settings.walk;
sync();
setMode('title');
renderer.setAnimationLoop(tick);

if (import.meta.env.DEV) Object.assign(window, { __game: { get save() { return save; }, set save(v) { save = v; sync(); }, player, world, scratch, prize, camera, renderer, sync, frame, get mode() { return mode; }, get quick() { return quick; }, get lounge() { return lounge; }, get track() { return track; }, get place() { return place; }, showHand } });
