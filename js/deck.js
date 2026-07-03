// 扑克牌：生成、洗牌、发牌
const SUITS = ['s', 'h', 'd', 'c'];          // 黑桃 红桃 方块 梅花
const RANKS = ['2','3','4','5','6','7','8','9','T','J','Q','K','A'];

function createDeck() {
  const deck = [];
  for (const s of SUITS) {
    for (const r of RANKS) {
      deck.push(r + s);   // 例如 "As", "Th", "2c"
    }
  }
  return deck;
}

// Fisher-Yates 洗牌
function shuffle(deck) {
  const d = deck.slice();
  for (let i = d.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}

// 卡牌显示：花色符号
const SUIT_SYMBOL = { s: '♠', h: '♥', d: '♦', c: '♣' };
function isRedSuit(suit) { return suit === 'h' || suit === 'd'; }
