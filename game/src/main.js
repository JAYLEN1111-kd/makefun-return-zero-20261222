// Return Desk Zero 《退件零号台》 round 2 — operate the machine, don't click answers.
// One room, one parcel, one cobalt track. Cream enamel, orange diverter.
// Every rule is readable in the room: waybill, duty log, warning sign, door plate.
import { newGame, act, score, STAGES, HOLE_CODE, RECORDS, CLUES } from './state.js';
import { createScene3D } from './scene3d.js';
const scene3d = createScene3D();

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const shot = params.get('shot');

let g = newGame();
g.startedAt = performance.now();
let W = 1280, H = 720, DPR = 1;
let audio = null, volume = 0.7, muted = false;
let reducedMotion = typeof matchMedia !== 'undefined'
  && matchMedia('(prefers-reduced-motion: reduce)').matches;
let introAt = performance.now(), introDone = !!shot;
let parcelAnim = 0, shake = 0, hoverId = null, focusIdx = -1;
let leverDrag = null, lastActionAt = 0;
let closeup = null; // round 5: readable object close-up {kind:'records'|'ledger'|'text'}
const nightLog = []; // round 4: last events, readable like a shift notebook
const anim = {}; // action -> start time, for machine motion

function resize() {
  DPR = Math.min(1.5, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
}
window.addEventListener('resize', () => { resize(); scene3d.resize(); }); resize();

function beep(freq, dur = 0.09, type = 'sine', gain = 0.05) {
  if (muted || volume <= 0) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), gn = audio.createGain();
    o.type = type; o.frequency.value = freq;
    gn.gain.setValueAtTime(gain * volume, audio.currentTime);
    gn.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
    o.connect(gn).connect(audio.destination); o.start(); o.stop(audio.currentTime + dur);
  } catch (e) { /* sound is optional */ }
}
const SOUNDS = {
  calibrate: [520, 0.1, 'triangle'], weigh: [330, 0.14, 'sine'],
  'void-label': [190, 0.16, 'square'], 'reverse-track': [240, 0.2, 'sawtooth'],
  'emboss-receipt': [880, 0.12, 'square'], 'code-digit': [740, 0.07, 'sine'],
  'pull-lever': [140, 0.5, 'sawtooth'], inspect: [600, 0.05, 'sine'],
  'choose-record': [470, 0.12, 'triangle'], 'seal-record': [220, 0.3, 'square'],
  'local-reset': [380, 0.08, 'sine'],
};
function doAct(action, arg) {
  const now = performance.now();
  if (now - lastActionAt < 90 && action !== 'code-digit') return { ok: false, msg: g.message };
  lastActionAt = now;
  const before = g.stage;
  const r = act(g, action, arg);
  statusEl.textContent = r.msg;
  if (action !== 'inspect' || r.ok) {
    nightLog.unshift(r.msg);
    if (nightLog.length > 4) nightLog.pop();
  }
  anim[action] = now;
  if (r.ok) { const s = SOUNDS[action] || [440, 0.06, 'sine']; beep(s[0], s[1], s[2]); }
  else { beep(150, 0.14, 'square', 0.035); if (!reducedMotion) shake = 5; }
  if (r.ok && g.stage > before && g.stage === 9) beep(523, 0.4, 'triangle', 0.06);
  // round 5: open the evidence close-up when it becomes the work
  if (action === 'inspect' && r.ok) {
    if (arg === 'clipboard') closeup = { kind: 'records' };
    else if (arg === 'ledger') closeup = { kind: 'ledger' };
    else if (CLUES[arg]) closeup = { kind: 'text', title: arg, body: CLUES[arg] };
  }
  if (r.ok && action === 'weigh') closeup = { kind: 'records' };
  if (r.ok && action === 'choose-record') closeup = null;
  if (r.ok && action === 'parcel-arrived') closeup = { kind: 'ledger' };
  if (r.ok && action === 'seal-record') closeup = null;
  return r;
}

function view() {
  const s = Math.min(W / 1280, H / 720);
  return { s, ox: (W - 1280 * s) / 2, oy: (H - 720 * s) / 2 };
}
// Machine parts, not numbered answers. Labels are engraved plates in the room.
const HOT = [
  { id: 'calibrate', x: 138, y: 452, w: 234, h: 168, label: '秤 · 校准钮' },
  { id: 'weigh', x: 392, y: 372, w: 186, h: 218, label: '包裹 · 推上秤' },
  { id: 'void-label', x: 596, y: 300, w: 166, h: 168, label: '作废章' },
  { id: 'reverse-track', x: 776, y: 238, w: 198, h: 196, label: '橙色分流器' },
  { id: 'emboss-receipt', x: 950, y: 200, w: 186, h: 218, label: '压印机' },
  { id: 'pull-lever', x: 1068, y: 420, w: 142, h: 222, label: '拉杆（往下拉）' },
];
const CLUE_SPOTS = [
  { id: 'waybill', x: 96, y: 150, w: 150, h: 190, label: '退件单' },
  { id: 'dutylog', x: 276, y: 150, w: 150, h: 190, label: '值班记录' },
  { id: 'sign', x: 470, y: 138, w: 210, h: 96, label: '警示牌' },
  { id: 'doorplate', x: 1136, y: 404, w: 92, h: 60, label: '门铭牌' },
  { id: 'clipboard', x: 36, y: 372, w: 92, h: 110, label: '记录夹' },
  { id: 'ledger', x: 596, y: 500, w: 150, h: 62, label: '夜班账本' },
];
const KEYPAD = [1, 2, 3, 4].map((d, i) => ({
  id: 'code-digit', arg: d, x: 820 + i * 62, y: 500, w: 52, h: 64, label: String(d),
}));
const RECORD_CARDS = RECORDS.map((r, i) => ({
  id: 'record-' + r.id, arg: r.id, x: 190 + i * 310, y: 210, w: 280, h: 300,
  label: '记录 ' + r.id,
}));
const FOCUSABLE = [...CLUE_SPOTS.map((c) => ({ ...c, action: 'inspect', arg: c.id })),
  ...RECORD_CARDS.map((c) => ({ ...c, action: 'choose-record', arg: c.arg })),
  ...HOT.map((h) => ({ ...h, action: h.id })),
  { id: 'seal-record', x: 490, y: 440, w: 300, h: 68, label: '封存记录', action: 'seal-record' },
  { id: 'local-reset', x: 24, y: 600, w: 150, h: 40, label: '局部复位 X', action: 'local-reset' },
  ...KEYPAD.map((k) => ({ ...k, action: 'code-digit', arg: k.arg }))];

function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function text(t, x, y, size, color, align = 'left', weight = 700) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px system-ui, "PingFang SC", sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(t, x, y);
}
function bolt(x, y) {
  ctx.fillStyle = '#8d99ae'; ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill();
  ctx.strokeStyle = '#5b6b8a'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x - 3.5, y); ctx.lineTo(x + 3.5, y); ctx.stroke();
}
function wear(x, y, w, n, seed) {
  ctx.strokeStyle = 'rgba(120,100,70,0.35)'; ctx.lineWidth = 1.5;
  for (let i = 0; i < n; i++) {
    const px = x + ((seed * 37 + i * 53) % w), py = y + ((seed * 17 + i * 29) % 40);
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + 14, py + 3); ctx.stroke();
  }
}
function animP(action, dur = 600) {
  if (reducedMotion || !anim[action]) return 1;
  return Math.min(1, (performance.now() - anim[action]) / dur);
}
function feedbackAge() { return g.feedbackAt ? Date.now() - g.feedbackAt : 1e9; }

function drawRoom(t) {
  ctx.fillStyle = '#e9dcbd'; ctx.fillRect(0, 0, 1280, 720);
  ctx.fillStyle = '#f6eed6'; ctx.fillRect(60, 90, 1160, 470);
  // enamel wall panels + seams + chips
  ctx.strokeStyle = 'rgba(160,140,100,0.4)'; ctx.lineWidth = 2;
  for (let x = 60; x <= 1220; x += 145) { ctx.beginPath(); ctx.moveTo(x, 90); ctx.lineTo(x, 560); ctx.stroke(); }
  wear(80, 480, 1100, 26, 7);
  ctx.fillStyle = '#e0cf a8'.replace(' ', ''); ctx.beginPath();
  ctx.moveTo(60, 560); ctx.lineTo(1220, 560); ctx.lineTo(1280, 720); ctx.lineTo(0, 720);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(140,115,75,0.35)';
  for (let i = 0; i < 7; i++) {
    ctx.beginPath(); ctx.moveTo(60 + i * 190, 560); ctx.lineTo(i * 210 - 40, 720); ctx.stroke();
  }
  // three light cones; the parcel's cone breathes until first action
  for (const lx of [320, 640, 960]) {
    const glow = lx === 640 && g.stage === 0 && !reducedMotion
      ? 0.32 + Math.sin(t / 700) * 0.07 : 0.32;
    const cone = ctx.createLinearGradient(lx, 96, lx, 560);
    cone.addColorStop(0, `rgba(255,214,140,${glow})`);
    cone.addColorStop(1, 'rgba(255,214,140,0)');
    ctx.fillStyle = cone; ctx.beginPath();
    ctx.moveTo(lx - 26, 96); ctx.lineTo(lx + 26, 96);
    ctx.lineTo(lx + 190, 560); ctx.lineTo(lx - 190, 560);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#33415e'; rr(lx - 42, 78, 84, 22, 8); ctx.fill();
    ctx.fillStyle = '#ffd98c'; rr(lx - 34, 96, 68, 8, 4); ctx.fill();
    bolt(lx - 36, 89); bolt(lx + 36, 89);
  }
  // wall documents: waybill, duty log, warning sign (readable clues)
  drawPaper(96, 150, 150, 190, '退 件 单', ['标签 2.0 kg', '零号台 · 勿退', '收件栏已划掉', '小字：错件先验秤'], '#d90429');
  drawPaper(276, 150, 150, 190, '值班记录', ['空秤飘了 0.6', '先校秤，再认件', '标签不作废', '分流器不许改向'], '#1746c8');
  ctx.fillStyle = '#33415e'; rr(470, 138, 210, 96, 10); ctx.fill();
  ctx.fillStyle = '#ffd98c'; rr(478, 146, 194, 80, 8); ctx.fill();
  text('⚠ 一条轨道', 575, 168, 22, '#33415e', 'center', 900);
  text('出库 / 返送共用', 575, 196, 18, '#33415e', 'center');
  text('方向看橙色分流器', 575, 218, 16, '#8a5a28', 'center');
  // cobalt track with rollers
  ctx.lineWidth = 30; ctx.strokeStyle = '#123a9e'; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(150, 600); ctx.lineTo(1080, 600);
  ctx.quadraticCurveTo(1180, 600, 1180, 500); ctx.lineTo(1180, 300); ctx.stroke();
  ctx.lineWidth = 22; ctx.strokeStyle = '#1746c8';
  ctx.beginPath(); ctx.moveTo(150, 600); ctx.lineTo(1080, 600);
  ctx.quadraticCurveTo(1180, 600, 1180, 500); ctx.lineTo(1180, 300); ctx.stroke();
  for (let x = 190; x <= 1060; x += 58) {
    ctx.fillStyle = '#9db9f5'; ctx.beginPath(); ctx.arc(x, 600, 7, 0, 7); ctx.fill();
    ctx.fillStyle = '#5b7fd9'; ctx.beginPath(); ctx.arc(x, 600, 3, 0, 7); ctx.fill();
  }
  const rev = g.stage >= 5;
  const bounce = g.feedback === 'diverter-bounce' && feedbackAge() < 500 && !reducedMotion
    ? Math.sin(feedbackAge() / 40) * 6 : 0;
  ctx.fillStyle = rev ? '#ff7a1a' : '#dbe7ff';
  for (let i = 0; i < 5; i++) {
    const ax = 300 + i * 170 + bounce, d = rev ? -1 : 1;
    ctx.beginPath();
    ctx.moveTo(ax + 22 * d, 600); ctx.lineTo(ax - 14 * d, 585); ctx.lineTo(ax - 14 * d, 615);
    ctx.closePath(); ctx.fill();
  }
  text(rev ? '◀ 逆向返送' : '出库 ▶', 640, 600, 20, '#ffffff', 'center', 900);
}
function drawPaper(x, y, w, h, title, lines, accent) {
  ctx.fillStyle = 'rgba(60,45,20,0.18)'; rr(x + 5, y + 7, w, h, 6); ctx.fill();
  ctx.fillStyle = '#fffdf4'; rr(x, y, w, h, 6); ctx.fill();
  ctx.fillStyle = accent; ctx.fillRect(x, y, w, 34);
  text(title, x + w / 2, y + 18, 20, '#ffffff', 'center', 900);
  lines.forEach((ln, i) => text(ln, x + w / 2, y + 66 + i * 30, 16.5, '#33415e', 'center', 600));
  ctx.fillStyle = '#c9b98f'; ctx.beginPath(); ctx.arc(x + w / 2, y + 8, 4, 0, 7); ctx.fill();
}

function drawParcel(x, y, s = 1) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.fillStyle = 'rgba(60,45,20,0.28)';
  ctx.beginPath(); ctx.ellipse(0, 54, 80, 14, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#c98d4e'; rr(-72, -48, 144, 100, 6); ctx.fill();
  ctx.fillStyle = '#dda65e'; ctx.beginPath();
  ctx.moveTo(-72, -48); ctx.lineTo(-40, -78); ctx.lineTo(104, -78); ctx.lineTo(72, -48);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#b57a3e'; ctx.beginPath();
  ctx.moveTo(72, -48); ctx.lineTo(104, -78); ctx.lineTo(104, 22); ctx.lineTo(72, 52);
  ctx.closePath(); ctx.fill();
  wear(-60, -20, 120, 8, 3);
  ctx.strokeStyle = '#8a5a28'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(0, -78); ctx.lineTo(0, 52); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-72, -20); ctx.lineTo(72, -20); ctx.stroke();
  ctx.fillStyle = '#fffdf4'; rr(-56, -34, 92, 62, 4); ctx.fill();
  text('2.0 kg', -10, -16, 22, '#33415e', 'center', 800);
  text('零号台 · 勿退', -10, 10, 15, '#8a5a28', 'center');
  if (g.stage >= 4) {
    const p = animP('void-label', 450);
    ctx.save(); ctx.translate(-10, -4); ctx.rotate(-0.22); ctx.scale(1.25 - 0.25 * p, 1.25 - 0.25 * p);
    ctx.strokeStyle = '#d90429'; ctx.lineWidth = 4; rr(-52, -20, 104, 40, 6); ctx.stroke();
    text('作 废', 0, 1, 28, '#d90429', 'center', 900); ctx.restore();
  }
  ctx.restore();
}

function plate(x, y, label, active) {
  ctx.fillStyle = active ? '#e85d04' : 'rgba(51,65,94,0.82)';
  const w = label.length * 19 + 26;
  rr(x - w / 2, y - 15, w, 30, 15); ctx.fill();
  text(label, x, y + 1, 17, '#ffffff', 'center', 800);
}
function drawStations(t) {
  const active = STAGES[g.stage];
  // scale with needle + calibration knob
  ctx.fillStyle = '#33415e'; rr(150, 520, 210, 84, 12); ctx.fill();
  wear(160, 540, 190, 6, 5); bolt(166, 536); bolt(344, 536);
  ctx.fillStyle = '#f8f1de'; rr(168, 452, 174, 62, 10); ctx.fill();
  const reading = g.stage === 0 ? '0.6 kg ?' : g.stage === 1 ? '0.0 kg' : '3.7 kg';
  const wob = g.feedback === 'needle' && feedbackAge() < 700 && !reducedMotion
    ? Math.sin(feedbackAge() / 45) * 4 : 0;
  text(reading, 255 + wob, 484, 34, g.stage === 0 ? '#d90429' : '#1746c8', 'center', 900);
  ctx.fillStyle = g.stage === 0 ? '#ff7a1a' : '#5b6b8a';
  ctx.beginPath(); ctx.arc(330, 562, 17, 0, 7); ctx.fill();
  ctx.strokeStyle = '#fff3e2'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(330, 562); ctx.lineTo(330 + (g.stage === 0 ? -9 : 9), 552); ctx.stroke();
  text('校准', 196, 562, 17, '#ffd98c', 'left', 800);
  plate(255, 630, '秤', active === 'calibrate');
  // stamp + box
  const stampP = animP('void-label', 450);
  const stampY = g.stage >= 4 ? 372 + Math.sin(Math.min(1, stampP) * Math.PI) * -34 : 330;
  ctx.fillStyle = '#8a5a28'; rr(610, 400, 130, 26, 6); ctx.fill();
  ctx.fillStyle = '#a33b2e'; rr(648, stampY, 54, 30, 8); ctx.fill();
  ctx.fillStyle = '#d90429'; rr(638, stampY + 30, 74, 42, 8); ctx.fill();
  if (g.feedback === 'stamp-block' && feedbackAge() < 600) {
    ctx.strokeStyle = '#d90429'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(636, 318); ctx.lineTo(714, 386); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(714, 318); ctx.lineTo(636, 386); ctx.stroke();
  }
  plate(675, 446, '作废章', active === 'void-label');
  // orange diverter wheel
  ctx.save(); ctx.translate(875, 338);
  ctx.fillStyle = '#c24e02'; ctx.beginPath(); ctx.arc(0, 6, 78, 0, 7); ctx.fill();
  ctx.fillStyle = '#ff7a1a'; ctx.beginPath(); ctx.arc(0, 0, 76, 0, 7); ctx.fill();
  ctx.fillStyle = '#fff3e2'; ctx.beginPath(); ctx.arc(0, 0, 57, 0, 7); ctx.fill();
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    bolt(Math.cos(a) * 67, Math.sin(a) * 67);
  }
  const revP = animP('reverse-track', 700);
  const ang = g.stage >= 5 ? Math.PI * (reducedMotion ? 1 : revP) : 0;
  const bounce = g.feedback === 'diverter-bounce' && feedbackAge() < 500 && !reducedMotion
    ? Math.sin(feedbackAge() / 35) * 0.14 : 0;
  ctx.save(); ctx.rotate(ang + bounce);
  ctx.fillStyle = '#e85d04'; ctx.beginPath();
  ctx.moveTo(48, 0); ctx.lineTo(-20, -23); ctx.lineTo(-20, 23); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#33415e'; ctx.beginPath(); ctx.arc(0, 0, 11, 0, 7); ctx.fill();
  ctx.restore();
  plate(875, 446, '橙色分流器', active === 'reverse-track');
  // embosser + receipt
  ctx.fillStyle = '#1746c8'; rr(968, 300, 150, 120, 14); ctx.fill();
  wear(980, 330, 120, 5, 9); bolt(984, 316); bolt(1102, 316);
  ctx.fillStyle = g.stage >= 5 ? '#ffd98c' : '#5b6b8a';
  ctx.beginPath(); ctx.arc(1096, 330, 7, 0, 7); ctx.fill();
  ctx.fillStyle = '#0d2f86'; rr(986, 262, 114, 46, 10); ctx.fill();
  text(g.stage >= 5 ? '通电' : '无电', 1043, 285, 18, g.stage >= 5 ? '#ffd98c' : '#9aa7bd', 'center', 800);
  plate(1043, 446, '压印机', active === 'emboss-receipt');
  if (g.stage >= 6) {
    const p = animP('emboss-receipt', 650);
    const ry = 150 + (reducedMotion ? 0 : (1 - p) * 46);
    ctx.fillStyle = 'rgba(60,45,20,0.2)'; rr(940, ry + 6, 136, 104, 6); ctx.fill();
    ctx.fillStyle = '#fffdf4'; rr(935, ry, 136, 104, 6); ctx.fill();
    text('凭条孔码', 1003, ry + 18, 18, '#33415e', 'center', 800);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      ctx.beginPath(); ctx.arc(959 + c * 30, ry + 44 + r * 15, 5.5, 0, 7);
      ctx.fillStyle = HOLE_CODE[c] === r + 1 ? '#111111' : '#e5dcc4'; ctx.fill();
    }
  } else if (g.feedback === 'eject' && feedbackAge() < 600) {
    ctx.fillStyle = '#fffdf4'; rr(995, 232, 96, 40, 5); ctx.fill();
    text('空白 · 退回', 1043, 253, 16, '#d90429', 'center', 800);
  }
  // keypad
  for (const k of KEYPAD) {
    ctx.fillStyle = g.stage === 6 ? '#1746c8' : '#9aa7bd';
    rr(k.x, k.y, k.w, k.h, 10); ctx.fill();
    text(k.label, k.x + 26, k.y + 33, 30, '#ffffff', 'center', 900);
  }
  plate(943, 478, '孔码键盘', active === 'hole-code');
  const lockShake = g.feedback === 'lock-spring' && feedbackAge() < 450 && !reducedMotion
    ? Math.sin(feedbackAge() / 30) * 5 : 0;
  ctx.fillStyle = '#fffdf4'; rr(883, 572, 120, 34, 17); ctx.fill();
  text(g.codeEntry.join(' ') || '· · · ·', 943 + lockShake, 590, 22, '#e85d04', 'center', 900);
  // maintenance door + plate + lever
  const doorP = g.doorOpen ? Math.min(1, parcelAnim * 1.4) : 0; // door waits for ledger zero
  ctx.fillStyle = '#ffe9b8'; rr(1140, 150, 82, 250, 10); ctx.fill();
  ctx.fillStyle = '#5b6b8a'; rr(1140 - doorP * 74, 150, 82, 250, 10); ctx.fill();
  ctx.strokeStyle = '#33415e'; ctx.lineWidth = 5; rr(1140 - doorP * 74, 150, 82, 250, 10); ctx.stroke();
  for (let i = 0; i < 4; i++) bolt(1154 - doorP * 74, 176 + i * 62);
  text(g.doorOpen ? '门开' : '维修门', 1181 - doorP * 74, 262, 22,
    g.doorOpen ? '#e85d04' : '#ffffff', 'center', 900);
  ctx.fillStyle = 'rgba(51,65,94,0.9)'; rr(1136, 404, 92, 60, 8); ctx.fill();
  text('孔码自左读', 1182, 424, 15, '#ffd98c', 'center', 700);
  text('行数自上数', 1182, 446, 15, '#ffffff', 'center', 700);
  const dragA = leverDrag ? Math.min(1, Math.max(0, leverDrag.dy / 110)) : 0;
  const la = g.stage >= 8 ? -0.9 : 0.55 - dragA * 1.3;
  ctx.strokeStyle = '#33415e'; ctx.lineWidth = 11; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(1135, 560);
  ctx.lineTo(1135 + Math.sin(la) * 96, 560 - Math.cos(la) * 96); ctx.stroke();
  ctx.fillStyle = g.leverUnlocked || g.stage >= 8 ? '#ff7a1a' : '#9aa7bd';
  ctx.beginPath();
  ctx.arc(1135 + Math.sin(la) * 96, 560 - Math.cos(la) * 96, 21, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath();
  ctx.arc(1128 + Math.sin(la) * 96, 552 - Math.cos(la) * 96, 6, 0, 7); ctx.fill();
  plate(1135, 630, g.leverUnlocked ? '拉杆 · 往下拉' : '拉杆 · 锁着', active === 'pull-lever');
  // parcel: intro slide, on scale after weighing, return ride at the end
  if (g.stage >= 8) {
    const p = reducedMotion ? 1 : Math.min(1, parcelAnim);
    drawParcel(1080 - p * 900, 540 - Math.sin(p * Math.PI) * 20, 0.92);
    if (p > 0.15 && p < 0.95) text('返送中 ◀◀', 640, 540, 24, '#e85d04', 'center', 900);
  } else if (g.stage >= 2) drawParcel(300, 402, 0.9);
  else if (!introDone) {
    const p = Math.min(1, (t - introAt) / 2400);
    drawParcel(180 + p * 305, 500 - Math.sin(p * Math.PI) * 8, 1);
    if (p >= 1) introDone = true;
  } else drawParcel(485, 452 + (reducedMotion ? 0 : Math.sin(t / 600) * 3), 1);
  // hover / focus ring + label (no numbered answers)
  const focus = focusIdx >= 0 ? FOCUSABLE[focusIdx] : null;
  for (const h of [...HOT, ...CLUE_SPOTS]) {
    const isHover = hoverId === h.id;
    const isFocus = focus && focus.id === h.id;
    if (isHover || isFocus) {
      ctx.strokeStyle = isFocus ? '#1746c8' : 'rgba(255,122,26,0.9)';
      ctx.lineWidth = 4; rr(h.x - 6, h.y - 6, h.w + 12, h.h + 12, 16); ctx.stroke();
      plate(h.x + h.w / 2, h.y - 24, h.label, true);
    }
  }
}

function fitText(t, x, y, size, color, maxW, align = 'center', weight = 700) {
  let s = size;
  ctx.font = `${weight} ${s}px system-ui, "PingFang SC", sans-serif`;
  while (ctx.measureText && ctx.measureText(t).width > maxW && s > 13) {
    s -= 1; ctx.font = `${weight} ${s}px system-ui, "PingFang SC", sans-serif`;
  }
  text(t, x, y, s, color, align, weight);
}
function drawHUD() {
  ctx.fillStyle = 'rgba(23,32,54,0.94)'; ctx.fillRect(0, 0, 1280, 70);
  text('退件零号台', 28, 36, 32, '#fff3e2', 'left', 900);
  text('RETURN DESK ZERO · 一个包裹，一条轨道，逆向返送', 252, 37, 19, '#ffd98c', 'left', 600);
  const secs = Math.floor(((g.finishedAt || performance.now()) - g.startedAt) / 1000);
  text(`${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`, 1010, 36, 26, '#ffffff', 'right', 800);
  // volume + reduced-motion controls (integrated top bar, not floating panels)
  text(muted ? '静音' : '音量', 1046, 36, 17, '#ffffff', 'center', 800);
  ctx.fillStyle = 'rgba(255,255,255,0.25)'; rr(1072, 30, 86, 10, 5); ctx.fill();
  ctx.fillStyle = '#ff7a1a'; rr(1072, 30, 86 * (muted ? 0 : volume), 10, 5); ctx.fill();
  ctx.fillStyle = reducedMotion ? '#ff7a1a' : 'rgba(255,255,255,0.2)';
  rr(1176, 18, 80, 36, 18); ctx.fill();
  text('减动效', 1216, 37, 17, '#ffffff', 'center', 800);
  // message strip
  ctx.fillStyle = 'rgba(23,32,54,0.82)'; rr(300, 80, 680, 42, 21); ctx.fill();
  fitText(g.message, 640, 102, 19, '#fff3e2', 640);
  if (nightLog.length > 1) {
    ctx.fillStyle = 'rgba(23,32,54,0.62)'; rr(24, 84, 330, 26 + Math.min(3, nightLog.length - 1) * 22, 10); ctx.fill();
    text('夜班记录', 40, 100, 14, '#ffd98c', 'left', 800);
    nightLog.slice(1, 4).forEach((ln, i) => {
      ctx.save(); ctx.beginPath(); ctx.rect(40, 108 + i * 22, 300, 20); ctx.clip();
      text('· ' + ln, 40, 118 + i * 22, 13.5, 'rgba(255,243,226,0.85)', 'left', 600);
      ctx.restore();
    });
  }
  // inventory as a tray on the bench
  ctx.fillStyle = 'rgba(51,65,94,0.92)'; rr(24, 654, 800, 52, 14); ctx.fill();
  text('托盘', 58, 678, 19, '#ffd98c', 'center', 900);
  g.inventory.forEach((item, i) => {
    ctx.fillStyle = item === '错误授权单' ? '#f6c9c9' : '#f8f1de';
    rr(104 + i * 134, 662, 126, 32, 8); ctx.fill();
    text(item, 167 + i * 134, 679, 16, '#33415e', 'center', 800);
  });
  if (!g.inventory.length) text('（空——做完工序，单据会放这里，点它可看）', 380, 678, 17, '#9aa7bd');
  text('Tab 选物件 · Enter 操作 · H 提示 · X 局部复位 · M 静音 · V 减动效 · R 重开',
    1256, 632, 16, '#33415e', 'right', 600);
  if (g.stage === 9 && (reducedMotion || parcelAnim > 0.985)) {
    ctx.fillStyle = 'rgba(13,47,134,0.92)'; rr(330, 238, 620, 224, 24); ctx.fill();
    ctx.save(); ctx.translate(640, 300); ctx.rotate(-0.06);
    ctx.strokeStyle = '#ffd98c'; ctx.lineWidth = 4; rr(-190, -34, 380, 68, 10); ctx.stroke();
    text('已 返 送 · 门 开 了', 0, 2, 40, '#ffd98c', 'center', 900); ctx.restore();
    text(`得分 ${score(g, secs)} · 提示 ${g.hintsUsed} · 失误 ${g.mistakes} · 用时 ${secs}s`,
      640, 382, 25, '#ffffff', 'center', 700);
    text('夜班记录已封存 · 零号台今晚无错件。按 R 再来一局', 640, 424, 20, '#7fa6ff', 'center');
  }
  drawCloseup();
  if (!introDone && g.stage === 0) {
    ctx.fillStyle = 'rgba(23,32,54,0.55)'; ctx.fillRect(0, 560, 1280, 90);
    text('夜班最后一件退件，沿轨道滑了进来。维修门在它身后锁上了。',
      640, 605, 24, '#fff3e2', 'center', 800);
  }
}

// Round 5: readable object close-ups. The deduction evidence is shown as
// documents the player can actually read, not as answer buttons: three
// candidate records with date / label / logged weight / scale state.

// Round 6: on narrow screens the records close-up is drawn in screen space,
// stacked, at real pixel sizes — letterboxed game coords made it unreadable.
const narrowUI = () => W < 700;
function recordRects() {
  if (!narrowUI()) return RECORD_CARDS;
  const top = 118, gap = 10, h = Math.min(196, (H - top - 64 - gap * 2) / 3);
  return RECORDS.map((r, i) => ({ id: 'record-' + r.id, arg: r.id,
    x: 14, y: top + i * (h + gap), w: W - 28, h }));
}
function sealRect() {
  return narrowUI() ? { x: 40, y: H - 150, w: W - 80, h: 56 }
    : { x: 490, y: 440, w: 300, h: 68 };
}
function drawCloseupNarrow() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.fillStyle = 'rgba(13,20,38,0.92)'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#e85d04'; rr(W - 92, 14, 78, 40, 20); ctx.fill();
  text('收起', W - 53, 35, 17, '#ffffff', 'center', 900);
  if (closeup.kind === 'records') {
    text('记录夹 · 三张候选（账上只剩一件）', W / 2, 36, 18, '#fff3e2', 'center', 900);
    text('实物：标签 2.0 kg · 实测 3.7 kg · 空秤曾飘 +0.6', W / 2, 66, 15, '#ffd98c', 'center', 700);
    text('逐项对：日期、状态、标签、登记数、登记时秤的状态', W / 2, 92, 14, '#fff3e2', 'center', 600);
    recordRects().forEach((c, i) => {
      const r = RECORDS[i], chosen = g.chosenRecord === r.id;
      const focused = focusIdx === CLUE_SPOTS.length + i;
      ctx.fillStyle = chosen && g.wrongSlip ? '#f3d9d9' : '#fffdf4';
      rr(c.x, c.y, c.w, c.h, 12); ctx.fill();
      ctx.strokeStyle = focused ? '#1746c8' : chosen ? '#e85d04' : '#c9b98f';
      ctx.lineWidth = focused || chosen ? 4 : 2; rr(c.x, c.y, c.w, c.h, 12); ctx.stroke();
      ctx.fillStyle = '#33415e'; rr(c.x, c.y, c.w, 36, 12); ctx.fill();
      text('退件记录 ' + r.id + (focused ? '  ▸ Enter 申请' : ''), c.x + c.w / 2, c.y + 19, 17, '#ffffff', 'center', 900);
      const rows = [['登记日期', r.when], ['当前状态', r.status],
        ['标签重量', r.labelKg.toFixed(1) + ' kg'], ['登记重量', r.loggedKg.toFixed(1) + ' kg'],
        ['登记备注', r.note]];
      const rh = Math.max(20, (c.h - 64) / 5);
      rows.forEach(([k, v], j) => {
        text(k, c.x + 18, c.y + 52 + j * rh, 15, '#8a5a28', 'left', 700);
        text(v, c.x + c.w - 18, c.y + 52 + j * rh, 16, '#172036', 'right', 800);
      });
    });
    text(g.wrongSlip ? '错误授权单在托盘里。按 X 退回记录夹再判断。'
      : '点一张记录申请授权单。', W / 2, H - 28, 14, '#fff3e2', 'center', 700);
  } else if (closeup.kind === 'ledger') {
    const b = sealRect();
    ctx.fillStyle = '#fffdf4'; rr(20, 90, W - 40, H - 190, 16); ctx.fill();
    text('夜 班 账 本', W / 2, 140, 26, '#1746c8', 'center', 900);
    text('记录 R-204 · 包裹已逆向返送', W / 2, 200, 18, '#33415e', 'center', 800);
    text(`待返送：${g.ledgerPending} 件`, W / 2, 250, 28,
      g.ledgerPending ? '#d90429' : '#1a7a3c', 'center', 900);
    text(g.parcelReturned ? '包裹已到返送口。封存记录，账目清零，门才开。'
      : '包裹还在轨道上——到达返送口后才能封存。', W / 2, 300, 15, '#8a5a28', 'center', 700);
    if (g.stage === 8 && g.parcelReturned) {
      ctx.fillStyle = '#d90429'; rr(b.x, b.y, b.w, b.h, 28); ctx.fill();
      text('亲手封存记录', W / 2, b.y + b.h / 2, 20, '#ffffff', 'center', 900);
    }
  } else {
    ctx.fillStyle = '#fffdf4'; rr(16, 110, W - 32, 240, 16); ctx.fill();
    const body = closeup.body, per = Math.max(12, Math.floor((W - 64) / 17));
    for (let i = 0; i < body.length; i += per)
      text(body.slice(i, i + per), W / 2, 160 + (i / per) * 30, 16, '#33415e', 'center', 700);
    text('点「收起」或按 Esc 回到房间', W / 2, 320, 14, '#8a5a28', 'center', 600);
  }
}
function drawCloseup() {
  if (!closeup) return;
  if (narrowUI()) { drawCloseupNarrow(); return; }
  ctx.fillStyle = 'rgba(13,20,38,0.66)'; ctx.fillRect(0, 70, 1280, 650);
  ctx.fillStyle = '#e85d04'; rr(1188, 86, 64, 40, 20); ctx.fill();
  text('收起', 1220, 107, 18, '#ffffff', 'center', 900);
  if (closeup.kind === 'records') {
    text('记录夹 · 三张候选退件记录（账上只剩一件）', 640, 140, 30, '#fff3e2', 'center', 900);
    text('实物：标签 2.0 kg · 校准后实测 3.7 kg · 空秤曾飘 +0.6', 640, 178, 21, '#ffd98c', 'center', 700);
    RECORDS.forEach((r, i) => {
      const c = RECORD_CARDS[i];
      const chosen = g.chosenRecord === r.id;
      ctx.fillStyle = 'rgba(60,45,20,0.35)'; rr(c.x + 6, c.y + 8, c.w, c.h, 12); ctx.fill();
      ctx.fillStyle = chosen && g.wrongSlip ? '#f3d9d9' : '#fffdf4';
      rr(c.x, c.y, c.w, c.h, 12); ctx.fill();
      const focused = focusIdx === CLUE_SPOTS.length + i;
      ctx.strokeStyle = focused ? '#1746c8' : chosen ? '#e85d04' : '#c9b98f'; ctx.lineWidth = focused || chosen ? 5 : 2;
      rr(c.x, c.y, c.w, c.h, 12); ctx.stroke();
      ctx.fillStyle = '#33415e'; rr(c.x, c.y, c.w, 52, 12); ctx.fill();
      text('退件记录 ' + r.id, c.x + c.w / 2, c.y + 27, 25, '#ffffff', 'center', 900);
      const rows = [
        ['登记日期', r.when], ['当前状态', r.status],
        ['标签重量', r.labelKg.toFixed(1) + ' kg'],
        ['登记重量', r.loggedKg.toFixed(1) + ' kg'],
        ['登记备注', r.note],
      ];
      rows.forEach(([k, v], j) => {
        text(k, c.x + 26, c.y + 92 + j * 40, 19, '#8a5a28', 'left', 700);
        text(v, c.x + c.w - 26, c.y + 92 + j * 40, 20, '#172036', 'right', 800);
      });
      text(chosen && g.wrongSlip ? '授权单被章盒退回' : '点此申请授权单',
        c.x + c.w / 2, c.y + c.h - 24, 18, chosen ? '#d90429' : '#1746c8', 'center', 800);
    });
    text(g.wrongSlip
      ? '错误授权单在托盘里。按 X 把它退回记录夹，再重新判断（这不是重开）。'
      : '逐项排除：日期、状态、标签、登记重量——登记时秤的状态也算数。',
      640, 552, 20, '#fff3e2', 'center', 700);
  } else if (closeup.kind === 'ledger') {
    ctx.fillStyle = '#fffdf4'; rr(340, 170, 600, 380, 16); ctx.fill();
    ctx.fillStyle = '#1746c8'; rr(340, 170, 600, 58, 16); ctx.fill();
    text('夜 班 账 本', 640, 200, 30, '#ffffff', 'center', 900);
    text('记录 R-204 · 包裹已逆向返送', 640, 272, 24, '#33415e', 'center', 800);
    text(`待返送：${g.ledgerPending} 件`, 640, 326, 34,
      g.ledgerPending ? '#d90429' : '#1a7a3c', 'center', 900);
    text(!g.parcelReturned && g.stage === 8 ? '包裹还在轨道上——完全到达返送口后才能封存。'
      : g.ledgerPending ? '包裹已到返送口。封存这条记录，账目清零，维修门才开。' : '账目清零。',
      640, 376, 21, '#8a5a28', 'center', 700);
    if (g.stage === 8 && g.parcelReturned) {
      ctx.fillStyle = '#d90429'; rr(490, 440, 300, 68, 34); ctx.fill();
      text('亲手封存记录', 640, 475, 26, '#ffffff', 'center', 900);
    }
  } else if (closeup.kind === 'text') {
    ctx.fillStyle = '#fffdf4'; rr(290, 220, 700, 240, 16); ctx.fill();
    const body = closeup.body;
    for (let i = 0; i < body.length; i += 26)
      text(body.slice(i, i + 26), 640, 300 + (i / 26) * 38, 23, '#33415e', 'center', 700);
    text('点「收起」或按 Esc 回到房间', 640, 430, 17, '#8a5a28', 'center', 600);
  }
}

const PLATE3D = [
  ['scale', '秤', 'calibrate'], ['parcel', '包裹', 'weigh'],
  ['stamp', '作废章', 'void-label'], ['diverter', '橙色分流器', 'reverse-track'],
  ['embosser', '压印机', 'emboss-receipt'], ['keypad', '孔码键盘', 'hole-code'],
  ['lever', '拉杆', 'pull-lever'], ['parcel', '记录夹 · 三张候选', 'identify'],
  ['stamp', '账本 · 封存', 'seal-record'],
];
function drawPlates3D() {
  const active = STAGES[g.stage];
  for (const [node, label, stage] of PLATE3D) {
    if (active !== stage) continue; // one lit plate: where the work is now
    const pt = scene3d.project(node);
    if (pt) plate(pt.x, Math.min(640, pt.y + 92), label, true);
  }
  // readable scale dial + receipt holes over the 3D props (they are too small
  // to read as geometry); drawn as bench cards, not floating answers
  const sp = scene3d.project('scale');
  if (sp && g.stage <= 3) {
    const reading = g.stage === 0 ? '空秤 0.6 kg ?' : g.stage === 1 ? '空秤 0.0 kg' : '实测 3.7 kg';
    plate(sp.x, Math.max(150, sp.y - 108), reading, g.stage === 0);
  }
  if (g.stage >= 6 && g.stage <= 7) {
    ctx.fillStyle = 'rgba(255,253,244,0.96)'; rr(1096, 150, 150, 118, 8); ctx.fill();
    ctx.strokeStyle = '#33415e'; ctx.lineWidth = 2; rr(1096, 150, 150, 118, 8); ctx.stroke();
    text('凭条孔码', 1171, 168, 17, '#33415e', 'center', 800);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      ctx.beginPath(); ctx.arc(1128 + c * 29, 192 + r * 17, 6, 0, 7);
      ctx.fillStyle = HOLE_CODE[c] === r + 1 ? '#111111' : '#e5dcc4'; ctx.fill();
    }
    text(g.codeEntry.join(' ') || '自左向右读', 1171, 262, 15, '#e85d04', 'center', 800);
  }
  if (hoverId) {
    const h = [...HOT, ...CLUE_SPOTS].find((x) => x.id === hoverId);
    if (h) plate(640, 150, h.label, true);
  }
  if (focusIdx >= 0) {
    const f = FOCUSABLE[focusIdx];
    plate(640, 150, '▸ ' + f.label + '（Enter）', true);
  }
}
const PICK3D = [
  [/^key-([1-4])$/, (m) => doAct('code-digit', Number(m[1]))],
  [/^(calibrate-knob|knob-|scale)/, () => doAct('calibrate')],
  [/^parcel/, () => doAct('weigh')],
  [/^stamp/, () => doAct('void-label')],
  [/^(diverter|wheel)/, () => doAct('reverse-track')],
  [/^(embosser|receipt)/, () => doAct('emboss-receipt')],
  [/^waybill/, () => doAct('inspect', 'waybill')],
  [/^dutylog/, () => doAct('inspect', 'dutylog')],
  [/^sign/, () => doAct('inspect', 'sign')],
  [/^doorplate/, () => doAct('inspect', 'doorplate')],
  [/^(clipboard|records)/, () => doAct('inspect', 'clipboard')],
  [/^(ledger|account)/, () => doAct('inspect', 'ledger')],
];
function pick3D(clientX, clientY) {
  const chain = scene3d.pick(clientX, clientY);
  if (!chain) {
    // small parts (knob, keys) are hard to raycast: accept the nearest
    // projected station centre within a finger-sized radius
    const { x, y } = toGame(clientX, clientY);
    let best = null, bestD = 95;
    for (const [node, , stage] of PLATE3D) {
      const pt = scene3d.project(node);
      if (!pt) continue;
      const d = Math.hypot(pt.x - x, pt.y - y);
      if (d < bestD) { bestD = d; best = stage; }
    }
    if (best === 'pull-lever') return 'lever';
    if (best === 'identify') { doAct('inspect', 'clipboard'); return true; }
    if (best && best !== 'hole-code') { doAct(best); return true; }
    return false;
  }
  for (const name of chain) {
    for (const [re, fn] of PICK3D) {
      const m = name.match(re);
      if (m) { fn(m); return true; }
    }
    if (/^(lever|door)/.test(name)) return 'lever';
  }
  return false;
}
let last = performance.now(), fps = 60, frameMs = 16.7;
function frame(now) {
  const dt = Math.min(50, now - last); last = now;
  fps = fps * 0.95 + (1000 / Math.max(1, dt)) * 0.05;
  frameMs = frameMs * 0.95 + dt * 0.05;
  if (g.stage >= 8) {
    parcelAnim = Math.min(1, parcelAnim + dt / (reducedMotion ? 350 : 2600));
    if (g.stage === 8 && parcelAnim >= 1 && !g.parcelReturned) doAct('parcel-arrived');
    if (!g.finishedAt && parcelAnim >= 1 && g.stage === 9) g.finishedAt = now;
  }
  const introP = introDone ? 1 : Math.min(1, (now - introAt) / 2400);
  if (introP >= 1) introDone = true;
  scene3d.update(g, now, { animP, feedbackAge: feedbackAge(), reducedMotion,
    introP, parcelAnim, leverDragP: leverDrag ? Math.min(1, Math.max(0, leverDrag.dy / 110)) : 0 });
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (!scene3d.ready) { ctx.fillStyle = '#172036'; ctx.fillRect(0, 0, W, H); }
  else ctx.clearRect(0, 0, W, H);
  const v = view();
  ctx.translate(v.ox + (shake ? (Math.random() - 0.5) * shake : 0), v.oy);
  ctx.scale(v.s, v.s);
  shake = Math.max(0, shake - dt * 0.03);
  if (!scene3d.ready) { drawRoom(now); drawStations(now); }
  else drawPlates3D();
  drawHUD();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function toGame(mx, my) {
  const v = view();
  return { x: (mx - v.ox) / v.s, y: (my - v.oy) / v.s };
}
function pick(mx, my) {
  const { x, y } = toGame(mx, my);
  if (closeup) { // close-up documents are operated directly, above the room
    if (narrowUI()) {
      if (mx >= W - 92 && mx <= W - 14 && my >= 14 && my <= 54) { closeup = null; return null; }
      if (closeup.kind === 'records')
        for (const c of recordRects())
          if (mx >= c.x && mx <= c.x + c.w && my >= c.y && my <= c.y + c.h)
            return doAct('choose-record', c.arg);
      if (closeup.kind === 'ledger' && g.stage === 8 && g.parcelReturned) {
        const b = sealRect();
        if (mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h)
          return doAct('seal-record');
      }
      if (closeup.kind === 'text') { closeup = null; return null; }
      return null;
    }
    if (x >= 1188 && x <= 1252 && y >= 86 && y <= 126) { closeup = null; return null; }
    if (closeup.kind === 'records')
      for (const c of RECORD_CARDS)
        if (x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h)
          return doAct('choose-record', c.arg);
    if (closeup.kind === 'ledger' && g.stage === 8 && g.parcelReturned
        && x >= 490 && x <= 790 && y >= 440 && y <= 508)
      return doAct('seal-record');
    if (closeup.kind === 'text') { closeup = null; return null; }
    return null; // clicks behind a document do not reach the machines
  }
  if (y < 70) { // top bar controls
    if (x >= 1176 && x <= 1256) { reducedMotion = !reducedMotion; return null; }
    if (x >= 1028 && x <= 1064) { muted = !muted; return null; }
    if (x >= 1072 && x <= 1158) { volume = Math.min(1, Math.max(0, (x - 1072) / 86)); muted = false; beep(660, 0.06); return null; }
    return null;
  }
  for (let i = 0; i < g.inventory.length; i++) {
    if (x >= 104 + i * 134 && x <= 230 + i * 134 && y >= 656 && y <= 700)
      return doAct('inspect', g.inventory[i]);
  }
  if (scene3d.ready) return null; // 3D live: machines are picked by raycast only
  for (const k of KEYPAD)
    if (x >= k.x && x <= k.x + k.w && y >= k.y && y <= k.y + k.h) return doAct('code-digit', k.arg);
  for (const c of CLUE_SPOTS)
    if (x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h) return doAct('inspect', c.id);
  for (const h of HOT)
    if (x >= h.x - 8 && x <= h.x + h.w + 8 && y >= h.y - 8 && y <= h.y + h.h + 8) {
      if (h.id === 'pull-lever') return null; // lever needs a real pull (drag)
      return doAct(h.id);
    }
  return null;
}
canvas.addEventListener('pointerdown', (e) => {
  introDone = true;
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* optional */ }
  const { x, y } = toGame(e.clientX, e.clientY);
  const lever = HOT.find((h) => h.id === 'pull-lever');
  if (closeup) { pick(e.clientX, e.clientY); return; }
  if (scene3d.ready) {
    const r = pick3D(e.clientX, e.clientY);
    if (r === 'lever') { leverDrag = { startY: y, dy: 0 }; return; }
    if (r) return;
  }
  if (x >= lever.x - 8 && x <= lever.x + lever.w + 8 && y >= lever.y - 8 && y <= lever.y + lever.h + 8) {
    leverDrag = { startY: y, dy: 0 };
    return;
  }
  pick(e.clientX, e.clientY);
});
canvas.addEventListener('pointermove', (e) => {
  const { x, y } = toGame(e.clientX, e.clientY);
  if (leverDrag) { leverDrag.dy = y - leverDrag.startY; return; }
  hoverId = null;
  for (const h of [...HOT, ...CLUE_SPOTS])
    if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) hoverId = h.id;
});
canvas.addEventListener('pointercancel', () => { leverDrag = null; });
canvas.addEventListener('pointerup', () => {
  if (!leverDrag) return;
  const pulled = leverDrag.dy > 55;
  leverDrag = null;
  if (pulled) doAct('pull-lever');
  else { g.message = '拉杆要握住往下拉到底。'; statusEl.textContent = g.message; }
});

const KEYMAP = {}; // round 4: no numbered shortcuts — operate the machines
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  introDone = true;
  const focusList = closeup && closeup.kind === 'records'
    ? RECORDS.map((r, i) => CLUE_SPOTS.length + i)
    : closeup && closeup.kind === 'ledger'
      ? [FOCUSABLE.findIndex((f) => f.id === 'seal-record')]
      : FOCUSABLE.map((f, i) => i);
  if (k === 'tab' || k === 'arrowright' || k === 'arrowdown') {
    e.preventDefault();
    const at = focusList.indexOf(focusIdx);
    focusIdx = focusList[(at + 1) % focusList.length];
  } else if (k === 'arrowleft' || k === 'arrowup') {
    e.preventDefault();
    const at = focusList.indexOf(focusIdx);
    focusIdx = focusList[(at - 1 + focusList.length) % focusList.length];
  } else if ((k === 'enter' || k === ' ') && focusIdx >= 0) {
    e.preventDefault();
    const f = FOCUSABLE[focusIdx];
    doAct(f.action, f.arg);
  } else if (k === 'r') {
    parcelAnim = 0; leverDrag = null; focusIdx = -1; hoverId = null;
    nightLog.length = 0; for (const a in anim) delete anim[a]; shake = 0; closeup = null;
    doAct('restart'); g.startedAt = performance.now(); g.finishedAt = 0;
    introAt = performance.now(); introDone = false;
  } else if (k === 'escape') closeup = null;
  else if (k === 'x') doAct('local-reset');
  else if (k === 'h') doAct('hint');
  else if (k === 'm') muted = !muted;
  else if (k === 'v') reducedMotion = !reducedMotion;
  else if (g.stage === 6 && ['1', '2', '3', '4'].includes(k)) doAct('code-digit', Number(k));
  else if (KEYMAP[k]) doAct(KEYMAP[k]);
});

if (shot) {
  const seq = {
    start: [],
    mid: ['calibrate', 'weigh'],
    end: ['calibrate', 'weigh'],
  }[shot] || [];
  seq.forEach((a) => act(g, a));
  if (shot === 'mid') closeup = { kind: 'records' };
  if (shot === 'end') {
    act(g, 'choose-record', 'R-204');
    ['void-label', 'reverse-track', 'emboss-receipt'].forEach((a) => act(g, a));
    HOLE_CODE.forEach((d) => act(g, 'code-digit', d));
    act(g, 'pull-lever'); act(g, 'parcel-arrived'); act(g, 'seal-record'); parcelAnim = 1;
  }
  g.message = {
    start: '零号台只剩一盏灯。维修门锁着，轨道上停着一件不该回来的包裹。',
    mid: '实测 3.7 kg，标签 2.0 kg。三张候选记录，哪一张是它？',
    end: '记录封存，夜班账目清零，维修门打开。',
  }[shot] || g.message;
}
window.__returnZero = {
  get game() { return g; }, act: doAct,
  fps: () => Math.round(fps), frameMs: () => Math.round(frameMs * 10) / 10,
  scene3d: () => scene3d.stats(),
};
