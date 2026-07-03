// PeerJS 网络层：房主星型拓扑
// 房主(Host)：接受连接，广播状态；玩家(Guest)：连房主，收发消息
class Network {
  constructor() {
    this.peer = null;
    this.isHost = false;
    this.connections = {};   // host 端: peerId -> DataConnection
    this.hostConn = null;    // guest 端: 到房主的连接
    this.myId = null;

    // 回调（由 app.js 注入）
    this.onGuestJoin = () => {};
    this.onGuestLeave = () => {};
    this.onHostMessage = () => {};   // guest 收到房主消息
    this.onGuestMessage = () => {};  // host 收到玩家消息
    this.onReady = () => {};
    this.onError = () => {};
  }

  // 房主创建房间
  host() {
    this.isHost = true;
    this.peer = new Peer(this._randomId(), { debug: 1 });
    this.peer.on('open', id => { this.myId = id; this.onReady(id); });
    this.peer.on('connection', conn => this._setupHostConn(conn));
    this.peer.on('error', e => this.onError(e));
  }

  _setupHostConn(conn) {
    conn.on('open', () => {
      this.connections[conn.peer] = conn;
    });
    conn.on('data', data => this.onGuestMessage(conn.peer, data));
    conn.on('close', () => {
      delete this.connections[conn.peer];
      this.onGuestLeave(conn.peer);
    });
  }

  // 玩家加入房间
  join(roomId) {
    this.isHost = false;
    this.peer = new Peer(this._randomId(), { debug: 1 });
    this.peer.on('open', id => {
      this.myId = id;
      this.hostConn = this.peer.connect(roomId, { reliable: true });
      this.hostConn.on('open', () => this.onReady(id));
      this.hostConn.on('data', data => this.onHostMessage(data));
      this.hostConn.on('close', () => this.onError(new Error('与房主断开连接')));
    });
    this.peer.on('error', e => this.onError(e));
  }

  // 房主：给指定玩家发消息
  sendToGuest(peerId, msg) {
    const c = this.connections[peerId];
    if (c && c.open) c.send(msg);
  }

  // 房主：给所有玩家发（各自定制的）消息
  broadcast(msgFactory) {
    for (const pid in this.connections) {
      this.sendToGuest(pid, msgFactory(pid));
    }
  }

  // 玩家：给房主发消息
  sendToHost(msg) {
    if (this.hostConn && this.hostConn.open) this.hostConn.send(msg);
  }

  _randomId() {
    return 'thp-' + Math.random().toString(36).substr(2, 8);
  }
}
