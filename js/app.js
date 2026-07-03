// 主入口：大厅逻辑 + UI 渲染 + 消息路由
const net = new Network();
let engine = null;                 // 仅房主持有
let myName = '';
let myId = null;
let hostPlayers = {};              // host端: peerId -> {name}
let latestState = null;            // guest端: 最近一次收到的状态

// ---------- DOM ----------
const $ = sel => document.querySelector(sel);
const lobby = $('#lobby'), table = $('#table');

// ---------- 大厅 ----------
$('#createBtn').onclick = () => {
  myName = ($('#nameInput').value || '房主').trim();
  net.host();
};
$('#joinBtn').onclick = () => {
  myName = ($('#nameInput').value || '玩家').trim();
  let room = $('#roomInput').value.trim();
  // 支持粘贴完整链接
  const m = room.match(/room=([\w-]+)/);
  if (m) room = m[1];
  if (!room) { $('#lobbyHint').textContent = '请输入房间号'; return; }
  net.join(room);
  $('#lobbyHint').textContent = '连接中…';
};

// URL 里带 room 参数 → 自动填入
const urlRoom = new URLSearchParams(location.hash.slice(1)).get('room');
if (urlRoom) $('#roomInput').value = urlRoom;

// ---------- 网络回调 ----------
net.onReady = (id) => {
  myId = id;
  lobby.classList.add('hidden');
  table.classList.remove('hidden');

  if (net.isHost) {
    // 房主自己也是一名玩家
    hostPlayers[myId] = { name: myName };
    $('#roomLabel').textContent = `房间号: ${id}（你是房主）`;
    $('#startBtn').classList.remove('hidden');
    log(`房间已创建。把邀请链接发给朋友吧！`);
    renderLobbySeats();
  } else {
    $('#roomLabel').textContent = `已加入房间`;
    // 告诉房主我的昵称
    net.sendToHost({ type: 'join', name: myName });
    log('已连接到房主，等待开始…');
  }
};

net.onError = (e) => {
  const hint = $('#lobbyHint');
  if (hint) hint.textContent = '错误: ' + e.message;
  log('⚠️ ' + e.message);
};

// 房主：收到玩家消息
net.onGuestMessage = (peerId, msg) => {
  if (msg.type === 'join') {
    hostPlayers[peerId] = { name: msg.name };
    log(`「${msg.name}」加入了房间`);
    renderLobbySeats();
    // 若正在牌局中，同步当前状态给新玩家（简化：等下一局）
  } else if (msg.type === 'action' && engine) {
    const res = engine.act(peerId, msg.action, msg.amount);
    if (res.error) {
      net.sendToGuest(peerId, { type: 'error', message: res.error });
    } else {
      if (res.ended) log(`本局结束：${describeWinner(engine.lastWinnerInfo)}`);
      broadcastState();
    }
  }
};
net.onGuestLeave = (peerId) => {
  const name = hostPlayers[peerId]?.name || peerId;
  delete hostPlayers[peerId];
  log(`「${name}」离开了房间`);
  renderLobbySeats();
};

// 玩家：收到房主消息
net.onHostMessage = (msg) => {
  if (msg.type === 'state') {
    latestState = msg.state;
    renderTable(msg.state);
  } else if (msg.type === 'error') {
    log('⚠️ ' + msg.message);
  } else if (msg.type === 'log') {
    log(msg.text);
  }
};

// ---------- 房主：开始新一局 ----------
$('#startBtn').onclick = () => {
  const ids = Object.keys(hostPlayers);
  if (ids.length < 2) { log('至少需要 2 名玩家'); return; }
  // 复用引擎（保留筹码）或新建
  if (!engine || playerSetChanged(ids)) {
    engine = new PokerEngine(ids);
  }
  const res = engine.startHand();
  if (res.error) { log(res.error); return; }
  log('=== 新一局开始 ===');
  broadcastState();
};

function playerSetChanged(ids) {
  if (!engine) return true;
  const cur = engine.players.map(p => p.id).sort().join();
  return cur !== ids.slice().sort().join();
}

// 房主：广播定制状态给每个人（含自己）
function broadcastState() {
  net.broadcast(pid => ({ type: 'state', state: engine.stateFor(pid) }));
  // 房主自己也渲染
  latestState = engine.stateFor(myId);
  renderTable(latestState);
}

// ---------- 玩家操作 ----------
document.querySelectorAll('#controls button').forEach(btn => {
  btn.onclick = () => {
    const action = btn.dataset.action;
    const amount = parseInt($('#raiseAmount').value) || 0;
    if (net.isHost) {
      // 房主直接调引擎
      const res = engine.act(myId, action, amount);
      if (res.error) { log('⚠️ ' + res.error); return; }
      if (res.ended) log(`本局结束：${describeWinner(engine.lastWinnerInfo)}`);
      broadcastState();
    } else {
      net.sendToHost({ type: 'action', action, amount });
    }
  };
});

// ---------- 复制邀请链接 ----------
$('#copyLinkBtn').onclick = () => {
  const roomId = net.isHost ? myId : null;
  if (!roomId) { log('只有房主能生成邀请链接'); return; }
  const link = `${location.origin}${location.pathname}#room=${roomId}`;
  navigator.clipboard.writeText(link).then(() => log('邀请链接已复制！'));
};

// ---------- 渲染 ----------
function renderLobbySeats() {
  // 牌局未开始时展示已入座玩家
  const seats = $('#seats');
  seats.innerHTML = '';
  Object.entries(hostPlayers).forEach(([id, p]) => {
    const el = document.createElement('div');
    el.className = 'seat';
    el.innerHTML = `<div class="pname">${escapeHtml(p.name)}</div>
                    <div class="ptag">${id === myId ? '(你/房主)' : '已入座'}</div>`;
    seats.appendChild(el);
  });
}

function renderTable(state) {
  // 公共牌
  const comm = $('#community');
  comm.innerHTML = '';
  state.community.forEach(c => comm.appendChild(cardEl(c)));
  for (let i = state.community.length; i < 5; i++) comm.appendChild(cardEl(null, true));

  $('#potInfo').textContent = `底池: ${state.pot} ｜ 当前下注: ${state.currentBet} ｜ 阶段: ${stageName(state.stage)}`;

  // 座位
  const seats = $('#seats');
  seats.innerHTML = '';
  state.players.forEach(p => {
    const el = document.createElement('div');
    el.className = 'seat' + (p.id === state.turnId ? ' active' : '') + (p.folded ? ' folded' : '');
    const name = getName(p.id) + (p.id === myId ? ' (你)' : '');
    let handHtml = '<div class="phand">';
    if (p.hand) p.hand.forEach(c => handHtml += cardEl(c).outerHTML);
    else handHtml += cardEl(null, true).outerHTML + cardEl(null, true).outerHTML;
    handHtml += '</div>';
    el.innerHTML = `
      <div class="pname">${escapeHtml(name)}</div>
      <div class="pstack">筹码: ${p.stack}</div>
      <div class="pbet">本轮下注: ${p.bet}${p.allin ? ' [ALLIN]' : ''}${p.folded ? ' [弃牌]' : ''}</div>
      ${handHtml}`;
    seats.appendChild(el);
  });

  // 摊牌结果
  if (state.stage === 'showdown' && state.winnerInfo) {
    log(`🏆 ${describeWinner(state.winnerInfo)}`);
  }

  // 操作区：只有轮到我且牌局进行中才显示
  const controls = $('#controls');
  const myTurn = state.turnId === myId && state.stage !== 'showdown' && state.stage !== 'idle';
  controls.classList.toggle('hidden', !myTurn);
  if (myTurn) {
    const me = state.players.find(p => p.id === myId);
    const toCall = state.currentBet - me.bet;
    controls.querySelector('[data-action="check"]').disabled = toCall > 0;
    controls.querySelector('[data-action="call"]').disabled = toCall <= 0;
    controls.querySelector('[data-action="call"]').textContent = toCall > 0 ? `跟注 ${toCall}` : '跟注';
  }
}

function cardEl(code, back = false) {
  const el = document.createElement('div');
  el.className = 'card';
  if (back || !code) { el.classList.add('back'); el.textContent = '🂠'; return el; }
  const rank = code[0], suit = code[1];
  if (isRedSuit(suit)) el.classList.add('red');
  el.textContent = (rank === 'T' ? '10' : rank) + SUIT_SYMBOL[suit];
  return el;
}

// ---------- 工具 ----------
function getName(id) {
  if (net.isHost) return hostPlayers[id]?.name || '玩家';
  // guest 端没有全量名单，用简短 id
  if (id === myId) return myName;
  return id.replace('thp-', '');
}
function describeWinner(info) {
  if (!info) return '';
  const names = info.ids.map(getName).join('、');
  return `${names} 赢得 ${info.amount}（${info.desc}）`;
}
function stageName(s) {
  return { idle:'等待', preflop:'翻牌前', flop:'翻牌', turn:'转牌', river:'河牌', showdown:'摊牌' }[s] || s;
}
function log(text) {
  const el = document.createElement('div');
  el.textContent = text;
  $('#log').appendChild(el);
  $('#log').scrollTop = $('#log').scrollHeight;
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
}
