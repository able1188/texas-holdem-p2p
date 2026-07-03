// 德州扑克牌型评估：从 7 张牌里选最佳 5 张，返回可比较的分值
// 返回值越大牌型越好。分值结构: [牌型等级, 关键点数...]
const RANK_VALUE = { '2':2,'3':3,'4':4,'5':5,'6':6,'7':7,'8':8,'9':9,'T':10,'J':11,'Q':12,'K':13,'A':14 };
const HAND_NAMES = ['高牌','一对','两对','三条','顺子','同花','葫芦','四条','同花顺','皇家同花顺'];

// 从 n 张里取 k 张的所有组合
function combinations(arr, k) {
  const res = [];
  const combo = (start, cur) => {
    if (cur.length === k) { res.push(cur.slice()); return; }
    for (let i = start; i < arr.length; i++) { cur.push(arr[i]); combo(i + 1, cur); cur.pop(); }
  };
  combo(0, []);
  return res;
}

// 评估恰好 5 张牌
function evaluate5(cards) {
  const values = cards.map(c => RANK_VALUE[c[0]]).sort((a, b) => b - a);
  const suits = cards.map(c => c[1]);
  const isFlush = suits.every(s => s === suits[0]);

  // 统计点数出现次数
  const counts = {};
  values.forEach(v => counts[v] = (counts[v] || 0) + 1);
  // 按 [出现次数, 点数] 排序
  const grouped = Object.entries(counts)
    .map(([v, c]) => [c, parseInt(v)])
    .sort((a, b) => b[0] - a[0] || b[1] - a[1]);

  // 判断顺子（含 A-2-3-4-5 的轮子）
  const uniq = [...new Set(values)].sort((a, b) => b - a);
  let isStraight = false, straightHigh = 0;
  if (uniq.length === 5) {
    if (uniq[0] - uniq[4] === 4) { isStraight = true; straightHigh = uniq[0]; }
    // 轮子 A-5-4-3-2
    if (uniq[0] === 14 && uniq[1] === 5 && uniq[2] === 4 && uniq[3] === 3 && uniq[4] === 2) {
      isStraight = true; straightHigh = 5;
    }
  }

  const pattern = grouped.map(g => g[0]).join('');   // 如 "32" 表葫芦
  const kickers = grouped.map(g => g[1]);

  if (isStraight && isFlush) {
    if (straightHigh === 14) return [9, 14];          // 皇家同花顺
    return [8, straightHigh];                          // 同花顺
  }
  if (pattern === '41') return [7, kickers[0], kickers[1]];      // 四条
  if (pattern === '32') return [6, kickers[0], kickers[1]];      // 葫芦
  if (isFlush) return [5, ...values];                            // 同花
  if (isStraight) return [4, straightHigh];                      // 顺子
  if (pattern === '311') return [3, ...kickers];                 // 三条
  if (pattern === '221') return [2, kickers[0], kickers[1], kickers[2]]; // 两对
  if (pattern === '2111') return [1, ...kickers];                // 一对
  return [0, ...values];                                         // 高牌
}

// 比较两个分值数组，返回 >0 表示 a 更大
function compareScore(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] || 0, y = b[i] || 0;
    if (x !== y) return x - y;
  }
  return 0;
}

// 从 7 张（2手牌 + 5公共牌）里评估最佳
function evaluateBest(sevenCards) {
  let best = null;
  for (const combo of combinations(sevenCards, 5)) {
    const score = evaluate5(combo);
    if (!best || compareScore(score, best) > 0) best = score;
  }
  return best;
}

function handName(score) { return HAND_NAMES[score[0]]; }
