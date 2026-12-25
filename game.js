
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const canvas = $('world');
  const ctx = canvas.getContext('2d', { alpha: false });
  const N = 25;
  let W = 0, H = 0, dpr = 1, tile = 24, originX = 0, originY = 0;
  let day = .445, running = true, last = performance.now(), worldClock = 0;
  let mouseDown = false, lastMine = 0, soundOn = false, toastTimer;
  let digCell = null, pointer = { x: 0, y: 0 }, keys = {}, touchMove = { x: 0, z: 0 };
  let selected = 0, woodCollected = 0;
  const inventory = [
    { name: 'Grass', top: '#82c96e', left: '#599b57', right: '#6eae5c', count: 8 },
    { name: 'Dirt', top: '#b88a5b', left: '#805b40', right: '#9a7049', count: 8 },
    { name: 'Stone', top: '#b9c3b6', left: '#79877e', right: '#96a396', count: 5 },
    { name: 'Wood', top: '#c58b54', left: '#805437', right: '#a66e42', count: 0 },
    { name: 'Leaves', top: '#61a964', left: '#397c50', right: '#4d9358', count: 0 }
  ];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const map = Array.from({ length: N }, (_, z) => Array.from({ length: N }, (_, x) => {
    const r = Math.hypot((x - 12) / 11.8, (z - 12) / 11.8);
    if (r > 1 || (r > .88 && Math.sin(x * 2.4 + z) > .25)) return null;
    const h = Math.max(0, Math.round((1 - r) * 4 + Math.sin(x * .75) * .45 + Math.cos(z * .6) * .4));
    return { h, top: r > .79 ? 'sand' : (h > 4 && (x + z) % 11 === 0 ? 'stone' : 'grass') };
  }));
  const trees = [ [7,7],[17,7],[6,14],[18,15],[11,19],[15,11] ].map(([x,z],i) => ({x:x+.5,z:z+.5,h:(map[z]?.[x]?.h||2),cut:false,variant:i%3}));
  const flowers = [];
  for (let z=3; z<N-3; z++) for (let x=3; x<N-3; x++) {
    const c=map[z][x]; if(c?.top==='grass' && (x*17+z*13)%37===0) flowers.push({x:x+.5,z:z+.5,color:['#fff0c1','#e9a6a7','#f9f8e6'][(x+z)%3]});
  }
  const player = { x: 12.5, z: 12.5, hop: 0, hopV: 0, moving: false, facing: 1 };
  const particles = [];
  function resize(){
    const r=canvas.getBoundingClientRect(); W=Math.max(1,r.width); H=Math.max(1,r.height); dpr=Math.min(2,window.devicePixelRatio||1);
    canvas.width=Math.round(W*dpr); canvas.height=Math.round(H*dpr); ctx.setTransform(dpr,0,0,dpr,0,0);
    tile=clamp(Math.min(W/(N+5),H/(N*.58+5)),15,34); originX=W/2; originY=H*.49;
  }
  function project(x,y,z){return {x:originX+(x-z)*tile*.5,y:originY+(x+z-N)*tile*.25-y*tile*.48};}
  function poly(points,fill,stroke=null,line=1){ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);for(let i=1;i<points.length;i++)ctx.lineTo(points[i].x,points[i].y);ctx.closePath();ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=line;ctx.stroke();}}
  function paletteAt(t){
    const daylight=clamp((Math.sin(t*Math.PI*2-Math.PI/2)+.18)/1.08,0,1);
    const night=1-daylight;
    return {daylight,night,sky:night?'#263c59':(t<.3||t>.7?'#efb58a':'#93d3dc'),water:night?'#355a70':'#71bdc6',grass:night?'#526e59':'#78b968',shade:night?'#304d47':'#518c56',sunY:t};
  }
  function skyAndSea(p,dt){
    const g=ctx.createLinearGradient(0,0,0,H);g.addColorStop(0,p.sky);g.addColorStop(1,p.night?'#71869a':'#d6e8cd');ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
    const horizon=H*.57;ctx.fillStyle=p.water;ctx.fillRect(0,horizon,W,H-horizon);
    ctx.globalAlpha=.16;ctx.strokeStyle=p.night?'#b9d1d1':'#efffe2';ctx.lineWidth=1;
    for(let i=0;i<18;i++){const y=horizon+((i*37+worldClock*.012)%Math.max(1,H-horizon));const x=(i*93+Math.sin(worldClock*.0005+i)*55)%W;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+18+(i%4)*8,y);ctx.stroke();}ctx.globalAlpha=1;
    if(p.night){for(let i=0;i<48;i++){const x=(i*197+31)%W,y=(i*83+19)%(H*.55);ctx.globalAlpha=.25+.45*(.5+.5*Math.sin(worldClock*.002+i));ctx.fillStyle='#fff5cd';ctx.fillRect(x,y,1.5,1.5);}ctx.globalAlpha=1;}
    const celestialX=W*(.13+day*.74), arc=Math.sin(day*Math.PI);
    ctx.fillStyle=p.night?'#f4edcf':'#fff1c1';ctx.globalAlpha=.8;ctx.beginPath();ctx.arc(celestialX,H*(.34-.18*arc),p.night?13:18,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;
    for(let i=0;i<4;i++){let x=((i*287+worldClock*.006)%(W+150))-75,y=H*(.15+(i%3)*.1);ctx.globalAlpha=p.night?.12:.35;ctx.fillStyle='#f8ffff';ctx.beginPath();ctx.ellipse(x,y,26,7,0,0,Math.PI*2);ctx.ellipse(x+19,y-5,17,9,0,0,Math.PI*2);ctx.fill();}ctx.globalAlpha=1;
  }
  function drawTerrain(p){
    const order=[];for(let z=0;z<N;z++)for(let x=0;x<N;x++)if(map[z][x])order.push({x,z,c:map[z][x]});order.sort((a,b)=>(a.x+a.z)-(b.x+b.z));
    for(const {x,z,c} of order){const y=c.h,a=project(x,y,z),b=project(x+1,y,z),d=project(x+1,y,z+1),e=project(x,y,z+1);const colors=c.top==='sand'?['#d9c58d','#aa956c','#c3ad7d']:c.top==='stone'?['#aab4aa','#76847b','#8e9a8f']:[p.grass,p.shade,p.grass];
      const below=(xx,zz)=>map[zz]?.[xx]?.h??-1;
      if(below(x,z-1)<y)poly([a,b,{x:b.x,y:b.y+(y-below(x,z-1))*tile*.48},{x:a.x,y:a.y+(y-below(x,z-1))*tile*.48}],colors[1]);
      if(below(x+1,z)<y)poly([b,d,{x:d.x,y:d.y+(y-below(x+1,z))*tile*.48},{x:b.x,y:b.y+(y-below(x+1,z))*tile*.48}],colors[2]);
      poly([a,b,d,e],colors[0],p.night?'#ffffff0d':'#315c3c24',.6);
    }
  }
  function drawTrees(p){for(const t of trees){if(t.cut)continue;const base=project(t.x,t.h,t.z),w=tile*.31,h=tile*.48;ctx.fillStyle='#805438';ctx.fillRect(base.x-w*.24,base.y-h*.7,w*.48,h*.75);const yy=base.y-h*1.35;ctx.fillStyle=p.night?'#477652':['#368b54','#438f51','#4c9858'][t.variant];ctx.fillRect(base.x-w,yy,w*2,h*1.15);ctx.fillRect(base.x-w*.72,yy-h*.46,w*1.44,h*.55);ctx.fillStyle='#ffffff18';ctx.fillRect(base.x-w*.65,yy+3,w*.48,4);}}
  function drawFlowers(p){for(const f of flowers){const q=project(f.x,map[Math.floor(f.z)][Math.floor(f.x)].h+.03,f.z);ctx.fillStyle='#487e4a';ctx.fillRect(q.x,q.y-5,1.4,6);ctx.fillStyle=p.night?'#f3ddb0':f.color;ctx.beginPath();ctx.arc(q.x,q.y-6,2.4,0,Math.PI*2);ctx.fill();}}
  function drawPlayer(p){const c=map[Math.floor(player.z)]?.[Math.floor(player.x)];const q=project(player.x,c?.h||1,player.z);const hop=Math.max(0,player.hop)*tile*.4;ctx.fillStyle='#173b3438';ctx.beginPath();ctx.ellipse(q.x,q.y+2, tile*.17,tile*.08,0,0,Math.PI*2);ctx.fill();ctx.fillStyle='#e7b888';ctx.fillRect(q.x-tile*.105,q.y-tile*.55-hop,tile*.21,tile*.2);ctx.fillStyle='#4b7772';ctx.fillRect(q.x-tile*.14,q.y-tile*.36-hop,tile*.28,tile*.32);ctx.fillStyle='#344d46';ctx.fillRect(q.x-tile*.12,q.y-tile*.05-hop,tile*.09,tile*.15);ctx.fillRect(q.x+tile*.03,q.y-tile*.05-hop,tile*.09,tile*.15);ctx.fillStyle='#253d38';ctx.fillRect(q.x+(player.facing>0?tile*.035:-tile*.075),q.y-tile*.49-hop,tile*.03,tile*.03);}
  window.addEventListener('resize',resize);resize();
  function drawHover(p){if(!digCell)return;const {x,z}=digCell,c=map[z]?.[x];if(!c)return;const a=project(x,c.h+.02,z),b=project(x+1,c.h+.02,z),d=project(x+1,c.h+.02,z+1),e=project(x,c.h+.02,z+1);ctx.save();ctx.globalAlpha=.74;poly([a,b,d,e],'rgba(255,255,255,.14)','#f8ffe9',1.25);ctx.restore();}
  function hitCell(mx,my){let chosen=null,best=Infinity;for(let z=0;z<N;z++)for(let x=0;x<N;x++){const c=map[z][x];if(!c)continue;const q=project(x+.5,c.h,z+.5),dx=Math.abs(mx-q.x)/(tile*.51),dy=Math.abs(my-q.y)/(tile*.27),score=dx+dy;if(score<=1.2&&score<best){best=score;chosen={x,z,c};}}return chosen;}
  function hitTree(mx,my){let best=null,score=Infinity;for(const tree of trees){if(tree.cut)continue;const q=project(tree.x,tree.h+1.2,tree.z);const d=Math.hypot((mx-q.x)*.8,my-q.y);if(d<Math.max(14,tile*.4)&&d<score){score=d;best=tree;}}return best;}
  function puff(x,y,count=7,colorValue='#c9e6ac'){for(let i=0;i<count;i++)particles.push({x,y,vx:(Math.random()-.5)*.11,vy:-.04-Math.random()*.12,life:.45+Math.random()*.5,color:colorValue,size:2+Math.random()*4});}
  function showToast(message){const el=$('toast');el.textContent=message;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),1750);}
  function hitAt(mx,my,place=false){const tree=hitTree(mx,my);if(tree&&!place){tree.cut=true;woodCollected+=3;inventory[3].count+=3;const q=project(tree.x,tree.h+1,tree.z);puff(q.x,q.y,16,'#c79862');showToast('+'+3+' WOOD · '+(woodCollected>=6?'JOURNAL COMPLETE':'NICE, SOME WOOD'));updateQuest();renderHotbar();return;}
    const hit=hitCell(mx,my);if(!hit){if(place)showToast('GET CLOSER TO A BLOCK');return;}const {x,z,c}=hit;
    if(place){const item=inventory[selected];if(item.count<=0){showToast('OUT OF '+item.name.toUpperCase());return;}if(c.h>=8){showToast('THAT BLOCK IS PRETTY HIGH');return;}c.h++;c.top=['grass','dirt','stone','wood','leaves'][selected];item.count--;puff(project(x+.5,c.h,z+.5).x,project(x+.5,c.h,z+.5).y,5,'#d7f0c4');showToast(item.name.toUpperCase()+' PLACED');renderHotbar();}
    else{if(c.h<=-1){showToast('SOLID ROCK — CAN’T DIG DEEPER');return;}const pos=project(x+.5,c.h,z+.5);const material=c.top==='sand'?1:(c.h<1?2:0);inventory[material].count++;c.h--;if(c.h<=1)c.top='dirt';puff(pos.x,pos.y,7,material===2?'#aab4aa':'#b38b62');showToast(material===2?'+1 STONE':'+1 DIRT');renderHotbar();}
  }
  function updateQuest(){const n=Math.min(woodCollected,6);$('questProgress').style.width=(n/6*100)+'%';$('questCount').textContent=n+' / 6';$('questCheck').textContent=n>=6?'✓':'·';if(n>=6){$('questCheck').style.background='#b8edc3';$('questCheck').style.color='#244a3a';}}
  function renderHotbar(){const root=$('hotbar');root.innerHTML='';inventory.forEach((item,i)=>{const slot=document.createElement('button');slot.className='slot'+(i===selected?' active':'');slot.setAttribute('aria-label',(i+1)+' '+item.name+' '+item.count);slot.innerHTML='<span class="slot-number">'+(i+1)+'</span><span class="block-icon" style="--top:'+item.top+';--left:'+item.left+';--right:'+item.right+'"><em></em></span><span class="slot-count">'+item.count+'</span>';slot.addEventListener('click',()=>selectSlot(i));root.appendChild(slot);});}
  function selectSlot(i){selected=(i+inventory.length)%inventory.length;renderHotbar();}
  function renderClock(){const h=day*24,hh=Math.floor(h),mm=Math.floor((h-hh)*60);$('clock').textContent=String(hh).padStart(2,'0')+':'+String(mm).padStart(2,'0');$('timeFill').style.width=(day*100)+'%';$('timeKnob').style.left=(day*100)+'%';const night=day<.15||day>.84,twilight=(day>.14&&day<.3)||(day>.68&&day<.86);$('weatherIcon').textContent=night?'☾':twilight?'◒':'☀';$('weatherText').textContent=night?'MOONLIT QUIET':twilight?'GOLDEN HOUR':'CLEAR SKIES';}
  function drawParticles(dt){for(let i=particles.length-1;i>=0;i--){const a=particles[i];a.x+=a.vx*tile*dt*.06;a.y+=a.vy*tile*dt*.06;a.life-=dt/900;if(a.life<=0){particles.splice(i,1);continue;}ctx.globalAlpha=clamp(a.life,0,1);ctx.fillStyle=a.color;ctx.fillRect(a.x,a.y,a.size,a.size);}ctx.globalAlpha=1;}
  function update(dt){worldClock+=dt;if(running)day=(day+dt/180000)%1;let dx=0,dz=0;if(keys.KeyW||keys.ArrowUp)dz-=1;if(keys.KeyS||keys.ArrowDown)dz+=1;if(keys.KeyA||keys.ArrowLeft)dx-=1;if(keys.KeyD||keys.ArrowRight)dx+=1;dx+=touchMove.x;dz+=touchMove.z;const mag=Math.hypot(dx,dz);if(mag){dx/=Math.max(1,mag);dz/=Math.max(1,mag);const speed=dt*.0034;const nx=clamp(player.x+dx*speed,1.2,23.8),nz=clamp(player.z+dz*speed,1.2,23.8);const cell=map[Math.floor(nz)]?.[Math.floor(nx)];if(cell){player.x=nx;player.z=nz;player.moving=true;player.facing=dx<0?-1:1;}else player.moving=false;}else player.moving=false;if(player.hop>0||player.hopV>0){player.hop+=player.hopV*dt*.006;player.hopV-=dt*.000018;if(player.hop<=0){player.hop=0;player.hopV=0;}}
    $('coords').textContent=String(Math.floor(player.x)).padStart(2,'0')+', '+String(Math.floor(player.z)).padStart(2,'0');renderClock();}
  function frame(now){const dt=Math.min(45,now-last);last=now;update(dt);const p=paletteAt(day);skyAndSea(p,dt);drawTerrain(p);drawTrees(p);drawFlowers(p);drawPlayer(p);drawHover(p);drawParticles(dt);requestAnimationFrame(frame);}
  renderHotbar();updateQuest();renderClock();requestAnimationFrame(frame);

  canvas.addEventListener('pointermove',e=>{const r=canvas.getBoundingClientRect();pointer.x=e.clientX-r.left;pointer.y=e.clientY-r.top;digCell=hitCell(pointer.x,pointer.y);});
  canvas.addEventListener('pointerleave',()=>{digCell=null;});
  canvas.addEventListener('pointerdown',e=>{e.preventDefault();const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;if(e.button===2){hitAt(x,y,true);return;}if(e.button===0){hitAt(x,y,false);lastMine=performance.now();mouseDown=true;}});
  canvas.addEventListener('pointerup',()=>mouseDown=false);canvas.addEventListener('contextmenu',e=>e.preventDefault());
  window.addEventListener('keydown',e=>{if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();keys[e.code]=true;if(/^Digit[1-5]$/.test(e.code))selectSlot(Number(e.code.slice(5))-1);if(e.code==='Space'&&player.hop===0)player.hopV=.048;if(e.code==='Escape')closeHelp();});
  window.addEventListener('keyup',e=>{keys[e.code]=false;});
  canvas.addEventListener('wheel',e=>{e.preventDefault();selectSlot(selected+(e.deltaY>0?1:-1));},{passive:false});
  $('pauseCycle').addEventListener('click',()=>{running=!running;$('pauseCycle').textContent=running?'Ⅱ':'▶';showToast(running?'THE DAY DRIFTS ON':'TIME IS TAKING A BREATHER');});
  const timeTrack=document.querySelector('.time-track');let draggingTime=false;function setTimeFromPointer(e){const r=timeTrack.getBoundingClientRect();day=clamp((e.clientX-r.left)/r.width,0,1);renderClock();}timeTrack.addEventListener('pointerdown',e=>{draggingTime=true;timeTrack.setPointerCapture(e.pointerId);setTimeFromPointer(e);});timeTrack.addEventListener('pointermove',e=>{if(draggingTime)setTimeFromPointer(e);});timeTrack.addEventListener('pointerup',()=>draggingTime=false);
  document.querySelectorAll('.slot').forEach(()=>{});
  $('helpBtn').addEventListener('click',openHelp);$('closeHelp').addEventListener('click',closeHelp);$('gotIt').addEventListener('click',closeHelp);$('helpModal').addEventListener('click',e=>{if(e.target===$('helpModal'))closeHelp();});
  function openHelp(){$('helpModal').classList.add('open');$('helpModal').setAttribute('aria-hidden','false');}function closeHelp(){$('helpModal').classList.remove('open');$('helpModal').setAttribute('aria-hidden','true');}
  $('soundBtn').addEventListener('click',()=>{soundOn=!soundOn;$('soundBtn').style.opacity=soundOn?'1':'.65';showToast(soundOn?'A LITTLE AMBIENCE, COMING SOON':'SOUND OFF');});
  document.querySelectorAll('[data-move]').forEach(button=>{const dirs={up:[0,-1],down:[0,1],left:[-1,0],right:[1,0]},set=(v)=>{touchMove.x+=dirs[button.dataset.move][0]*v;touchMove.z+=dirs[button.dataset.move][1]*v;};button.addEventListener('pointerdown',e=>{e.preventDefault();button.setPointerCapture(e.pointerId);set(1);});button.addEventListener('pointerup',()=>set(-1));button.addEventListener('pointercancel',()=>set(-1));});
  $('touchMine').addEventListener('pointerdown',e=>{e.preventDefault();const q=project(player.x, (map[Math.floor(player.z)]?.[Math.floor(player.x)]?.h||1)+.3,player.z);hitAt(q.x,q.y,false);});
  $('touchPlace').addEventListener('pointerdown',e=>{e.preventDefault();const q=project(player.x,(map[Math.floor(player.z)]?.[Math.floor(player.x)]?.h||1),player.z);hitAt(q.x,q.y,true);});
  $('touchHop').addEventListener('pointerdown',e=>{e.preventDefault();if(player.hop===0)player.hopV=.048;});
  window.addEventListener('blur',()=>{keys={};touchMove={x:0,z:0};});
})();
