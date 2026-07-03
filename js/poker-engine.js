// 德州扑克引擎（仅房主运行）。管理牌局全流程。
class PokerEngine {
  constructor(playerIds, startStack = 1000, smallBlind = 10) {
    // players: [{id, stack, bet, folded, allin, hand, hasActed}]
    this.players = playerIds.map(id => ({
      id, stack: startStack, bet: 0, folded: false,
      allin: false, hand: [], hasActed: false
    }));
    this.smallBlind = smallBlind;
    this.bigBlind = smallBlind * 2;
    this.dealerIdx = -1;
    this.community = [];
    this.pot = 0;
    this.stage = 'idle';   // idle → preflop → flop → turn → river → showdown
    this.currentBet = 0;
    this.turnIdx = -1;
    this.deck = [];
    this.lastWinnerInfo = null;
  }

  activePlayers() { return this.players.filter(p => !p.folded); }

  startHand() {
    // 只保留还有筹码的玩家
    if (this.players.filter(p => p.stack > 0).length < 2) {
      return { error: '需要至少 2 名有筹码的玩家' };
    }
    this.deck = shuffle(createDeck());
    this.community = [];
    this.pot = 0;
    this.currentBet = 0;
    this.lastWinnerInfo = null;
    this.players.forEach(p => {
      p.bet = 0; p.folded = p.stack <= 0; p.allin = false;
      p.hand = p.folded ? [] : [this.deck.pop(), this.deck.pop()];
      p.hasActed = false;
    });

    this.dealerIdx = this._nextActiveFrom((this.dealerIdx + 1) % this.players.length);
    const sbIdx = this._nextActiveFrom((this.dealerIdx + 1) % this.players.length);
    const bbIdx = this._nextActiveFrom((sbIdx + 1) % this.players.length);

    this._postBlind(sbIdx, this.smallBlind);
    this._postBlind(bbIdx, this.bigBlind);
    this.currentBet = this.bigBlind;

    this.stage = 'preflop';
    this.turnIdx = this._nextActiveFrom((bbIdx + 1) % this.players.length);
    return { ok: true };
  }

  _postBlind(idx, amt) {
    const p = this.players[idx];
    const pay = Math.min(amt, p.stack);
    p.stack -= pay; p.bet += pay; this.pot += pay;
    if (p.stack === 0) p.allin = true;
  }

  _nextActiveFrom(idx) {
    for (let i = 0; i < this.players.length; i++) {
      const j = (idx + i) % this.players.length;
      if (!this.players[j].folded && !this.players[j].allin) return j;
    }
    return idx;
  }

  // 处理玩家动作
  act(playerId, action, amount = 0) {
    const idx = this.players.findIndex(p => p.id === playerId);
    if (idx !== this.turnIdx) return { error: '还没轮到你' };
    const p = this.players[idx];
    const toCall = this.currentBet - p.bet;

    switch (action) {
      case 'fold':
        p.folded = true;
        break;
      case 'check':
        if (toCall > 0) return { error: '有下注，不能过牌' };
        break;
      case 'call': {
        const pay = Math.min(toCall, p.stack);
        p.stack -= pay; p.bet += pay; this.pot += pay;
        if (p.stack === 0) p.allin = true;
        break;
      }
      case 'raise': {
        // amount 为“加注到”的总额
        const raiseTo = Math.max(amount, this.currentBet + this.bigBlind);
        const need = raiseTo - p.bet;
        if (need > p.stack) return { error: '筹码不足' };
        p.stack -= need; p.bet += need; this.pot += need;
        this.currentBet = p.bet;
        if (p.stack === 0) p.allin = true;
        // 加注后其他人需要重新行动
        this.players.forEach(pl => { if (!pl.folded && !pl.allin && pl.id !== playerId) pl.hasActed = false; });
        break;
      }
      default: return { error: '未知动作' };
    }
    p.hasActed = true;

    // 只剩一人 → 直接结算
    if (this.activePlayers().length === 1) return this._endHand();

    this._advanceTurn();
    return { ok: true };
  }

  _advanceTurn() {
    // 检查本轮是否结束：所有未弃牌未allin玩家都行动过且下注相等
    const needAct = this.players.filter(p => !p.folded && !p.allin);
    const allActed = needAct.every(p => p.hasActed && p.bet === this.currentBet);

    if (allActed) return this._nextStage();

    // 找下一个可行动的玩家
    let next = (this.turnIdx + 1) % this.players.length;
    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[next];
      if (!p.folded && !p.allin) { this.turnIdx = next; return; }
      next = (next + 1) % this.players.length;
    }
    this._nextStage();
  }

  _nextStage() {
    // 重置本轮下注状态
    this.players.forEach(p => { p.bet = 0; p.hasActed = false; });
    this.currentBet = 0;

    if (this.stage === 'preflop') { this.stage = 'flop'; this._deal(3); }
    else if (this.stage === 'flop') { this.stage = 'turn'; this._deal(1); }
    else if (this.stage === 'turn') { this.stage = 'river'; this._deal(1); }
    else if (this.stage === 'river') { return this._endHand(); }

    // 如果剩余可行动玩家 <=1（都allin），直接发完并结算
    const canAct = this.players.filter(p => !p.folded && !p.allin);
    if (canAct.length <= 1) {
      while (this.community.length < 5) this._deal(1);
      return this._endHand();
    }
    this.turnIdx = this._nextActiveFrom((this.dealerIdx + 1) % this.players.length);
    return { ok: true };
  }

  _deal(n) { for (let i = 0; i < n; i++) this.community.push(this.deck.pop()); }

  _endHand() {
    this.stage = 'showdown';
    const contenders = this.activePlayers();
    let winners = [];

    if (contenders.length === 1) {
      winners = contenders;
      contenders[0].stack += this.pot;
      this.lastWinnerInfo = { ids: [contenders[0].id], desc: '其他人弃牌', amount: this.pot };
    } else {
      // 评估每人最佳牌型
      const scored = contenders.map(p => ({
        p, score: evaluateBest([...p.hand, ...this.community])
      }));
      scored.sort((a, b) => compareScore(b.score, a.score));
      const bestScore = scored[0].score;
      winners = scored.filter(s => compareScore(s.score, bestScore) === 0).map(s => s.p);
      const share = Math.floor(this.pot / winners.length);
      winners.forEach(w => w.stack += share);
      this.lastWinnerInfo = {
        ids: winners.map(w => w.id),
        desc: handName(bestScore),
        amount: share
      };
    }
    this.turnIdx = -1;
    return { ok: true, ended: true };
  }

  // 生成发给某玩家的状态（隐藏他人手牌）
  stateFor(viewerId) {
    const showdown = this.stage === 'showdown';
    return {
      stage: this.stage,
      community: this.community,
      pot: this.pot,
      currentBet: this.currentBet,
      dealerIdx: this.dealerIdx,
      turnId: this.players[this.turnIdx]?.id ?? null,
      winnerInfo: this.lastWinnerInfo,
      players: this.players.map(p => ({
        id: p.id,
        stack: p.stack,
        bet: p.bet,
        folded: p.folded,
        allin: p.allin,
        // 只在摊牌或本人时给手牌
        hand: (p.id === viewerId || (showdown && !p.folded)) ? p.hand : null
      }))
    };
  }
}
