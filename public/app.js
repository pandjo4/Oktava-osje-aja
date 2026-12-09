const socket=io();
const $=id=>document.getElementById(id);
const names=["Sreća","Tuga","Povjerenje","Gađenje","Strah","Bijes","Iščekivanje","Iznenađenje","Ravnodušnost"];
const colors={"Sreća":"#f5cf68","Tuga":"#a9bce0","Povjerenje":"#8fd0b5","Gađenje":"#b5c47b","Strah":"#b5a2df","Bijes":"#e58a78","Iščekivanje":"#efb77a","Iznenađenje":"#8bc9dc","Ravnodušnost":"#c7bbb2"};
const symbols={"Sreća":"☀","Tuga":"☂","Povjerenje":"♡","Gađenje":"◉","Strah":"ϟ","Bijes":"✹","Iščekivanje":"⌛","Iznenađenje":"✦","Ravnodušnost":"◌"};
let state=null,roomCode=null,selected=new Set(),toastTimer=null;
function showScreen(id){document.querySelectorAll(".screen").forEach(x=>x.classList.remove("active"));$(id).classList.add("active");window.scrollTo(0,0)}
function toast(t){$("toast").textContent=t;$("toast").classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>$("toast").classList.remove("show"),2600)}
function name(){return $("playerName").value.trim()||"Igrač"}
function emit(event,data={}){socket.emit(event,data)}
function connectRoom(mode,bots=0){emit("createRoom",{name:name(),mode,bots,difficulty:$("difficulty").value})}
socket.on("connect",()=>{$("connection").textContent="Povezano";$("connection").style.color="var(--green)"});
socket.on("disconnect",()=>{$("connection").textContent="Veza prekinuta";$("connection").style.color="#e58a78"});
socket.on("joined",d=>{roomCode=d.code;$("lobbyCode").textContent=d.code;showScreen("lobby")});
socket.on("leftRoom",()=>{state=null;roomCode=null;showScreen("home")});
socket.on("errorMsg",m=>toast(m));
socket.on("state",s=>{state=s;roomCode=s.code;if(s.status==="lobby")renderLobby();else renderGame()});
$("soloBtn").onclick=()=>connectRoom("solo",3);
$("createBtn").onclick=()=>connectRoom("multi",0);
$("joinBtn").onclick=()=>{const code=$("roomCode").value.trim().toUpperCase();if(!code)return toast("Unesi kod sobe.");emit("joinRoom",{code,name:name()})};
$("roomCode").addEventListener("keydown",e=>{if(e.key==="Enter")$("joinBtn").click()});
$("leaveLobby").onclick=()=>emit("leaveRoom");$("leaveGame").onclick=()=>{if(confirm("Napustiti partiju?"))emit("leaveRoom")};
$("startBtn").onclick=()=>emit("startGame");
$("copyInvite").onclick=$("copyGameInvite").onclick=copyInvite;
function copyInvite(){const url=`${location.origin}/?room=${roomCode}`;navigator.clipboard?.writeText(url).then(()=>toast("Pozivni link je kopiran!")).catch(()=>toast("Kod sobe: "+roomCode))}
function renderLobby(){
 const humans=state.players.length;$("playerCount").textContent=`${humans}/6`;
 $("lobbyPlayers").innerHTML=state.players.map((p,i)=>`<div class="player-row"><div class="avatar">${(p.name||"?").slice(0,1).toUpperCase()}</div><div class="player-meta"><b>${esc(p.name)}</b><small>${p.isBot?"BOT":"IGRAČ"} ${p.connected?"• POVEZAN":""}</small></div>${p.id===state.hostId?'<span class="host-tag">DOMAĆIN</span>':""}</div>`).join("");
 const host=state.myId===state.hostId;$("startBtn").style.display=host?"block":"none";$("startHint").textContent=host?(humans>=2?"Svi su spremni. Pokreni partiju.":"Dodaj još igrača ili pozovi prijatelje."):"Čeka se da domaćin pokrene igru.";
}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function cardHTML(c,i,count){return `<div class="emotion-card ${selected.has(i)?"selected":""}" data-index="${i}" style="background:linear-gradient(145deg,${colors[c]},${colors[c]}d9)"><span class="card-kind">EMOCIJA</span><span class="card-symbol">${symbols[c]}</span><span class="card-name">${c}</span>${count>1?`<span class="card-count">×${count}</span>`:""}</div>`}
function renderGame(){
 if(!state)return;showScreen("game");$("roundNum").textContent=state.round;$("deckCount").textContent=state.deckCount;$("handCount").textContent=state.hand.length;
 const me=state.players.find(p=>p.id===state.myId),turn=state.players[state.current];
 const isMyTurn=turn&&turn.id===state.myId&&state.status==="playing";
 $("turnStatus").textContent=state.status==="finished"?"Partija je završena":isMyTurn?(state.turnPhase==="draw"?"Tvoj potez — izvuci kartu":"Odaberi set ili završi potez"):`Na potezu: ${turn?.name||"—"}`;
 $("opponents").innerHTML=state.players.filter(p=>p.id!==state.myId).map(p=>`<div class="seat ${turn?.id===p.id?"active-turn":""}"><b>${esc(p.name)} ${p.isBot?"🤖":""}</b><small>${p.cardCount} karata ${p.finished?"• GOTOVO":""}</small><div class="mini-cards">${Array.from({length:Math.min(5,p.cardCount)},()=>'<i class="mini-card"></i>').join("")}</div></div>`).join("");
 $("mySeat").innerHTML=`<b>${esc(me?.name||"Ti")} • ${me?.cardCount||0} karata</b><small>${isMyTurn?"TVOJ POTEZ":"TVOJA RUČNA KARTA"}</small>`;
 $("discardTop").outerHTML=state.discardTop?`<div class="discard-top-card" id="discardTop" style="background:${colors[state.discardTop]}">${symbols[state.discardTop]}<br>${state.discardTop}</div>`:`<div class="empty-discard" id="discardTop">ODBAČENE<br>KARTE</div>`;
 $("activityLog").innerHTML=state.log.slice().reverse().map(x=>`<div class="log-entry">${esc(x.text)}</div>`).join("");
 $("ranking").innerHTML=state.players.slice().sort((a,b)=>a.cardCount-b.cardCount).map((p,i)=>`<div class="rank-row"><b class="rank-number">${i+1}</b>${esc(p.name)}<span>${p.cardCount} kar.</span></div>`).join("");
 if(state.status==="finished"){const w=state.players.find(p=>p.id===state.winner);$("winnerBanner").classList.remove("hidden");$("winnerBanner").textContent=`🏆 ${w?.name||"Igrač"} je pobijedio/la! Čestitamo!`;}else $("winnerBanner").classList.add("hidden");
 renderHand(isMyTurn);
 renderDeal(isMyTurn);
}
function renderHand(isMyTurn){
 const hand=state.hand;selected.clear();
 const groups={};hand.forEach(c=>groups[c]=(groups[c]||0)+1);
 $("handCards").innerHTML=hand.length?hand.map((c,i)=>cardHTML(c,i,groups[c])).join(""):'<div class="empty-hand">Nemaš više karata. Ovo izgleda kao pobjeda! 🎉</div>';
 $("handCards").querySelectorAll(".emotion-card").forEach(el=>el.onclick=()=>{const i=Number(el.dataset.index);if(selected.has(i))selected.delete(i);else selected.add(i);el.classList.toggle("selected")});
 $("handActions").innerHTML="";
 if(state.status!=="playing")return;
 if(isMyTurn&&state.turnPhase==="draw"){$("handActions").innerHTML='<button class="primary" id="drawBtn">Izvuci kartu ✦</button>'; $("drawBtn").onclick=()=>emit("draw");}
 else if(isMyTurn){
  $("handActions").innerHTML='<button class="primary" id="playSet">Odbaci odabrani set</button><button class="secondary" id="finishTurn">Završi potez</button><span class="hint">Odaberi najmanje 3 karte iste emocije. Ravnodušnost je džoker.</span>';
  $("playSet").onclick=playSelected;$("finishTurn").onclick=()=>emit("finishTurn");
 }
}
function playSelected(){
 if(selected.size<3)return toast("Odaberi najmanje 3 karte.");
 const chosen=[...selected].map(i=>state.hand[i]),non=chosen.filter(c=>c!=="Ravnodušnost");
 if(!non.length)return toast("Set mora sadržavati barem jednu konkretnu emociju.");
 const counts={};non.forEach(c=>counts[c]=(counts[c]||0)+1);
 const emotion=Object.keys(counts).sort((a,b)=>counts[b]-counts[a])[0];
 const jokers=chosen.filter(c=>c==="Ravnodušnost").length;
 if(chosen.some(c=>c!==emotion&&c!=="Ravnodušnost"))return toast("Set može sadržavati samo jednu emociju i džokere.");
 emit("discardSet",{emotion,jokers,count:chosen.length});
}
function renderDeal(isMyTurn){
 const box=$("dealBox");
 if(state.pendingDeal){
  if(state.pendingDeal.to===state.myId){box.innerHTML=`<p><b>${esc(state.players.find(p=>p.id===state.pendingDeal.from)?.name||"Igrač")}</b> nudi: daje <b>${state.pendingDeal.offered}</b>, traži <b>${state.pendingDeal.requested}</b>.</p><div class="modal-actions"><button class="primary" id="acceptDeal">Prihvati</button><button class="secondary" id="rejectDeal">Odbij</button></div>`;$("acceptDeal").onclick=()=>emit("dealRespond",{accept:true});$("rejectDeal").onclick=()=>emit("dealRespond",{accept:false});}
  else box.innerHTML="<p>Dogovor je poslan. Čeka se odgovor drugog igrača…</p>";
 }else{
  box.innerHTML=`<p>Na svom potezu možeš ponuditi razmjenu emocija drugom igraču.</p><button class="secondary full" id="openDeal" ${!isMyTurn?"disabled":""}>Predloži dogovor</button>`;
  $("openDeal").onclick=openDeal;
 }
}
function openDeal(){
 const targets=state.players.filter(p=>p.id!==state.myId&&!p.isBot);
 if(!targets.length)return toast("Nema drugog igrača za dogovor.");
 const emotions=names.filter(e=>e!=="Ravnodušnost");
 $("modalContent").innerHTML=`<div class="eyebrow">POVJERENJE I BLEF</div><h2>Predloži dogovor</h2><p>Dogovor je razmjena 1 za 1. Možeš blefirati: ako druga strana prihvati, a ti nemaš ponuđenu kartu, ona dobija Gađenje, a ti Strah. Odbijanje nema kaznu.</p><label>Odaberi igrača</label><select id="dealTarget">${targets.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join("")}</select><div class="field-row"><div><label>Dajem</label><select id="dealGive">${emotions.map(e=>`<option>${e}</option>`).join("")}</select></div><div><label>Tražim</label><select id="dealWant">${names.filter(e=>e!=="Ravnodušnost").map(e=>`<option>${e}</option>`).join("")}</select></div></div><div class="modal-actions"><button class="primary" id="sendDeal">Pošalji ponudu</button><button class="secondary" id="cancelDeal">Odustani</button></div>`;
 $("modal").classList.remove("hidden");$("sendDeal").onclick=()=>{emit("dealOffer",{to:$("dealTarget").value,offered:$("dealGive").value,requested:$("dealWant").value});$("modal").classList.add("hidden")};$("cancelDeal").onclick=()=>$("modal").classList.add("hidden");
}
$("rulesBtn").onclick=()=>{ $("modalContent").innerHTML=`<div class="eyebrow">KAKO SE IGRA</div><h2>Pravila emocija</h2><p><b>Cilj:</b> riješi se svih karata ili sakupi svih 8 različitih emocija bez Ravnodušnosti.</p><ol class="rule-list"><li>Svako počinje sa 7 karata.</li><li>Na potezu izvuci jednu kartu.</li><li>Možeš odbaciti jedan set od najmanje 3 iste emocije. Možeš odbaciti 4 ili više; Ravnodušnost mijenja nedostajuće karte.</li><li>Ako izvučeš emociju koju već imaš, dobijaš dodatni Bijes.</li><li>Prvi na rang-listi dobija Sreću, posljednji Tugu.</li><li>Nakon 6. kruga aktivira se Iščekivanje.</li><li>Odbacivanje 6+ karata daje ostalima Iznenađenje.</li><li>Dogovor koji prođe daje Povjerenje oboma; neuspješan dogovor daje Gađenje drugoj strani i Strah ponuđaču.</li></ol><p class="fineprint">Ovo je prva igriva verzija prototipa. Brojevi i balans se mogu mijenjati nakon testiranja.</p>`;$("modal").classList.remove("hidden")};
$("closeModal").onclick=()=>$("modal").classList.add("hidden");$("modal").onclick=e=>{if(e.target===$("modal"))$("modal").classList.add("hidden")};
$("emotionStrip").innerHTML=names.map(n=>`<span class="emotion-chip">${symbols[n]} ${n}</span>`).join("");
const params=new URLSearchParams(location.search);if(params.get("room")){$("roomCode").value=params.get("room").toUpperCase();setTimeout(()=>$("joinBtn").click(),500)}
