// Lume • receitas independentes em RGB de tela, sem dependências externas.
const library = new Map((await (await fetch(new URL('./presets.json',import.meta.url))).json()).map(p=>[p.id,p]));
export const adjustments=[];
function section(group, controls){
 for(const [key,label,min=-1,max=1] of controls)
  adjustments.push({group,key,label,min,max,step:.01,default:0});
}
section('Luz',[['exposure','Exposição (EV)',-2,2],['brightness','Brilho'],['contrast','Contraste'],['lights','Realces'],['shadows','Sombras'],['black','Ponto preto'],['fade','Desbotar',0]]);
section('Cor',[['saturation','Saturação'],['warmth','Temperatura'],['tint','Matiz verde / magenta'],['vibrance','Vivacidade'],['hue','Rotação de cor'],['sepia','Sépia',0]]);
section('Detalhe',[['grain','Grão',0],['blur','Desfoque',0],['clarity','Nitidez',0],['glow','Difusão',0],['vignette','Vinheta',0],['aberration','Dispersão',0],['dust','Poeira',0]]);
const channels=['Vermelho','Laranja','Amarelo','Verde','Azul','Roxo'];
channels.forEach((name,i)=>section('HSL '+name,[['h'+i,'Matiz'],['s'+i,'Saturação'],['l'+i,'Luminosidade']]));
const surface=()=>document.createElement('canvas');
const buf=surface();
function context(el,w,h){
 if(el.width!==w||el.height!==h){el.width=w;el.height=h}
 const ctx=el.getContext('2d',{willReadFrequently:true});
 ctx.clearRect(0,0,w,h);return ctx;
}
const clamp=(x)=>Math.min(1,Math.max(0,x));
const lutCache=new Map();
function sample(table,r,g,b,c){
 const x=r*(16/255),y=g*(16/255),z=b*(16/255);
 const i=Math.min(x|0,15),j=Math.min(y|0,15),k=Math.min(z|0,15);
 const u=x-i,v=y-j,w=z-k,a=((i*17+j)*17+k)*3+c;
 const plane=n=>(table[n]*(1-w)+table[n+3]*w)*(1-v)+(table[n+51]*(1-w)+table[n+54]*w)*v;
 return (1-u)*plane(a)+u*plane(a+867);
}
function texture(ctx,W,H,type,opacity,dust,time){
 let seed=31593+Math.floor(time*12),rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const L=Math.min(W,H);
 ctx.save();ctx.globalCompositeOperation='screen';
 if(type==='light'||type==='mist'){
  let g=ctx.createRadialGradient(.06*W,.65*H,0,.06*W,.65*H,.9*W);
  g.addColorStop(0,type==='mist'?'#e6f7ff':'#ffad44');g.addColorStop(1,'transparent');
  ctx.globalAlpha=.68*opacity;ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
 }
 if(type==='frame'||type==='film'){
  ctx.globalCompositeOperation='source-over';ctx.globalAlpha=opacity;ctx.strokeStyle=type==='film'?'#150f0c':'#f8f0de';ctx.lineWidth=L*(type==='film'?.035:.08);ctx.strokeRect(0,0,W,H);
 }
 if(type==='stars'||type==='bokeh'){
  for(let n=0;n<38;n++){
   let x=rand()*W,y=rand()*H,r=L*(.003+.025*rand());
   ctx.globalAlpha=opacity*(.3+.65*rand());ctx.fillStyle='white';ctx.beginPath();
   if(type==='stars')for(let j=0;j<8;j++){let a=j*Math.PI/4,R=j%2?.17*r:r;ctx.lineTo(x+R*Math.cos(a),y+R*Math.sin(a))}
   else {ctx.globalAlpha*=.25;ctx.arc(x,y,2.2*r,0,2*Math.PI)}
   ctx.fill();
  }
 }
 ctx.fillStyle='#fff6de';
 for(let n=0;n<dust*550;n++){
  ctx.globalAlpha=rand()*.75;let r=(.25+rand()*1.5)*L/600;ctx.fillRect(rand()*W,rand()*H,r,r*(rand()>.95?24:1));
 }
 ctx.restore();
}
export function render(ctx,source,x,y,w,h,settings={},time=0){
 const W=Math.max(1,Math.round(w)),H=Math.max(1,Math.round(h)),p=library.get(settings.preset);
 const strength=p?clamp(settings.intensity??1):0,values=settings.values||{};
 if(!strength&&!Object.values(values).some(Boolean)){ctx.drawImage(source,x,y,w,h);return}
 const f=p?.recipe||{},m=k=>(values[k]||0)+(f[k]||0)*strength;
 const style=strength?f.style:'none',C=context(buf,W,H),size=Math.min(W,H);
 const blur=m('blur'),glow=m('glow'),sharp=m('clarity');
 C.save(); if(blur>0)C.filter='blur('+blur*size*.015+'px)';
 C.drawImage(source,0,0,W,H);C.restore();
 if(glow>0||style==='zoom'){
  C.save();C.globalCompositeOperation='screen';C.globalAlpha=clamp(glow*.65+Number(style==='zoom')*.15*strength);
  C.filter='blur('+size*.022+'px)';let d=style==='zoom'?.085:0;
  C.drawImage(source,-W*d,-H*d,W*(1+2*d),H*(1+2*d));C.restore();
 }
 const frame=C.getImageData(0,0,W,H),out=frame.data;
 const dis=Math.round((m('aberration')+(style==='prism'?.6*strength:0))*W*.018);
 const src=dis||sharp||['glitch','mirror','vhs'].includes(style)?out.slice():out;
 const E=2**m('exposure'),gain=1+m('contrast'),sat=1+m('saturation'),warm=m('warmth')*42,tint=m('tint')*31;
 const bright=m('brightness')*70,hi=m('lights')*70,lo=m('shadows')*70,black=m('black')*54;
 const vign=m('vignette'),grain=m('grain')*64,fade=m('fade'),vib=m('vibrance'),sep=m('sepia');
 const useHSL=channels.some((_,i)=>values['h'+i]||values['s'+i]||values['l'+i]),centers=[0,30,60,120,220,285];
 let seed=1701+Math.round(time*24),table;
 if(p?.cube&&strength){
  if(!lutCache.has(p.id))lutCache.set(p.id,Uint8Array.from(atob(p.cube),s=>s.charCodeAt(0)));
  table=lutCache.get(p.id);
 }
 for(let row=0;row<H;row++){
  let shift=style==='glitch'&&Math.sin((row*40/H|0)*13+time*5)>.73?Math.round(W*.045*strength):0;
  for(let col=0;col<W;col++){
   let ix=style==='mirror'&&col>W/2?W-1-col:col;
   let n=4*(row*W+col),coord=(ix+shift)%W,j=4*(row*W+coord);
   let r=src[j+(coord+dis<W?4*dis:0)]??src[j],g=src[j+1],b=src[j+2-(coord>=dis?4*dis:0)]??src[j+2];
   if(table){
    const a=r,d=g,e=b;
    r+=strength*(sample(table,a,d,e,0)-a);g+=strength*(sample(table,a,d,e,1)-d);b+=strength*(sample(table,a,d,e,2)-e);
   }
   if(sharp&&col>0&&col<W-1&&row>0&&row<H-1){
    const high=k=>sharp*(src[k]-(src[k-4]+src[k+4]+src[k-W*4]+src[k+W*4])*.25)*2;
    r+=high(j);g+=high(j+1);b+=high(j+2);
   }
   let Y=.2126*r+.7152*g+.0722*b,l=Y/255,range=Math.max(r,g,b)-Math.min(r,g,b);
   let S=sat+vib*(1-range/255),rot=m('hue')*Math.PI,light=0;
   if(useHSL&&range){
    const top=Math.max(r,g,b),hue=(360+60*(top===r?(g-b)/range:top===g?(b-r)/range+2:(r-g)/range+4))%360;
    for(let k=0;k<6;k++){
     let delta=Math.abs(hue-centers[k]),mask=clamp(1-Math.min(delta,360-delta)/(k<3?32:67))*clamp(range/38);
     S+=mask*values['s'+k]||0;rot+=mask*values['h'+k]||0;light+=mask*values['l'+k]*66||0;
    }
   }
   if(rot){
    const a=Math.cos(rot),b1=Math.sin(rot),u=r-Y,v=b-Y;
    r=Y+a*u-b1*v;b=Y+a*v+b1*u;g=(Y-.2126*r-.0722*b)/.7152;
   }
   const noise=grain*((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296-.5);
   let delta=lo*(1-l)**2+hi*l*l+bright+black*(1-l)**3+light;
   let radial=((col/W-.5)**2+(row/H-.5)**2)*2;
   let A=(1-vign*radial*.88)*(1-fade*.34),B=noise+fade*49;
   if(style==='vhs')B+=strength*9*Math.sin(row*2);
   if(style==='halftone')B+=strength*32*Math.sin(col*360/size)*Math.cos(row*360/size);
   const tone=(v,add)=>(((Y+(v-Y)*S)*E-127.5)*gain+127.5+delta+add)*A+B;
   r=tone(r,warm+tint*.3+sep*33);g=tone(g,-tint+sep*6);b=tone(b,-warm+tint*.3-sep*37);
   if(p?.id==='f139'){r+=(255-2*r)*strength;g+=(255-2*g)*strength;b+=(255-2*b)*strength}
   if(style==='poster'){r+=strength*(Math.round(r/43)*43-r);g+=strength*(Math.round(g/43)*43-g);b+=strength*(Math.round(b/43)*43-b)}
   out[n]=r;out[n+1]=g;out[n+2]=b;
  }
 }
 C.putImageData(frame,0,0);texture(C,W,H,style,strength,m('dust'),time);
 finish(C,style,W,H,strength,time);ctx.drawImage(buf,x,y,w,h);
}
function finish(C,style,W,H,amount,time){
 if(!amount)return;
 const L=Math.min(W,H);
 C.save();C.globalAlpha=amount;
 const snap=()=>{const img=surface();img.width=W;img.height=H;img.getContext('2d').drawImage(C.canvas,0,0);return img};
 if(style==='confetti'){
  for(let i=0;i<75;i++){
   let x=((i*.618+time*.04)%1)*W,y=((i*.791+time*(.13+i%5*.03))%1)*H;
   C.save();C.translate(x,y);C.rotate(3.6*i+time*2);C.fillStyle=['#fda64e','#e67b32','#ffc652','#ffd78b'][i%4];
   C.globalAlpha*=.39+.18*(i%4);C.filter='blur('+L*(i%4)*.002+'px)';C.fillRect(0,0,L*(i%6+1)*.003,L*.044);C.restore();
  }
 }else if(style==='instant'||style==='label'){
  const img=snap();C.fillStyle='#d8d5d1';C.fillRect(0,0,W,H);
  if(style==='label'){C.filter='grayscale(1) blur('+L*.026+'px)';C.drawImage(img,-W*.1,-H*.1,W*1.2,H*1.2);C.filter='none'}
  C.save();C.translate(.5*W,H*(style==='label'?.5:.455));if(style==='instant')C.rotate(.085);
  C.drawImage(img,-W*.406,-H*.406,W*.812,H*.812);C.restore();
  if(style==='label'){C.fillStyle='#161616';C.fillRect(W*.39,H*.771,W*.22,L*.079);C.fillStyle='white';C.textAlign='center';C.font='bold '+L*.033+'px sans-serif';C.fillText('ADVISORY',.5*W,.771*H+.05*L)}
 }else if(style==='cover'){
  C.fillStyle='#fff';C.font=L*.206+'px Georgia';C.textAlign='center';C.fillText('LUME',W*.5,H*.164,W*.96);
  C.font='bold '+L*.033+'px sans-serif';C.fillText('EDITORIAL',W*.16,H*.9);
  for(let i=0;i<29;i++)C.fillRect(W*(.74+i*.007),H*.86,L*(i%3+1)*.0019,H*.058);
 }else if(style==='vhs'){
  C.font='bold '+L*.047+'px monospace';C.fillStyle='#fff';C.fillText('PLAY ▶',W*.7,H*.135);
 }else if(style==='ghost'||style==='wrap'){
  C.globalCompositeOperation='screen';C.globalAlpha*=.32;
  const img=snap();C.filter='blur('+L*.008+'px)';
  if(style==='ghost')C.drawImage(img,W*.037*Math.cos(time*2),-H*.022,W,H);
  else for(let i=0;i<40;i++)C.drawImage(img,i*W/40,0,W/40,H,(i+.5*Math.sin(i))*W/40,0,W/40+2,H);
 }
 C.restore();
}
