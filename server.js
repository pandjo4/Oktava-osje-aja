const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const crypto = require("crypto");
const path = require("path");

const app = express();
const server = http.createServer(app);
const io = new Server(server);
app.use(express.static(path.join(__dirname, "public")));
app.get("/health", (_, res) => res.json({ ok: true }));

const EMOTIONS = ["Sreća","Tuga","Povjerenje","Gađenje","Strah","Bijes","Iščekivanje","Iznenađenje"];
const JOKER = "Ravnodušnost";
const COLORS = {
  "Sreća":"#f5c84c","Tuga":"#7c9acb","Povjerenje":"#65b99a","Gađenje":"#8a9c59",
  "Strah":"#9c86c8","Bijes":"#dc735f","Iščekivanje":"#e49b55","Iznenađenje":"#58a9c5",
  "Ravnodušnost":"#b5a8a0"
};
const rooms = new Map();
const socketRoom = new Map();
const uid = () => crypto.randomBytes(4).toString("hex").toUpperCase();
const shuffle = a => { for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];} return a; };
const clone = x => JSON.parse(JSON.stringify(x));

function makeDeck() {
  const d = [];
  for (const e of EMOTIONS) for(let i=0;i<12;i++) d.push(e);
  for(let i=0;i<4;i++) d.push(JOKER);
  return shuffle(d);
}
function player(id,name,isBot=false,difficulty="normal") {
  return { id, name, isBot, difficulty, hand:[], connected:!isBot, finished:false, rank:null, lastDraw:null, drawCount:0, lastAction:"" };
}
function publicState(room, viewerId) {
  const me = room.players.find(p=>p.id===viewerId);
  return {
    code:room.code, hostId:room.hostId, status:room.status, round:room.round,
    current:room.current, turnPhase:room.turnPhase, turnNumber:room.turnNumber,
    deckCount:room.deck.length, discardTop:room.discard[room.discard.length-1]||null,
    players:room.players.map(p=>({
      id:p.id,name:p.name,isBot:p.isBot,connected:p.connected,cardCount:p.hand.length,
      finished:p.finished,rank:p.rank,lastAction:p.lastAction
    })),
    hand:me ? me.hand : [], myId:viewerId, log:room.log.slice(-12),
    pendingDeal:room.pendingDeal ? {
      id:room.pendingDeal.id,from:room.pendingDeal.from,to:room.pendingDeal.to,
      offered:room.pendingDeal.offered,requested:room.pendingDeal.requested
    } : null,
    winner:room.winner, rules:room.rules
  };
}
function emitRoom(room) {
  for(const p of room.players) if(!p.isBot && p.connected) io.to(p.id).emit("state", publicState(room,p.id));
}
function log(room,msg) {
  room.log.push({text:msg,at:Date.now()});
  if(room.log.length>40) room.log.shift();
}
function rankPlayers(room) {
  const active = room.players.filter(p=>!p.finished);
  active.sort((a,b)=>a.hand.length-b.hand.length);
  active.forEach((p,i)=>p.rank=i+1);
  room.players.filter(p=>p.finished).forEach(p=>p.rank=p.rank||0);
}
function drawCard(room,p) {
  if(!room.deck.length) {
    if(room.discard.length>1) {
      const top=room.discard.pop(); room.deck=shuffle(room.discard); room.discard=[top];
    } else return null;
  }
  const c=room.deck.pop(); p.hand.push(c); p.lastDraw=c; p.drawCount++;
  return c;
}
function addCard(p,c){ p.hand.push(c); }
function endGame(room,p,reason) {
  p.finished=true;
  p.rank=room.players.filter(x=>x.finished).length;
  room.winner=p.id;
  room.status="finished";
  log(room,`🏆 ${p.name} pobjeđuje! ${reason}`);
}
function checkVictory(room,p) {
  if(p.hand.length===0){endGame(room,p,"Riješio/la se svih karata.");return true;}
  const unique=new Set(p.hand.filter(c=>c!==JOKER));
  if(EMOTIONS.every(e=>unique.has(e)) && !p.hand.includes(JOKER)) {
    endGame(room,p,"Skupio/la je svih 8 emocija.");return true;
  }
  return false;
}
function removeSet(room,p,emotion,jokers,count) {
  const matching=p.hand.filter(c=>c===emotion).length;
  const wild=p.hand.filter(c=>c===JOKER).length;
  const total=Number(count)||matching+jokers;
  if(!EMOTIONS.includes(emotion) || jokers<0 || jokers>wild || total<3 || total>matching+jokers) return false;
  if(total-jokers>matching) return false;
  let need=total-jokers;
  for(let i=p.hand.length-1;i>=0 && need>0;i--) if(p.hand[i]===emotion){p.hand.splice(i,1);need--;}
  for(let i=p.hand.length-1;i>=0 && jokers>0;i--) if(p.hand[i]===JOKER){p.hand.splice(i,1);jokers--;}
  room.discard.push(...Array(total).fill(emotion));
  p.lastAction=`Odbacio/la set: ${emotion} (${total})`;
  log(room,`${p.name} odbacuje set od ${total} karte — ${emotion}.`);
  if(total>=6) for(const other of room.players) if(other.id!==p.id&&!other.finished) addCard(other,"Iznenađenje");
  rankPlayers(room);
  return true;
}
function currentPlayer(room){return room.players[room.current];}
function advance(room) {
  if(room.status!=="playing") return;
  let tries=0;
  do { room.current=(room.current+1)%room.players.length; tries++; }
  while(room.players[room.current].finished && tries<room.players.length);
  room.turnPhase="draw";
  room.turnNumber++;
  if(room.turnNumber>1 && (room.turnNumber-1)%room.players.length===0) room.round++;
  const p=currentPlayer(room);
  rankPlayers(room);
  const alive=room.players.filter(x=>!x.finished);
  if(alive.length<=1){ if(alive[0]) endGame(room,alive[0],"Ostao/la je posljednji aktivni igrač."); return; }
  if(p.rank===1) addCard(p,"Sreća");
  if(p.rank===alive.length) addCard(p,"Tuga");
  if(room.round>6) addCard(p,"Iščekivanje");
  p.lastAction="Na potezu je.";
}
function startRoom(room) {
  room.deck=makeDeck(); room.discard=[]; room.round=1; room.turnNumber=1; room.current=0;
  room.status="playing"; room.turnPhase="draw"; room.winner=null; room.pendingDeal=null;
  room.players.forEach(p=>{p.hand=[];p.finished=false;p.rank=null;p.lastDraw=null;p.drawCount=0;p.lastAction=""; for(let i=0;i<7;i++)p.hand.push(room.deck.pop());});
  rankPlayers(room);
  log(room,"Igra je počela. Svako ima 7 karata.");
  const p=currentPlayer(room);
  if(p.rank===1)addCard(p,"Sreća");
  if(p.rank===room.players.length)addCard(p,"Tuga");
  emitRoom(room); scheduleBot(room);
}
function createRoom(host,name,mode="multi",bots=0,difficulty="normal") {
  const code=uid();
  const room={code,hostId:host,players:[],deck:[],discard:[],status:"lobby",round:1,current:0,turnPhase:"draw",turnNumber:1,
    log:[],pendingDeal:null,winner:null,mode,rules:{startHand:7,minSet:3,maxPlayers:6}};
  room.players.push(player(host,name||"Igrač"));
  for(let i=0;i<bots;i++) room.players.push(player("bot_"+uid(),`Bot ${i+1}`,true,difficulty));
  rooms.set(code,room); return room;
}
function findRoom(socket){const code=socketRoom.get(socket.id);return code?rooms.get(code):null;}
function nextTurn(room,p) {
  if(checkVictory(room,p)) {emitRoom(room);return;}
  room.pendingDeal=null;
  advance(room); emitRoom(room); scheduleBot(room);
}
function botTakeTurn(room,p) {
  if(room.status!=="playing"||currentPlayer(room)?.id!==p.id)return;
  if(room.turnPhase==="draw"){
    const drawn=drawCard(room,p);
    if(drawn && p.lastDraw===drawn) log(room,`${p.name} vuče kartu.`);
    // A duplicate emotion draw creates Anger.
    if(drawn && drawn!==JOKER && p.hand.filter(c=>c===drawn).length>=2) {
      addCard(p,"Bijes"); log(room,`${p.name} izvlači duplikat i dobija Bijes.`);
    }
    room.turnPhase="action"; emitRoom(room);
  }
  setTimeout(()=>{
    if(room.status!=="playing"||currentPlayer(room)?.id!==p.id)return;
    const counts={}; p.hand.forEach(c=>counts[c]=(counts[c]||0)+1);
    let choice=null;
    const sorted=EMOTIONS.map(e=>({e,n:counts[e]||0})).sort((a,b)=>b.n-a.n);
    for(const s of sorted){
      const wild=counts[JOKER]||0;
      if(s.n+wild>=3){choice={e:s.e,n:Math.min(4,s.n+wild),j:Math.max(0,Math.min(wild,Math.min(4,s.n+wild)-s.n))};break;}
    }
    if(choice && (p.difficulty==="easy" || Math.random()>(p.difficulty==="hard"?0.05:0.25))) {
      removeSet(room,p,choice.e,choice.j,choice.n);
      if(checkVictory(room,p)){emitRoom(room);return;}
    }
    nextTurn(room,p);
  },p.difficulty==="hard"?650:950);
}
function scheduleBot(room) {
  if(room.status!=="playing")return;
  const p=currentPlayer(room);
  if(p&&p.isBot) setTimeout(()=>botTakeTurn(room,p),500);
}
function cleanDisconnect(socket) {
  const room=findRoom(socket); if(!room)return;
  const p=room.players.find(x=>x.id===socket.id);
  if(p){p.connected=false; log(room,`${p.name} je izgubio/la vezu.`);}
  socketRoom.delete(socket.id);
  emitRoom(room);
}

io.on("connection",socket=>{
  socket.on("createRoom",({name,bots=0,difficulty="normal",mode="multi"}={})=>{
    const room=createRoom(socket.id,name,mode,Math.max(0,Math.min(5,Number(bots)||0)),difficulty);
    socketRoom.set(socket.id,room.code); socket.join(room.code);
    socket.emit("joined",{code:room.code}); emitRoom(room);
  });
  socket.on("joinRoom",({code,name}={})=>{
    const room=rooms.get(String(code||"").trim().toUpperCase());
    if(!room||room.status!=="lobby")return socket.emit("errorMsg","Soba ne postoji ili je igra već počela.");
    if(room.players.length>=6)return socket.emit("errorMsg","Soba je puna (maksimalno 6 igrača).");
    const old=findRoom(socket); if(old)cleanDisconnect(socket);
    room.players.push(player(socket.id,name||"Igrač"));
    socketRoom.set(socket.id,room.code); socket.join(room.code);
    socket.emit("joined",{code:room.code}); emitRoom(room);
    log(room,`${name||"Igrač"} se pridružio/la sobi.`); emitRoom(room);
  });
  socket.on("leaveRoom",()=>{
    const room=findRoom(socket); if(!room)return;
    const p=room.players.find(x=>x.id===socket.id);
    if(room.status==="lobby") room.players=room.players.filter(x=>x.id!==socket.id);
    else if(p){p.connected=false; if(room.status==="playing"&&room.current===room.players.indexOf(p)){log(room,`${p.name} napušta igru; potez je preskočen.`);advance(room);}}
    socket.leave(room.code); socketRoom.delete(socket.id);
    if(!room.players.length)rooms.delete(room.code); else {emitRoom(room);scheduleBot(room);}
    socket.emit("leftRoom");
  });
  socket.on("startGame",()=>{
    const room=findRoom(socket); if(!room)return;
    if(room.hostId!==socket.id)return socket.emit("errorMsg","Samo domaćin može pokrenuti igru.");
    if(room.players.length<2)return socket.emit("errorMsg","Za igru su potrebna najmanje 2 igrača.");
    if(room.status!=="lobby")return;
    startRoom(room);
  });
  socket.on("draw",()=>{
    const room=findRoom(socket),p=room&&currentPlayer(room);
    if(!room||!p||p.id!==socket.id||room.turnPhase!=="draw")return;
    const c=drawCard(room,p);
    if(c && c!==JOKER && p.hand.filter(x=>x===c).length>=2){addCard(p,"Bijes");log(room,`${p.name} izvlači duplikat i dobija Bijes.`);}
    room.turnPhase="action"; log(room,`${p.name} vuče kartu.`); emitRoom(room);
  });
  socket.on("discardSet",({emotion,jokers=0,count=0}={})=>{
    const room=findRoom(socket),p=room&&currentPlayer(room);
    if(!room||!p||p.id!==socket.id||room.turnPhase!=="action")return;
    if(!removeSet(room,p,emotion,Number(jokers)||0,Number(count)||0))return socket.emit("errorMsg","Ne možeš odbaciti taj set. Potrebne su najmanje 3 karte iste emocije (džoker može zamijeniti nedostajuće).");
    if(checkVictory(room,p)){emitRoom(room);return;}
    nextTurn(room,p);
  });
  socket.on("finishTurn",()=>{
    const room=findRoom(socket),p=room&&currentPlayer(room);
    if(!room||!p||p.id!==socket.id||room.turnPhase!=="action")return;
    nextTurn(room,p);
  });
  socket.on("dealOffer",({to,offered,requested}={})=>{
    const room=findRoom(socket),p=room&&currentPlayer(room);
    if(!room||!p||p.id!==socket.id||room.turnPhase!=="action")return;
    const target=room.players.find(x=>x.id===to);
    if(!target||target.id===p.id||target.isBot)return socket.emit("errorMsg","Nevažeći igrač za dogovor.");
    if(!EMOTIONS.includes(offered)||!EMOTIONS.includes(requested))return socket.emit("errorMsg","Odaberi emocije za dogovor.");
    room.pendingDeal={id:uid(),from:p.id,to:target.id,offered,requested};
    log(room,`${p.name} nudi dogovor igraču ${target.name}.`); emitRoom(room);
  });
  socket.on("dealRespond",({accept}={})=>{
    const room=findRoom(socket),d=room&&room.pendingDeal;
    if(!room||!d||d.to!==socket.id)return;
    const from=room.players.find(p=>p.id===d.from),to=room.players.find(p=>p.id===d.to);
    if(!from||!to)return;
    if(accept && from.hand.includes(d.offered) && to.hand.includes(d.requested)){
      from.hand.splice(from.hand.indexOf(d.offered),1);to.hand.splice(to.hand.indexOf(d.requested),1);
      from.hand.push(d.requested);to.hand.push(d.offered);
      addCard(from,"Povjerenje");addCard(to,"Povjerenje");
      log(room,`Dogovor između ${from.name} i ${to.name} je ispunjen. Oboje dobijaju Povjerenje.`);
    } else if(accept) {
      if(!from.hand.includes(d.offered)) { addCard(from,"Strah"); addCard(to,"Gađenje"); log(room,`${from.name} je blefirao/la. ${to.name} dobija Gađenje, a ${from.name} Strah.`); }
      else { addCard(to,"Strah"); addCard(from,"Gađenje"); log(room,`${to.name} nije imao/la traženu kartu. ${from.name} dobija Gađenje, a ${to.name} Strah.`); }
    } else {
      log(room,`${to.name} odbija dogovor. Nema razmjene ni kazne.`);
    }
    room.pendingDeal=null;emitRoom(room);
  });
  socket.on("disconnect",()=>cleanDisconnect(socket));
});

const PORT=process.env.PORT||3000;
server.listen(PORT,"0.0.0.0",()=>console.log(`Emocije server listening on ${PORT}`));
