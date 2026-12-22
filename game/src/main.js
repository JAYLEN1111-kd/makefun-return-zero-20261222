// 《退件零号台》Return Desk Zero
// 单空间退件车间 · 夜班解谜。纯逻辑层（状态机）与浏览器渲染层分离：
// 逻辑层不依赖 DOM，可在 Node 里直接 import 做状态机测试；
// 渲染层只在浏览器环境启动（见文件末尾的守卫）。

// ---------------------------------------------------------------- 常量与谜题数据

export const DRIFT_KG = 0.35;          // 空秤漂移：没放东西也显示 +0.35 kg
export const TRUE_WEIGHT_KG = 3.7;     // 包裹真实重量
export const RAW_READING_KG = 4.05;    // 未校准时称出的误导读数 = 真实 + 漂移

// 三张候选退件记录：申报重量各不相同，只有一张与「原始读数 − 漂移」吻合。
// 4.05 是没扣漂移的数，3.35 是把漂移扣了两次的数，3.70 才是真实重量。
export const RECORDS = [
  { id: 'R-118', declaredKg: 4.05, content: '陶瓷花瓶（易碎）', filedAt: '昨夜', status: '待返送' },
  { id: 'R-314', declaredKg: 3.7,  content: '铜制台灯底座',   filedAt: '今夜', status: '待返送' },
  { id: 'R-271', declaredKg: 3.35, content: '布艺收纳箱',     filedAt: '今夜', status: '待返送' },
];
export const CORRECT_RECORD_ID = 'R-314';

// 孔码由记录号派生：前三位是记录号数字，第四位是校验位 (3+1+4) % 4 + 1 = 1。
// 压孔单上每列一个孔，孔所在行（自上而下 1–4）就是该位数字，单据下方也印着数字。
export function holeCodeFor(recordId) {
  const digits = String(recordId).replace(/\D/g, '').split('').map(Number);
  const check = (digits.reduce((a, b) => a + b, 0) % 4) + 1;
  return [...digits.slice(0, 3), check];
}
export const HOLE_CODE = holeCodeFor(CORRECT_RECORD_ID); // [3, 1, 4, 1]

// 八步目标行文案（下标 0 对应第一步）。
export const OBJECTIVES = [
  '第一步 · 校准电子秤：空秤正飘着 +0.35 kg，先按「校准」归零。',
  '第二步 · 称包裹，再从三张候选记录里认出它（记得扣掉漂移）。',
  '第三步 · 授权单互锁：先作废旧标签，再盖授权章，顺序不能反。',
  '第四步 · 拨动橙色分流器，把钴蓝轨道逆向成「返送」方向。',
  '第五步 · 把授权单送进压孔机，压出孔码单并读出 4 位孔码。',
  '第六步 · 在孔码键盘上输入 4 位孔码（点按或按数字键）。',
  '第七步 · 拉下拉杆，把包裹沿逆向轨道送进退件槽。',
  '第八步 · 盖章封存账本，维修门就会解锁。',
  '夜班账目已清。维修门开了——下班。',
];

// 每步三级提示：从轻推到直接给答案。
export const HINTS = [
  ['秤台上什么都没放，读数却不是零。', '左下角秤身上的橙色按钮写着「校准」。', '点秤身上的「校准」按钮，空秤归零后再称包裹。'],
  ['未校准时称出的 4.05 kg 里混着 +0.35 kg 的漂移。', '真实重量 = 原始读数 4.05 − 漂移 0.35 = 3.70 kg。', '选申报重量 3.70 kg 的记录 R-314（铜制台灯底座）。'],
  ['授权单上有两个章位，互锁机构只认一种顺序。', '旧标签不作废，授权章就盖不下去。', '先点「作废旧标签」，再点「盖授权章」。'],
  ['轨道箭头现在指向「出库」，包裹会被送错方向。', '橙色分流器圆盘就是方向开关，授权后才解锁。', '点橙色分流器，让箭头翻成向左的「逆向返送」。'],
  ['压孔机在授权单上压的孔位就是密码。', '每列一个孔，孔在第几行（自上而下）就是第几位数字，单据下方也印着。', '点压孔机，得到孔码单，读出 4 位孔码。'],
  ['键盘只有 1–4 四个键，正好对应孔码的四位。', '照孔码单从左到右逐位输入，输错会自动清空重来。', '输入孔码单上的四位数字（3-1-4-1）。'],
  ['拉杆在键盘右侧，轨道方向对了它才送得出去。', '方向不对时包裹会走错又自己回来，不会丢。', '确认箭头向左后，点拉杆返送包裹。'],
  ['包裹已进退件槽，只剩账本没封。', '账目桌上的账本等着最后一枚封章。', '点账本盖章封存，维修门随即解锁。'],
  ['已经通关啦。', '按 R 可以再值一班。', '按 R 重开。'],
];

// ---------------------------------------------------------------- 状态机（纯函数）

export function createState() {
  return {
    started: false,
    step: 0,               // 0..7 进行中，8 = 通关
    calibrated: false,
    weighed: false,        // 校准后称过包裹（读数可信）
    weighedRaw: false,     // 未校准时称过（误导读数，仅作线索）
    recordId: null,        // 认定的记录
    labelVoided: false,
    authorized: false,
    reversed: false,       // 轨道是否已逆向
    punched: false,
    codeEntry: [],         // 已输入的孔码位
    codeOk: false,
    returned: false,
    sealed: false,
    mistakes: 0,
    hintsUsed: 0,
    hintLevel: 0,          // 当前步已揭示的提示级数
    elapsed: 0,            // 秒，由渲染层计时写入
    log: ['零号台只剩一盏灯。维修门锁着，轨道上停着一件不该回来的包裹。'],
  };
}

// 物品栏由进度派生，不单独存状态，避免不一致。
export function inventoryOf(s) {
  const items = [];
  if (s.recordId) items.push('记录卡 ' + s.recordId);
  if (s.authorized) items.push('返送授权单');
  if (s.punched) items.push('孔码单 ' + HOLE_CODE.join(''));
  if (s.authorized) items.push('封章');
  return items;
}

function say(s, msg) {
  s.log.push(msg);
  if (s.log.length > 6) s.log.splice(0, s.log.length - 6);
}

// act(state, action) -> { ok, message, sound, event }
// 直接修改传入的 state（渲染层与测试都按单实例使用），错误一律可恢复、绝不软锁。
export function act(s, action) {
  const fail = (message, sound = 'buzz') => {
    s.mistakes += 1;
    say(s, message);
    return { ok: false, message, sound, event: null };
  };
  const note = (message, sound = 'click', event = null) => {
    say(s, message);
    return { ok: true, message, sound, event };
  };
  const advance = (to, message, sound = 'chime', event = null) => {
    s.step = Math.max(s.step, to);
    s.hintLevel = 0;
    say(s, message);
    return { ok: true, message, sound, event };
  };

  switch (action.type) {
    case 'start': {
      if (s.started) return note('已经在值班了。');
      s.started = true;
      return note('夜班开始。先看看那台秤——空着却有读数。', 'chime', 'start');
    }

    case 'calibrate': {
      if (s.calibrated) return note('秤已经校准过了，空秤稳稳停在 0.00 kg。');
      s.calibrated = true;
      return advance(1, '校准完成：空秤从 +0.35 kg 归零。现在称包裹，读数才可信。', 'chime', 'calibrate');
    }

    case 'weigh': {
      if (!s.calibrated) {
        s.weighedRaw = true;
        return note(`未校准读数 ${RAW_READING_KG.toFixed(2)} kg——可空秤还飘着 +${DRIFT_KG.toFixed(2)} kg，这数里混着漂移，先校准再称。`, 'buzz', 'weigh-raw');
      }
      if (s.weighed) return note(`包裹 ${TRUE_WEIGHT_KG.toFixed(2)} kg。算式：原始 ${RAW_READING_KG.toFixed(2)} − 漂移 ${DRIFT_KG.toFixed(2)} = 真实 ${TRUE_WEIGHT_KG.toFixed(2)} kg。`);
      s.weighed = true;
      return note(`称重 ${TRUE_WEIGHT_KG.toFixed(2)} kg。原始读数 ${RAW_READING_KG.toFixed(2)} − 漂移 ${DRIFT_KG.toFixed(2)} = 真实 ${TRUE_WEIGHT_KG.toFixed(2)} kg——去记录夹里认件。`, 'chime', 'weigh');
    }

    case 'chooseRecord': {
      if (!s.calibrated) return fail('互锁蜂鸣：秤还没校准，记录夹不许开。先校准归零。');
      if (!s.weighed) return fail('互锁蜂鸣：还没称包裹，拿什么认件？先称重。');
      if (s.recordId) return note(`已经认定记录 ${s.recordId} 了。`);
      const rec = RECORDS.find((r) => r.id === action.id);
      if (!rec) return fail('记录夹里没有这一张。');
      if (rec.id !== CORRECT_RECORD_ID) {
        const why = rec.declaredKg > TRUE_WEIGHT_KG
          ? `${rec.declaredKg.toFixed(2)} kg 是没扣漂移的数（原始 ${RAW_READING_KG.toFixed(2)} 本身）。`
          : `${rec.declaredKg.toFixed(2)} kg 把漂移扣了两次（${TRUE_WEIGHT_KG.toFixed(2)} − ${DRIFT_KG.toFixed(2)}）。`;
        return fail(`互锁蜂鸣：${rec.id} 对不上。${why}真实重量是 ${RAW_READING_KG.toFixed(2)} − ${DRIFT_KG.toFixed(2)} = ${TRUE_WEIGHT_KG.toFixed(2)} kg，再选。`);
      }
      s.recordId = rec.id;
      return advance(2, `认件成功：${rec.id} · ${rec.content} · 申报 ${rec.declaredKg.toFixed(2)} kg，与真实重量吻合。记录卡已入托盘。`, 'stamp', 'record');
    }

    case 'voidLabel': {
      if (!s.recordId) return fail('互锁蜂鸣：还没认件，作废哪张标签？先认件。');
      if (s.labelVoided) return note('旧标签已经作废了（红戳「作废」）。');
      s.labelVoided = true;
      return note('旧标签已作废。互锁松开一格——现在可以盖授权章了。', 'stamp', 'void');
    }

    case 'stampAuth': {
      if (!s.recordId) return fail('互锁蜂鸣：还没认件，授权单无从盖起。');
      if (!s.labelVoided) return fail('互锁蜂鸣：顺序错了——旧标签未作废，授权章盖不下去。先作废，再盖章。');
      if (s.authorized) return note('授权单已经盖好章了。');
      s.authorized = true;
      return advance(3, '授权章落下，返送授权单生效。分流器互锁解除，封章也归你保管。', 'stamp', 'auth');
    }

    case 'toggleDiverter': {
      if (!s.authorized) return fail('互锁蜂鸣：分流器锁着。没有授权单，不许改轨道方向。');
      s.reversed = !s.reversed;
      if (s.reversed) {
        return advance(4, '橙色分流器拨到位：轨道箭头翻转，现在是「逆向返送」。', 'lever', 'reverse');
      }
      s.step = Math.min(s.step, 3);
      return note('分流器拨回去了：箭头又指向「出库」。返送前记得再逆向。', 'lever', 'unreverse');
    }

    case 'punch': {
      if (!s.authorized) return fail('互锁蜂鸣：压孔机只认盖了章的授权单。');
      if (s.punched) return note(`孔码单已经压好了：${HOLE_CODE.join('-')}（孔位自左向右读）。`);
      s.punched = true;
      return advance(5, `压孔机咔哒一声：孔码单出炉。孔位自左向右、自上而下读——${HOLE_CODE.join('-')}。`, 'stamp', 'punch');
    }

    case 'key': {
      if (!s.punched) return fail('互锁蜂鸣：还没有孔码单，键盘不接受输入。先去压孔。');
      if (s.codeOk) return note('孔码已通过，键盘锁定待命。去拉拉杆吧。');
      const d = Number(action.digit);
      if (![1, 2, 3, 4].includes(d)) return fail('键盘只有 1–4 四个键。');
      s.codeEntry.push(d);
      if (s.codeEntry.length < 4) {
        return note(`已输入 ${s.codeEntry.join('')} ${'·'.repeat(4 - s.codeEntry.length)}`, 'click', 'key');
      }
      const entered = s.codeEntry.join('');
      s.codeEntry = [];
      if (entered !== HOLE_CODE.join('')) {
        return fail(`蜂鸣：孔码 ${entered} 不对，已清空。对照孔码单从左到右再输一次。`);
      }
      s.codeOk = true;
      return advance(6, '孔码通过，拉杆互锁解除。轨道方向对的话，一拉就走。', 'chime', 'code-ok');
    }

    case 'clearCode': {
      if (s.codeOk) return note('孔码已通过，不用清了。');
      s.codeEntry = [];
      return note('输入已清空。', 'click', 'key-clear');
    }

    case 'pullLever': {
      if (!s.codeOk) return fail('互锁蜂鸣：拉杆锁着。先输入正确的 4 位孔码。');
      if (s.returned) return note('包裹已经在退件槽里了。');
      if (!s.reversed) {
        return fail('拉杆落下，包裹沿「出库」方向走错了……绕了一圈又回到原地。先把分流器拨到逆向再拉。', 'lever');
      }
      s.returned = true;
      return advance(7, '包裹沿逆向轨道滑入退件槽，咔哒落锁。只剩封存账目。', 'lever', 'returned');
    }

    case 'sealLedger': {
      if (!s.returned) return fail('互锁蜂鸣：包裹还没返送，账本不许封。');
      if (s.sealed) return note('账本已经封存了。');
      s.sealed = true;
      return advance(8, '封章落下，账目封存。维修门解锁——夜班清账，门开了。', 'door', 'win');
    }

    case 'hint': {
      const level = Math.min(s.hintLevel, 2);
      const text = HINTS[Math.min(s.step, 8)][level];
      s.hintLevel = Math.min(s.hintLevel + 1, 3);
      s.hintsUsed += 1;
      return note(`提示 ${level + 1}/3：${text}`, 'click', 'hint');
    }

    default:
      return { ok: false, message: '未知操作。', sound: 'buzz', event: null };
  }
}

// ?shot= 预设状态：start=初始场景，mid=已校准+已认件+已压孔+物品栏齐，end=门开胜利。
export function presetState(shot) {
  const s = createState();
  if (shot === 'start') {
    s.started = true;
    return s;
  }
  if (shot === 'mid' || shot === 'end') {
    s.started = true;
    s.calibrated = true;
    s.weighedRaw = true;
    s.weighed = true;
    s.recordId = CORRECT_RECORD_ID;
    s.labelVoided = true;
    s.authorized = true;
    s.reversed = true;
    s.punched = true;
    s.step = 5;
    say(s, `孔码单已压好：孔位自左向右读 ${HOLE_CODE.join('-')}，去键盘输入。`);
    if (shot === 'end') {
      s.codeOk = true;
      s.returned = true;
      s.sealed = true;
      s.step = 8;
      say(s, '封章落下，账目封存。维修门解锁——夜班清账，门开了。');
    }
    return s;
  }
  return s;
}

// ---------------------------------------------------------------- 浏览器层
// 以下只在浏览器运行；Node import 时整段跳过。

if (typeof document !== 'undefined') {
  const W = 1280, H = 720;
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');

  const params = new URLSearchParams(location.search);
  const shot = params.get('shot');
  let state = presetState(shot);
  const shotMode = ['start', 'mid', 'end'].includes(shot);

  // 动画与界面状态（不进逻辑层）
  const ui = {
    hover: null,          // 鼠标悬停热点 id
    focusIdx: 0,          // 键盘焦点在热点表中的下标
    showRecords: false,   // 记录夹面板是否展开
    message: state.log[state.log.length - 1],
    muted: false,
    startedAt: null,      // 计时起点（performance.now）
    frozenElapsed: shotMode ? 0 : null,
    packageT: state.returned ? 1 : 0,   // 0=轨道起点 1=退件槽
    packageAnim: null,    // {from,to,t0,dur, wrongWay}
    doorT: state.sealed ? 1 : 0,
    stampAnim: null,      // {x,y,t0,label}
    leverT: 0,
    particles: [],
    shake: 0,
  };

  // ---- WebAudio 程序化音效（无外部素材） ----
  let audioCtx = null;
  function beep(freq, dur, type = 'sine', gain = 0.12, when = 0, slideTo = null) {
    if (ui.muted) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const t0 = audioCtx.currentTime + when;
      const osc = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
      g.gain.setValueAtTime(gain, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g).connect(audioCtx.destination);
      osc.start(t0); osc.stop(t0 + dur + 0.02);
    } catch { /* 音频不可用时静默 */ }
  }
  function noiseBurst(dur = 0.12, gain = 0.16, freq = 900) {
    if (ui.muted) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const n = Math.floor(audioCtx.sampleRate * dur);
      const buf = audioCtx.createBuffer(1, n, audioCtx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n);
      const src = audioCtx.createBufferSource(); src.buffer = buf;
      const filter = audioCtx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = freq;
      const g = audioCtx.createGain(); g.gain.value = gain;
      src.connect(filter).connect(g).connect(audioCtx.destination);
      src.start();
    } catch { /* 静默 */ }
  }
  const SOUNDS = {
    click: () => beep(660, 0.06, 'triangle', 0.08),
    buzz: () => { beep(150, 0.22, 'square', 0.07); beep(142, 0.22, 'square', 0.05, 0.02); },
    stamp: () => { noiseBurst(0.14, 0.22, 700); beep(95, 0.16, 'sine', 0.2, 0, 55); },
    lever: () => { beep(220, 0.28, 'sawtooth', 0.05, 0, 90); noiseBurst(0.08, 0.1, 1600); },
    chime: () => { beep(784, 0.14, 'sine', 0.1); beep(1175, 0.2, 'sine', 0.1, 0.1); },
    door: () => { beep(180, 0.7, 'sawtooth', 0.05, 0, 320); beep(1047, 0.3, 'sine', 0.1, 0.45); beep(1568, 0.45, 'sine', 0.1, 0.6); },
  };

  // ---- 热点表：鼠标与键盘共用同一份定义 ----
  // 坐标为 1280x720 逻辑坐标。when() 决定当前是否可达（焦点只在可达热点间移动）。
  const HOTSPOTS = [
    { id: 'start',    label: '开始值班',       x: 490, y: 470, w: 300, h: 64, when: () => !state.started },
    { id: 'calibrate',label: '校准秤',         x: 128, y: 500, w: 150, h: 74, when: () => state.started && state.step < 8 },
    { id: 'weigh',    label: '称包裹',         x: 388, y: 416, w: 164, h: 128, when: () => state.started && state.step < 8 },
    { id: 'records',  label: '记录夹（认件）', x: 84,  y: 150, w: 150, h: 190, when: () => state.started && state.step < 8 },
    { id: 'void',     label: '作废旧标签',     x: 548, y: 392, w: 128, h: 84, when: () => state.started && state.step < 8 },
    { id: 'auth',     label: '盖授权章',       x: 548, y: 486, w: 128, h: 64, when: () => state.started && state.step < 8 },
    { id: 'diverter', label: '橙色分流器（轨道方向）', x: 796, y: 238, w: 168, h: 168, when: () => state.started && state.step < 8 },
    { id: 'punch',    label: '压孔机',         x: 992, y: 262, w: 150, h: 150, when: () => state.started && state.step < 8 },
    { id: 'key1',     label: '孔码键 1',       x: 812, y: 486, w: 62, h: 74, when: () => state.started && state.step < 8 },
    { id: 'key2',     label: '孔码键 2',       x: 884, y: 486, w: 62, h: 74, when: () => state.started && state.step < 8 },
    { id: 'key3',     label: '孔码键 3',       x: 956, y: 486, w: 62, h: 74, when: () => state.started && state.step < 8 },
    { id: 'key4',     label: '孔码键 4',       x: 1028, y: 486, w: 62, h: 74, when: () => state.started && state.step < 8 },
    { id: 'lever',    label: '返送拉杆',       x: 1104, y: 452, w: 84, h: 150, when: () => state.started && state.step < 8 },
    { id: 'ledger',   label: '账本（封存账目）', x: 420, y: 150, w: 190, h: 120, when: () => state.started && state.step < 8 },
    { id: 'hint',     label: '提示 (H)',       x: 1148, y: 82, w: 108, h: 44, when: () => state.started },
    { id: 'mute',     label: '静音 (M)',       x: 1032, y: 82, w: 108, h: 44, when: () => state.started },
    { id: 'restart',  label: '重开 (R)',       x: 1148, y: 648, w: 108, h: 44, when: () => state.started },
    // 记录夹展开时的三张卡
    { id: 'rec0', label: '选记录 R-118', x: 150, y: 210, w: 300, h: 330, when: () => ui.showRecords },
    { id: 'rec1', label: '选记录 R-314', x: 490, y: 210, w: 300, h: 330, when: () => ui.showRecords },
    { id: 'rec2', label: '选记录 R-271', x: 830, y: 210, w: 300, h: 330, when: () => ui.showRecords },
    { id: 'closeRecords', label: '收起记录夹', x: 1148, y: 82, w: 108, h: 44, when: () => ui.showRecords },
  ];
  // 记录夹展开时焦点只在面板内循环，不会跑到遮罩后面误触场景。
  const activeHotspots = () => {
    const list = HOTSPOTS.filter((h) => h.when());
    if (!ui.showRecords) return list;
    return list.filter((h) => h.id.startsWith('rec') || h.id === 'closeRecords');
  };
  const hotspotAt = (x, y) => {
    const list = activeHotspots();
    for (let i = list.length - 1; i >= 0; i--) {
      const h = list[i];
      if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h;
    }
    return null;
  };

  function elapsedNow() {
    if (ui.frozenElapsed !== null) return ui.frozenElapsed;
    if (!ui.startedAt) return 0;
    return Math.floor((performance.now() - ui.startedAt) / 1000);
  }

  function spawnParticles(x, y, n = 70) {
    const colors = ['#f07d1a', '#2456c8', '#f5d76e', '#fff6e3', '#2e9e6b'];
    for (let i = 0; i < n; i++) {
      ui.particles.push({
        x, y,
        vx: (Math.random() - 0.5) * 7,
        vy: -Math.random() * 6 - 1.5,
        g: 0.16, life: 1, decay: 0.008 + Math.random() * 0.012,
        size: 3 + Math.random() * 5,
        color: colors[i % colors.length],
        rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.3,
      });
    }
  }

  // 执行一个逻辑动作，并把结果翻译成音效/动画/消息。
  function doAct(action) {
    const before = state.step;
    const res = act(state, action);
    ui.message = res.message;
    (SOUNDS[res.sound] || SOUNDS.click)();
    if (!res.ok && res.sound === 'buzz') ui.shake = 6;
    if (res.event === 'start' && !shotMode) ui.startedAt = performance.now();
    if (res.event === 'void') ui.stampAnim = { x: 612, y: 430, t0: performance.now(), label: '作废' };
    if (res.event === 'auth') ui.stampAnim = { x: 612, y: 518, t0: performance.now(), label: '授权' };
    if (res.event === 'record') ui.showRecords = false;
    if (res.event === 'returned') {
      ui.packageAnim = { from: ui.packageT, to: 1, t0: performance.now(), dur: 1600 };
      ui.leverT = 1;
    }
    if (action.type === 'pullLever' && !res.ok && state.codeOk && !state.reversed) {
      // 走错方向又回来：包裹先向右窜出再退回原位
      ui.packageAnim = { from: ui.packageT, to: ui.packageT, t0: performance.now(), dur: 1500, wrongWay: true };
      ui.leverT = 1;
    }
    if (res.event === 'win') {
      state.elapsed = elapsedNow();
      ui.frozenElapsed = state.elapsed;
      spawnParticles(1130, 300, 90);
      spawnParticles(640, 260, 60);
    }
    if (state.step !== before) ui.focusIdx = 0;
    return res;
  }

  function restart() {
    state = createState();
    ui.showRecords = false;
    ui.message = state.log[0];
    ui.packageT = 0; ui.packageAnim = null;
    ui.doorT = 0; ui.leverT = 0; ui.particles = [];
    ui.frozenElapsed = null; ui.startedAt = null;
    ui.focusIdx = 0;
    doAct({ type: 'start' });
  }

  function activate(id) {
    switch (id) {
      case 'start': doAct({ type: 'start' }); break;
      case 'calibrate': doAct({ type: 'calibrate' }); break;
      case 'weigh': doAct({ type: 'weigh' }); break;
      case 'records':
        if (!state.calibrated || !state.weighed) { doAct({ type: 'chooseRecord', id: RECORDS[0].id }); }
        else if (state.recordId) { ui.message = `已认定 ${state.recordId}，记录卡在托盘里。`; SOUNDS.click(); }
        else { ui.showRecords = true; ui.message = `记录夹：原始 ${RAW_READING_KG.toFixed(2)} − 漂移 ${DRIFT_KG.toFixed(2)} = 真实 ${TRUE_WEIGHT_KG.toFixed(2)} kg。哪张对得上？`; SOUNDS.click(); }
        break;
      case 'rec0': case 'rec1': case 'rec2': {
        const rec = RECORDS[Number(id.slice(3))];
        doAct({ type: 'chooseRecord', id: rec.id });
        break;
      }
      case 'closeRecords': ui.showRecords = false; SOUNDS.click(); break;
      case 'void': doAct({ type: 'voidLabel' }); break;
      case 'auth': doAct({ type: 'stampAuth' }); break;
      case 'diverter': doAct({ type: 'toggleDiverter' }); break;
      case 'punch': doAct({ type: 'punch' }); break;
      case 'key1': case 'key2': case 'key3': case 'key4':
        doAct({ type: 'key', digit: Number(id.slice(3)) }); break;
      case 'lever': doAct({ type: 'pullLever' }); break;
      case 'ledger': doAct({ type: 'sealLedger' }); break;
      case 'hint': doAct({ type: 'hint' }); break;
      case 'mute':
        ui.muted = !ui.muted;
        ui.message = ui.muted ? '已静音。' : '音效已打开。';
        if (!ui.muted) SOUNDS.click();
        break;
      case 'restart': restart(); break;
      default: break;
    }
  }

  // ---- 绘制工具 ----
  const C = {
    ink: '#1d2742', navy: '#232c4d', deep: '#141a2e',
    enamel: '#f3ead6', enamel2: '#e9dcbf', wall: '#efe3c8',
    cobalt: '#2456c8', cobaltDark: '#173a8c', cobaltLight: '#5b83e0',
    orange: '#f07d1a', orangeDark: '#c85f0d',
    red: '#c62f2f', green: '#2e9e6b', gold: '#f5d76e',
    paper: '#fffaf0', cardboard: '#c98d4e', cardboardDark: '#a96f35',
    steel: '#8d97ad', steelDark: '#5a6378',
  };
  const FONT = '"PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif';
  function rr(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function box(x, y, w, h, fill, stroke = null, r = 6, lw = 2) {
    rr(x, y, w, h, r);
    ctx.fillStyle = fill; ctx.fill();
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
  }
  function text(str, x, y, size = 18, color = C.ink, align = 'left', weight = 400) {
    ctx.fillStyle = color;
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(str, x, y);
  }
  function screw(x, y, r = 5) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = C.steel; ctx.fill();
    ctx.strokeStyle = C.steelDark; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x - r * 0.7, y); ctx.lineTo(x + r * 0.7, y); ctx.stroke();
  }
  function tag(x, y, str, fill = C.navy, color = '#fff') {
    ctx.font = `600 16px ${FONT}`;
    const w = ctx.measureText(str).width + 22;
    box(x - w / 2, y - 15, w, 30, fill, null, 4);
    text(str, x, y + 1, 16, color, 'center', 600);
    return w;
  }
  function lampGlow(x, y, r, alpha) {
    const g = ctx.createRadialGradient(x, y, 4, x, y, r);
    g.addColorStop(0, `rgba(255,214,120,${alpha})`);
    g.addColorStop(1, 'rgba(255,214,120,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }

  // 包裹沿轨道的位置：t=0 在秤旁的轨道起点，t=1 进右侧退件槽。
  function packagePos(t) {
    const x0 = 470, x1 = 1092;
    const x = x0 + (x1 - x0) * t;
    const lift = Math.sin(Math.min(1, Math.max(0, (t - 0.82) / 0.18)) * Math.PI * 0.5);
    return { x, y: 478 - lift * 26 };
  }

  function drawPackage(x, y, scale = 1, tNow = 0) {
    const w = 150 * scale, h = 112 * scale;
    ctx.save();
    ctx.translate(x, y);
    // 影子
    ctx.fillStyle = 'rgba(60,45,20,.25)';
    ctx.beginPath(); ctx.ellipse(0, h / 2 + 8, w * 0.52, 10, 0, 0, Math.PI * 2); ctx.fill();
    box(-w / 2, -h / 2, w, h, C.cardboard, C.cardboardDark, 4, 2.5);
    // 箱盖中缝与胶带
    ctx.strokeStyle = C.cardboardDark; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-w / 2, -h / 2 + 26 * scale); ctx.lineTo(w / 2, -h / 2 + 26 * scale); ctx.stroke();
    ctx.fillStyle = 'rgba(240,220,170,.75)';
    ctx.fillRect(-13 * scale, -h / 2, 26 * scale, h);
    // 面单
    box(-52 * scale, -6 * scale, 104 * scale, 52 * scale, C.paper, C.steel, 3, 1.5);
    text(state.recordId ? state.recordId : '？？？', 0, 8 * scale, 19 * scale, C.ink, 'center', 700);
    text('零号台 · 勿退', 0, 30 * scale, 13 * scale, C.steelDark, 'center');
    if (state.labelVoided) {
      ctx.save();
      ctx.rotate(-0.16);
      ctx.strokeStyle = C.red; ctx.lineWidth = 3;
      rr(-46 * scale, -2 * scale, 92 * scale, 36 * scale, 4); ctx.stroke();
      text('作 废', 0, 17 * scale, 22 * scale, C.red, 'center', 800);
      ctx.restore();
    }
    if (state.returned) tag(0, -h / 2 - 20, '已返送 ✓', C.green);
    ctx.restore();
    void tNow;
  }

  function drawScene(now) {
    const t = now / 1000;
    // ---- 墙面：奶白珐琅板 ----
    const wallGrad = ctx.createLinearGradient(0, 70, 0, 720);
    wallGrad.addColorStop(0, '#f6ecd4');
    wallGrad.addColorStop(1, '#e3d2ab');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 70, W, H - 70);
    // 珐琅板拼缝 + 螺丝
    ctx.strokeStyle = 'rgba(160,135,90,.35)'; ctx.lineWidth = 2;
    for (let x = 160; x < W; x += 200) { ctx.beginPath(); ctx.moveTo(x, 78); ctx.lineTo(x, 640); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(0, 360); ctx.lineTo(W, 360); ctx.stroke();
    for (let x = 60; x < W; x += 200) { screw(x, 96); screw(x, 630); }
    // 地面
    ctx.fillStyle = '#c9b184';
    ctx.fillRect(0, 640, W, 80);
    ctx.fillStyle = 'rgba(120,95,55,.35)';
    for (let x = 0; x < W; x += 128) ctx.fillRect(x, 640, 3, 80);

    // ---- 吊灯 ----
    for (const lx of [320, 640, 960]) {
      const sway = Math.sin(t * 0.7 + lx) * 3;
      ctx.strokeStyle = C.steelDark; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(lx, 70); ctx.lineTo(lx + sway, 118); ctx.stroke();
      ctx.fillStyle = C.cobaltDark;
      ctx.beginPath();
      ctx.moveTo(lx + sway - 42, 148); ctx.lineTo(lx + sway + 42, 148);
      ctx.lineTo(lx + sway + 16, 116); ctx.lineTo(lx + sway - 16, 116);
      ctx.closePath(); ctx.fill();
      const flicker = 0.92 + Math.sin(t * 13 + lx * 2) * 0.03 + Math.sin(t * 3.1 + lx) * 0.05;
      lampGlow(lx + sway, 168, 190, 0.32 * flicker);
      ctx.beginPath(); ctx.arc(lx + sway, 152, 11, 0, Math.PI * 2);
      ctx.fillStyle = '#ffd678'; ctx.fill();
    }

    // ---- 左：记录夹 / 退件单海报 ----
    box(84, 150, 150, 190, C.paper, C.steel, 5, 2);
    box(84, 150, 150, 42, C.red, null, 5);
    text('记 录 夹', 159, 172, 22, '#fff', 'center', 700);
    text('三张候选记录', 159, 222, 17, C.ink, 'center');
    text('认件先验秤', 159, 252, 17, C.ink, 'center');
    text(state.recordId ? `已认 ${state.recordId}` : '尚未认件', 159, 292, 17, state.recordId ? C.green : C.orangeDark, 'center', 700);
    screw(159, 158, 4);

    // ---- 值班记录海报 ----
    box(258, 150, 150, 190, C.paper, C.steel, 5, 2);
    box(258, 150, 150, 42, C.cobalt, null, 5);
    text('值班记录', 333, 172, 22, '#fff', 'center', 700);
    text('空秤飘了 0.35', 333, 218, 16, C.ink, 'center');
    text('先校秤，再认件', 333, 246, 16, C.ink, 'center');
    text('标签不作废', 333, 278, 16, C.ink, 'center');
    text('分流器不许改向', 333, 306, 16, C.ink, 'center');

    // ---- 账目桌 + 账本 ----
    box(420, 262, 190, 16, '#8a6a42', null, 3);
    ctx.fillStyle = '#6f5433';
    ctx.fillRect(436, 278, 14, 62); ctx.fillRect(580, 278, 14, 62);
    box(448, 196, 134, 68, state.sealed ? '#274d3d' : '#33415e', C.deep, 5, 2);
    box(448, 196, 22, 68, state.sealed ? '#1d3a2e' : '#26324a', null, 5);
    text('夜班账本', 526, 222, 19, '#f3ead6', 'center', 700);
    text(state.sealed ? '已封存 ✓' : '待封存', 526, 248, 15, state.sealed ? '#9fe3c0' : '#c8d2ea', 'center');
    if (state.sealed) {
      ctx.save(); ctx.translate(560, 244); ctx.rotate(-0.2);
      ctx.strokeStyle = C.red; ctx.lineWidth = 2.5;
      rr(-34, -16, 68, 32, 4); ctx.stroke();
      text('封存', 0, 1, 18, '#ff8a7a', 'center', 800);
      ctx.restore();
    }
    tag(515, 150 + 14, '账目桌');

    // ---- 警示牌 ----
    box(636, 150, 190, 96, '#f7df9a', C.orangeDark, 5, 2.5);
    text('⚠ 一条轨道', 731, 178, 20, C.ink, 'center', 800);
    text('出库 / 返送共用', 731, 206, 16, C.ink, 'center');
    text('方向看橙色分流器', 731, 230, 15, C.orangeDark, 'center', 700);

    // ---- 压孔机 ----
    const px = 992, py = 262;
    box(px, py + 34, 150, 116, C.cobalt, C.cobaltDark, 8, 3);
    box(px + 18, py, 114, 48, C.cobaltDark, null, 6);
    text(state.punched ? '已压孔' : (state.authorized ? '通电待命' : '无电'), px + 75, py + 24, 18, '#fff', 'center', 700);
    // 孔码单从机器里吐出
    if (state.punched) {
      box(px + 22, py + 96, 106, 92, C.paper, C.steel, 4, 1.5);
      drawHolePattern(px + 75, py + 132, 17);
      text(HOLE_CODE.join(' '), px + 75, py + 176, 18, C.orangeDark, 'center', 800);
    } else {
      ctx.fillStyle = 'rgba(10,16,40,.45)';
      ctx.fillRect(px + 22, py + 96, 106, 14);
      text('压孔口', px + 75, py + 130, 15, '#c8d2ea', 'center');
    }
    screw(px + 16, py + 52); screw(px + 134, py + 52);
    tag(px + 75, py - 20, '压孔机');

    // ---- 橙色分流器（方向圆盘） ----
    const dx = 880, dy = 322, dr = 84;
    ctx.beginPath(); ctx.arc(dx, dy, dr + 8, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(90,60,20,.25)'; ctx.fill();
    ctx.beginPath(); ctx.arc(dx, dy, dr, 0, Math.PI * 2);
    ctx.fillStyle = C.orange; ctx.fill();
    ctx.strokeStyle = C.orangeDark; ctx.lineWidth = 5; ctx.stroke();
    ctx.beginPath(); ctx.arc(dx, dy, dr - 20, 0, Math.PI * 2);
    ctx.fillStyle = '#fff3df'; ctx.fill();
    ctx.strokeStyle = C.orange; ctx.lineWidth = 2; ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + t * (state.reversed ? -0.25 : 0.25);
      screw(dx + Math.cos(a) * (dr - 10), dy + Math.sin(a) * (dr - 10), 4.5);
    }
    // 方向箭头：逆向朝左，出库朝右
    const dir = state.reversed ? -1 : 1;
    ctx.save(); ctx.translate(dx, dy); ctx.scale(dir, 1);
    ctx.fillStyle = C.cobalt;
    ctx.beginPath();
    ctx.moveTo(-34, -16); ctx.lineTo(8, -16); ctx.lineTo(8, -34);
    ctx.lineTo(46, 0); ctx.lineTo(8, 34); ctx.lineTo(8, 16); ctx.lineTo(-34, 16);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    tag(dx, dy + dr + 26, state.reversed ? '分流器 · 逆向返送' : '橙色分流器', state.reversed ? C.green : C.navy);

    // ---- 章台：作废章 / 授权章 ----
    drawStampStation(548, 392, '作废旧标签', C.red, state.labelVoided);
    drawStampStation(548, 486, '盖授权章', C.cobalt, state.authorized);

    // ---- 电子秤 ----
    drawScale(now);

    // ---- 钴蓝轨道环（底部横贯 + 右侧上弯进退件槽） ----
    drawTrack(now);

    // ---- 包裹 ----
    const pos = packagePos(ui.packageT);
    const bob = state.returned ? 0 : Math.sin(t * 2) * 1.5;
    drawPackage(pos.x, pos.y + bob, 1, now);

    // ---- 孔码键盘 ----
    tag(951, 466, '孔码键盘');
    for (let i = 0; i < 4; i++) {
      const kx = 812 + i * 72;
      const pressed = state.codeEntry.length > i;
      box(kx, 486, 62, 74, pressed ? C.cobaltLight : '#aeb8cc', C.steelDark, 6, 2);
      text(String(i + 1), kx + 31, 524, 34, '#fff', 'center', 800);
    }
    // 输入显示
    box(812, 570, 278, 36, C.paper, C.steel, 5, 1.5);
    const shown = state.codeOk
      ? HOLE_CODE.join(' ')
      : (state.codeEntry.join(' ') + ' ·'.repeat(4 - state.codeEntry.length)).trim();
    text(shown || '· · · ·', 951, 589, 22, state.codeOk ? C.green : C.orangeDark, 'center', 800);

    // ---- 拉杆 ----
    drawLever(now);

    // ---- 维修门（带舷窗） ----
    drawDoor(now);

    // ---- 盖章动画 ----
    if (ui.stampAnim) {
      const p = (now - ui.stampAnim.t0) / 420;
      if (p >= 1) ui.stampAnim = null;
      else {
        const drop = Math.sin(Math.min(1, p) * Math.PI);
        const sx = ui.stampAnim.x, sy = ui.stampAnim.y - 90 + drop * 78;
        ctx.fillStyle = C.red;
        rr(sx - 30, sy - 14, 60, 28, 5); ctx.fill();
        ctx.fillStyle = '#7e1d1d';
        ctx.fillRect(sx - 7, sy - 46, 14, 34);
        ctx.beginPath(); ctx.arc(sx, sy - 52, 13, 0, Math.PI * 2); ctx.fill();
        if (p > 0.42) {
          ctx.save(); ctx.translate(sx, ui.stampAnim.y + 16); ctx.rotate(-0.14);
          ctx.globalAlpha = Math.min(1, (p - 0.42) * 3);
          ctx.strokeStyle = C.red; ctx.lineWidth = 3;
          rr(-40, -17, 80, 34, 4); ctx.stroke();
          text(ui.stampAnim.label, 0, 1, 20, C.red, 'center', 800);
          ctx.restore();
        }
      }
    }

    // ---- 成功粒子 ----
    for (const p of ui.particles) {
      ctx.save();
      ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.62);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function drawHolePattern(cx, cy, cell) {
    // 4 列 × 4 行孔位，每列一孔，行号即数字
    for (let col = 0; col < 4; col++) {
      for (let row = 1; row <= 4; row++) {
        const x = cx + (col - 1.5) * cell * 1.35;
        const y = cy + (row - 2.5) * cell;
        ctx.beginPath(); ctx.arc(x, y, cell * 0.3, 0, Math.PI * 2);
        if (HOLE_CODE[col] === row) { ctx.fillStyle = C.ink; ctx.fill(); }
        else { ctx.fillStyle = '#ddd2b8'; ctx.fill(); ctx.strokeStyle = '#c4b28c'; ctx.lineWidth = 1; ctx.stroke(); }
      }
    }
  }

  function drawStampStation(x, y, label, color, done) {
    box(x, y, 128, y === 392 ? 84 : 64, '#e8dcc0', '#b39b6d', 6, 2);
    // 章体
    const cx = x + 64;
    ctx.fillStyle = done ? color : '#9a4a3a';
    rr(cx - 26, y + 30, 52, 20, 4); ctx.fill();
    ctx.fillStyle = '#6e3b2a';
    ctx.fillRect(cx - 6, y + 12, 12, 20);
    ctx.beginPath(); ctx.arc(cx, y + 10, 11, 0, Math.PI * 2);
    ctx.fillStyle = '#8a4f36'; ctx.fill();
    text(label, cx, y + (y === 392 ? 68 : 54), 16, done ? C.green : C.ink, 'center', 700);
    if (done) text('✓', x + 112, y + 16, 20, C.green, 'center', 800);
  }

  function drawScale(now) {
    const t = now / 1000;
    // 秤台
    box(110, 478, 340, 22, C.steel, C.steelDark, 5, 2);
    box(128, 500, 304, 74, C.navy, C.deep, 8, 2.5);
    // 显示屏
    box(146, 514, 168, 46, '#0d1526', null, 5);
    let reading, color;
    if (!state.calibrated) {
      reading = (state.weighedRaw ? RAW_READING_KG : DRIFT_KG) + Math.sin(t * 7) * 0.01;
      color = '#ffb347';
    } else if (state.weighed) {
      reading = TRUE_WEIGHT_KG; color = '#7be495';
    } else {
      reading = 0; color = '#7be495';
    }
    text(reading.toFixed(2) + ' kg', 230, 538, 27, color, 'center', 800);
    text(state.calibrated ? '已校准 ✓' : '空秤漂移 +0.35 ?', 230, 492, 16, state.calibrated ? C.green : C.red, 'center', 700);
    // 校准按钮
    ctx.beginPath(); ctx.arc(378, 537, 27, 0, Math.PI * 2);
    ctx.fillStyle = state.calibrated ? C.green : C.orange; ctx.fill();
    ctx.strokeStyle = state.calibrated ? '#1f7a4d' : C.orangeDark; ctx.lineWidth = 3; ctx.stroke();
    text('校准', 378, 538, 16, '#fff', 'center', 800);
    tag(280, 596, '电子秤 · 点包裹称重');
    // 算式牌（称过后出现，认件推理依据）
    if (state.weighedRaw || state.weighed) {
      box(96, 402, 292, 62, 'rgba(20,26,46,.92)', C.gold, 6, 2);
      text(`原始 ${RAW_READING_KG.toFixed(2)} − 漂移 ${DRIFT_KG.toFixed(2)}`, 242, 422, 17, '#fff', 'center', 700);
      text(`= 真实 ${TRUE_WEIGHT_KG.toFixed(2)} kg`, 242, 446, 17, C.gold, 'center', 800);
    }
  }

  function drawTrack(now) {
    const t = now / 1000;
    const y = 606;
    // 轨道主体：钴蓝横贯，右侧上弯
    ctx.lineCap = 'round';
    ctx.strokeStyle = C.cobaltDark; ctx.lineWidth = 34;
    ctx.beginPath();
    ctx.moveTo(60, y); ctx.lineTo(1060, y);
    ctx.quadraticCurveTo(1150, y, 1150, 520);
    ctx.stroke();
    ctx.strokeStyle = C.cobalt; ctx.lineWidth = 26;
    ctx.beginPath();
    ctx.moveTo(60, y); ctx.lineTo(1060, y);
    ctx.quadraticCurveTo(1150, y, 1150, 520);
    ctx.stroke();
    // 滚轮
    const spin = t * (state.reversed ? -2.4 : 2.4);
    for (let x = 92; x <= 1040; x += 54) {
      ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2);
      ctx.fillStyle = '#dbe6ff'; ctx.fill();
      ctx.strokeStyle = C.cobaltDark; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(spin) * 7, y + Math.sin(spin) * 7);
      ctx.lineTo(x - Math.cos(spin) * 7, y - Math.sin(spin) * 7);
      ctx.stroke();
    }
    // 方向箭头（沿轨道流动）
    const dir = state.reversed ? -1 : 1;
    ctx.fillStyle = state.reversed ? C.orange : '#ffffff';
    for (let i = 0; i < 6; i++) {
      let ax = 140 + i * 165 + ((t * 60 * dir) % 165);
      if (ax < 80) ax += 990;
      if (ax > 1070) ax -= 990;
      ctx.save(); ctx.translate(ax, y); ctx.scale(dir, 1);
      ctx.beginPath();
      ctx.moveTo(-16, -11); ctx.lineTo(14, 0); ctx.lineTo(-16, 11); ctx.lineTo(-7, 0);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    tag(560, y, state.reversed ? '◀ 逆向返送' : '出库 ▶', state.reversed ? C.orangeDark : C.cobaltDark);
    // 退件槽
    box(1096, 428, 108, 96, '#3d4a6b', C.deep, 8, 2.5);
    ctx.fillStyle = '#141a2e';
    ctx.fillRect(1112, 446, 76, 52);
    text('退件槽', 1150, 512, 16, '#fff', 'center', 700);
  }

  function drawLever(now) {
    const baseX = 1146, baseY = 600;
    box(baseX - 34, baseY - 14, 68, 26, C.steelDark, null, 5);
    const pull = ui.leverT; // 0 直立，1 拉下
    const ang = -0.5 + pull * 1.05;
    const hx = baseX + Math.sin(ang) * 118;
    const hy = baseY - Math.cos(ang) * 118;
    ctx.strokeStyle = C.steelDark; ctx.lineWidth = 11; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(baseX, baseY); ctx.lineTo(hx, hy); ctx.stroke();
    ctx.beginPath(); ctx.arc(hx, hy, 24, 0, Math.PI * 2);
    ctx.fillStyle = state.codeOk && !state.returned ? C.orange : '#b0603a';
    ctx.fill();
    ctx.strokeStyle = C.orangeDark; ctx.lineWidth = 3; ctx.stroke();
    ctx.beginPath(); ctx.arc(hx - 7, hy - 8, 7, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fill();
    tag(baseX, 636, '拉杆');
    void now;
  }

  function drawDoor(now) {
    const t = now / 1000;
    const x = 1152, y = 150, w = 104, h = 262;
    // 门框
    box(x - 8, y - 8, w + 16, h + 16, '#6b5a3e', null, 8);
    // 门后光（开门时透出）
    if (ui.doorT > 0) {
      const g = ctx.createLinearGradient(x, y, x + w, y);
      g.addColorStop(0, '#ffe9b0'); g.addColorStop(1, '#fff7dd');
      ctx.fillStyle = g;
      ctx.fillRect(x, y, w, h);
      lampGlow(x + w / 2, y + h / 2, 170, 0.35 * ui.doorT);
    } else {
      ctx.fillStyle = '#10162a';
      ctx.fillRect(x, y, w, h);
    }
    // 门板（向左滑开）
    const slide = ui.doorT * (w - 14);
    const dx = x - slide;
    box(dx, y, w, h, '#46557a', C.deep, 6, 2.5);
    // 舷窗
    ctx.beginPath(); ctx.arc(dx + w / 2, y + 74, 30, 0, Math.PI * 2);
    ctx.fillStyle = state.sealed ? '#ffe9b0' : '#1b2748'; ctx.fill();
    ctx.strokeStyle = C.steel; ctx.lineWidth = 6; ctx.stroke();
    ctx.strokeStyle = 'rgba(220,232,255,.7)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(dx + w / 2 - 30, y + 74); ctx.lineTo(dx + w / 2 + 30, y + 74); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(dx + w / 2, y + 44); ctx.lineTo(dx + w / 2, y + 104); ctx.stroke();
    text('维修门', dx + w / 2, y + 140, 21, '#fff', 'center', 800);
    const lockText = state.sealed ? '已解锁' : '🔒 锁定';
    text(lockText, dx + w / 2, y + 172, 16, state.sealed ? '#9fe3c0' : '#ffb347', 'center', 700);
    // 门把手轮
    ctx.beginPath(); ctx.arc(dx + w - 22, y + 210, 15, 0, Math.PI * 2);
    ctx.strokeStyle = C.steel; ctx.lineWidth = 5; ctx.stroke();
    if (state.sealed && ui.doorT >= 1) {
      text('门开', x + w / 2, y + h - 26, 22, C.orangeDark, 'center', 800);
    }
    void t;
  }

  // ---- HUD：顶栏 / 目标行 / 物品栏 / 日志 / 按键说明 ----
  function fmtTime(sec) {
    const m = Math.floor(sec / 60), s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function drawHUD() {
    // 顶栏
    ctx.fillStyle = C.navy;
    ctx.fillRect(0, 0, W, 70);
    text('退件零号台', 28, 36, 34, '#fff', 'left', 800);
    text('RETURN DESK ZERO · 一个包裹，一条轨道，逆向返送', 252, 37, 18, C.gold, 'left', 600);
    text(fmtTime(elapsedNow()), 1006, 36, 30, '#fff', 'right', 800);
    text(`失误 ${state.mistakes}`, 1076, 36, 17, '#c8d2ea', 'left');
    text(ui.muted ? '静音中' : '音效开', 1150, 36, 17, '#c8d2ea', 'left');

    // 目标行
    box(24, 80, 980, 44, 'rgba(20,26,46,.88)', null, 8);
    text('目标', 44, 103, 17, C.orange, 'left', 800);
    text(OBJECTIVES[Math.min(state.step, 8)], 96, 103, 18, '#fff', 'left', 600);
    // 提示 / 静音按钮
    drawButton(1032, 82, 108, 44, ui.muted ? '开音效' : '静音 M');
    if (!ui.showRecords) drawButton(1148, 82, 108, 44, '提示 H');
    else drawButton(1148, 82, 108, 44, '收起');

    // 消息条（最新一条日志）
    box(240, 126, 800, 36, 'rgba(20,26,46,.78)', null, 8);
    text(ui.message, 640, 145, 16.5, '#f3ead6', 'center');

    // 底部：物品栏 + 按键说明 + 重开
    box(24, 648, 800, 56, 'rgba(20,26,46,.92)', null, 8);
    text('托盘', 46, 677, 18, C.orange, 'left', 800);
    const items = inventoryOf(state);
    if (items.length === 0) {
      text('（空——做完工序，单据会放这里）', 110, 677, 15, '#93a3c4', 'left');
    } else {
      let ix = 104;
      for (const item of items) {
        ctx.font = `600 15px ${FONT}`;
        const w = ctx.measureText(item).width + 26;
        box(ix, 660, w, 34, '#f3ead6', null, 5);
        text(item, ix + w / 2, 678, 15, C.ink, 'center', 600);
        ix += w + 10;
      }
    }
    text('Tab/方向键 选物 · Enter 操作 · 数字键输码 · H 提示 · M 静音 · R 重开', 848, 677, 14.5, '#5a6378', 'left');
    drawButton(1148, 648, 108, 44, '重开 R');
  }

  function drawButton(x, y, w, h, label) {
    box(x, y, w, h, '#3d4a6b', '#5b6c94', 7, 1.5);
    text(label, x + w / 2, y + h / 2 + 1, 17, '#fff', 'center', 700);
  }

  function drawTitle(now) {
    ctx.fillStyle = 'rgba(13,18,36,.72)';
    ctx.fillRect(0, 0, W, H);
    lampGlow(640, 250, 420, 0.25 + Math.sin(now / 700) * 0.04);
    box(340, 120, 600, 470, 'rgba(35,44,77,.96)', C.gold, 16, 2.5);
    text('退件零号台', 640, 196, 64, '#fff', 'center', 800);
    text('R E T U R N   D E S K   Z E R O', 640, 244, 19, C.gold, 'center', 700);
    text('夜班柜员的最后一单：一件错投包裹，', 640, 300, 20, '#e8eefc', 'center');
    text('校秤、认件、授权、逆向轨道、压孔、输码、返送、封账——', 640, 334, 20, '#e8eefc', 'center');
    text('八步做完，维修门才会打开。', 640, 368, 20, '#e8eefc', 'center');
    text('鼠标点按，或 Tab/方向键 + Enter 纯键盘通关 · H 提示 · R 重开', 640, 416, 15.5, '#93a3c4', 'center');
    // 开始按钮（热点 start: 490,470,300,64）
    const pulse = 0.5 + Math.sin(now / 320) * 0.5;
    box(490, 470, 300, 64, C.orange, pulse > 0.5 ? C.gold : C.orangeDark, 12, 3);
    text('开始值班', 640, 503, 28, '#fff', 'center', 800);
    text('（按 Enter 也可）', 640, 562, 14, '#93a3c4', 'center');
  }

  function drawRecords() {
    ctx.fillStyle = 'rgba(13,18,36,.78)';
    ctx.fillRect(0, 0, W, H);
    text('记录夹 · 三张候选退件记录（账上只剩一件）', 640, 128, 34, '#fff', 'center', 800);
    text(`实物：原始读数 ${RAW_READING_KG.toFixed(2)} kg − 漂移 ${DRIFT_KG.toFixed(2)} kg = 真实 ${TRUE_WEIGHT_KG.toFixed(2)} kg`, 640, 168, 21, C.gold, 'center', 700);
    RECORDS.forEach((rec, i) => {
      const x = 150 + i * 340, y = 210, w = 300, h = 330;
      box(x, y, w, h, C.paper, C.steel, 8, 2);
      box(x, y, w, 56, C.navy, null, 8);
      text(`退件记录 ${rec.id}`, x + w / 2, y + 29, 25, '#fff', 'center', 800);
      const rows = [
        ['登记时间', rec.filedAt],
        ['当前状态', rec.status],
        ['申报重量', rec.declaredKg.toFixed(2) + ' kg'],
        ['登记内容', rec.content],
      ];
      rows.forEach(([k, v], r) => {
        const ry = y + 104 + r * 52;
        text(k, x + 28, ry, 18, '#8a6a42', 'left', 700);
        text(v, x + w - 28, ry, 19, C.ink, 'right', 700);
        ctx.strokeStyle = '#e3d5b5'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(x + 24, ry + 24); ctx.lineTo(x + w - 24, ry + 24); ctx.stroke();
      });
      text('点此认定这件', x + w / 2, y + h - 30, 18, C.cobalt, 'center', 800);
    });
    text('逐项排除：没扣漂移的、扣了两次的，都不是它。（Tab 选卡，Enter 认定，Esc 收起）', 640, 588, 19, '#e8eefc', 'center');
    drawButton(1148, 82, 108, 44, '收起');
  }

  function drawVictory() {
    if (ui.doorT < 0.55) return;
    const a = Math.min(1, (ui.doorT - 0.55) / 0.45);
    ctx.save();
    ctx.globalAlpha = a;
    box(330, 208, 620, 300, 'rgba(23,58,140,.96)', C.gold, 14, 2.5);
    ctx.save();
    ctx.translate(640, 282); ctx.rotate(-0.03);
    ctx.strokeStyle = C.gold; ctx.lineWidth = 3;
    rr(-230, -42, 460, 84, 8); ctx.stroke();
    text('已返送 · 门开了', 0, 2, 46, '#fff', 'center', 800);
    ctx.restore();
    const score = Math.max(100, 1000 - state.mistakes * 40 - state.hintsUsed * 25 - Math.floor(state.elapsed / 6));
    text(`得分 ${score} · 用时 ${fmtTime(state.elapsed)} · 失误 ${state.mistakes} · 提示 ${state.hintsUsed}`, 640, 372, 24, '#fff', 'center', 700);
    text('夜班记录已封存，零号台今晚无错件。按 R 再来一局。', 640, 420, 18, '#c8d2ea', 'center');
    ctx.restore();
  }

  function drawFocusAndHover() {
    const list = activeHotspots();
    // 鼠标悬停
    if (ui.hover) {
      const h = list.find((x) => x.id === ui.hover);
      if (h) {
        ctx.strokeStyle = 'rgba(240,125,26,.95)'; ctx.lineWidth = 3.5;
        rr(h.x - 4, h.y - 4, h.w + 8, h.h + 8, 10); ctx.stroke();
        // 标签气泡
        ctx.font = `600 16px ${FONT}`;
        const w = ctx.measureText(h.label).width + 24;
        const bx = Math.min(Math.max(h.x + h.w / 2 - w / 2, 8), W - w - 8);
        const by = h.y > 90 ? h.y - 44 : h.y + h.h + 10;
        box(bx, by, w, 34, 'rgba(20,26,46,.95)', C.orange, 7, 1.5);
        text(h.label, bx + w / 2, by + 18, 16, '#fff', 'center', 600);
      }
    }
    // 键盘焦点框（虚线钴蓝 + 角标）
    if (list.length > 0) {
      ui.focusIdx = ((ui.focusIdx % list.length) + list.length) % list.length;
      const f = list[ui.focusIdx];
      ctx.save();
      ctx.strokeStyle = '#5b83e0'; ctx.lineWidth = 3;
      ctx.setLineDash([9, 6]);
      rr(f.x - 8, f.y - 8, f.w + 16, f.h + 16, 12); ctx.stroke();
      ctx.restore();
      if (!ui.hover) {
        ctx.font = `600 15px ${FONT}`;
        const w = ctx.measureText(f.label).width + 22;
        const bx = Math.min(Math.max(f.x + f.w / 2 - w / 2, 8), W - w - 8);
        const by = f.y > 90 ? f.y - 42 : f.y + f.h + 12;
        box(bx, by, w, 32, 'rgba(23,58,140,.95)', null, 7);
        text(f.label, bx + w / 2, by + 17, 15, '#fff', 'center', 600);
      }
    }
  }

  // ---- 主循环 ----
  let lastNow = performance.now();
  function frame(now) {
    const dt = Math.min(50, now - lastNow);
    lastNow = now;

    // 包裹动画
    if (ui.packageAnim) {
      const a = ui.packageAnim;
      const p = Math.min(1, (now - a.t0) / a.dur);
      const ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      if (a.wrongWay) {
        // 先向出库方向窜出 0.22，再退回
        ui.packageT = a.from + Math.sin(p * Math.PI) * 0.24;
      } else {
        ui.packageT = a.from + (a.to - a.from) * ease;
      }
      if (p >= 1) { ui.packageT = a.to; ui.packageAnim = null; }
    }
    // 拉杆回弹
    if (!ui.packageAnim && ui.leverT > 0) ui.leverT = Math.max(0, ui.leverT - dt / 500);
    // 开门
    const doorTarget = state.sealed ? 1 : 0;
    if (ui.doorT !== doorTarget) {
      ui.doorT += Math.sign(doorTarget - ui.doorT) * dt / 1400;
      ui.doorT = Math.min(1, Math.max(0, ui.doorT));
    }
    // 粒子
    for (const p of ui.particles) {
      p.x += p.vx; p.y += p.vy; p.vy += p.g; p.rot += p.vr; p.life -= p.decay;
    }
    ui.particles = ui.particles.filter((p) => p.life > 0 && p.y < H + 30);
    if (ui.shake > 0) ui.shake = Math.max(0, ui.shake - dt / 40);

    ctx.save();
    if (ui.shake > 0) {
      ctx.translate((Math.random() - 0.5) * ui.shake, (Math.random() - 0.5) * ui.shake);
    }
    drawScene(now);
    drawHUD();
    if (ui.showRecords) drawRecords();
    if (state.sealed) drawVictory();
    if (!state.started) drawTitle(now);
    drawFocusAndHover();
    ctx.restore();

    requestAnimationFrame(frame);
  }

  // ---- 输入：鼠标 / 触摸 ----
  function toLogical(evt) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (evt.clientX - rect.left) / rect.width * W,
      y: (evt.clientY - rect.top) / rect.height * H,
    };
  }
  canvas.addEventListener('pointermove', (evt) => {
    const p = toLogical(evt);
    const h = hotspotAt(p.x, p.y);
    ui.hover = h ? h.id : null;
    canvas.style.cursor = h ? 'pointer' : 'default';
  });
  canvas.addEventListener('pointerdown', (evt) => {
    const p = toLogical(evt);
    const h = hotspotAt(p.x, p.y);
    if (h) {
      const list = activeHotspots();
      ui.focusIdx = Math.max(0, list.findIndex((x) => x.id === h.id));
      activate(h.id);
    }
  });

  // ---- 输入：键盘（纯键盘可通关） ----
  window.addEventListener('keydown', (evt) => {
    const key = evt.key;
    if (key === 'Tab' || key.startsWith('Arrow')) {
      evt.preventDefault();
      const list = activeHotspots();
      if (list.length === 0) return;
      const back = evt.shiftKey || key === 'ArrowLeft' || key === 'ArrowUp';
      ui.focusIdx = (ui.focusIdx + (back ? -1 : 1) + list.length) % list.length;
      ui.hover = null;
      SOUNDS.click();
      return;
    }
    if (key === 'Enter' || key === ' ') {
      evt.preventDefault();
      const list = activeHotspots();
      if (list.length > 0) activate(list[ui.focusIdx % list.length].id);
      return;
    }
    if (/^[1-4]$/.test(key) && state.started && state.step < 8 && !ui.showRecords) {
      doAct({ type: 'key', digit: Number(key) });
      return;
    }
    if (key === 'Backspace' && state.started) { doAct({ type: 'clearCode' }); return; }
    const lower = key.toLowerCase();
    if (lower === 'h' && state.started) doAct({ type: 'hint' });
    else if (lower === 'm' && state.started) activate('mute');
    else if (lower === 'r' && state.started) restart();
    else if (key === 'Escape' && ui.showRecords) ui.showRecords = false;
  });

  // ---- 响应式：保持 16:9 适配 720p–1080p 与窄屏 ----
  function resize() {
    const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * scale * dpr);
    canvas.height = Math.round(H * scale * dpr);
    canvas.style.width = `${Math.round(W * scale)}px`;
    canvas.style.height = `${Math.round(H * scale)}px`;
    ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();
  requestAnimationFrame(frame);
}
