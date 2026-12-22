// Return Desk Zero — pure game logic, no DOM. One parcel, one track, sent back.
// Round 5: deduction, not sequence. Three candidate return records; only one
// survives the room's own evidence (label, calibrated weight, scale drift,
// date, machine state). The chosen record issues the authorization slip that
// unlocks the stamp box; a wrong choice is a real, recoverable mistake.
// Pulling the lever returns the parcel but does not win: the player must
// seal the record and zero the night ledger before the door opens.
export const STAGES = [
  'calibrate', 'weigh', 'identify', 'void-label', 'reverse-track',
  'emboss-receipt', 'hole-code', 'pull-lever', 'seal-record', 'escaped',
];
export const HOLE_CODE = [4, 1, 3, 2]; // holes punched left-to-right, rows top-to-bottom
export const LABEL_KG = 2.0;
export const ACTUAL_KG = 3.7;
export const DRIFT_KG = 0.6; // uncalibrated scale reads this much too high

// The three candidate records on the clipboard. Exactly one matches the
// parcel in the room once the evidence is applied:
// Round 6 fix: R-204 and R-231 are indistinguishable on date, status, label
// AND logged weight (both tonight / pending / 2.0 / 4.3). Only the scale's
// calibration state at logging time separates them: R-204 was logged
// uncalibrated (4.3 - 0.6 drift = 3.7 = measured), R-231 calibrated, so its
// true weight is 4.3, not this parcel. Ignoring the drift leaves two
// reasonable candidates. R-118 matches the naive numbers but was sealed
// yesterday.
export const RECORDS = [
  { id: 'R-118', labelKg: 2.0, loggedKg: 3.7, when: '昨夜', status: '已封存',
    note: '秤已校准', correct: false,
    reject: '章盒退回授权单：R-118 昨夜已封存，账上没有这件了。它不是轨道上这件。' },
  { id: 'R-204', labelKg: 2.0, loggedKg: 4.3, when: '今夜', status: '待返送',
    note: '秤未校准', correct: true, reject: '' },
  { id: 'R-231', labelKg: 2.0, loggedKg: 4.3, when: '今夜', status: '待返送',
    note: '秤已校准', correct: false,
    reject: '章盒退回授权单：R-231 今夜待返送、标签 2.0、登记 4.3，表面全对得上——但它登记时秤已校准，4.3 就是真重，和实测 3.7 差了整整 0.6。眼前这件，登记时秤的状态不一样。' },
];

export function newGame() {
  return {
    stage: 0, hintsUsed: 0, hintLevel: 0, mistakes: 0,
    inventory: [], codeEntry: [], parcelPos: 0, // 0 start .. 1 returned
    message: '零号台只剩一盏灯。维修门锁着，轨道上停着一件不该回来的包裹。',
    startedAt: 0, finishedAt: 0, leverUnlocked: false, doorOpen: false,
    feedback: '', feedbackAt: 0, seen: {}, // inspected clue objects
    chosenRecord: null, // record id the player picked (may be wrong)
    wrongSlip: null,    // authorization slip for a wrong record, must be voided
    ledgerPending: 1,   // night ledger: parcels still unaccounted for
    sealed: false, parcelReturned: false, // true only once the parcel fully reaches the return mouth
  };
}

// In-world documents: every rule is readable in the room, no guessing.
export const CLUES = {
  waybill: '退件单：标签 2.0 kg，「零号台 · 勿退」。收件栏被红笔划掉，只剩一行小字：错件先验秤。',
  dutylog: '值班记录：空秤飘了 +0.6——没校准时登记的重量，要扣掉这 0.6 才是真的。规矩：先校秤，再认件；认错件，章盒不收。',
  sign: '警示牌：轨道只有一条。出库与返送共用，方向由橙色分流器决定；压印机只在逆向时通电。',
  doorplate: '维修门铭牌：拉杆锁由凭条孔码控制。孔位自左向右读，行数自上而下数。门在夜班账目清零后才开。',
  stampnote: '章盒内衬：作废章只盖已确认的错件，且要凭对的授权单。盖错了，整批退件都要重验。',
  clipboard: '记录夹：今夜待返送的账上只剩一件，但夹子里压着三张候选记录。可能有两张日期、标签、登记数都一样——那就只能看登记时秤的状态。逐项对。',
  ledger: '夜班账本：待返送 1 件。包裹完全到达返送口后，才能封存它的记录；账目清零，维修门才肯开。',
};
export const ITEM_INFO = {
  '错件确认单': '错件确认单：标签 2.0 kg，校准后实测 3.7 kg。还差一步——它对应记录夹里的哪一张？',
  '返送授权单': '返送授权单 R-204：记录与实物对上了。凭此单，章盒才肯开。',
  '错误授权单': '错误授权单：章盒不收。把它退回记录夹（局部复位），重新判断。',
  '作废章': '作废章：已盖在旧标签上。标签失效，分流器才肯改向。',
  '逆向轨道牌': '逆向轨道牌：轨道已切换为返送。压印机随之通电。',
  '孔码凭条': '孔码凭条：四列孔，每列一孔。自左向右数每列孔的行数，就是拉杆锁密码。',
};

// Hints point at evidence and method; none of them states an answer.
const HINTS = [
  ['秤盘是空的，读数却不是零。值班记录在墙上。', '秤身侧面有个校准钮，空秤时按它。', '记住空秤飘了多少——后面认件要用这个数。'],
  ['包裹标签写着 2.0 kg，退件单说「错件先验秤」。', '把包裹推上秤盘，看校准后的真实读数。', '把标签数和实测数都记下，记录夹里要逐项对。'],
  ['记录夹里三张候选，账上只剩一件。逐项排除，别只看一个数。',
   '先划掉日期、状态不对的。若剩下两张今夜待返送、标签和登记数都一样，区别只在登记时秤的状态。',
   '值班记录写了未校准时读数偏多少。把登记数修正后，再和实测比。'],
  ['章盒认授权单，不认感觉。授权单对了，它才开。', '拿作废章盖旧标签。', '盖章后标签失效，分流器才会接受改向。'],
  ['橙色分流器还指着「出库」，警示牌写了改向规矩。', '握住分流器转盘，拨到「逆向返送」。', '轨道只有一条，方向反过来，包裹就回家。'],
  ['压印机在右上，逆向后它通电了，凭条还没打孔。', '把空白凭条送进压印机。', '凭条上的孔位就是拉杆锁的密码。'],
  ['看凭条：四列孔，每列一个孔。门铭牌写了读法。', '自左向右，数每列孔在第几行，依次输入。', '数的时候一列一列来，别跳列。'],
  ['拉杆锁已开，橙色拉杆在门边。', '握住拉杆，亲手往下拉到底。', '包裹返送只是第一步，账还没清。'],
  ['包裹回去了，门还锁着。门铭牌写了开门条件。', '账本在台面上：封存这件的记录。', '封存后待返送清零，门才开。'],
  ['已经出去了。', '按 R 再来一局。', '退件零号台，今晚无错件。'],
];
export function hint(g) {
  g.hintLevel = Math.min(3, g.hintLevel + 1);
  g.hintsUsed += 1;
  return HINTS[g.stage][g.hintLevel - 1];
}

function fail(g, msg, feedback = 'clunk') {
  g.mistakes += 1; g.message = msg; g.feedback = feedback; g.feedbackAt = Date.now();
  return { ok: false, msg, feedback };
}
function advance(g, msg, feedback = 'advance') {
  g.stage += 1; g.hintLevel = 0; g.message = msg;
  g.feedback = feedback; g.feedbackAt = Date.now();
  return { ok: true, msg, feedback };
}

// Every action is safe to spam: wrong choices explain and recover, never soft-lock.
export function act(g, action, arg) {
  const s = STAGES[g.stage];
  switch (action) {
    case 'restart': Object.assign(g, newGame()); return { ok: true, msg: g.message };
    case 'hint': return { ok: true, msg: hint(g) };
    case 'inspect': {
      const text = CLUES[arg] || ITEM_INFO[arg];
      if (!text) return fail(g, '这里没什么可看的。', 'none');
      g.seen[arg] = true; g.message = text;
      return { ok: true, msg: text, feedback: 'paper' };
    }
    // Local reset: undo only the current sub-decision (wrong slip / code
    // entry), keeping all earlier work. Distinct from R (full restart).
    case 'local-reset': {
      if (g.wrongSlip) {
        g.inventory = g.inventory.filter((i) => i !== '错误授权单');
        const id = g.wrongSlip; g.wrongSlip = null; g.chosenRecord = null;
        g.message = `${id} 的错误授权单退回记录夹。重新对一遍：日期、标签、登记重量、秤的状态。`;
        g.feedback = 'paper'; g.feedbackAt = Date.now();
        return { ok: true, msg: g.message, feedback: 'paper' };
      }
      if (g.codeEntry.length) {
        g.codeEntry = [];
        g.message = '孔码输入已清空，凭条还在手里。';
        return { ok: true, msg: g.message, feedback: 'paper' };
      }
      g.message = '当前没有可局部复位的东西。R 是整局重开。';
      return { ok: true, msg: g.message, feedback: 'none' };
    }
    case 'calibrate':
      if (s !== 'calibrate') return fail(g, '秤已经校准过了，读数可信。');
      return advance(g, '校准钮咔哒归位，空秤读数回到 0.0。刚才它飘了 +0.6。');
    case 'weigh':
      if (s === 'calibrate') return fail(g, '秤针乱跳：没校准的读数是骗人的。先让空秤归零。', 'needle');
      if (s !== 'weigh') return fail(g, `已确认：标签 ${LABEL_KG} kg，实际 ${ACTUAL_KG} kg。`);
      g.inventory.push('错件确认单');
      return advance(g, `秤针停在 ${ACTUAL_KG} kg，标签却写 ${LABEL_KG} kg。记录夹里有三张候选——哪一张是它？`);
    case 'choose-record': {
      if (s !== 'identify') return fail(g, '还没称出实重，记录夹先别翻。', 'paper');
      if (g.wrongSlip) return fail(g, '手里还攥着错误授权单。先把它退回记录夹（局部复位 X）。', 'paper');
      const rec = RECORDS.find((r) => r.id === arg);
      if (!rec) return fail(g, '记录夹里没有这一张。', 'paper');
      g.chosenRecord = rec.id;
      if (!rec.correct) {
        // A meaningful wrong choice: the machine issues the slip, the stamp
        // box will refuse it, and the player must void it and re-deduce.
        g.wrongSlip = rec.id;
        if (!g.inventory.includes('错误授权单')) g.inventory.push('错误授权单');
        return fail(g, `记录台吐出 ${rec.id} 的授权单。拿去章盒试试——或者先想想它哪里对不上。`, 'eject');
      }
      g.inventory.push('返送授权单');
      return advance(g, 'R-204：今夜登记、标签 2.0 kg、未校准时记下 4.3 kg——扣掉飘的 0.6，正是实测 3.7。授权单吐了出来，章盒的锁扣松了。');
    }
    case 'void-label': {
      if (g.wrongSlip) {
        const rec = RECORDS.find((r) => r.id === g.wrongSlip);
        return fail(g, rec.reject + ' 把错误授权单退回记录夹（X），重新判断。', 'stamp-block');
      }
      if (s !== 'void-label') return fail(g, (s === 'calibrate' || s === 'weigh' || s === 'identify')
        ? '章盒锁着：没有对的授权单，它不收。先认出是哪一件。' : '旧标签已经作废了。', 'stamp-block');
      g.inventory.push('作废章');
      return advance(g, '红章压下，旧标签作废。分流器那边的锁扣，松了一格。');
    }
    case 'reverse-track':
      if (s !== 'reverse-track') return fail(g, '转盘咔住弹回：旧标签没作废，分流器拒绝改向。', 'diverter-bounce');
      g.inventory.push('逆向轨道牌');
      return advance(g, '转盘转过半圈，轨道箭头全部翻向。压印机的灯，亮了。');
    case 'emboss-receipt':
      if (s !== 'emboss-receipt') return fail(g, '压印机吐回空白凭条：轨道没逆向，它不通电。', 'eject');
      g.inventory.push('孔码凭条');
      return advance(g, '凭条带着四列新孔探出来。门边的键盘，通了电。');
    case 'code-digit': {
      if (s !== 'hole-code') return fail(g, '键盘没电：压印凭条之前，拉杆锁不工作。', 'lock-spring');
      const d = Number(arg);
      if (!Number.isInteger(d) || d < 1 || d > 4) return fail(g, '孔码只有 1–4 行。');
      g.codeEntry.push(d);
      const i = g.codeEntry.length - 1;
      if (HOLE_CODE[i] !== d) {
        g.codeEntry = [];
        return fail(g, '锁芯弹回，孔位对不上。照凭条自左向右再数一遍。', 'lock-spring');
      }
      if (g.codeEntry.length < HOLE_CODE.length) {
        g.message = `对了 ${g.codeEntry.length}/4，继续。`;
        return { ok: true, msg: g.message };
      }
      g.leverUnlocked = true;
      return advance(g, '锁芯退开，拉杆的橙色球头不再是灰的。');
    }
    case 'pull-lever':
      if (s !== 'pull-lever') return fail(g, '拉杆纹丝不动，锁舌还咬着。', 'lever-stuck');
      // The parcel goes back, but the door stays shut until the ledger is zero.
      g.parcelReturned = false;
      return advance(g, '包裹沿同一条钴蓝轨道逆向返送。等它完全到达返送口，账本才收封存。');
    case 'parcel-arrived': {
      // Fired by the presentation layer only when the return ride finishes.
      if (s !== 'seal-record' || g.parcelReturned)
        return { ok: false, msg: g.message, feedback: 'none' };
      g.parcelReturned = true;
      g.message = '包裹到达返送口，轨道停稳。夜班账上还挂着 1 件——封存记录，账目清零。';
      g.feedback = 'advance'; g.feedbackAt = Date.now();
      return { ok: true, msg: g.message, feedback: 'advance' };
    }
    case 'seal-record': {
      if (s !== 'seal-record') return fail(g, s === 'escaped'
        ? '记录已封存，账目已清零。' : '包裹还没返送，现在封存就是造假。账本不收。', 'stamp-block');
      if (!g.parcelReturned)
        return fail(g, '包裹还在轨道上，没到返送口。现在封存就是造假——等它停稳。', 'stamp-block');
      g.sealed = true; g.ledgerPending = 0; g.doorOpen = true;
      return advance(g, '封存章压下：R-204 记录封存，夜班账目清零。维修门滑开了——你出去了。');
    }
    default:
      return fail(g, '这个动作在退件台不存在。');
  }
}

export function score(g, seconds) {
  const base = 1000;
  return Math.max(100, base - g.hintsUsed * 40 - g.mistakes * 15 - Math.floor(seconds));
}
