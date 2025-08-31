const http = require('http');
const express = require('express');
const { WebSocketServer } = require('ws');
const app = express();
app.use(express.static('public'));
const server = http.createServer(app);
const wss = new WebSocketServer({ server });
const PORT = process.env.PORT || 8080;
const rooms = new Map(), wsInfo = new Map();
const ladders = {2:38,7:14,8:31,15:26,21:42,28:84,36:44,51:67,71:91,78:98};
const snakes = {16:6,46:25,49:11,62:19,64:60,74:53,89:68,92:88,95:75,99:80};
function genRoomId(){const c='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';return Array.from({length:6},()=>c[Math.floor(Math.random()*c.length)]).join('');}
function send(ws,o){try{ws.send(JSON.stringify(o));}catch{}}
function broadcast(id,o){const r=rooms.get(id);if(!r)return;r.players.forEach(p=>p&&send(p,o));}
function sync(id){const r=rooms.get(id);if(!r)return;broadcast(id,{type:'state',state:r.state});broadcast(id,{type:'turn',turn:r.state.turn});}
function createRoom(ws){const id=genRoomId();rooms.set(id,{players:[ws,null],state:{positions:{1:0,2:0},turn:1,last:null,started:false}});wsInfo.set(ws,{roomId:id,playerNo:1});send(ws,{type:'room_created',roomId:id});}
function joinRoom(ws,id){const r=rooms.get(id);if(!r)return send(ws,{type:'error',message:'الغرفة غير موجودة'});if(r.players[1])return send(ws,{type:'error',message:'الغرفة ممتلئة'});r.players[1]=ws;wsInfo.set(ws,{roomId:id,playerNo:2});r.state.started=true;broadcast(id,{type:'start',roomId:id,state:r.state});broadcast(id,{type:'info',message:'بدأت اللعبة! اللاعب 1 يبدأ.'});sync(id);}
function rollFor(id,p){const r=rooms.get(id);if(!r)return;const st=r.state;if(st.turn!==p)return;const roll=Math.floor(Math.random()*6)+1;let pos=st.positions[p];if(pos+roll<=100){pos+=roll;if(ladders[pos]){pos=ladders[pos];st.last={player:p,roll,action:'ladder'};}else if(snakes[pos]){pos=snakes[pos];st.last={player:p,roll,action:'snake'};}else{st.last={player:p,roll,action:'move'};}}else{st.last={player:p,roll,action:'no_move'};}st.positions[p]=pos;if(pos===100){broadcast(id,{type:'state',state:st,winner:p});broadcast(id,{type:'info',message:`اللاعب ${p} فاز!`});return;}if(roll!==6)st.turn=st.turn===1?2:1;broadcast(id,{type:'state',state:st});broadcast(id,{type:'turn',turn:st.turn});}
wss.on('connection',ws=>{ws.on('message',raw=>{let d;try{d=JSON.parse(raw);}catch{return;}if(d.type==='create_room')return createRoom(ws);if(d.type==='join_room')return joinRoom(ws,d.roomId);if(d.type==='roll_request'){const i=wsInfo.get(ws);if(!i)return;return rollFor(i.roomId,i.playerNo);}if(d.type==='request_sync'){const i=wsInfo.get(ws);if(!i)return;return sync(i.roomId);}});ws.on('close',()=>{const i=wsInfo.get(ws);if(!i)return;const {roomId,pn}=i;wsInfo.delete(ws);const r=rooms.get(roomId);if(r){broadcast(roomId,{type:'info',message:`اللاعب ${pn} غادر. تم إنهاء الغرفة.`});rooms.delete(roomId);}});});
server.listen(PORT,'0.0.0.0',()=>console.log(`HTTP+WS running on port ${PORT}`));
