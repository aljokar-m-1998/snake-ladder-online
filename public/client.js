const $ = (s) => document.querySelector(s);
const startScreen = $('#start-screen');
const lobbyScreen = $('#lobby-screen');
const gameScreen = $('#game-screen');
const startBtn = $('#start-btn');
const createBtn = $('#create-btn');
const joinBtn = $('#join-btn');
const roomInput = $('#room-input');
const shareBox = $('#share');
const shareLink = $('#share-link');
const copyLinkBtn = $('#copy-link');
const roomLabel = $('#room-label');
const turnLabel = $('#turn-label');
const statusText = $('#status');

const board = $('#board');
const dice = $('#dice');
const bctx = board.getContext('2d');
const dctx = dice.getContext('2d');

let ws;
let roomId = null;
let me = null; // 1 أو 2
let state = { positions: {1:0,2:0}, turn: 1, last: null, started:false };
let canRoll = false;

initUI();
autoFillFromQuery();

function initUI(){
  startBtn.onclick = () => {
    startScreen.style.display = 'none';
    lobbyScreen.style.display = 'block';
  };
  createBtn.onclick = () => connectWS(() => send({ type:'create_room' }));
  joinBtn.onclick = () => {
    const id = roomInput.value.trim().toUpperCase();
    if(!id) return alert('اكتب Room ID');
    connectWS(() => send({ type:'join_room', roomId: id }));
  };
  copyLinkBtn.onclick = async () => {
    try { await navigator.clipboard.writeText(shareLink.value); copyLinkBtn.textContent='تم النسخ'; setTimeout(()=>copyLinkBtn.textContent='نسخ الرابط',1500);}catch{}
  };
  window.addEventListener('resize', drawBoard);
  setupDice();
}

function autoFillFromQuery(){
  const params = new URLSearchParams(location.search);
  const r = params.get('room');
  if(r){
    startScreen.style.display = 'none';
    lobbyScreen.style.display = 'block';
    roomInput.value = r.toUpperCase();
  }
}

function connectWS(onOpen){
  const url = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host;
  ws = new WebSocket(url);
  ws.onopen = onOpen;
  ws.onmessage = (e)=>handleMsg(JSON.parse(e.data));
  ws.onclose = ()=>info('انقطع الاتصال. أعد المحاولة.');
}

function send(obj){ ws?.send(JSON.stringify(obj)); }

function handleMsg(msg){
  if(msg.type === 'room_created'){
    roomId = msg.roomId;
    me = 1;
    showShare();
    info('تم إنشاء الغرفة. أرسل الرابط لصديقك.');
    roomLabel.textContent = `Room: ${roomId}`;
  }
  if(msg.type === 'start'){
    lobbyScreen.style.display = 'none';
    gameScreen.style.display = 'block';
    if(!me) me = 2; // المنضم
    state = msg.state;
    if(!roomId) roomId = getRoom();
    roomLabel.textContent = `Room: ${roomId}`;
    drawBoard();
    updateTurn(state.turn);
    status('بدأت اللعبة! اللاعب 1 يبدأ.');
  }
  if(msg.type === 'state'){
    state = msg.state;
    drawBoard();
    if(msg.winner){
      canRoll = false;
      status(`اللاعب ${msg.winner} فاز! 🎉`);
      updateTurn(null);
    }
  }
  if(msg.type === 'turn') updateTurn(msg.turn);
  if(msg.type === 'info') info(msg.message);
  if(msg.type === 'error') alert(msg.message);
}

function getRoom(){
  const params = new URLSearchParams(location.search);
  return roomId || params.get('room')?.toUpperCase() || '';
}

function showShare(){
  const link = `${location.origin}/?room=${roomId}`;
  shareLink.value = link;
  shareBox.style.display = 'block';
}

function updateTurn(turn){
  if(!turn){ turnLabel.textContent=''; renderDice(1,true); return; }
  turnLabel.textContent = `دور اللاعب: ${turn}`;
  canRoll = (turn === me);
  renderDice(1, !canRoll);
}

function status(t){ statusText.textContent = t; }
function info(t){ statusText.textContent = t; }

// رسم اللوحة
function drawBoard(){
  const cssSize = Math.min(window.innerWidth - 24, 480);
  const dpr = window.devicePixelRatio || 1;
  board.style.width = cssSize + 'px';
  board.style.height = cssSize + 'px';
  board.width = Math.round(cssSize * dpr);
  board.height = Math.round(cssSize * dpr);

  const N = 10;
  const pad = 12 * dpr;
  const size = board.width - pad * 2;
  const cell = size / N;

  bctx.clearRect(0,0,board.width,board.height);
  bctx.fillStyle = '#fff';
  bctx.fillRect(0,0,board.width,board.height);

  for(let r=0;r<N;r++){
    for(let c=0;c<N;c++){
      if((r+c)%2===0){
        bctx.fillStyle = '#f0f4ff';
        bctx.fillRect(pad + c*cell, pad + r*cell, cell, cell);
      }
    }
  }

  bctx.strokeStyle = '#c6d2ff';
  bctx.lineWidth = 1;
  for(let i=0;i<=N;i++){
    bctx.beginPath();
    bctx.moveTo(pad + i*cell, pad);
    bctx.lineTo(pad + i*cell, pad + size);
    bctx.moveTo(pad, pad + i*cell);
    bctx.lineTo(pad + size, pad + i*cell);
    bctx.stroke();
  }

  bctx.fillStyle = '#93a3c7';
  bctx.font = `${10*dpr}px system-ui, Arial`;
  bctx.textAlign = 'left';
  bctx.textBaseline = 'top';
  for(let n=1;n<=100;n++){
    const {x,y} = numToXY(n, pad, cell);
    bctx.fillText(String(n), x+2, y+2);
  }

  drawToken(state.positions[1]||0, '#ef4444', pad, cell);
  drawToken(state.positions[2]||0, '#22c55e', pad, cell);

  if(state.last){
    const map = { ladder:'سلم ⬆️', snake:'ثعبان ⬇️', move:'تحرك', no_move:'لا حركة' };
    status(`آخر حركة: لاعب ${state.last.player} — ${map[state.last.action]||''} (النرد: ${state.last.roll})`);
  }
}

function numToXY(n, pad, cell){
  if(n<=0) return { x: pad - cell, y: pad + 9*cell };
  const row = Math.floor((n-1)/10);
  const colInRow = (n-1)%10;
  const fromBottom = 9 - row;
  const col = (row%2===0) ? colInRow : (9-colInRow);
  const x = pad + col*cell;
  const y = pad + fromBottom*cell;
  return { x, y };
}

function drawToken(n, color, pad, cell){
  const {x, y} = numToXY(n, pad, cell);
  const cx = x + cell/2, cy = y + cell/2;
  const r = Math.min(cell, cell) * 0.32;
  bctx.beginPath();
  bctx.arc(cx, cy, r, 0, Math.PI*2);
  bctx.fillStyle = color;
  bctx.fill();
  bctx.lineWidth = 2;
  bctx.strokeStyle = '#1e293b';
  bctx.stroke();
}

// النرد (Canvas) باللمس
function setupDice(){
  renderDice(1, true);
  dice.addEventListener('click', tryRoll);
  dice.addEventListener('touchend', (e)=>{ e.preventDefault(); tryRoll(); }, { passive:false });
}

function tryRoll(){
  if(!canRoll) return;
  canRoll = false;
  animateDiceRoll(()=> send({ type:'roll_request' }));
}

function renderDice(face=1, disabled=false){
  const w = dice.width, h = dice.height;
  dctx.clearRect(0,0,w,h);
  dctx.fillStyle = disabled ? '#e5e7eb' : '#ffffff';
  roundRect(dctx, 10,10, w-20,h-20, 20, true, false);
  dctx.strokeStyle = '#111827';
  dctx.lineWidth = 4;
  roundRect(dctx, 10,10, w-20,h-20, 20, false, true);
  dctx.fillStyle = '#111827';
  const dots = diceDots(face);
  const cx = (x)=>10 + (w-20)*x;
  const cy = (y)=>10 + (h-20)*y;
  dots.forEach(([x,y])=>{ dctx.beginPath(); dctx.arc(cx(x), cy(y), Math.min(w,h)*0.05, 0, Math.PI*2); dctx.fill(); });
}

function animateDiceRoll(done){
  let t=10;
  const id = setInterval(()=>{
    const f = Math.floor(Math.random()*6)+1;
    renderDice(f, true);
    if(--t===0){ clearInterval(id); done(); }
  },70);
}

function diceDots(face){
  const map = {
    1:[[0.5,0.5]],
    2:[[0.25,0.25],[0.75,0.75]],
    3:[[0.25,0.25],[0.5,0.5],[0.75,0.75]],
    4:[[0.25,0.25],[0.75,0.25],[0.25,0.75],[0.75,0.75]],
    5:[[0.25,0.25],[0.75,0.25],[0.5,0.5],[0.25,0.75],[0.75,0.75]],
    6:[[0.25,0.25],[0.75,0.25],[0.25,0.5],[0.75,0.5],[0.25,0.75],[0.75,0.75]],
  };
  return map[face] || map[1];
}

function roundRect(ctx, x,y,w,h,r, fill, stroke){
  ctx.beginPath();
  ctx.moveTo(x+r,y);
  ctx.arcTo(x+w,y, x+w,y+h, r);
  ctx.arcTo(x+w,y+h, x,y+h, r);
  ctx.arcTo(x,y+h, x,y, r);
  ctx.arcTo(x,y, x+w,y, r);
  if(fill) ctx.fill();
  if(stroke) ctx.stroke();
}
