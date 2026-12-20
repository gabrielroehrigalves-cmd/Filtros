import {render, adjustments} from './engine.js';

const localMode=document.documentElement.dataset.engine==='local';
let bridge, previewId=0;
const $ = q => document.querySelector(q);
const el = (tag, content, props = {}) => {
  const e = document.createElement(tag);
  if (content != null) e.textContent = content;
  return Object.assign(e, props);
};
const button = (content, onclick, className='') => el('button',content,{onclick,className});
const group = (className,...children) => {
  const e = el('div',null,{className});
  e.append(...children);
  return e;
};
const icon = name => `<svg class="icon" aria-hidden="true"><use href="icons.svg#${name}"/></svg>`;
document.querySelectorAll('[data-icon]').forEach(b=>{
  b.insertAdjacentHTML('afterbegin',icon(b.dataset.icon));
  if (!b.textContent.trim()) b.setAttribute('aria-label', b.title);
});
const canvas = $('#preview'), player = $('.timeline'), controls = $('#controls'), panel = $('#options');
const dialog = $('#dialog');
const assets = new Map(), cards = $('#cards'), thumbnail = el('canvas');
let source, name, current, video, editing='Filters', selected=-1, compare=false, zoom=1;
let past=[], future=[], drag, toastTimer, presets=[], activeGroup='', playframe, category='', busy=false;
const defaults = () => ({
  preset:'', options:{}, intensity:1, values:Object.fromEntries(adjustments.map(a=>[a.key,a.default])),
  angle:0, mirror:false, aspect:0, scale:1, dx:0, dy:0, layers:[],
  start:0,end:0,speed:1,volume:1
});
const sname = () => (name||'Lume').replace(/\.[a-z0-9]+$/i,'').slice(0,120);
const meter = n => (Number(n)||0).toFixed(2).replace(/\.?0+$/,'');
const sourceSize = () => [source.videoWidth||source.naturalWidth||source.width,source.videoHeight||source.naturalHeight||source.height];
const selectedPreset = () => presets.find(p=>p.id===current.preset);
function say(message) {
  const t=$('#toast');
  t.textContent=message;t.hidden=false;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>t.hidden=true,4300);
}
function report(err) {console.error(err);say(err.message||'Não foi possível concluir.');}
function modal(title,...children) {
  $('dialog h2').textContent=title;
  panel.replaceChildren(...children);
  if (!dialog.open) dialog.showModal();
}
$('#close').onclick=()=>dialog.close();
function inputFile(file) {
  return new Promise((resolve,reject)=>{
    const f=new FileReader();
    f.onerror=()=>reject(new Error('Arquivo ilegível.'));
    f.onload=()=>resolve(f.result);
    f.readAsDataURL(file);
  });
}
function download(blob, ext) {
  if(!blob) throw new Error('O navegador não conseguiu gerar o arquivo.');
  const link=el('a',null,{href:URL.createObjectURL(blob),download:sname()+'-lume.'+ext});
  link.click();setTimeout(()=>URL.revokeObjectURL(link.href),60000);
}
async function image(url) {
  if(url!=='./demo.svg'&&!/^data:image\/[\w.+-]+;base64,/i.test(url)) throw new Error('Imagem incompatível.');
  const im=new Image();im.src=url;
  await im.decode();return im;
}
function verifyState(s,duration) {
  const valid=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
  const fail=()=>{throw new Error('O arquivo contém parâmetros de projeto inválidos.');};
  if(!Array.isArray(s.layers)||s.layers.length>200||!valid(s.intensity,0,1)||
    !valid(s.dx,-1,1)||!valid(s.dy,-1,1)||!valid(s.scale,1,4)||
    ![0,90,180,270].includes(s.angle)||!(s.aspect===0||valid(s.aspect,.1,10))||
    typeof s.mirror!=='boolean'||typeof s.preset!=='string'||
    !valid(s.volume,0,1)||![.5,.75,1,1.5,2].includes(s.speed)||
    !valid(s.start,0,duration)||!valid(s.end,s.start,duration)||
    (duration&&s.end===s.start))fail();
  for(const a of adjustments)if(!valid(s.values[a.key],a.min,a.max))fail();
  for(const l of s.layers){
    if(!l||!valid(l.x,0,1)||!valid(l.y,0,1)||!valid(l.opacity,0,1)||
      !valid(l.size,.01,1.2)||!valid(l.angle,-180,180)||
      typeof l.text!=='string'||l.text.length>1024||(l.src&&typeof l.src!=='string'))fail();
  }
}
async function load(data='./demo.svg', filename='Verão', saved={}) {
  const isVideo=/^data:video\/[\w.+-]+;base64,/i.test(data);
  let item;
  if(isVideo) {
    item=el('video',null,{playsInline:true,preload:'auto'});
    await new Promise((ok,fail)=>{
      item.onloadeddata=ok;item.onerror=()=>fail(new Error('Vídeo incompatível com o navegador.'));
      item.src=data;
    });
    if(!Number.isFinite(item.duration)) {
      item.currentTime=1e9;
      await new Promise(resolve=>{item.onseeked=resolve;});
      item.currentTime=0;
    }
  } else item=await image(data);
  const fresh=defaults();
  fresh.end=isVideo ? item.duration:0;
  const state={...fresh,...saved,values:{...fresh.values,...saved.values}};
  verifyState(state,fresh.end);
  const stickers=await Promise.all(state.layers.filter(l=>l.src).map(async l=>[l.src,await image(l.src)]));
  pause();
  assets.clear();for (const [url,im] of stickers) assets.set(url,im);
  source=item;video=isVideo;name=filename;current=state;
  selected=state.layers.length-1;past=[];future=[];zoom=1;
  drag=null;category='';$('#search').value='';
  player.hidden=!video;
  $('#filename').textContent=name;
  if(video){source.onseeked=()=>{if(!busy&&source===item){draw();updateTime();}};source.currentTime=current.start;}
  thumbnail.width=92;thumbnail.height=115;
  const [w,h]=sourceSize(), f=Math.max(92/w,115/h);
  thumbnail.getContext('2d').drawImage(item,(92-f*w)/2,(115-f*h)/2,w*f,h*f);
  sync();show('Filters');
}
function history() {
  $('#undo').disabled=!past.length;
  $('#redo').disabled=!future.length;
}
function remember() {
  past.push(structuredClone(current));
  if(past.length>60)past.shift();
  future=[];
  history();
  compare=false;
}
function restore(from,to) {
  if(!from.length||busy)return;
  to.push(current);current=from.pop();
  drag=null;selected=current.layers.length-1;
  sync();show(editing);
}
function sync() {
  compare=false;
  if(video) {
    source.playbackRate=current.speed;source.volume=current.volume;
    $('#position').min=current.start;$('#position').max=current.end;
    if(source.currentTime<current.start||source.currentTime>current.end)source.currentTime=current.start;
    updateTime();
  }
  history();zoomTo(zoom);draw();syncCatalog();
}
$('#undo').onclick=()=>restore(past,future);
$('#redo').onclick=()=>restore(future,past);
$('#reset').onclick=()=>{
  remember();
  current=defaults();if(video) current.end=source.duration;
  selected=-1;sync();show(editing);
};
$('#compare').onclick=()=>{compare=!compare;draw();};
function zoomTo(n){
  zoom=Math.min(4,Math.max(0.25,n));$('#zoom').textContent=Math.round(100*zoom)+'%';
  canvas.style.transform=`scale(${zoom})`;
}
$('#zoom').onclick=()=>zoomTo(1);
$('#plus').onclick=()=>zoomTo(zoom+.25);
$('#minus').onclick=()=>zoomTo(zoom-.25);

function dimensions(limit,even=false) {
  const [w,h]=sourceSize(), odd=current.angle%180!==0;
  const a=current.aspect ? (odd?1/current.aspect:current.aspect) : w/h;
  const width=Math.min(w,h*a)/current.scale;
  const height=width/a, f=Math.min(1,limit/Math.max(width,height));
  const rounded=n=>even?Math.max(2,Math.round(n*f/2)*2):Math.max(1,Math.round(n*f));
  return odd?[rounded(height),rounded(width)]:[rounded(width),rounded(height)];
}
async function paint(target,limit,original=false,even=false) {
  const preview=target===canvas, token=preview?++previewId:0;
  const item=selectedPreset();
  let processed=null;
  if(localMode && !original && item?.local && current.intensity>0){
    try{
      bridge??=await import('./bridge.js');
      const result=await bridge.process(source,item,current,limit,video,!preview,video?source.currentTime:0);
      if(!result || (preview && token!==previewId))return;
      processed=result.frame;
      const status=$('#status');
      status.textContent=result.warnings.length?'WebGL parcial':'WebGL local';
      status.title=result.warnings.join(' • ');
    }catch(err){
      if(!preview)throw new Error('O motor local falhou. Exportação interrompida.');
      if(token!==previewId)return;
      $('#status').textContent='Alternativo';
      $('#status').title=String(err);
      console.warn(err);
    }
  }
  const [W,H]=dimensions(limit,even);
  if(target.width!==W||target.height!==H){target.width=W;target.height=H;}
  const ctx=target.getContext('2d'), [sw,sh]=sourceSize(), odd=current.angle%180!==0;
  const w=odd?H:W, h=odd?W:H, ratio=Math.max(w/sw,h/sh)*current.scale;
  const rw=sw*ratio,rh=sh*ratio;
  const left=-rw/2+(w-rw)*current.dx*.5,top=-rh/2+(h-rh)*current.dy*.5;
  ctx.clearRect(0,0,W,H);
  ctx.save();ctx.translate(W/2,H/2);ctx.rotate(current.angle*Math.PI/180);
  if(current.mirror)ctx.scale(-1,1);
  if(original)ctx.drawImage(source,left,top,rw,rh);
  else render(ctx,processed||source,left,top,rw,rh,processed?{...current,preset:''}:current,video?source.currentTime:0);
  ctx.restore();
  if(original)return;
  for(const l of current.layers){
    ctx.save();ctx.translate(l.x*W,l.y*H);ctx.rotate(l.angle*Math.PI/180);
    ctx.globalAlpha=l.opacity;
    const sz=l.size*Math.min(W,H);
    if(l.src) {
      const im=assets.get(l.src);
      const iw=sz,ih=sz*im.height/im.width;
      ctx.drawImage(im,-iw/2,-ih/2,iw,ih);
    } else {
      ctx.font=`${l.bold?'bold ':''}${sz}px ${l.font}`;
      ctx.fillStyle=l.color;ctx.textAlign='center';ctx.textBaseline='middle';
      if(l.shadow){ctx.shadowBlur=sz*.1;ctx.shadowColor='#0009';ctx.shadowOffsetY=sz*.05;}
      const lines=l.text.split('\n');
      lines.forEach((t,i)=>ctx.fillText(t,0,(i-(lines.length-1)/2)*sz*1.15));
    }
    ctx.restore();
  }
}
function draw(){
  if(!source)return;
  $('#compare').setAttribute('aria-pressed',String(compare));
  $('#compare').classList.toggle('active',compare);
  const [w,h]=dimensions(8192);
  $('#size').textContent=`${w} × ${h}`;
  paint(canvas,video?960:1400,compare).catch(report);
}
function point(e) {
  const b=canvas.getBoundingClientRect();return [(e.clientX-b.left)/b.width,(e.clientY-b.top)/b.height];
}
canvas.onpointerdown=e=>{
  if(compare||!current.layers.length)return;
  const [x,y]=point(e);
  const W=canvas.width,H=canvas.height,ctx=canvas.getContext('2d');
  const hit=current.layers.findLastIndex(l=>{
    const dx=(x-l.x)*W,dy=(y-l.y)*H,a=l.angle*Math.PI/180;
    const px=dx*Math.cos(a)+dy*Math.sin(a),py=dy*Math.cos(a)-dx*Math.sin(a);
    const sz=l.size*Math.min(W,H),tol=Math.min(W,H)*.02;
    if(l.src){
      const im=assets.get(l.src);
      return Math.abs(px)<=sz/2+tol&&Math.abs(py)<=sz*im.height/im.width/2+tol;
    }
    ctx.save();ctx.font=(l.bold?'bold ':'')+sz+'px '+l.font;
    const lines=l.text.split('\n');
    const width=Math.max(...lines.map(t=>ctx.measureText(t).width));
    ctx.restore();
    return Math.abs(px)<=width/2+tol&&Math.abs(py)<=sz*lines.length*.575+tol;
  });
  if(hit<0)return;
  selected=hit;const l=current.layers[hit];
  drag={x:x-l.x,y:y-l.y};remember();canvas.setPointerCapture(e.pointerId);
  // Mudar o painel só após o gesto evita deslocar a prévia em telas compactas.
};
canvas.onpointermove=e=>{
  if(!drag||!current.layers[selected])return;
  const [x,y]=point(e),l=current.layers[selected];
  l.x=Math.max(0,Math.min(1,x-drag.x));l.y=Math.max(0,Math.min(1,y-drag.y));draw();
};
canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=()=>{
  if(drag){drag=null;show('text');}
};

const observer=new IntersectionObserver(entries=>{
  for(const entry of entries){
    if(!entry.isIntersecting)continue;
    const t=entry.target;observer.unobserve(t);
    if(!t.isConnected)continue;
    const c=t.getContext('2d');
    if(!t.dataset.preset)c.drawImage(thumbnail,0,0);
    else render(c,thumbnail,0,0,92,115,{...defaults(),preset:t.dataset.preset},0);
  }
},{root:cards,rootMargin:'60px'});
const params=button('Parâmetros',()=>{
 const item=selectedPreset();
 if(!item?.local)return;
 const options=current.options;
 const inputs=[];
 for(const c of item.local.controles){
  if(c.tipo==='oculto')continue;
  if(options[c.id]===undefined)options[c.id]=c.padrao;
  if(c.tipo==='slider')inputs.push(slider(c.nome,options,c.id,c.min,c.max,.001));
  else if(c.tipo==='chave'||c.tipo==='opcao'){
   const select=el('select');
   for(const v of (c.opcoes||['Desligado','Ligado']))select.append(el('option',String(v)));
   select.selectedIndex=Number(options[c.id]);
   select.onchange=()=>{remember();options[c.id]=c.tipo==='chave'?!!select.selectedIndex:select.selectedIndex;draw();};
   inputs.push(group('row',el('span',c.nome),select));
  }else if(c.tipo==='texto'){
   const input=el('input',null,{value:options[c.id]||'',maxLength:160});
   input.onchange=()=>{remember();options[c.id]=input.value;draw();};
   inputs.push(group('row',el('span',c.nome),input));
  }else inputs.push(el('p',c.nome+' · '+String(c.padrao)));
 }
 modal(item.local.nome,...inputs,button('Restaurar parâmetros',()=>{remember();current.options={};dialog.close();draw();}));
});
params.id='params';params.hidden=true;
document.querySelector('.strength .row').append(params);
function syncCatalog(){
  const p=selectedPreset();
  $('#activePreset').textContent=p?.name||'Original';
  $('#status').textContent=p?.status||'';
  $('#percent').textContent=Math.round(current.intensity*100)+'%';
  $('#amount').value=current.intensity*100;
  $('#amount').disabled=!p;
  $('#status').title='';
  $('#params').hidden=!p?.local;
  for(const b of cards.children){
    if(!b.matches('button'))continue;
    b.classList.toggle('active',b.dataset.id===current.preset);
    b.setAttribute('aria-pressed',String(b.dataset.id===current.preset));
  }
}
const normalize=s=>s.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
const tags=p=>p.categories?.length?p.categories:[p.category];
function catalog() {
  observer.disconnect();cards.replaceChildren();
  const term=normalize($('#search').value.trim());
  const items=presets.filter(p=>p.group===editing&&(!category||tags(p).includes(category))&&normalize(p.name).includes(term));
  $('#count').textContent=items.length;
  if(!items.length)cards.append(el('p','Nenhum resultado.'));
  else for(const p of [{name:'Original',id:'',status:''},...items]) {
    const t=el('canvas',null,{width:92,height:115});t.dataset.preset=p.id;
    const card=button(null,()=>{
      remember();current.preset=p.id;current.options={};current.intensity=1;
      syncCatalog();draw();
    },'card');
    card.dataset.id=p.id;card.title=p.name;
    card.append(t,el('span',p.name),el('small',p.status));
    cards.append(card);observer.observe(t);
  }
  cards.scrollTop=0;cards.scrollLeft=0;syncCatalog();
}
$('#search').oninput=catalog;
$('#categories').addEventListener('wheel',e=>{
  if(!e.deltaY||e.deltaX||e.ctrlKey)return;
  const row=e.currentTarget;
  if(row.scrollWidth>row.clientWidth){row.scrollLeft+=e.deltaY;e.preventDefault();}
},{passive:false});
function bindRange(input,apply){
  let changed=false;
  input.oninput=()=>{if(!changed){remember();changed=true;}apply(+input.value);draw();};
  input.onchange=()=>changed=false;
}
bindRange($('#amount'),v=>{current.intensity=v/100;syncCatalog();});
function slider(title,obj,key,min,max,step,after=()=>{}) {
  const l=el('label',title,{className:'slider'});
  const value=el('output',meter(obj[key]));
  const input=el('input',null,{type:'range',min,max,step,value:obj[key]});
  l.append(value,input);
  bindRange(input,v=>{obj[key]=v;value.textContent=meter(v);after(v);});
  return l;
}
function action(title,fn,active=false) {
  return button(title,()=>{remember();fn();sync();show(editing);},active?'active':'');
}
function addLayer(text,src) {
  if(current.layers.length>=200)return say('Este projeto já tem 200 camadas.');
  remember();
  current.layers.push({text,src,x:.5,y:.5,angle:0,size:src ? .3 : .1,opacity:1,font:'sans-serif',color:'#ffffff',bold:true,shadow:true});
  selected=current.layers.length-1;
  show('text');draw();
}
function show(which) {
  const switched=editing!==which;editing=which;
  let title;
  document.querySelectorAll('[data-panel]').forEach(b=>{
    const on=which===b.dataset.panel;
    b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));
    if(on)title=b.textContent.trim();
  });
  $('h1').textContent=title;
  const isCatalog=which==='Filters'||which==='Effects';
  $('#catalog').hidden=!isCatalog;$('#count').hidden=!isCatalog;controls.hidden=isCatalog;
  controls.replaceChildren();
  if(isCatalog){
    if(switched){category='';$('#search').value='';}
    $('#search').placeholder='Buscar '+title.toLowerCase();
    const categories=[...new Set(presets.filter(p=>p.group===which).flatMap(tags).filter(Boolean))];
    $('#categories').replaceChildren(...['',...categories].map(c=>button(c||'Todos',e=>{
      category=c;
      for(const b of $('#categories').children)b.classList.toggle('active',b===e.currentTarget);
      catalog();
    },category===c?'active':'')));
    catalog();
  }
  if(which==='adjust'){
    const groups=[...new Set(adjustments.map(a=>a.group||'Geral'))];
    activeGroup ||= groups[0];
    controls.append(group('chips',...groups.map(g=>button(g,()=>{activeGroup=g;show('adjust');},activeGroup===g?'active':''))));
    const items=adjustments.filter(a=>(a.group||'Geral')===activeGroup);
    for(const a of items)controls.append(slider(a.label,current.values,a.key,a.min,a.max,a.step||1));
    controls.append(action('Zerar grupo',()=>items.forEach(a=>current.values[a.key]=a.default)));
  }
  if(which==='crop'){
    const formats=[['Livre',0],['1:1',1],['4:5',.8],['9:16',9/16],['16:9',16/9],['3:2',1.5]];
    controls.append(el('h3','Proporção'),group('chips',...formats.map(([t,n])=>action(t,()=>current.aspect=n,current.aspect===n))),
      slider('Ampliação',current,'scale',1,4,.01),slider('Horizontal',current,'dx',-1,1,.01),slider('Vertical',current,'dy',-1,1,.01),
      group('row',action('Girar 90°',()=>current.angle=(current.angle+90)%360),action('Espelhar',()=>current.mirror=!current.mirror,current.mirror)));
  }
  if(which==='text')layerTools();
  if(which==='collage')collageTools();
  if(which==='video')videoTools();
}
document.querySelectorAll('[data-panel]').forEach(b=>b.onclick=()=>show(b.dataset.panel));

function layerTools(){
  controls.append(group('row',button('+ Texto',()=>addLayer('Seu texto')),button('+ Imagem',()=>$('#sticker').click())),
    group('chips',...['★','♥','✿','✨','☀️','🌈','⚡','🔥'].map(c=>button(c,()=>addLayer(c)))),
    el('p','Arraste uma camada na prévia para posicioná-la.'));
  if(!current.layers.length)return;
  controls.append(group('chips',...current.layers.map((l,i)=>button(l.src?'Imagem '+(i+1):l.text.slice(0,12)||'Texto',()=>{
    selected=i;show('text');
  },i===selected?'active':''))));
  const l=current.layers[selected];if(!l)return;
  if(!l.src){
    const box=el('textarea',null,{value:l.text,placeholder:'Digite seu texto',maxLength:1024,rows:3});
    box.onfocus=()=>remember();box.oninput=()=>{
      l.text=box.value;
      controls.querySelector('.chips button.active').textContent=l.text.slice(0,12)||'Texto';
      draw();
    };
    const color=el('input',null,{type:'color',value:l.color,title:'Cor do texto'});
    color.onpointerdown=()=>remember();color.oninput=()=>{l.color=color.value;draw();};
    const font=el('select',null,{title:'Fonte'});
    for(const [value,label] of [['sans-serif','Sem serifa'],['serif','Serifada'],['monospace','Mono'],['cursive','Cursiva']])font.add(new Option(label,value,false,value===l.font));
    font.onchange=()=>{remember();l.font=font.value;draw();};
    controls.append(box,group('row',color,font),group('row',action('Negrito',()=>l.bold=!l.bold,l.bold),action('Sombra',()=>l.shadow=!l.shadow,l.shadow)));
  }
  controls.append(slider('Tamanho',l,'size',.01,1.2,.01),slider('Rotação',l,'angle',-180,180,1),
    slider('Opacidade',l,'opacity',0,1,.01),
    group('row', action('Trazer à frente',()=>{current.layers.push(...current.layers.splice(selected,1));selected=current.layers.length-1;}),
    action('Remover',()=>{current.layers.splice(selected,1);selected=current.layers.length-1;})));
}
$('#sticker').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;e.target.value='';
  try{const src=await inputFile(file);assets.set(src,await image(src));addLayer('',src);}catch(err){report(err);}
};
let columns=2, gap=12;
function collageTools() {
  controls.append(el('p','Monte uma nova imagem com 2 a 12 fotos. Salve o projeto atual antes de substituir a tela.'),
    el('h3','Colunas'),group('chips',...[1,2,3,4].map(n=>button(n,()=>{columns=n;show('collage');},columns===n?'active':''))),
    slider('Espaçamento',{gap},'gap',0,80,1,v=>gap=v),
    button('Escolher fotos',()=>$('#photos').click(),'primary'));
}
$('#photos').onchange=async e=>{
  const files=Array.from(e.target.files);e.target.value='';
  if(files.length<2||files.length>12)return say('Selecione de 2 a 12 fotos.');
  try{
    const cols=Math.min(files.length,columns),rows=Math.ceil(files.length/cols),size=Math.min(800,Math.floor(4800/rows));
    const board=el('canvas',null,{width:cols*size,height:rows*size}),ctx=board.getContext('2d');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,board.width,board.height);
    for(const [i,file] of files.entries()){
      const im=await image(await inputFile(file));
      const row=Math.floor(i/cols);
      const w=board.width/Math.min(cols,files.length-row*cols);
      const targetW=w-gap,targetH=size-gap;
      const f=Math.max(targetW/im.width,targetH/im.height);
      ctx.drawImage(im,(im.width-targetW/f)/2,(im.height-targetH/f)/2,targetW/f,targetH/f,i%cols*w+gap/2,row*size+gap/2,targetW,targetH);
    }
    await load(board.toDataURL(),'Colagem');
  }catch(err){report(err);}
};

function updateTime(){
  $('#position').value=source.currentTime;
  $('#timer').textContent=`${source.currentTime.toFixed(1)} / ${current.end.toFixed(1)} s`;
}
function pause() {
  cancelAnimationFrame(playframe);
  if(video)source.pause();
  $('#play').innerHTML=icon('play');
}
function tick(){
  if(!video||busy)return;
  draw();updateTime();
  if(source.paused||source.currentTime>=current.end)pause();
  else playframe=requestAnimationFrame(tick);
}
$('#play').onclick=async()=>{
  if(!source.paused)return pause();
  if(source.currentTime>=current.end-.02||source.currentTime<current.start)source.currentTime=current.start;
  $('#play').innerHTML=icon('pause');
  await source.play();tick();
};
$('#position').oninput=e=>{
  pause();source.currentTime=+e.target.value;updateTime();
};
function videoTools(){
  if(!video){
    controls.append(el('p','Abra um vídeo para cortar sua duração, mudar a velocidade ou ajustar o volume.'),
      button('Importar vídeo',()=>$('#file').click(),'primary'));
    return;
  }
  const cut=(key,v)=>{
    pause();
    if(key==='start')current.start=Math.min(v,Math.max(0,current.end-.05));
    else current.end=Math.min(source.duration,Math.max(v,current.start+.05));
    source.currentTime=current[key];updateTime();
    $('#position').min=current.start;$('#position').max=current.end;
  };
  const start=slider('Início (s)',current,'start',0,source.duration,.01,v=>cut('start',v));
  const end=slider('Fim (s)',current,'end',0,source.duration,.01,v=>cut('end',v));
  for(const input of [start,end])input.addEventListener('change',()=>show('video'));
  controls.append(el('h3','Intervalo'),start,end,
    el('h3','Velocidade'),group('chips',...[.5,.75,1,1.5,2].map(v=>action(v+'×',()=>current.speed=v,current.speed===v))),
    slider('Volume',current,'volume',0,1,.01,v=>source.volume=v),
    action('Restaurar clipe',()=>Object.assign(current,{speed:1,start:0,end:source.duration,volume:1})));
}
function project(){
  return {name:sname(),filename:name,lume:1,media:source.getAttribute('src'),state:current};
}
async function openProject(p){
  if(p?.lume!==1||typeof p.media!=='string'||typeof p.filename!=='string'||!p.state)throw new Error('Projeto incompatível.');
  await load(p.media,p.filename,p.state);dialog.close();
}
$('#save').onclick=async()=>{
  pause();
  modal('Projetos',el('p','O projeto inclui a mídia, os ajustes e as camadas editáveis.'),
    button('Baixar projeto .lume',()=>{
      download(new Blob([JSON.stringify(project())],{type:'application/json'}),'lume');dialog.close();
    },'primary'),button('Abrir arquivo',()=>{dialog.close();$('#file').click();}));
  try{
    const projects=await (await fetch('./api/projects')).json();
    if(!Array.isArray(projects)||!dialog.open||$('dialog h2').textContent!=='Projetos')return;
    panel.append(button('Salvar no servidor local',async()=>{
      const f=JSON.stringify(project());
      try{
        const result=await fetch('./api/projects',{method:'POST',headers:{'Content-Type':'application/json'},body:f});
        if(!result.ok)throw new Error();
        dialog.close(); say('Projeto salvo localmente.');
      }catch{
        download(new Blob([f],{type:'application/json'}),'lume');dialog.close();say('Servidor indisponível ou projeto grande. Arquivo baixado.');
      }
    }));
    if(projects.length)panel.append(el('h3','Projetos locais'));
    for(const p of projects)panel.append(button(p.name+' · '+new Date(p.updatedAt).toLocaleString('pt-BR'),async()=>{
      try{await openProject(await (await fetch('./api/projects/'+encodeURIComponent(p.id))).json());}catch(err){dialog.close();report(err);}
    }));
  }catch{/* Hospedagem estática permite somente projetos em arquivo. */}
};
$('#open').onclick=()=>$('#file').click();
$('#file').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  e.target.value='';
  try{
    if(/\.(lume|json)$/i.test(file.name))await openProject(JSON.parse(await file.text()));
    else await load(await inputFile(file),file.name);
  }catch(err){report(err);}
};
async function still(format){
  const out=el('canvas');await paint(out,8192);
  const blob=await new Promise(ok=>out.toBlob(ok,format==='png'?'image/png':'image/jpeg',.95));
  download(blob,format);dialog.close();
}
async function encode(mp4){
  if(busy)return;
  pause();busy=true;
  const info=el('p','Preparando…');
  let stream,audio,recording,cancelled=false;
  $('#close').hidden=true;
  modal('Exportando vídeo',info,button('Cancelar',()=>cancelled=true));
  try{
    const item=source;
    if(item.currentTime!==current.start||item.seeking){
      await new Promise(ok=>{item.addEventListener('seeked',ok,{once:true});item.currentTime=current.start;});
    }
    const out=el('canvas');await paint(out,1920,false,true);
    stream=out.captureStream(30);
    const raw=item.captureStream?.().getAudioTracks()[0];
    if(raw&&current.volume>0){
      audio=new AudioContext();
      const gain=audio.createGain(), dest=audio.createMediaStreamDestination();
      gain.gain.value=current.volume;
      audio.createMediaStreamSource(new MediaStream([raw])).connect(gain).connect(dest);
      stream.addTrack(dest.stream.getAudioTracks()[0]);
      await audio.resume();
    }
    const chunks=[];
    const mimeType=['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
    if(!mimeType)throw new Error('Use um navegador compatível com WebM.');
    recording=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:7_000_000});
    recording.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
    const stopped=new Promise((ok,fail)=>{recording.onstop=ok;recording.onerror=e=>fail(e.error);});
    recording.start(500);
    await item.play();
    while(!item.ended&&item.currentTime<current.end&&!cancelled&&!item.paused){
      await paint(out,1920,false,true);
      info.textContent=`${Math.floor(100*(item.currentTime-current.start)/(current.end-current.start))}% · Mantenha a aba aberta`;
      await new Promise(requestAnimationFrame);
    }
    item.pause();recording.stop();await stopped;
    if(cancelled)return;
    const webm=new Blob(chunks,{type:'video/webm'});
    if(mp4){
      info.textContent='Convertendo em MP4…';
      try{
        const response=await fetch('./api/mp4',{method:'POST',headers:{'Content-Type':'video/webm'},body:webm});
        if(!response.ok)throw new Error();
        const result=await response.blob();
        if(!cancelled)download(result,'mp4');
        return;
      }catch{say('Não foi possível converter. O vídeo será salvo em WebM.');}
    }
    if(!cancelled)download(webm,'webm');
  }finally{
    if(recording?.state==='recording')recording.stop();
    stream?.getTracks().forEach(t=>t.stop());audio?.close();
    pause();busy=false;$('#close').hidden=false;dialog.close();draw();updateTime();
  }
}
dialog.oncancel=e=>{if(busy)e.preventDefault();};
$('#export').onclick=async()=>{
  pause();
  const [w,h]=dimensions(8192);
  modal('Exportar',el('p',`${video?'Quadro atual':'Imagem'} · ${w} × ${h} px`),
    group('row',...['png','jpg'].map(format=>button(format.toUpperCase(),()=>still(format).catch(report),'primary'))));
  if(video&&window.MediaRecorder&&canvas.captureStream){
    const [vw,vh]=dimensions(1920,true);
    panel.append(el('p',`Vídeo · ${vw} × ${vh} px · ${meter((current.end-current.start)/current.speed)} s`),
      button('Baixar WebM',()=>encode(false).catch(report),'primary'));
    if(!source.captureStream)panel.append(el('p','Sem suporte de captura de áudio neste navegador.'));
    const parent=panel.lastChild;
    try{
      const service=await (await fetch('./api/status')).json();
      if(service.mp4&&parent.isConnected)panel.append(button('Baixar MP4',()=>encode(true).catch(report)));
    }catch{/* A conversão é opcional. */}
  }
};
window.addEventListener('keydown',e=>{
  if(dialog.open||busy||!source||e.target.matches('input,select,textarea'))return;
  const k=e.key.toLowerCase();
  if(e.ctrlKey||e.metaKey){
    if(k==='z'||k==='y'){e.preventDefault();$(k==='y'||e.shiftKey?'#redo':'#undo').click();}
    if(k==='s'){e.preventDefault();$('#save').click();}
  }else if(k==='b')$('#compare').click();
  else if(k===' '&&video&&!e.target.matches('button')){e.preventDefault();$('#play').click();}
});
async function start(){
  presets=await (await fetch('./presets.json')).json();
  await load();
}
start().catch(report);

