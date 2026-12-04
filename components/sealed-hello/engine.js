// @ts-nocheck
/* Sealed Hello scene engine: three.js desk, envelope, seal, letter. Generated from the original page; the React page drives it through the returned API. */
import * as THREE from 'three';

export function startEngine(root,hooks={},opts={}){

const $=s=>root.querySelector(s);
let DEAD=false;const _iv=[],_off=[];const every=(f,ms)=>{const t=setInterval(f,ms);_iv.push(t);return t};const on=(t,ev,f)=>{t.addEventListener(ev,f);_off.push(()=>t.removeEventListener(ev,f))};
const emit=()=>{if(!DEAD&&hooks.onChange)hooks.onChange()};
const canvas=$('#c');
let R;
try{R=new THREE.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:new URLSearchParams(location.search).has('at')})}catch(e){$('#load').textContent='This needs WebGL. Open it in a current Chrome, Safari, Edge or Firefox.';throw e}
R.setPixelRatio(Math.min(devicePixelRatio||1,2));
R.outputEncoding=THREE.sRGBEncoding;R.toneMapping=THREE.LinearToneMapping;R.toneMappingExposure=.7;
R.shadowMap.enabled=true;R.shadowMap.type=THREE.PCFShadowMap;
const scene=new THREE.Scene();scene.background=new THREE.Color('#F4F2EB');
const cam=new THREE.PerspectiveCamera(30,1,.4,45);
const RM=matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- motif paths (100x100 box) ---------- */
const INK='#000ECC';
/* ---------- one accent colour → the whole palette (OKLCH) ---------- */
const srgb2lin=c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4,lin2srgb=c=>c<=.0031308?12.92*c:1.055*c**(1/2.4)-.055;
const hex2rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255);
const rgb2hex=a=>'#'+a.map(v=>Math.round(Math.max(0,Math.min(1,v))*255).toString(16).padStart(2,'0')).join('').toUpperCase();
function toOklch(hex){const [r,g,b]=hex2rgb(hex).map(srgb2lin),l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),q=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
 const A=1.9779984951*l-2.428592205*m+.4505937099*q,B=.0259040371*l+.7827717662*m-.808675766*q;return [.2104542553*l+.793617785*m-.0040720468*q,Math.hypot(A,B),Math.atan2(B,A)]}
function oklchLin(L,C,H){const A=C*Math.cos(H),B=C*Math.sin(H),l=(L+.3963377774*A+.2158037573*B)**3,m=(L-.1055613458*A-.0638541728*B)**3,q=(L-.0894841775*A-1.291485548*B)**3;
 return [4.0767416621*l-3.3077115913*m+.2309699292*q,-1.2684380046*l+2.6097574011*m-.3413193965*q,-.0041960863*l-.7034186147*m+1.707614701*q]}
function fromOklch(L,C,H){L=Math.max(0,Math.min(1,L));for(let i=0;i<40;i++){const c=oklchLin(L,C,H);if(c.every(v=>v>=-1e-4&&v<=1.0001))return rgb2hex(c.map(lin2srgb));C*=.9}return rgb2hex(oklchLin(L,0,H).map(lin2srgb))}
const mix=(a,b,t)=>{const A=hex2rgb(a),B=hex2rgb(b);return rgb2hex(A.map((v,i)=>v+(B[i]-v)*t))};
const lum=h=>{const [r,g,b]=hex2rgb(h).map(srgb2lin);return .2126*r+.7152*g+.0722*b},contrast=(a,b)=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
function paletteFrom(hex){hex=hex.toUpperCase();const [l,c,h]=toOklch(hex),paper=mix('#FBFAF6',hex,.015),desk=mix('#F4F2EB',hex,.02);let env=hex,eL=l;while(contrast(env,desk)<1.5&&eL>.3){eL-=.02;env=fromOklch(eL,c,h)}const el=toOklch(env)[0];
 let il=Math.min(l,.45),ink=contrast(hex,paper)>=7?hex:fromOklch(il,c*.8,h);while(contrast(ink,paper)<7&&il>0){il-=.03;ink=fromOklch(il,c*.8,h)}
 let ul=l,ui=hex;while(contrast(ui,'#FFFFFF')<4.5&&ul>0){ul-=.03;ui=fromOklch(ul,c,h)}
 const P={accent:hex,env,envDeep:fromOklch(el-.06,c,h),envFlap:fromOklch(el+.02,c,h),envLight:fromOklch(Math.min(el+.14,.93),c,h),lining:fromOklch(.95,c*.25,h),paper,rule:mix('#E3E2EA',hex,.06),ink,
  seal:(()=>{const ef=fromOklch(el+.02,c,h);let sl=.86,sc=fromOklch(sl,c*.35,h);if(contrast(sc,ef)<1.5){sl=el>.6?.5:.92;sc=fromOklch(sl,c*.35,h)}return sc})(),sealInk:ink,tape:fromOklch(.9,c*.3,h),desk,grid:mix('#D9D7E3',hex,.05),ui,uiText:'#FFFFFF',tint:fromOklch(.96,c*.15,h)};
 P.liningInk=env;P.onEnv=contrast('#FFFFFF',env)>=contrast(ink,env)?'#FFFFFF':ink;return P}
let PAL=paletteFrom('#000ECC'),slabMat=null,letterBackMat=null;const PAINT=[];
function repaint(){PAINT.forEach(([t,d])=>{const c=t.image,x=c.getContext('2d');x.clearRect(0,0,c.width,c.height);d(x,c.width,c.height);t.needsUpdate=true})}
function ptex(w,h,draw,srgb=true){const t=tex(w,h,draw,srgb);PAINT.push([t,draw]);return t}
let LPAL=PAL;
function setUi(P){const st_=root.style;[['--sh-accent',P.accent],['--sh-acc',P.ui],['--sh-desk',P.desk],['--sh-grid',P.grid],['--sh-tint',P.tint]].forEach(([k,v])=>st_.setProperty(k,v))}
let writingFlag=false,dressMin=false;const writing=()=>writingFlag;
/* envelope colour: outside, lining, seal, stamp, front, desk, buttons */
async function applyAccent(hex,o={}){if(!/^#[0-9a-fA-F]{6}$/.test(hex||''))hex='#000ECC';PAL=paletteFrom(hex);L.accent=PAL.accent;if(!writing())setUi(PAL);
 if(!slabMat)return;repaint();scene.background.set(PAL.desk);slabMat.color.set(PAL.envDeep);drawPreview()}
/* letter colour: paper, ink, rules, tape */
async function applyLetterAccent(hex,o={}){if(!/^#[0-9a-fA-F]{6}$/.test(hex||''))hex='#000ECC';LPAL=paletteFrom(hex);L.letterAccent=LPAL.accent;
 const st_=root.style;st_.setProperty('--sh-ink',LPAL.ink);st_.setProperty('--sh-paper',LPAL.paper);if(writing())setUi(LPAL);
 if(letterBackMat)letterBackMat.color.set(LPAL.paper);if(o.items!==false&&items.length)await buildItems();if(letterCv)await drawLetter();emit()}
function grain(x,w,h,amt=7){const d=x.getImageData(0,0,w,h),p=d.data;for(let i=0;i<p.length;i+=4){const n=(Math.random()-.5)*amt;p[i]+=n;p[i+1]+=n;p[i+2]+=n}x.putImageData(d,0,0)}
function spaced(x,t,cx,y,sp,align='center'){const ta=x.textAlign;x.textAlign='left';const ws=[...t].map(c=>x.measureText(c).width),tot=ws.reduce((a,b)=>a+b,0)+sp*(t.length-1);let px=align==='center'?cx-tot/2:cx;[...t].forEach((c,i)=>{x.fillText(c,px,y);px+=ws[i]+sp});x.textAlign=ta}
function tex(w,h,draw,srgb=true){const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');draw(x,w,h);const t=new THREE.CanvasTexture(c);if(srgb)t.encoding=THREE.sRGBEncoding;t.anisotropy=Math.min(8,R.capabilities.getMaxAnisotropy());return t}

/* ---------- seal: round foil sticker ---------- */
const EMOJI_FONT='"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
/* an emoji in full colour, or (for the material map) its silhouette in one flat colour */
function emojiAt(x,e,cx,cy,size,flat){if(!flat){x.save();x.font=`${size}px ${EMOJI_FONT}`;x.textAlign='center';x.textBaseline='middle';x.fillText(e,cx,cy+size*.06);x.restore();return}
 const c=document.createElement('canvas');c.width=c.height=Math.ceil(size*1.4);const y=c.getContext('2d');y.font=`${size}px ${EMOJI_FONT}`;y.textAlign='center';y.textBaseline='middle';y.fillText(e,c.width/2,c.height/2+size*.06);y.globalCompositeOperation='source-in';y.fillStyle=flat;y.fillRect(0,0,c.width,c.height);x.drawImage(c,cx-c.width/2,cy-c.height/2)}
/* what the stamp shows */
let stampImg=null,stampImgUrl='';
// letters sealed before the heron was removed still say 'heron'; they get the default seal instead
const SEAL0='💌',sealOf=()=>L.seal&&L.seal!=='heron'?L.seal:SEAL0;
function stampArt(){const v=L.stamp||'seal';if(v==='seal'||v==='heron')return {emoji:sealOf()};if(v.startsWith('emoji:'))return {emoji:v.slice(6)};
 if(v.startsWith('photo:')){const ph=L.photos[+v.slice(6)];if(!ph)return {emoji:sealOf()};if(stampImgUrl!==ph.url){stampImgUrl=ph.url;stampImg=null;loadImg(ph.url).then(im=>{if(stampImgUrl===ph.url){stampImg=im;repaint();if(letterCv)drawLetter()}})}return stampImg?{img:stampImg}:{wait:1}}return {emoji:sealOf()}}
function drawSeal(x,mode){
 const W=512,c=256,base=mode==='color'?PAL.seal:mode==='orm'?'rgb(255,45,240)':'#fff',ink=mode==='color'?PAL.sealInk:mode==='orm'?'rgb(0,200,0)':'#fff';
 x.fillStyle=mode==='mask'?'#000':'rgba(0,0,0,0)';x.fillRect(0,0,W,W);
 x.fillStyle=base;x.beginPath();x.arc(c,c,224,0,Math.PI*2);x.fill();
 for(let k=0;k<44;k++){const a=k/44*Math.PI*2;x.beginPath();x.arc(c+Math.cos(a)*224,c+Math.sin(a)*224,15,0,Math.PI*2);x.fill()}
 if(mode==='mask')return;
 x.strokeStyle=ink;x.lineWidth=5;x.beginPath();x.arc(c,c,202,0,Math.PI*2);x.stroke();x.lineWidth=2.5;x.beginPath();x.arc(c,c,146,0,Math.PI*2);x.stroke();
 x.fillStyle=ink;x.font='700 25px "Familjen Grotesk"';x.textAlign='center';x.textBaseline='middle';
 // the writer's words go round the rim, repeated until they fill it
 const words=(L.sealText||'').trim().toUpperCase(),unit=words+'  ✦  ';let txt=words?unit:'';while(txt&&txt.length+unit.length<=46)txt+=unit;const step=Math.PI*2/Math.max(1,txt.length);
 [...txt].forEach((ch,i)=>{x.save();x.translate(c,c);x.rotate(-Math.PI/2+i*step);x.translate(0,-174);x.fillText(ch,0,0);x.restore()});
 if(mode==='orm')emojiAt(x,sealOf(),c,c,190,'rgb(0,215,0)');else emojiAt(x,sealOf(),c,c,190);
}
let sealCol,sealOrm,sealMask;

/* ---------- card faces ---------- */
const CW=1024,CH=660;
function cardFront(x,mode){
 const paper=mode==='color'?'#FAFAF7':'rgb(0,215,0)',foil=mode==='color'?'#C6CBD6':'rgb(255,78,235)',ink=mode==='color'?INK:'rgb(0,205,0)';
 x.fillStyle=paper;x.fillRect(0,0,CW,CH);if(mode==='color')grain(x,CW,CH,8);
 x.strokeStyle=foil;x.lineWidth=6;x.strokeRect(28,28,CW-56,CH-56);
 x.save();x.beginPath();x.rect(46,46,CW-92,CH-92);x.clip();x.lineWidth=1.6;
 for(let k=0;k<64;k++){x.beginPath();for(let px=40;px<=CW-40;px+=6){const y=50+k*9+Math.sin(px/58+k*.21)*16+Math.sin(px/23-k*.37)*4;px===40?x.moveTo(px,y):x.lineTo(px,y)}x.stroke()}x.restore();
 x.strokeStyle=ink;x.lineWidth=1.4;x.strokeRect(46,46,CW-92,CH-92);
 x.fillStyle=foil;x.font='italic 800 290px "Bodoni Moda"';x.textAlign='center';x.textBaseline='alphabetic';x.fillText('Hello',CW/2,404);
 x.fillStyle=ink;x.font='400 36px "Bodoni Moda"';x.fillText('from somewhere in Drop 03',CW/2,500);
 x.font='500 19px "Bodoni Moda"';spaced(x,'BENGALURU, 12 DECEMBER 2026',CW/2,574,6);
}
function stampAt(x,mode,X,Y,w,h,paper){
 const sc=w/120;x.save();x.translate(X,Y);x.scale(sc,sc);
 if(mode==='color'){x.fillStyle='#fff';x.fillRect(0,0,120,148);x.fillStyle=PAL.seal;x.fillRect(9,9,102,130);{const a=stampArt();if(a.emoji)emojiAt(x,a.emoji,60,74,62);else if(a.img){const im=a.img,k=Math.max(94/im.width,88/im.height);x.save();x.beginPath();x.rect(13,27,94,88);x.clip();x.drawImage(im,60-im.width*k/2,71-im.height*k/2,im.width*k,im.height*k);x.restore()}}
  x.strokeStyle=PAL.ink;x.lineWidth=1;x.strokeRect(9,9,102,130);x.fillStyle=PAL.ink;x.font='700 7.6px "Familjen Grotesk"';x.textAlign='center';spaced(x,'SEALED HELLO',60,20.5,1.4);
  x.textAlign='left';x.font='700 23px "Familjen Grotesk"';x.fillText('5',22,134);x.font='700 10px "Familjen Grotesk"';x.fillText('₹',14,124);x.textAlign='right';x.font='700 6.4px "Familjen Grotesk"';x.fillText('BY HAND',106,133)}
 else{x.fillStyle='rgb(255,90,90)';x.fillRect(0,0,120,148)}
 x.fillStyle=paper;for(let px=5;px<120;px+=10){x.beginPath();x.arc(px,0,3.6,0,7);x.fill();x.beginPath();x.arc(px,148,3.6,0,7);x.fill()}for(let py=4;py<148;py+=10){x.beginPath();x.arc(0,py,3.6,0,7);x.fill();x.beginPath();x.arc(120,py,3.6,0,7);x.fill()}
 x.restore();
}
function cardBack(x,mode){
 const paper=mode==='color'?'#FAFAF7':'rgb(0,215,0)',ink=mode==='color'?INK:'rgb(0,205,0)',pm=mode==='color'?'rgba(30,30,30,.8)':'rgb(0,200,0)';
 x.fillStyle=paper;x.fillRect(0,0,CW,CH);if(mode==='color')grain(x,CW,CH,8);
 x.fillStyle=ink;x.strokeStyle=ink;x.font='600 22px "Bodoni Moda"';x.textAlign='left';x.textBaseline='alphabetic';spaced(x,'POST CARD',52,70,8,'left');
 x.globalAlpha=.45;x.lineWidth=1.5;x.beginPath();x.moveTo(540,96);x.lineTo(540,606);x.stroke();x.globalAlpha=1;
 x.font='25px "Homemade Apple"';['Dear night owl,','we both make things by hand,','talk about space far too much,','and lose track of time at 2 am.','      — Indigo Heron'].forEach((l,i)=>x.fillText(l,52,160+i*66));
 stampAt(x,mode,804,44,170,210,paper);
 x.strokeStyle=pm;x.fillStyle=pm;x.lineWidth=3;x.beginPath();x.arc(760,150,72,0,7);x.stroke();x.lineWidth=2;x.beginPath();x.arc(760,150,51,0,7);x.stroke();
 x.lineWidth=3.2;for(let k=0;k<5;k++){const y=104+k*23;x.beginPath();x.moveTo(840,y);for(let t=0;t<=170;t+=4)x.lineTo(840+t,y+Math.sin(t/13)*7);x.stroke()}
 x.font='700 16px "Bodoni Moda"';x.textAlign='center';x.fillText('12 DEC',760,148);x.font='700 13px "Bodoni Moda"';x.fillText('2026',760,170);
 const ring='BENGALURU · DROP 03 · ';[...ring].forEach((ch,i)=>{x.save();x.translate(760,150);x.rotate(-Math.PI*.95+i*(Math.PI*1.9/ring.length));x.translate(0,-60);x.fillText(ch,0,5);x.restore()});
 x.strokeStyle=ink;x.fillStyle=ink;x.globalAlpha=.5;x.lineWidth=1.4;[402,472,542].forEach(y=>{x.beginPath();x.moveTo(580,y);x.lineTo(980,y);x.stroke()});x.globalAlpha=1;
 x.textAlign='left';x.font='25px "Homemade Apple"';x.fillText('To: you',584,390);x.fillText('somewhere in Bengaluru',584,460);
 x.font='500 15px "Bodoni Moda"';spaced(x,'Anonymous until you both say yes',584,610,1.5,'left');
}

/* ---------- envelope front: from, for, stamp, postmark ---------- */
function fitName(x,t,maxW,size,min,face){let px=size;x.font=`${px}px ${face}`;while(x.measureText(t).width>maxW&&px>min){px-=2;x.font=`${px}px ${face}`}
 if(x.measureText(t).width>maxW){let a=[...t];while(a.length>1&&x.measureText(a.join('')+'…').width>maxW)a.pop();t=a.join('')+'…'}return t}
function sealDate(){const d=SHARED&&SHARED.createdAt?new Date(SHARED.createdAt):new Date();return [d.getDate()+' '+d.toLocaleString('en',{month:'short'}).toUpperCase(),String(d.getFullYear())]}
function drawPostmark(x){const on=PAL.onEnv;
 const [dm,yr]=sealDate(),pc=[744,214];x.save();x.globalAlpha=.72;x.strokeStyle=on;x.fillStyle=on;x.lineWidth=3;x.beginPath();x.arc(pc[0],pc[1],74,0,7);x.stroke();x.lineWidth=2;x.beginPath();x.arc(pc[0],pc[1],52,0,7);x.stroke();
 x.textAlign='center';x.font='700 19px "JetBrains Mono"';x.fillText(dm,pc[0],pc[1]+2);x.font='700 15px "JetBrains Mono"';x.fillText(yr,pc[0],pc[1]+24);
 x.font='700 13px "JetBrains Mono"';const ring='SEALED HELLO · BY HAND · ';[...ring].forEach((ch,i)=>{x.save();x.translate(pc[0],pc[1]);x.rotate(-Math.PI*.95+i*(Math.PI*1.9/ring.length));x.translate(0,-60);x.fillText(ch,0,5);x.restore()});
 x.lineWidth=3;for(let k=0;k<4;k++){const y=pc[1]-34+k*23;x.beginPath();x.moveTo(pc[0]-250,y);for(let t=0;t<=160;t+=4)x.lineTo(pc[0]-250+t,y+Math.sin(t/13)*6);x.stroke()}x.restore();}
const STAMP=[818,56,140,172];
function drawFront(x,w,h,o={}){const FW=1024,FH=683;x.save();x.setTransform(w/FW,0,0,h/FH,0,0);
 x.fillStyle=PAL.env;x.fillRect(0,0,FW,FH);x.restore();if(w>300){grain(x,w,h,18);paperNoise(x,w,h)}x.save();x.setTransform(w/FW,0,0,h/FH,0,0);
 const on=PAL.onEnv;x.strokeStyle=on;x.globalAlpha=.22;x.lineWidth=2;x.strokeRect(26,26,FW-52,FH-52);x.globalAlpha=1;
 x.textBaseline='alphabetic';x.textAlign='left';x.fillStyle=on;
 x.globalAlpha=.7;x.font='500 20px "JetBrains Mono"';spaced(x,'FROM',70,96,3,'left');x.globalAlpha=1;
 const fromT=fitName(x,(L.from||'').trim()||'someone',430,58,28,'"Caveat"');x.fillText(fromT,68,158);
 if(o.stamp===false){x.save();x.globalAlpha=.1;x.fillStyle=on;x.fillRect(...STAMP);x.restore()}else stampAt(x,'color',...STAMP,PAL.env);
 drawPostmark(x);
 x.textAlign='left';x.globalAlpha=.7;x.font='500 20px "JetBrains Mono"';spaced(x,'FOR',300,392,3,'left');x.globalAlpha=1;
 const toT=fitName(x,(L.to||'').trim()||'you',600,92,40,'"Caveat"');x.fillText(toT,296,474);
 x.globalAlpha=.45;x.lineWidth=2;x.strokeStyle=on;x.beginPath();x.moveTo(300,500);x.lineTo(920,500);x.stroke();x.globalAlpha=.6;
 x.globalAlpha=.85;x.font='500 20px "JetBrains Mono"';x.textAlign='right';const lw=x.measureText(LINK_TEXT).width,lx=FW-58,ly=FH-56;x.fillText(LINK_TEXT,lx,ly);x.globalAlpha=.5;x.fillRect(lx-lw,ly+7,lw,1.5);
 LINK_BOX.splice(0,4,lx-lw-16,ly-28,lx+16,ly+18);x.restore()}
// a link printed on the envelope front; overLink() hit-tests it through the texture's uv
const LINK_URL='https://haridalavai.me',LINK_TEXT='haridalavai.me ↗',LINK_BOX=[0,0,0,0];let frontMesh=null;
function overLink(){if(faceUp!=='front'||!frontMesh||!['sealed','desk','dress'].includes(st))return false;const h=ray.intersectObject(frontMesh,false)[0];if(!h||!h.uv)return false;const cx=h.uv.x*1024,cy=(1-h.uv.y)*683;return cx>=LINK_BOX[0]&&cx<=LINK_BOX[2]&&cy>=LINK_BOX[1]&&cy<=LINK_BOX[3]}
let frontT=null,stampT=null;function refreshFront(){[[frontT,(x,w,h)=>drawFront(x,w,h,{stamp:false})],[stampT,drawStampTex]].forEach(([t,d])=>{if(!t)return;const c=t.image,x=c.getContext('2d');x.clearRect(0,0,c.width,c.height);d(x,c.width,c.height);t.needsUpdate=true})}
function drawStampTex(x,w,h){x.save();x.scale(w/STAMP[2],h/STAMP[3]);stampAt(x,'color',0,0,STAMP[2],STAMP[3],PAL.env);x.beginPath();x.rect(0,0,STAMP[2],STAMP[3]);x.clip();x.translate(-STAMP[0],-STAMP[1]);drawPostmark(x);x.restore()}
function stampMaskTex(x,w,h){x.fillStyle='#000';x.fillRect(0,0,w,h);x.save();x.scale(w/120,h/148);x.fillStyle='#fff';x.fillRect(0,0,120,148);x.fillStyle='#000';for(let px=5;px<120;px+=10){x.beginPath();x.arc(px,0,3.6,0,7);x.fill();x.beginPath();x.arc(px,148,3.6,0,7);x.fill()}for(let py=4;py<148;py+=10){x.beginPath();x.arc(0,py,3.6,0,7);x.fill();x.beginPath();x.arc(120,py,3.6,0,7);x.fill()}x.restore()}

/* ---------- envelope paper ---------- */
const EW=2.4,EH=1.6,VD=.92,FD=.98;
function pocketTex(x,w,h){x.fillStyle=PAL.env;x.fillRect(0,0,w,h);grain(x,w,h,26);paperNoise(x,w,h);const vy=VD/EH*h;
 x.strokeStyle='rgba(0,0,40,.35)';x.lineWidth=3;x.beginPath();x.moveTo(0,0);x.lineTo(w/2,vy);x.lineTo(w,0);x.stroke();
 x.strokeStyle='rgba(0,0,40,.2)';x.lineWidth=2;x.beginPath();x.moveTo(0,h);x.lineTo(w*.43,vy+20);x.moveTo(w,h);x.lineTo(w*.57,vy+20);x.stroke();}
function ditherTex(w0,h0){return (x,w,h)=>{x.fillStyle=PAL.lining;x.fillRect(0,0,w,h);const c=6;let s0=7;const r=()=>(s0=s0*16807%2147483647)/2147483647;
 for(let yy=0;yy<h;yy+=c)for(let xx=0;xx<w;xx+=c){const t=.5+.5*Math.sin(xx/w*6.2+yy/h*3.1)*Math.cos(yy/h*4.4);if(r()<t*.85){x.fillStyle=r()<.5?PAL.env:PAL.envLight;x.fillRect(xx,yy,c,c)}}}}
const rng=seed=>{let s0=seed;return()=>(s0=s0*16807%2147483647)/2147483647};
/* paper noise: fine speckle and short fibres, light and dark */
function paperNoise(x,w,h){const R=rng(11);x.save();const n=Math.round(w*h/240);for(let i=0;i<n;i++){x.globalAlpha=.05+R()*.13;x.fillStyle=R()<.5?'#000':'#fff';const z=R()<.85?1:2;x.fillRect(R()*w,R()*h,z,z)}
 x.lineWidth=1;const m=Math.round(w*h/1500);for(let i=0;i<m;i++){x.globalAlpha=.05+R()*.09;x.strokeStyle=R()<.5?'#000':'#fff';const cx=R()*w,cy=R()*h,a=R()*Math.PI*2,l=6+R()*20;x.beginPath();x.moveTo(cx,cy);x.quadraticCurveTo(cx+Math.cos(a+.7)*l*.5,cy+Math.sin(a+.7)*l*.5,cx+Math.cos(a)*l,cy+Math.sin(a)*l);x.stroke()}x.restore()}
/* envelope linings, all drawn in the letter's palette */
const LINING={
 dither:(x,w,h)=>ditherTex()(x,w,h),
 airmail:(x,w,h)=>{x.fillStyle=PAL.lining;x.fillRect(0,0,w,h);const sw=20,cols=[PAL.env,PAL.lining,PAL.envLight,PAL.lining];let i=0;for(let k=-h;k<w+h;k+=sw,i++){x.fillStyle=cols[i%4];x.beginPath();x.moveTo(k,0);x.lineTo(k+sw,0);x.lineTo(k+sw-h,h);x.lineTo(k-h,h);x.fill()}grain(x,w,h,8)},
 dots:(x,w,h)=>{x.fillStyle=PAL.lining;x.fillRect(0,0,w,h);x.fillStyle=PAL.env;for(let y=10,r=0;y<h+20;y+=26,r++)for(let xx=(r%2?13:0);xx<w+20;xx+=26){x.beginPath();x.arc(xx,y,6,0,7);x.fill()}grain(x,w,h,8)},
 waves:(x,w,h)=>{x.fillStyle=PAL.lining;x.fillRect(0,0,w,h);x.lineWidth=4;x.lineCap='round';let i=0;for(let y=-6;y<h+20;y+=17,i++){x.strokeStyle=i%2?PAL.envLight:PAL.env;x.beginPath();for(let t=0;t<=w;t+=4)x[t?'lineTo':'moveTo'](t,y+Math.sin(t/16+i*.8)*5);x.stroke()}grain(x,w,h,8)},
 checks:(x,w,h)=>{x.fillStyle=PAL.lining;x.fillRect(0,0,w,h);x.fillStyle=PAL.env;x.globalAlpha=.42;for(let k=0;k<w;k+=36)x.fillRect(k,0,18,h);for(let k=0;k<h;k+=36)x.fillRect(0,k,w,18);x.globalAlpha=1;grain(x,w,h,8)},
 confetti:(x,w,h)=>{x.fillStyle=PAL.lining;x.fillRect(0,0,w,h);const R=rng(5),cols=[PAL.env,PAL.envLight,PAL.ink];for(let i=0,n=Math.max(18,Math.round(w*h/1300));i<n;i++){x.save();x.translate(R()*w,R()*h);x.rotate(R()*Math.PI);x.fillStyle=cols[i%3];if(R()<.6)x.fillRect(-6,-2.5,12,5);else{x.beginPath();x.arc(0,0,3.4,0,7);x.fill()}x.restore()}grain(x,w,h,8)}};
const LININGS=[['dither','Dither'],['airmail','Airmail'],['dots','Dots'],['waves','Waves'],['checks','Checks'],['confetti','Confetti']];
const liningTex=()=>(x,w,h)=>(LINING[L.lining]||LINING.dither)(x,w,h);
function patternTex(col,line){return (x,w,h)=>{x.fillStyle=col;x.fillRect(0,0,w,h);x.strokeStyle=line;x.lineWidth=2;for(let k=-h;k<w;k+=11){x.beginPath();x.moveTo(k,0);x.lineTo(k+h,h);x.stroke()}for(let k=0;k<w+h;k+=23){x.beginPath();x.moveTo(k,0);x.lineTo(k-h,h);x.stroke()}grain(x,w,h,8)}}
function flapTex(x,w,h){x.fillStyle=PAL.envFlap;x.fillRect(0,0,w,h);grain(x,w,h,26);paperNoise(x,w,h);x.strokeStyle='rgba(0,0,40,.4)';x.lineWidth=5;x.beginPath();x.moveTo(4,2);x.lineTo(w/2,h-3);x.lineTo(w-4,2);x.stroke();x.strokeStyle='rgba(255,255,255,.35)';x.lineWidth=2;x.beginPath();x.moveTo(14,2);x.lineTo(w/2,h-12);x.lineTo(w-14,2);x.stroke()}

/* ---------- environment for reflections ---------- */
function makeEnv(){
 const es=new THREE.Scene();
 const g=tex(16,256,(x,w,h)=>{const gr=x.createLinearGradient(0,0,0,h);gr.addColorStop(0,'#B4C6E8');gr.addColorStop(.45,'#8796B8');gr.addColorStop(1,'#6C7896');x.fillStyle=gr;x.fillRect(0,0,w,h)});
 es.add(new THREE.Mesh(new THREE.SphereGeometry(20,32,16),new THREE.MeshBasicMaterial({map:g,side:THREE.BackSide})));
 const panel=(c,k,pos,s)=>{const m=new THREE.Mesh(new THREE.PlaneGeometry(s[0],s[1]),new THREE.MeshBasicMaterial({color:new THREE.Color(c).multiplyScalar(k),side:THREE.DoubleSide}));m.position.set(...pos);m.lookAt(0,0,0);es.add(m)};
 const rb=tex(512,64,(x,w,h)=>{const gr=x.createLinearGradient(0,0,w,0);['#FF7AB6','#FFD36B','#8CFFC1','#6FD8FF','#FF9E7A','#FF7AB6'].forEach((c,i,a)=>gr.addColorStop(i/(a.length-1),c));x.fillStyle=gr;x.fillRect(0,0,w,h)});
 const band=new THREE.Mesh(new THREE.PlaneGeometry(16,4),new THREE.MeshBasicMaterial({map:rb,side:THREE.DoubleSide,color:new THREE.Color(2.2,2.2,2.2)}));band.position.set(0,1.5,9);band.lookAt(0,0,0);es.add(band);
 panel('#ffffff',5,[0,5,8],[8,3]);panel('#FFC98A',3.5,[-9,1,4],[3,6]);panel('#9FE3FF',3.5,[9,0,4],[3,6]);panel('#FF9CC8',3,[3,-6,5],[4,2]);panel('#B8FFCE',2.2,[-4,-5,6],[3,2]);
 const pm=new THREE.PMREMGenerator(R);const t=pm.fromScene(es,.035).texture;pm.dispose();return t;
}

/* ---------- build ---------- */
let topWall=null,stampGroup,stampMesh,stampGeo,stampBase,STW=0,STH=0,stE=0,sF=0,stampOn=true,stampBusy=false;const sS=new THREE.Vector2(),sD=new THREE.Vector2();
let flapGeo,flapBase,sealGeo,sealBase,sealGroup,flapPivot,cardPivot,card,envGroup,glint,table;
const SR=.3,SEG=72,RC=.045;
function uvRect(geo,w,h,yMin){/* pocket */const p=geo.attributes.position,uv=new Float32Array(p.count*2);for(let i=0;i<p.count;i++){uv[i*2]=p.getX(i)/w+.5;uv[i*2+1]=(p.getY(i)-yMin)/h}geo.setAttribute('uv',new THREE.BufferAttribute(uv,2))}
function build(){
 sealCol=ptex(512,512,x=>drawSeal(x,'color'));sealOrm=ptex(512,512,x=>drawSeal(x,'orm'),false);sealMask=tex(512,512,x=>drawSeal(x,'mask'),false);
 scene.environment=makeEnv();
 scene.add(new THREE.HemisphereLight('#FFFFFF','#E4E1D8',.95));
 const key=new THREE.DirectionalLight('#FFF6EC',.45);key.position.set(6,14,34);key.castShadow=true;key.shadow.mapSize.set(1024,1024);
 Object.assign(key.shadow.camera,{left:-5,right:5,top:5,bottom:-5,near:20,far:60});key.shadow.radius=14;key.shadow.blurSamples=16;key.shadow.bias=-.0004;scene.add(key);
 glint=new THREE.PointLight('#ffffff',0,8);glint.position.set(0,0,3);scene.add(glint);
 scene.background.set(PAL.desk);const tt=ptex(256,256,(x,w,h)=>{x.fillStyle=PAL.desk;x.fillRect(0,0,w,h);grain(x,w,h,5);x.strokeStyle=PAL.grid;x.lineWidth=3;x.beginPath();x.moveTo(0,1.5);x.lineTo(w,1.5);x.moveTo(1.5,0);x.lineTo(1.5,h);x.stroke()});tt.wrapS=tt.wrapT=THREE.RepeatWrapping;tt.repeat.set(110,110);
 table=new THREE.Mesh(new THREE.PlaneGeometry(40,40),new THREE.MeshBasicMaterial({map:tt,toneMapped:false}));table.position.z=-.031;scene.add(table);
 const shade=new THREE.Mesh(new THREE.PlaneGeometry(40,40),new THREE.ShadowMaterial({color:'#2A2850',opacity:.11}));shade.position.z=-.029;shade.receiveShadow=true;scene.add(shade);

 envGroup=new THREE.Group();scene.add(envGroup);
 const paperM=(map,extra={})=>new THREE.MeshStandardMaterial({map,roughness:.9,metalness:0,envMapIntensity:.35,...extra});
 const base=new THREE.Mesh(new THREE.PlaneGeometry(EW,EH),paperM(ptex(512,342,liningTex())));base.receiveShadow=true;envGroup.add(base);
 // back panel edge so the envelope has thickness
 const slab=new THREE.Mesh(new THREE.BoxGeometry(EW,EH,.02),(slabMat=paperM(null,{color:PAL.envDeep})));slab.position.z=-.012;slab.castShadow=true;envGroup.add(slab);
 // side and bottom walls join the back, lining and pocket, so the envelope reads as one closed piece of paper
 {const T=.006,Z0=-.022,Z1=.03,D=Z1-Z0,ZC=(Z0+Z1)/2;[[T,EH,-EW/2+T/2,0],[T,EH,EW/2-T/2,0],[EW,T,0,-EH/2+T/2]].forEach(([w,h,x,y])=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,D),slabMat);m.position.set(x,y,ZC);m.castShadow=true;m.receiveShadow=true;envGroup.add(m)})}
 // front (address side) faces down until the envelope is turned over
 frontT=ptex(1024,683,(x,w,h)=>drawFront(x,w,h,{stamp:false}));const front=frontMesh=new THREE.Mesh(new THREE.PlaneGeometry(EW,EH),paperM(frontT));front.rotation.y=Math.PI;front.position.z=-.0225;front.receiveShadow=true;envGroup.add(front);
 // the stamp is its own sticker, so it can be peeled like the seal
 STW=EW*STAMP[2]/1024;STH=EH*STAMP[3]/683;stampGeo=new THREE.PlaneGeometry(STW,STH,30,36);stampBase=stampGeo.attributes.position.array.slice();
 stampT=ptex(280,344,drawStampTex);const smask=tex(280,344,stampMaskTex,false);
 const stf=new THREE.MeshStandardMaterial({map:stampT,alphaMap:smask,alphaTest:.5,roughness:.75,envMapIntensity:.4,side:THREE.FrontSide}),stb=new THREE.MeshStandardMaterial({color:'#F4F1E8',roughness:.9,alphaMap:smask,alphaTest:.5,side:THREE.BackSide});
 stampMesh=new THREE.Mesh(stampGeo,stf);const stBack=new THREE.Mesh(stampGeo,stb);stampMesh.castShadow=stBack.castShadow=true;stampMesh.customDepthMaterial=stBack.customDepthMaterial=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,alphaMap:smask,alphaTest:.5});
 stampGroup=new THREE.Group();stampGroup.add(stampMesh,stBack);envGroup.add(stampGroup);resetStamp();
 // folded letter inside
 card=makeLetter();
 cardPivot=new THREE.Group();cardPivot.add(card);envGroup.add(cardPivot);
 // pocket with a V opening
 const sh=new THREE.Shape();sh.moveTo(-EW/2,-EH/2);sh.lineTo(EW/2,-EH/2);sh.lineTo(EW/2,EH/2);sh.lineTo(0,EH/2-VD);sh.lineTo(-EW/2,EH/2);sh.lineTo(-EW/2,-EH/2);
 const pg=new THREE.ShapeGeometry(sh);uvRect(pg,EW,EH,-EH/2);
 const pocket=new THREE.Mesh(pg,paperM(ptex(1024,683,pocketTex)));pocket.position.z=.026;pocket.receiveShadow=true;pocket.castShadow=true;envGroup.add(pocket);
 // flap
 // flap: a dense sheet cut to a triangle by a mask, so it can bend like paper
 const fmask=tex(1024,420,(x,w,h)=>{x.fillStyle='#000';x.fillRect(0,0,w,h);x.fillStyle='#fff';x.beginPath();x.moveTo(0,0);x.lineTo(w,0);x.lineTo(w/2+.13/EW*w,h-.07/FD*h);x.quadraticCurveTo(w/2,h+2,w/2-.13/EW*w,h-.07/FD*h);x.closePath();x.fill()},false);
 flapGeo=new THREE.PlaneGeometry(EW,FD,48,64);flapGeo.translate(0,-FD/2,0);flapBase=flapGeo.attributes.position.array.slice();
 flapPivot=new THREE.Group();flapPivot.position.set(0,EH/2,.032);envGroup.add(flapPivot);
 topWall=new THREE.Mesh(new THREE.BoxGeometry(EW,.006,.056),slabMat);topWall.position.set(0,EH/2-.003,.005);topWall.castShadow=true;envGroup.add(topWall);
 const fdm=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,alphaMap:fmask,alphaTest:.5,side:THREE.DoubleSide});
 const fo=new THREE.Mesh(flapGeo,paperM(ptex(1024,420,flapTex),{side:THREE.FrontSide,alphaMap:fmask,alphaTest:.5}));fo.castShadow=true;fo.receiveShadow=true;fo.customDepthMaterial=fdm;
 const fi=new THREE.Mesh(flapGeo,paperM(ptex(512,210,liningTex()),{side:THREE.BackSide,alphaMap:fmask,alphaTest:.5}));fi.receiveShadow=true;fi.castShadow=true;fi.customDepthMaterial=fdm;
 flapPivot.add(fo,fi);
 // seal straddling the flap tip
 sealGeo=new THREE.PlaneGeometry(2*SR,2*SR,SEG,SEG);sealBase=sealGeo.attributes.position.array.slice();
 const sf=new THREE.MeshPhysicalMaterial({map:sealCol,alphaMap:sealMask,alphaTest:.5,roughnessMap:sealOrm,metalnessMap:sealOrm,iridescenceMap:sealOrm,roughness:1,metalness:.4,iridescence:.55,iridescenceIOR:1.38,iridescenceThicknessRange:[120,950],clearcoat:.35,clearcoatRoughness:.3,envMapIntensity:.8,side:THREE.FrontSide});
 const sb=new THREE.MeshStandardMaterial({color:'#EFEDE6',roughness:.92,alphaMap:sealMask,alphaTest:.5,side:THREE.BackSide});
 sealGroup=new THREE.Group();const s1=new THREE.Mesh(sealGeo,sf),s2=new THREE.Mesh(sealGeo,sb);s1.castShadow=s2.castShadow=true;s1.customDepthMaterial=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,alphaMap:sealMask,alphaTest:.5});s2.customDepthMaterial=s1.customDepthMaterial;
 sealGroup.add(s1,s2);sealGroup.userData.hit=s1;envGroup.add(sealGroup);
 reset();
}

/* ---------- peel deformation ---------- */
const pS=new THREE.Vector2(),pDir=new THREE.Vector2();let pF=0;
function setGrab(lx,ly){let v=new THREE.Vector2(lx,ly);if(v.length()<.06)v.set(.7,-.7);v.normalize();pS.copy(v).multiplyScalar(SR);pDir.copy(v).negate()}
function peelDeform(geo,base,S,D,f){const a=geo.attributes.position.array;
 for(let i=0;i<a.length;i+=3){const x=base[i],y=base[i+1],s=(x-S.x)*D.x+(y-S.y)*D.y;let nx=x,ny=y,nz=0;
  if(s<f){const t=f-s,th=t/RC;let al,z;if(th<=Math.PI){al=f-RC*Math.sin(th);z=RC*(1-Math.cos(th))}else{al=f+(t-Math.PI*RC);z=2*RC+(t-Math.PI*RC)*.32}const dd=al-s;nx=x+D.x*dd;ny=y+D.y*dd;nz=z}
  a[i]=nx;a[i+1]=ny;a[i+2]=nz}
 geo.attributes.position.needsUpdate=true;geo.computeVertexNormals();}
function setPeel(f){pF=f;peelDeform(sealGeo,sealBase,pS,pDir,f)}
function setStampPeel(f){sF=f;peelDeform(stampGeo,stampBase,sS,sD,f)}
function stampGrab(lx,ly){const v=new THREE.Vector2(lx,ly);if(v.length()<.03)v.set(.6,.8);v.normalize();stE=Math.abs(v.x)*STW/2+Math.abs(v.y)*STH/2;sS.copy(v).multiplyScalar(stE);sD.copy(v).negate()}
function resetStamp(){deskReady.peeling=false;if(!stampGroup)return;if(stampGroup.parent!==envGroup)envGroup.add(stampGroup);const cx=(STAMP[0]+STAMP[2]/2)/1024*EW-EW/2,cy=EH/2-(STAMP[1]+STAMP[3]/2)/683*EH;
 stampGroup.position.set(-cx,cy,-.024);stampGroup.rotation.set(0,Math.PI,0);stampGroup.scale.setScalar(1);stampGrab(.6,.8);setStampPeel(0);stampOn=true;stampBusy=false}
function stampSpot(){const e=envGroup.getWorldPosition(new THREE.Vector3());return [e.x+EW/2+.45,e.y-EH/2+.45,.16]}
function finishStamp(){stampBusy=true;const f0=sF,f1=stE*2+Math.PI*RC+.15;
 tween(.3,k=>setStampPeel(f0+(f1-f0)*k),eo,()=>{SFX.sealOff();stampOn=false;scene.attach(stampGroup);const p0=stampGroup.position.clone(),q0=stampGroup.quaternion.clone(),[tx,ty,tr]=stampSpot(),q1=new THREE.Quaternion().setFromEuler(new THREE.Euler(0,0,tr));
  tween(1.1,k=>{stampGroup.position.set(p0.x+(tx-p0.x)*k,p0.y+(ty-p0.y)*k,p0.z+(.014-p0.z)*k+Math.sin(k*Math.PI)*.9);stampGroup.quaternion.copy(q0).slerp(q1,k);setStampPeel(f1*(1-k))},eio,()=>{setStampPeel(0);SFX.land();stampBusy=false;lastAct=performance.now();if(st==='sealed'&&faceUp==='front')hint('Tap the envelope to turn it back over')})})}

/* ---------- sound (generated, plus two paper recordings; ?sounds=generated turns the recordings off) ---------- */
let AC=null,master,wet,nb,peelG,slideG,muted=false;const REC={};const USE_REC=new URLSearchParams(location.search).get('sounds')!=='generated';
function loadRec(){if(!USE_REC)return;[['crinkle','/sounds/paper-crinkle.mp3'],['crackle','/sounds/paper-crackle.mp3']].forEach(([k,u])=>fetch(u).then(r=>r.arrayBuffer()).then(b=>AC.decodeAudioData(b)).then(buf=>{REC[k]=buf}).catch(()=>{}))}
// play a slice of a recording with short fades so cuts never click
function sample(buf,off,dur,gain,rate=1,delay=0){const t=AC.currentTime+delay,s=AC.createBufferSource();s.buffer=buf;s.playbackRate.value=rate;const g=AC.createGain(),f=Math.min(.012,dur/4);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(gain,t+f);g.gain.setValueAtTime(gain,t+dur/rate-f);g.gain.linearRampToValueAtTime(0,t+dur/rate);s.connect(g);g.connect(master);s.start(t,off,dur);s.stop(t+dur/rate+.02)}
// the loud stretches of the crinkle recording, in seconds
const CRINKLE_SPOTS=[[.15,.33],[.35,.5],[.68,.76],[1.18,1.3],[1.38,1.62]];
function audio(){if(AC)return;try{AC=new(window.AudioContext||window.webkitAudioContext)()}catch(e){return}
 master=AC.createGain();master.gain.value=muted?0:.9;master.connect(AC.destination);
 nb=AC.createBuffer(1,AC.sampleRate*2,AC.sampleRate);const d=nb.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
 const ir=AC.createBuffer(2,AC.sampleRate*1.4,AC.sampleRate);for(let c=0;c<2;c++){const b=ir.getChannelData(c);for(let i=0;i<b.length;i++)b[i]=(Math.random()*2-1)*Math.pow(1-i/b.length,3)}
 const cv=AC.createConvolver();cv.buffer=ir;wet=AC.createGain();wet.gain.value=.28;wet.connect(cv);cv.connect(master);
 const loop=(type,f,q)=>{const s=AC.createBufferSource();s.buffer=nb;s.loop=true;const fl=AC.createBiquadFilter();fl.type=type;fl.frequency.value=f;fl.Q.value=q;const g=AC.createGain();g.gain.value=0;s.connect(fl);fl.connect(g);g.connect(master);s.start();return g};
 peelG=loop('bandpass',2800,.9);slideG=loop('lowpass',900,.7);loadRec();
}
function burst(type,f0,f1,dur,gain,delay=0,q=.7,toWet=false){if(!AC)return;const t=AC.currentTime+delay,s=AC.createBufferSource();s.buffer=nb;s.playbackRate.value=.8+Math.random()*.4;const fl=AC.createBiquadFilter();fl.type=type;fl.Q.value=q;fl.frequency.setValueAtTime(f0,t);fl.frequency.exponentialRampToValueAtTime(f1,t+dur);const g=AC.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(gain,t+Math.min(.02,dur/4));g.gain.exponentialRampToValueAtTime(.0001,t+dur);s.connect(fl);fl.connect(g);g.connect(master);if(toWet)g.connect(wet);s.start(t,Math.random());s.stop(t+dur+.05)}
function tone(f,dur,gain,delay=0,type='sine'){if(!AC)return;const t=AC.currentTime+delay,o=AC.createOscillator(),g=AC.createGain();o.type=type;o.frequency.value=f;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(gain,t+.012);g.gain.exponentialRampToValueAtTime(.0001,t+dur);o.connect(g);g.connect(master);g.connect(wet);o.start(t);o.stop(t+dur+.05)}
const SFX={
 crackle:()=>{if(REC.crinkle){const[a,b]=CRINKLE_SPOTS[Math.random()*CRINKLE_SPOTS.length|0],d=.05+Math.random()*.05;return sample(REC.crinkle,a+Math.random()*Math.max(0,b-a-d),d,.5+Math.random()*.6,.9+Math.random()*.25)}burst('highpass',3200,5200,.018+Math.random()*.02,.08+Math.random()*.16,0,1)},
 sealOff:()=>{burst('bandpass',2400,5200,.22,.3,0,1.2);burst('highpass',4000,7000,.08,.12,.1)},
 flap:()=>{burst('lowpass',500,2600,.5,.32);tone(92,.18,.12,.02)},
 thwip:()=>{burst('highpass',1600,5200,.14,.28);tone(523,.5,.05,.04,'triangle')},
 chime:()=>[784,988,1175,1568,1976].forEach((f,i)=>tone(f,1.4,.045,.08+i*.075)),
 flip:()=>burst('lowpass',1800,600,.28,.22),
 nudge:()=>burst('bandpass',3000,3600,.06,.05,0,1.4),
 unfold:()=>{if(REC.crackle)return sample(REC.crackle,.1,.62,1,.92+Math.random()*.14);burst('lowpass',700,3200,.38,.26);burst('highpass',2500,4200,.12,.08,.22)},
 slideIn:()=>burst('lowpass',1500,420,.32,.2),
 land:()=>{burst('lowpass',700,180,.14,.16);tone(150,.12,.05)},
 press:()=>{tone(70,.25,.22);burst('lowpass',900,160,.2,.3);for(let i=0;i<6;i++)burst('highpass',3200,5200,.02,.12,.05+i*.035,1)},
};
function setLoop(g,v){if(g)g.gain.setTargetAtTime(muted?0:v,AC.currentTime,.035)}

/* ---------- tweens ---------- */
const SNAP=new URLSearchParams(location.search).has('at');const tweens=[];const eio=k=>k<.5?4*k*k*k:1-Math.pow(-2*k+2,3)/2,eo=k=>1-Math.pow(1-k,3),back=k=>1+2.2*Math.pow(k-1,3)+1.2*Math.pow(k-1,2);
function tween(dur,fn,ease=eio,done){const tw={t:0,dur:SNAP?.001:RM?Math.min(dur,.15):dur,fn,ease,done};tweens.push(tw);return tw}
function killTweens(){tweens.length=0}

/* ---------- state ---------- */
let st='sealed',flapA=0,pull=0,lastAct=performance.now(),cardFlip=0,cardFlipT=0,present=null;
const CARD0={y:-.72,z:.017};
const FN=64,fy=new Float32Array(FN+1),fz=new Float32Array(FN+1);
function setFlap(a,wob=0){if(topWall)topWall.visible=a<.97;
 // angle along the sheet: the hinge leads, the tip trails behind in a curl, then everything lands flat
 const base=a*Math.PI,bend=-1.25*Math.sin(Math.PI*Math.min(1,a))+wob,ds=FD/FN;let y=0,z=0;fy[0]=0;fz[0]=0;
 for(let i=1;i<=FN;i++){const t=(i-.5)/FN,phi=base+bend*t*t*(1.6-.6*t);y-=Math.cos(phi)*ds;z+=Math.sin(phi)*ds;fy[i]=y;fz[i]=z}
 const p=flapGeo.attributes.position.array;
 for(let i=0;i<p.length;i+=3){const sv=Math.min(FD,Math.max(0,-flapBase[i+1]))/ds,j=Math.min(FN-1,Math.floor(sv)),f=sv-j;p[i]=flapBase[i];p[i+1]=fy[j]+(fy[j+1]-fy[j])*f;p[i+2]=fz[j]+(fz[j+1]-fz[j])*f}
 flapGeo.attributes.position.needsUpdate=true;flapGeo.computeVertexNormals();flapGeo.computeBoundingSphere();
 const k=Math.max(0,Math.min(1,(a-.45)/.4));flapPivot.position.z=.032-.04*k*k*(3-2*k)}
function placeCard(){cardPivot.position.set(0,CARD0.y+pull*1.78,CARD0.z);const k=Math.max(0,Math.min(1,(pull-.68)/.32));cardPivot.rotation.x=k*k*.55}
let faceUp='back',turning=false;
function syncTurnBtn(){}
function turnOver(o={}){if(st==='dress'&&faceUp==='back'&&flapA>.02&&!turning)return setFlapOpen(false).then(()=>turnOver(o));if(turning||drag||stampBusy||!(st==='sealed'||st==='desk'||st==='dress'))return Promise.resolve(false);turning=true;audio();SFX.flap();syncTurnBtn();
 const r0=envGroup.rotation.y,r1=faceUp==='back'?Math.PI:0,z0=envGroup.position.z,sealed=st==='sealed';
 return new Promise(res=>tween(RM?.05:.9,k=>{envGroup.rotation.y=r0+(r1-r0)*k;envGroup.position.z=z0+Math.sin(k*Math.PI)*(EW/2+.25)},eio,()=>{
  envGroup.rotation.y=r1;envGroup.position.z=z0;faceUp=r1?'front':'back';turning=false;SFX.land();lastAct=performance.now();
  if(sealed&&!o.quiet){hint(faceUp==='front'?(stampOn?'Peel the stamp, or tap to turn it back over':'Tap the envelope to turn it back over'):'Peel the seal, or tap the envelope to turn it over')}
  syncTurnBtn();res(true)}))}
every(syncTurnBtn,250);
window.turnOver=turnOver;window.__stamp=()=>({on:stampOn,busy:stampBusy,parentIsEnv:stampGroup&&stampGroup.parent===envGroup});window.__peelStamp=()=>{stampGrab(.6,.8);finishStamp()};window.__insp=()=>insp&&{dist:insp.dist,base:insp.base,scale:insp.obj.scale.x,aspect:cam.aspect,fov:cam.fov,cam:cam.position.toArray().map(v=>+v.toFixed(2)),obj:insp.obj.position.toArray().map(v=>+v.toFixed(2)),size:new THREE.Box3().setFromObject(insp.obj).getSize(new THREE.Vector3()).toArray().map(v=>+v.toFixed(2))};window.__sealPoint=()=>{const v=sealGroup.getWorldPosition(new THREE.Vector3()).project(cam),r=canvas.getBoundingClientRect();return {x:r.left+(v.x+1)/2*r.width,y:r.top+(1-v.y)/2*r.height}};window.__st=()=>st;window.__setFlap=a=>{flapA=a;setFlap(a)};window.__sealWorld=()=>sealGroup.getWorldPosition(new THREE.Vector3()).toArray().map(v=>+v.toFixed(2));window.__stampWorld=()=>stampGroup.getWorldPosition(new THREE.Vector3()).toArray().map(v=>+v.toFixed(2));window.__stampScreen=()=>{const v=stampGroup.getWorldPosition(new THREE.Vector3()).project(cam),r=canvas.getBoundingClientRect();return {x:r.left+(v.x+1)/2*r.width,y:r.top+(1-v.y)/2*r.height}};window.__envPoint=(fx,fy)=>{const v=envGroup.localToWorld(new THREE.Vector3(fx*EW/2,fy*EH/2,.03)).project(cam),r=canvas.getBoundingClientRect();return {x:r.left+(v.x+1)/2*r.width,y:r.top+(1-v.y)/2*r.height}};window.__stampCorner=()=>{const v=stampGroup.localToWorld(new THREE.Vector3(STW*.42,STH*.42,0)).project(cam),r=canvas.getBoundingClientRect();return {x:r.left+(v.x+1)/2*r.width,y:r.top+(1-v.y)/2*r.height}};Object.defineProperty(window,'faceUp',{get:()=>faceUp,configurable:true});
/* ---------- envelope stage: dress it, then seal it ---------- */
function syncEnvBtns(){}
function enterDress(){st='dress';camFrame='dress';$('#hint').hidden=true;refreshFront();lastAct=performance.now();emit()}
function leaveDress(){$('#hint').hidden=false}
function setFlapOpen(open){if(turning)return Promise.resolve(false);turning=true;SFX.flap();syncEnvBtns();const a0=flapA,a1=open?1:0;return new Promise(res=>tween(RM?.05:.3+.7*Math.abs(a1-a0),k=>{flapA=a0+(a1-a0)*k;setFlap(flapA)},eio,()=>{turning=false;syncEnvBtns();res(true)}))}
async function sealUp(){if(faceUp==='front')await turnOver({quiet:true});st='busy';hint('Sealing your letter');
 wait(.2,()=>{SFX.flap();const a0=flapA;tween(.3+.8*a0,k=>{flapA=a0*(1-k);setFlap(flapA)},eio,()=>{camFrame='sealed';
     const z0=sealGroup.position.z;sealGroup.position.z=z0+1.1;sealGroup.scale.setScalar(1.45);sealGroup.rotation.z=-.98;
     wait(.45,()=>{sealGroup.visible=true;tween(.5,k=>{sealGroup.position.z=z0+(1-k)*1.1;sealGroup.scale.setScalar(1.45-.45*k);sealGroup.rotation.z=-.08-(1-k)*.9},k=>k*k,()=>{SFX.press();
      tween(.25,k=>{const q=Math.sin(k*Math.PI)*.07;sealGroup.scale.set(1+q,1+q,1)},k=>k,()=>{sealGroup.scale.setScalar(1);st='sealed';hint('Sealed');lastAct=performance.now();wait(.5,()=>turnOver({quiet:true}).then(()=>{if(afterSeal){const f=afterSeal;afterSeal=null;f()}}))})})})})})}
/* ---------- look closer: lift an object up to the viewer, turn, zoom and move it ---------- */
let insp=null;const ptrs=new Map();
function inspect(obj){if(insp||turning||!obj)return;audio();SFX.flap();killNudge();
 obj.updateMatrixWorld(true);const box=new THREE.Box3().setFromObject(obj),size=box.getSize(new THREE.Vector3()).length();
 const I={obj,parent:obj.parent,pos:obj.position.clone(),quat:obj.quaternion.clone(),rotE:obj.rotation.clone(),scale:obj.scale.clone(),prevSt:st,prevFrame:camFrame,base:Math.max(1.4,size/(2*Math.tan(THREE.MathUtils.degToRad(cam.fov/2))*Math.min(1,cam.aspect))/.8),pan:new THREE.Vector2(),anim:0,leaving:false};
 I.dist=I.base;scene.attach(obj);I.q0=obj.quaternion.clone();I.p0=obj.position.clone();I.s0=obj.scale.clone();
 // keep how it looks now, then ease it square-on to the viewer
 I.rot=cam.quaternion.clone().invert().multiply(obj.quaternion);I.rot0=I.rot.clone();I.rotGoal=I.rot.clone();
 insp=I;st='inspect';$('#hint').hidden=true;tween(RM?.05:.85,k=>{I.anim=k},eio);emit()}
function inspTarget(){const I=insp,f=new THREE.Vector3(0,0,-1).applyQuaternion(cam.quaternion),maxD=f.z<-.05?(cam.position.z-.35)/-f.z*.8:I.dist,d=Math.min(I.dist,Math.max(.5,maxD)),k=d/I.dist,rt=new THREE.Vector3(1,0,0).applyQuaternion(cam.quaternion),up=new THREE.Vector3(0,1,0).applyQuaternion(cam.quaternion);
 return {p:cam.position.clone().addScaledVector(f,d).addScaledVector(rt,I.pan.x*k).addScaledVector(up,I.pan.y*k),q:cam.quaternion.clone().multiply(I.rot),s:I.scale.clone().multiplyScalar(k)}}
function stepInspect(){const I=insp;if(!I||I.leaving)return;I.rot.slerp(I.rotGoal,I.anim<1?.06:0);
 const t=inspTarget();if(I.anim<1){I.obj.position.lerpVectors(I.p0,t.p,I.anim);I.obj.quaternion.copy(I.q0).slerp(t.q,I.anim);I.obj.scale.lerpVectors(I.s0,t.s,I.anim)}else{I.obj.position.lerp(t.p,.35);I.obj.quaternion.slerp(t.q,.35);I.obj.scale.lerp(t.s,.35)}}
function resetInspect(){if(!insp)return;insp.rotGoal=insp.rot0.clone();const r0=insp.rot.clone(),d0=insp.dist,p0=insp.pan.clone();tween(.5,k=>{insp&&(insp.rot.copy(r0).slerp(insp.rotGoal,k),insp.dist=d0+(insp.base-d0)*k,insp.pan.set(p0.x*(1-k),p0.y*(1-k)))},eio)}
function putBack(){const I=insp;if(!I||I.leaving)return;I.leaving=true;ptrs.clear();drag=null;SFX.land();
 I.parent.updateMatrixWorld(true);const wp=I.parent.localToWorld(I.pos.clone()),wq=I.parent.getWorldQuaternion(new THREE.Quaternion()).multiply(I.quat),p0=I.obj.position.clone(),q0=I.obj.quaternion.clone(),s0=I.obj.scale.clone();
 tween(RM?.05:.7,k=>{I.obj.position.lerpVectors(p0,wp,k);I.obj.quaternion.copy(q0).slerp(wq,k);I.obj.scale.lerpVectors(s0,I.scale,k)},eio,()=>{I.parent.attach(I.obj);I.obj.position.copy(I.pos);I.obj.rotation.copy(I.rotE);I.obj.scale.copy(I.scale);insp=null;st=I.prevSt;camFrame=I.prevFrame;if(st!=='dress')$('#hint').hidden=false;lastAct=performance.now();emit()})}
function killNudge(){nudging=false}
function inspPointer(e,down){const p={x:e.clientX,y:e.clientY};
 if(down){ptrs.set(e.pointerId,p);canvas.setPointerCapture(e.pointerId);canvas.style.cursor='grabbing';
  if(ptrs.size>=2){const [a,b]=[...ptrs.values()];drag={kind:'insp',mode:'pinch',d0:Math.hypot(a.x-b.x,a.y-b.y)||1,dist0:insp.dist,m0:{x:(a.x+b.x)/2,y:(a.y+b.y)/2},pan0:insp.pan.clone(),moved:99}}
  else{const hit=ray.intersectObject(insp.obj,true).length>0,now=performance.now();if(hit&&insp.lastTap&&now-insp.lastTap<320){resetInspect();insp.lastTap=0}else insp.lastTap=hit?now:0;drag={kind:'insp',mode:(e.shiftKey||e.button===1||e.button===2)?'pan':'rot',x:p.x,y:p.y,moved:0,hit}}return}
 if(!drag||drag.kind!=='insp')return;ptrs.set(e.pointerId,p);const k=insp.dist*1.15/canvas.clientHeight;
 if(drag.mode==='pinch'&&ptrs.size>=2){const [a,b]=[...ptrs.values()],d=Math.hypot(a.x-b.x,a.y-b.y)||1,m={x:(a.x+b.x)/2,y:(a.y+b.y)/2};insp.dist=Math.min(insp.base*2.6,Math.max(.55,drag.dist0*drag.d0/d));insp.pan.set(drag.pan0.x+(m.x-drag.m0.x)*k,drag.pan0.y-(m.y-drag.m0.y)*k);return}
 const dx=p.x-drag.x,dy=p.y-drag.y;drag.x=p.x;drag.y=p.y;drag.moved+=Math.abs(dx)+Math.abs(dy);
 if(drag.mode==='pan'){insp.pan.x+=dx*k;insp.pan.y-=dy*k;return}
 const qy=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),dx*.0085),qx=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),dy*.0085);
 insp.rot.premultiply(qy).premultiply(qx);insp.rotGoal.copy(insp.rot)}
function hint(t){const h=$('#hint');h.classList.add('fade');setTimeout(()=>{h.textContent=t;h.classList.remove('fade')},250)}
function reset(){
 killTweens();st='sealed';flapA=0;pull=0;cardFlip=cardFlipT=0;present=null;
 if(card.parent!==cardPivot){cardPivot.add(card)}card.position.set(0,1.39/2,0);card.rotation.set(0,0,0);card.scale.setScalar(1);card.userData.top.rotation.x=Math.PI;card.userData.bot.rotation.x=-Math.PI;closeReader();
 envGroup.position.set(0,0,0);envGroup.rotation.set(0,0,0);envGroup.visible=true;faceUp='back';turning=false;resetStamp();
 sealGroup.visible=true;sealGroup.position.set(0,EH/2-FD,.039);sealGroup.rotation.set(0,0,-.08);sealGroup.scale.setScalar(1);
 if(sealGroup.parent!==envGroup)envGroup.add(sealGroup);items.forEach(it=>{it.root.visible=false;it.inSleeve=false;scene.add(it.root);it.root.scale.setScalar(1);slimItem(it,false)});if(sleeve)sleeve.root.visible=false;if(L.pack==='sleeve')stowSleeve();$('#peekbar').hidden=true;desk=[];hovered=focused=null;revealPending=false;if(letterCv)drawLetter();
 setGrab(.7,-.7);setPeel(0);setFlap(0);placeCard();glint.intensity=0;
 $('#hint').textContent='Peel the seal, or tap the envelope to turn it over';lastAct=performance.now();camFrame='sealed';
}

/* ---------- camera fit ---------- */
const FR={dressMin:[3.9,.05,.22,3.2],dress:[5.4,-.75,.2,3.3],sealed:[2.55,.05,.26],open:[3.5,.4,.32],pull:[4.4,.55,.24],card:[6.4,.4,0],pack:[5.2,.35,.16,6.6],desk:[6.6,-.15,.2,10.4],focus:[6.6,-.15,.2,10.4],spull:[3.9,-.85,.26,3.3,-2.85],peek:[6.6,-.15,.2,10.4]};let camK={d:0,y:0,t:0,x:0},camFrame='sealed';
const FRP={dressMin:[3.9,-.02,.2,3.1],dress:[6.6,-1.35,.2,2.7],sealed:[1.55,-.17,.22,1.15],desk:[8.3,-.45,.2,3.9],focus:[8.3,-.45,.2,3.9],peek:[8.3,-.45,.2,3.9],pack:[5.6,.35,.16,3.1]};
function camTarget(){const f=(cam.aspect<.85&&FRP[camFrame])||FR[camFrame]||FR.pull,t=Math.tan(THREE.MathUtils.degToRad(cam.fov/2)),need=Math.max(f[0],(f[3]||(f[0]===FR.sealed[0]?2.9:3.1))/cam.aspect);return{d:need/(2*t),y:f[1],t:f[2],x:f[4]||0}}
function fit(){const w=canvas.clientWidth||innerWidth,h=canvas.clientHeight||innerHeight;R.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix();const pt=cam.aspect<.85;if(lastPortrait!==null&&pt!==lastPortrait&&typeof relayoutDesk==='function')relayoutDesk();lastPortrait=pt;const c=camTarget();if(!camK.d){camK.d=c.d;camK.y=c.y;camK.t=c.t;camK.x=c.x}placeCam()}
function placeCam(){cam.position.set(camK.x,camK.y-Math.sin(camK.t)*camK.d,Math.cos(camK.t)*camK.d);cam.lookAt(camK.x,camK.y,0)}
on(window,'resize',fit);const _ro=new ResizeObserver(()=>fit());_ro.observe(canvas);

/* ---------- pointer ---------- */
const ray=new THREE.Raycaster(),ndc=new THREE.Vector2(),tmp=new THREE.Vector3();
let drag=null,ptr={x:0,y:0,in:false},lastF=0,lastP=0,lastT=0;
function setRay(e){const r=canvas.getBoundingClientRect();ndc.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);ray.setFromCamera(ndc,cam)}
function onPlane(z){const p=new THREE.Plane(new THREE.Vector3(0,0,1),-z);return ray.ray.intersectPlane(p,new THREE.Vector3())}
function hitEnv(){return ray.intersectObject(envGroup,true).length>0}
canvas.addEventListener('pointerdown',e=>{audio();if(AC&&AC.state==='suspended')AC.resume();setRay(e);lastAct=performance.now();if(turning)return;if(st==='inspect'){if(insp&&!insp.leaving)inspPointer(e,true);return}
 if(overLink()){drag={kind:'link',x0:e.clientX,y0:e.clientY,moved:0};canvas.setPointerCapture(e.pointerId);return}
 if(!stampOn&&!stampBusy&&stampGroup&&stampGroup.parent===scene&&ray.intersectObject(stampMesh,false).length){inspect(stampGroup);return}
 if(st!=='busy'&&st!=='sealed'&&sealGroup.parent===scene&&sealGroup.visible&&ray.intersectObject(sealGroup.userData.hit,false).length){inspect(sealGroup);return}
 if(faceUp==='front'&&(st==='sealed'||st==='desk')&&stampOn&&!stampBusy){const h=ray.intersectObject(stampMesh,false)[0];if(h){const l=stampGroup.worldToLocal(h.point.clone());stampGrab(l.x,l.y);drag={kind:'stamp',z:h.point.z,x0:e.clientX,y0:e.clientY,moved:0};canvas.setPointerCapture(e.pointerId);canvas.style.cursor='grabbing';lastT=performance.now();return}}
 if(st==='dress'&&faceUp==='back'){flapGeo.computeBoundingSphere();const fh=ray.intersectObject(flapPivot,true).find(h=>h.uv&&Math.abs(h.uv.x-.5)<.5*h.uv.y+.02);if(fh){drag={kind:'flap',dress:true,y0:onPlane(.03).y,a0:flapA,moved:0};canvas.setPointerCapture(e.pointerId);canvas.style.cursor='grabbing';lastT=performance.now();return}}
 if((st==='sealed'&&faceUp==='front')||st==='dress'){if(hitEnv()){drag={kind:'flip',x0:e.clientX,y0:e.clientY,moved:0};canvas.setPointerCapture(e.pointerId)}return}
 if(st==='sealed'){const h=ray.intersectObject(sealGroup.userData.hit,false)[0];if(!h){if(hitEnv()){drag={kind:'flip',x0:e.clientX,y0:e.clientY,moved:0};canvas.setPointerCapture(e.pointerId)}return}const l=sealGroup.worldToLocal(h.point.clone());setGrab(l.x,l.y);drag={kind:'peel',z:sealGroup.position.z};}
 else if(st==='open'&&hitEnv()){drag={kind:'flap',y0:onPlane(.03).y,a0:flapA,moved:0}}
 else if(st==='pull'&&hitEnv()){drag={kind:'pull',y0:onPlane(.03).y,p0:pull,moved:0}}
 else if(st==='card'){drag={kind:'tap',x0:e.clientX,y0:e.clientY}}
 else if(st==='spull'&&hitEnv()){drag={kind:'spull',y0:onPlane(.03).y,p0:spull,moved:0}}
 else if(st==='peek'){const kids=items.filter(i=>i.inSleeve).map(i=>i.root),h=ray.intersectObjects(kids,true)[0];if(h){let o=h.object;while(o&&!kids.includes(o))o=o.parent;const it=items.find(i=>i.root===o);if(it)takeOut(it)}return}
 else if(st==='desk'){if(!stampOn&&stampGroup&&stampGroup.parent===scene&&ray.intersectObject(stampMesh,false).length){inspect(stampGroup);return}const t=pickDesk();if(t){const p=onPlane(.02);drag={kind:'desk',t,ox:t.root.position.x-p.x,oy:t.root.position.y-p.y,x0:e.clientX,y0:e.clientY,moved:0}}}
 if(drag){canvas.setPointerCapture(e.pointerId);canvas.style.cursor='grabbing';lastT=performance.now()}});
canvas.addEventListener('pointermove',e=>{const r=canvas.getBoundingClientRect();ptr.x=(e.clientX-r.left)/r.width*2-1;ptr.y=-(e.clientY-r.top)/r.height*2+1;ptr.in=true;setRay(e);
 if(st==='inspect'){if(drag&&drag.kind==='insp')inspPointer(e,false);else canvas.style.cursor=insp&&ray.intersectObject(insp.obj,true).length?'grab':'zoom-out';return}
 if(!drag&&((!stampOn&&!stampBusy&&stampGroup&&stampGroup.parent===scene&&ray.intersectObject(stampMesh,false).length)||(st!=='busy'&&st!=='sealed'&&sealGroup.parent===scene&&sealGroup.visible&&ray.intersectObject(sealGroup.userData.hit,false).length))){canvas.style.cursor='zoom-in';return}
 if(!drag&&overLink()){canvas.style.cursor='pointer';return}
 if(!drag){let over=false;if(faceUp==='front'&&stampOn&&!stampBusy&&(st==='sealed'||st==='desk')&&ray.intersectObject(stampMesh,false).length){canvas.style.cursor='grab';return}if(st==='sealed'&&faceUp==='front'){canvas.style.cursor=hitEnv()?'pointer':'default';return}if(st==='sealed')over=ray.intersectObject(sealGroup.userData.hit,false).length>0;else if(st==='open'||st==='pull')over=hitEnv();else if(st==='card')over=true;else if(st==='desk'){hovered=pickDesk();over=!!hovered}else if(st==='spull')over=hitEnv();else if(st==='peek'){const kids=items.filter(i=>i.inSleeve).map(i=>i.root);over=ray.intersectObjects(kids,true).length>0}canvas.style.cursor=over?(st==='card'||st==='desk'?'pointer':'grab'):((st==='sealed'||st==='dress')&&hitEnv()?'pointer':'default');return}
 lastAct=performance.now();const now=performance.now(),dt=Math.max(1,now-lastT)/1000;lastT=now;
 if(drag.kind==='flip'||drag.kind==='link'){drag.moved=Math.max(drag.moved,Math.hypot(e.clientX-drag.x0,e.clientY-drag.y0));return}
 if(drag.kind==='stamp'){drag.moved=Math.max(drag.moved,Math.hypot(e.clientX-drag.x0,e.clientY-drag.y0));const p=onPlane(drag.z);if(!p)return;const l=stampGroup.worldToLocal(p),pd=(l.x-sS.x)*sD.x+(l.y-sS.y)*sD.y,f=Math.max(0,Math.min(stE*2+.2,pd*.5+.02)),sp=Math.abs(f-sF)/dt;setStampPeel(f);setLoop(peelG,Math.min(.5,sp*.9));if(Math.random()<Math.min(.9,sp*1.6))SFX.crackle();return}
 if(drag.kind==='spull'){const y=onPlane(.03).y;drag.moved=Math.max(drag.moved,Math.abs(y-drag.y0));const p=Math.max(0,Math.min(1,drag.p0+(y-drag.y0)/1.7)),sp=Math.abs(p-spull)/dt;spull=p;placeSleeve();setLoop(slideG,Math.min(.45,sp*.5));return}
 if(drag.kind==='desk'){drag.moved=Math.max(drag.moved,Math.hypot(e.clientX-drag.x0,e.clientY-drag.y0));if(drag.moved>6){const p=onPlane(.02);if(p){drag.t.drag=true;drag.t.root.position.x=p.x+drag.ox;drag.t.root.position.y=p.y+drag.oy}}return}
 if(drag.kind==='peel'){const p=onPlane(drag.z);if(!p)return;const l=sealGroup.worldToLocal(p);const pullD=(l.x-pS.x)*pDir.x+(l.y-pS.y)*pDir.y;const f=Math.max(0,Math.min(2*SR+.25,pullD*.5+.02));
  const sp=Math.abs(f-pF)/dt;setPeel(f);setLoop(peelG,Math.min(.5,sp*.9));if(Math.random()<Math.min(.9,sp*1.6))SFX.crackle()}
 else if(drag.kind==='flap'){const y=onPlane(.03).y;drag.moved=Math.max(drag.moved,Math.abs(y-drag.y0));const a=Math.max(0,Math.min(1,drag.a0+(y-drag.y0)/1.15));flapA=a;setFlap(a)}
 else if(drag.kind==='pull'){const y=onPlane(.03).y;drag.moved=Math.max(drag.moved,Math.abs(y-drag.y0));const p=Math.max(0,Math.min(1,drag.p0+(y-drag.y0)/1.75));const sp=Math.abs(p-pull)/dt;pull=p;placeCard();setLoop(slideG,Math.min(.45,sp*.5))}});
function release(){if(!drag)return;const d=drag;drag=null;canvas.style.cursor='default';setLoop(peelG,0);setLoop(slideG,0);
 if(d.kind==='link'){if(d.moved<10)window.open(LINK_URL,'_blank','noopener')}
 else if(d.kind==='flip'){if(d.moved<10)turnOver()}
 else if(d.kind==='stamp'){if(sF>stE*1.1)finishStamp();else{const f0=sF;tween(.38,k=>setStampPeel(f0*(1-k)),back);if(d.moved<10)turnOver()}}
 else if(d.kind==='peel'){if(pF>SR*1.1)finishPeel();else{const f0=pF;tween(.38,k=>setPeel(f0*(1-k)),back)}}
 else if(d.kind==='flap'&&d.dress){setFlapOpen(d.moved<.03?d.a0<.5:flapA>.5)}
 else if(d.kind==='flap'){if(flapA>.38||d.moved<.03)openFlap();else{const a0=flapA;tween(.4,k=>{flapA=a0*(1-k);setFlap(flapA)},eo)}}
 else if(d.kind==='pull'){if(pull>.48||d.moved<.03)pullOut();else{const p0=pull;tween(.45,k=>{pull=p0*(1-k);placeCard()},eo)}}
 else if(d.kind==='tap'){flipCard()}
 else if(d.kind==='spull'){if(spull>.45||d.moved<.03)sleeveOut();else{const p0=spull;tween(.45,k=>{spull=p0*(1-k);placeSleeve()},eo)}}
 else if(d.kind==='desk'){if(d.t.drag){d.t.drag=false;SFX.land()}else if(d.t.kind==='env'||d.t.kind==='seal')inspect(d.t.root);else focusItem(d.t)}}
const _up=e=>{if(st==='inspect'||(drag&&drag.kind==='insp')){const tapAway=drag&&drag.kind==='insp'&&drag.mode==='rot'&&!drag.hit&&drag.moved<6&&ptrs.size<=1;ptrs.delete(e.pointerId);if(tapAway){drag=null;putBack();return}if(ptrs.size&&drag&&drag.kind==='insp'){const q=[...ptrs.values()][0];drag={kind:'insp',mode:'rot',x:q.x,y:q.y,moved:99}}else{drag=null;canvas.style.cursor='grab'}return}release()};canvas.addEventListener('pointerup',_up);canvas.addEventListener('pointercancel',_up);
on(canvas,'wheel',e=>{if(st!=='inspect'||!insp)return;e.preventDefault();insp.dist=Math.min(insp.base*2.6,Math.max(.55,insp.dist*Math.exp(e.deltaY*.0015)))});
on(canvas,'contextmenu',e=>{if(st==='inspect')e.preventDefault()});
on(canvas,'dblclick',e=>{if(st==='inspect')resetInspect()});
canvas.addEventListener('pointerleave',()=>{ptr.in=false});

/* ---------- steps ---------- */
function finishPeel(){st='busy';camFrame='open';const f0=pF,f1=2*SR+Math.PI*RC+.25;
 tween(.32,k=>setPeel(f0+(f1-f0)*k),eo,()=>{SFX.sealOff();scene.attach(sealGroup);const p0=sealGroup.position.clone(),r0=sealGroup.rotation.clone();
  tween(.95,k=>{sealGroup.position.set(p0.x-pDir.x*1.6*k,p0.y-pDir.y*1.1*k+Math.sin(k*Math.PI)*.5,p0.z+2.2*k);sealGroup.rotation.set(r0.x+1.1*k,r0.y-.7*k,r0.z+2*k*(pDir.x>0?-1:1));sealGroup.scale.setScalar(1-.35*k)},eio,()=>{landSeal();st='open';hint('Lift the flap');lastAct=performance.now()})})}
function openFlap(){st='busy';camFrame='pull';const a0=flapA;SFX.flap();tween(1.05*(1-a0)+.3,k=>{flapA=a0+(1-a0)*k;setFlap(flapA)},eio,()=>{tween(.6,k=>setFlap(1,-Math.abs(Math.sin(k*Math.PI*2))*.26*(1-k)),k=>k);st='pull';hint('Pull the letter out');lastAct=performance.now()})}
function pullOut(){st='busy';const p0=pull;setLoop(slideG,.25);tween(.55*(1-p0)+.15,k=>{pull=p0+(1-p0)*k;placeCard()},eio,()=>{setLoop(slideG,0);SFX.thwip();presentCard()})}
function presentCard(){
 scene.attach(card);const P0=card.position.clone(),Q0=card.quaternion.clone();
 const t=Math.tan(THREE.MathUtils.degToRad(cam.fov/2)),dist=camTarget.call(null,camFrame='card').d,[cw,ch]=card.userData.size;
 const need=Math.max(cw/.8/cam.aspect,3*ch/.76);const z=Math.max(.3,dist-need/(2*t));const P1=new THREE.Vector3(0,FR.card[1],z);
 const e0=envGroup.position.clone();
 tween(1.15,k=>{card.position.lerpVectors(P0,P1,k);card.position.z+=Math.sin(k*Math.PI)*.3;card.quaternion.copy(Q0).slerp(new THREE.Quaternion(),k)},eio,()=>{
  SFX.unfold();tween(.8,k=>{card.userData.top.rotation.x=Math.PI*(1-k)},eio,()=>{
   SFX.unfold();tween(.8,k=>{card.userData.bot.rotation.x=-Math.PI*(1-k)},eio,()=>{SFX.chime();if(!new URLSearchParams(location.search).has('hold'))tween(.9,()=>{},k=>k,layoutDesk)})})});
 tween(1.4,k=>glint.intensity=k*.25,eio);
}
function flipCard(){if(st==='desk')openReader()}
function nextStep(){audio();if(turning)return;if(st==='sealed'&&faceUp==='front'){turnOver();return}if(st==='spull'){sleeveOut();return}if(st==='peek'){takeAll();return}if(st==='sealed'){setGrab(.7,-.7);finishPeel()}else if(st==='open')openFlap();else if(st==='pull')pullOut();else if(st==='card'||st==='desk')flipCard()}
canvas.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();nextStep()}});

/* ---------- idle nudges: show what can be touched ---------- */
let nudging=false;
function nudge(){if(RM||nudging||drag||turning||faceUp==='front'||st==='dress'||st==='inspect')return;nudging=true;SFX.nudge();
 if(st==='sealed'){setGrab(.7,-.7);tween(.9,k=>setPeel(Math.sin(k*Math.PI)*.07),k=>k,()=>nudging=false)}
 else if(st==='open'){tween(.9,k=>setFlap(Math.sin(k*Math.PI)*.07),k=>k,()=>{setFlap(0);nudging=false})}
 else if(st==='pull'){tween(.9,k=>{pull=Math.sin(k*Math.PI)*.06;placeCard()},k=>k,()=>{pull=0;placeCard();nudging=false})}
 else if(st==='spull'){tween(.9,k=>{spull=Math.sin(k*Math.PI)*.07;placeSleeve()},k=>k,()=>{spull=0;placeSleeve();nudging=false})}
 else nudging=false;lastAct=performance.now()}


/* ---------- the letter: content, sample media, composer, reader ---------- */
const L={seal:'💌',stamp:'seal',font:'type',text:`Dear night owl,

I wasn't sure what to write first, so here's the honest version. For about a year I've been building tiny mechanical keyboards from kits. The third one is finished and it sounds like rain on a tin roof. I've put in a photo and a short clip, because describing a sound is hopeless.

You said you lose track of time at 2 am. Same. Last night I was up on the terrace trying to find Saturn with a cheap pair of binoculars and found a satellite instead. I'm counting it as a win.

I also left you a voice note. It's me humming the song that was stuck in my head all week. No pressure to guess it.

Tell me what you're making right now, even if it's half finished. Especially if it's half finished.

— Indigo Heron`,photos:[],voices:[],video:null};
const FONTS={hand:{css:'"Caveat"',px:46,lh:60,w:700},book:{css:'"Libre Caslon Text"',px:30,lh:52,w:400},type:{css:'"JetBrains Mono"',px:26,lh:48,w:400}};
/* sample photos, drawn here */
function samplePhoto(i){return new Promise(res=>{const c=document.createElement('canvas');c.width=800;c.height=1000;const x=c.getContext('2d'),W=800,H=1000;
 if(i===0){let g=x.createLinearGradient(0,0,0,H);g.addColorStop(0,'#3A3036');g.addColorStop(1,'#1E1B21');x.fillStyle=g;x.fillRect(0,0,W,H);
  g=x.createRadialGradient(560,180,10,560,180,620);g.addColorStop(0,'rgba(255,205,130,.75)');g.addColorStop(1,'rgba(255,205,130,0)');x.fillStyle=g;x.fillRect(0,0,W,H);
  x.fillStyle='#6B4B36';x.fillRect(0,560,W,440);x.save();x.translate(400,640);x.rotate(-.12);x.fillStyle='rgba(0,0,0,.35)';x.fillRect(-300,-110,620,260);x.fillStyle='#E9E4D8';x.beginPath();x.roundRect(-310,-130,620,250,26);x.fill();
  const col=['#F4F0E6','#F4F0E6','#E4572E','#F4F0E6','#127A7A','#F4F0E6','#F4F0E6','#F2C230'];for(let r=0;r<4;r++)for(let k=0;k<11;k++){x.fillStyle=col[(r*11+k)%8];x.beginPath();x.roundRect(-285+k*52,-108+r*54,44,44,7);x.fill();x.fillStyle='rgba(0,0,0,.12)';x.fillRect(-285+k*52,-70+r*54,44,6)}x.restore();}
 else if(i===1){let g=x.createLinearGradient(0,0,0,H);g.addColorStop(0,'#0B1530');g.addColorStop(.7,'#2F4373');g.addColorStop(1,'#56628A');x.fillStyle=g;x.fillRect(0,0,W,H);
  for(let k=0;k<160;k++){x.fillStyle=`rgba(255,255,255,${Math.random()*.8+.2})`;x.beginPath();x.arc(Math.random()*W,Math.random()*560,Math.random()*1.8+.3,0,7);x.fill()}
  x.fillStyle='#F6EFD8';x.beginPath();x.arc(600,170,46,0,7);x.fill();x.strokeStyle='rgba(255,255,255,.7)';x.lineWidth=2;x.beginPath();x.moveTo(120,120);x.lineTo(420,300);x.stroke();
  [[0,640,180,360],[170,700,150,300],[320,610,210,390],[530,680,140,320],[660,620,140,380]].forEach(([bx,by,bw,bh])=>{x.fillStyle='#10162A';x.fillRect(bx,by,bw,bh);for(let a=bx+16;a<bx+bw-20;a+=34)for(let b=by+20;b<H;b+=46)if(Math.random()<.22){x.fillStyle='#F2C230';x.fillRect(a,b,16,22)}});}
 else{x.fillStyle='#C8B193';x.fillRect(0,0,W,H);x.fillStyle='#8F6A4A';x.fillRect(0,640,W,360);
  const steel=(cx,cy,rw,rh,hgt)=>{let g=x.createLinearGradient(cx-rw,0,cx+rw,0);g.addColorStop(0,'#7E848C');g.addColorStop(.35,'#E9ECEF');g.addColorStop(.6,'#A9AFB6');g.addColorStop(1,'#5F656D');x.fillStyle=g;x.fillRect(cx-rw,cy-hgt,rw*2,hgt);x.beginPath();x.ellipse(cx,cy,rw,rh,0,0,7);x.fill();x.fillStyle='#C9CED4';x.beginPath();x.ellipse(cx,cy-hgt,rw,rh,0,0,7);x.fill()};
  steel(400,820,230,52,70);steel(400,700,120,30,250);x.fillStyle='#6A3E22';x.beginPath();x.ellipse(400,450,108,26,0,0,7);x.fill();
  x.strokeStyle='rgba(255,255,255,.55)';x.lineWidth=7;x.lineCap='round';[340,400,460].forEach((sx,k)=>{x.beginPath();x.moveTo(sx,410);x.bezierCurveTo(sx-40,330,sx+40,280,sx-10,190-k*10);x.stroke()});}
 grain(x,W,H,10);c.toBlob(b=>res(URL.createObjectURL(b)),'image/jpeg',.88)})}
/* sample voice note: a short hum, synthesised offline and saved as a WAV */
async function sampleVoice(){const sr=22050,dur=6.4,O=new OfflineAudioContext(1,Math.ceil(sr*dur),sr);
 const notes=[392,440,494,523,494,440,392,330];notes.forEach((f,i)=>{const t=.2+i*.75;[1,2,3].forEach((hm,k)=>{const o=O.createOscillator(),g=O.createGain(),v=O.createOscillator(),vg=O.createGain();o.frequency.value=f*hm;v.frequency.value=5.2;vg.gain.value=f*hm*.008;v.connect(vg);vg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.22/(hm*1.6),t+.12);g.gain.setValueAtTime(.22/(hm*1.6),t+.55);g.gain.linearRampToValueAtTime(0,t+.78);o.connect(g);g.connect(O.destination);o.start(t);o.stop(t+.8);v.start(t);v.stop(t+.8)})});
 const buf=await O.startRendering(),d=buf.getChannelData(0),wav=new ArrayBuffer(44+d.length*2),v=new DataView(wav),w=(o,s)=>[...s].forEach((c,i)=>v.setUint8(o+i,c.charCodeAt(0)));
 w(0,'RIFF');v.setUint32(4,36+d.length*2,true);w(8,'WAVE');w(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,sr,true);v.setUint32(28,sr*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);w(36,'data');v.setUint32(40,d.length*2,true);
 for(let i=0;i<d.length;i++)v.setInt16(44+i*2,Math.max(-1,Math.min(1,d[i]+(Math.random()-.5)*.004))*32767,true);
 return URL.createObjectURL(new Blob([wav],{type:'audio/wav'}))}
/* sample video: a few seconds of keys being pressed, recorded from a canvas */
function sampleVideo(){return new Promise(res=>{try{const c=document.createElement('canvas');c.width=640;c.height=400;const x=c.getContext('2d');if(!c.captureStream||!window.MediaRecorder)return res(null);
 const mt=['video/webm;codecs=vp9','video/webm','video/mp4'].find(t=>MediaRecorder.isTypeSupported(t));if(!mt)return res(null);
 const rec=new MediaRecorder(c.captureStream(30),{mimeType:mt}),ch=[];rec.ondataavailable=e=>e.data.size&&ch.push(e.data);rec.onstop=()=>res(URL.createObjectURL(new Blob(ch,{type:mt.split(';')[0]})));
 const t0=performance.now();let raf;const draw=()=>{const t=(performance.now()-t0)/1000;x.fillStyle='#1E1B21';x.fillRect(0,0,640,400);const g=x.createRadialGradient(470,60,10,470,60,420);g.addColorStop(0,'rgba(255,205,130,.5)');g.addColorStop(1,'rgba(255,205,130,0)');x.fillStyle=g;x.fillRect(0,0,640,400);
  x.fillStyle='#E9E4D8';x.beginPath();x.roundRect(40,110,560,220,22);x.fill();const hot=Math.floor(t*7)%44;
  for(let r=0;r<4;r++)for(let k=0;k<11;k++){const i=r*11+k,dn=i===hot||i===(hot*7)%44;x.fillStyle=i%9===2?'#E4572E':i%13===4?'#127A7A':'#F4F0E6';x.beginPath();x.roundRect(62+k*49,130+r*48+(dn?4:0),42,dn?38:42,7);x.fill();if(dn){x.fillStyle='rgba(242,194,48,.35)';x.fillRect(62+k*49,134+r*48,42,38)}}
  x.fillStyle='#F4F0E6';x.font='600 20px "Instrument Sans",sans-serif';x.fillText('keyboard no. 3',44,372);if(t<4.2)raf=requestAnimationFrame(draw);else rec.stop()};
 rec.start();draw();setTimeout(()=>{cancelAnimationFrame(raf);if(rec.state==='recording')rec.stop()},5200)}catch(e){res(null)}})}

/* waveform from any audio url */
async function peaks(url,n=90){try{const ab=await (await fetch(url)).arrayBuffer();const b=await new OfflineAudioContext(1,1,44100).decodeAudioData(ab);const d=b.getChannelData(0),st=Math.floor(d.length/n),out=[];for(let i=0;i<n;i++){let m=0;for(let j=i*st;j<(i+1)*st;j+=8)m=Math.max(m,Math.abs(d[j]||0));out.push(m)}const mx=Math.max(...out)||1;return {p:out.map(v=>v/mx),dur:b.duration}}catch(e){return {p:Array.from({length:n},(_,i)=>.3+.5*Math.abs(Math.sin(i*.7))),dur:0}}}
const fmtT=s=>`${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}`;
function voiceEl(v,removable){if(hooks.renderVoice){const m=document.createElement('div');m.className='sh-voice-mount';hooks.renderVoice(m,v);return m}
const el=document.createElement('div');el.className='vn';el.innerHTML=`<button class="play" aria-label="Play voice note"><svg width="16" height="16" viewBox="0 0 16 16"><path d="M4 2l10 6-10 6z" fill="#fff"/></svg></button><canvas aria-hidden="true"></canvas><span class="t">${v.dur?fmtT(v.dur):'0:00'}</span>${removable?'<button class="x" aria-label="Remove voice note">×</button>':''}`;
 const a=new Audio(v.url),cv=el.querySelector('canvas'),btn=el.querySelector('.play'),tt=el.querySelector('.t');let raf;
 const draw=()=>{const r=cv.getBoundingClientRect(),dpr=Math.min(2,devicePixelRatio||1);cv.width=Math.max(10,r.width*dpr);cv.height=40*dpr;const x=cv.getContext('2d'),n=v.p?v.p.length:60,bw=cv.width/n,prog=a.duration?a.currentTime/a.duration:0;for(let i=0;i<n;i++){const h=Math.max(3*dpr,(v.p?v.p[i]:.4)*cv.height*.9);x.fillStyle=i/n<prog?LPAL.ink:'#C9CCF2';x.fillRect(i*bw+bw*.2,(cv.height-h)/2,bw*.6,h)}if(!a.paused){tt.textContent=fmtT(a.currentTime);raf=requestAnimationFrame(draw)}};
 btn.onclick=()=>{if(a.paused){a.play().catch(()=>{});btn.innerHTML='<svg width="16" height="16" viewBox="0 0 16 16"><path d="M3 2h4v12H3zM9 2h4v12H9z" fill="#FBFAF6"/></svg>';btn.setAttribute('aria-label','Pause voice note');draw()}else{a.pause()}};
 a.onpause=a.onended=()=>{btn.innerHTML='<svg width="16" height="16" viewBox="0 0 16 16"><path d="M4 2l10 6-10 6z" fill="#FBFAF6"/></svg>';btn.setAttribute('aria-label','Play voice note');cancelAnimationFrame(raf);draw();tt.textContent=fmtT(a.duration||v.dur||0)};
 requestAnimationFrame(draw);new ResizeObserver(()=>{if(a.paused)draw()}).observe(cv);
 if(removable)el.querySelector('.x').onclick=()=>{a.pause();L.voices.splice(L.voices.indexOf(v),1);renderAtt()};return el}

/* composer */
function setFont(f){L.font=f;emit()}
function renderAtt(){emit()}
function openWriter(){closeReader();writingFlag=true;setUi(LPAL);hint('Write your letter, then put it in the envelope');emit();hooks.onWrite&&hooks.onWrite()}
function closeWriter(){writingFlag=false;setUi(PAL);emit()}
function syncLetterSwatches(){}function syncSwatches(){}
$('#takeAll').onclick=()=>{if(st==='peek')takeAll()};$('#putDown').onclick=()=>{if(st==='peek')closePeek()};
let afterSeal=null,SHARED=null;
const MAX_PHOTOS=4;
async function downscale(url,side=1600,q=.85){const im=await loadImg(url);if(!im)throw new Error("That photo format can't be read here. Try a JPEG or PNG.");const k=Math.min(1,side/Math.max(im.width,im.height)),c=document.createElement('canvas');c.width=Math.round(im.width*k);c.height=Math.round(im.height*k);c.getContext('2d').drawImage(im,0,0,c.width,c.height);
 return await new Promise((res,rej)=>c.toBlob(b=>b?res(b):rej(new Error("That photo couldn't be prepared.")),'image/jpeg',q))}
L.accent='#000ECC';L.letterAccent='#000ECC';L.from='';L.to='';L.lining='dither';L.sealText='SEALED HELLO';
function drawInside(x,w,h){(LINING[L.lining]||LINING.dither)(x,w,h);x.save();x.fillStyle=PAL.env;x.beginPath();x.moveTo(0,h*.28);x.lineTo(w/2,h*.72);x.lineTo(w,h*.28);x.lineTo(w,h);x.lineTo(0,h);x.closePath();x.fill();
 x.strokeStyle='rgba(0,0,0,.18)';x.lineWidth=2;x.beginPath();x.moveTo(0,h*.28);x.lineTo(w/2,h*.72);x.lineTo(w,h*.28);x.stroke();x.restore()}
function drawPreview(){emit()}
async function uploadLetter(){const fd=new FormData();fd.append('meta',JSON.stringify({text:L.text,font:L.font,captions:L.photos.slice(0,MAX_PHOTOS).map(p=>p.caption||''),accent:L.accent,letterAccent:L.letterAccent,from:L.from.trim(),to:L.to.trim(),lining:L.lining,seal:L.seal,stamp:L.stamp,sealText:L.sealText}));
 const photos=L.photos.slice(0,MAX_PHOTOS),voice=L.voices[0]?await (await fetch(L.voices[0].url)).blob():null;
 // four photos and a long voice note can pass the upload limit, so shrink the photos further when they would
 let blobs=[];for(const p of photos)blobs.push(await downscale(p.url));
 const size=()=>fd.get('meta').length+(voice?voice.size:0)+blobs.reduce((a,b)=>a+b.size,0);
 if(size()>4.2e6){blobs=[];for(const p of photos)blobs.push(await downscale(p.url,1100,.78))}
 blobs.forEach((b,i)=>fd.append('photo'+i,b,'photo-'+i+'.jpg'));if(voice)fd.append('voice',voice,'voice');
 let total=0;for(const [,v] of fd.entries())total+=typeof v==='string'?v.length:v.size;if(total>4.2e6)throw new Error('Your letter and its files need to be under 4 MB in total. Try a shorter voice note or fewer photos.');
 let r;try{r=await fetch('/api/letters',{method:'POST',body:fd})}catch(e){throw new Error("Couldn't reach the site. Check your connection and try again.")}
 const j=await r.json().catch(()=>({}));if(r.status===413&&!j.error)throw new Error('Your letter and its files need to be under 4 MB in total. Try a shorter voice note or fewer photos.');if(!r.ok)throw new Error(j.error||'Your letter couldn\'t be saved. Please try again.');return j}
function writeOwn(){if(hooks.onWriteOwn)hooks.onWriteOwn();else location.href='/sealed-hello'}
/* a shared link opens as the recipient */
async function loadShared(id){let r;try{r=await fetch('/api/letters/'+encodeURIComponent(id))}catch(e){return 'offline'}if(r.status===404)return false;if(!r.ok)return 'offline';let d;try{d=await r.json()}catch(e){return 'offline'}if(!d||typeof d.text!=='string')return 'offline';SHARED=d;L.from=typeof d.from==='string'?d.from:'';L.to=typeof d.to==='string'?d.to:'';L.lining=LINING[d.lining]?d.lining:'dither';L.seal=typeof d.seal==='string'?d.seal:'💌';L.sealText=typeof d.sealText==='string'?d.sealText:'SEALED HELLO';L.stamp=typeof d.stamp==='string'?d.stamp:'heron';await applyAccent(d.accent||'#000ECC',{items:false});await applyLetterAccent(d.letterAccent||d.accent||'#000ECC',{items:false});
 L.text=d.text;L.font=d.font;L.photos=(d.photos||[]).map((url,i)=>({url,caption:(d.captions||[])[i]||''}));L.video=null;L.voices=[];
 if(d.voice){const pk=await peaks(d.voice);L.voices=[{url:d.voice,p:pk.p,dur:pk.dur}]}return true}

/* reader */
function openReader(){const s=$('#readSheet'),esc=t=>t.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 s.innerHTML=`<p class="from">${SHARED?'A letter for you · opens until '+new Date(SHARED.expiresAt).toLocaleDateString(undefined,{day:'numeric',month:'short'}):'Your letter'}</p><div class="body f-${L.font}">${esc(L.text)}</div>`;
 if(!revealPending&&(L.photos.length||L.voices.length||L.video)){const e=document.createElement('div');e.className='encl';e.innerHTML='<h3>Enclosed</h3>';
  if(L.photos.length){const g=document.createElement('div');g.className='pols';L.photos.forEach((ph,i)=>{const p=document.createElement('figure');p.className='pol';p.style.margin='0';p.style.setProperty('--r',[-3,2.5,-1.5,3.5][i%4]+'deg');p.innerHTML='<img alt="Enclosed photo">'+(ph.caption?`<p>${esc(ph.caption)}</p>`:'');p.querySelector('img').src=ph.url;p.querySelector('img').onclick=()=>{if(hooks.onPhoto){hooks.onPhoto(i);return}const b=document.createElement('div');b.className='big';b.innerHTML='<img alt="">';b.querySelector('img').src=ph.url;b.onclick=()=>b.remove();root.append(b)};g.append(p)});e.append(g)}
  if(L.voices.length){const vb=document.createElement('div');vb.style.cssText='display:grid;gap:12px;margin-top:26px';L.voices.forEach(v=>vb.append(voiceEl(v,false)));e.append(vb)}
  if(L.video){const d=document.createElement('div');d.className='vid';d.style.marginTop='26px';d.innerHTML='<video controls playsinline preload="metadata"></video>';d.querySelector('video').src=L.video;e.append(d)}
  s.append(e)}
 const f=document.createElement('div');f.className='foot';f.innerHTML=revealPending?'<button class="btn" id="backDesk">Back to the desk</button><button class="btn pri" id="more">There\'s more inside</button>':'<button class="btn" id="backDesk">Back to the desk</button><button class="btn pri" id="writeBack">'+(SHARED?'Write your own':'Write back')+'</button>';s.append(f);
 f.querySelector('#backDesk').onclick=closeReader;if(revealPending)f.querySelector('#more').onclick=revealMore;else f.querySelector('#writeBack').onclick=SHARED?writeOwn:openWriter;
 $('#read').classList.add('on');$('#read').scrollTop=0}
function closeReader(){focused=null;const r=$('#read');if(!r.classList.contains('on'))return;r.querySelectorAll('audio,video').forEach(m=>m.pause());r.classList.remove('on')}
on(window,'keydown',e=>{if(e.key!=='Escape')return;if(st==='inspect'){e.preventDefault();putBack();return}const big=root.querySelector('.big'),open=root.querySelector('#read.on')||st==='focus'||st==='peek'||big;if(!open)return;e.preventDefault();if(st==='peek')closePeek();closeReader();if(big)big.remove()});

/* the 3D letter: a sheet folded in three, text drawn from what you wrote */
const LW=1024,LPH=659;let letterCv,letterTex,outerTex;
function wrapLines(x,text,maxW){const out=[];text.split('\n').forEach(par=>{if(!par.trim()){out.push('');return}let line='';par.split(/\s+/).forEach(w=>{const t=line?line+' '+w:w;if(x.measureText(t).width>maxW&&line){out.push(line);line=w}else line=t});out.push(line)});return out}
const loadImg=u=>new Promise(r=>{const i=new Image();if(!/^(blob|data):/.test(u))i.crossOrigin='anonymous';i.onload=()=>r(i);i.onerror=()=>r(null);i.src=u});
let PINS=[];
async function drawLetter(opts={}){const media=opts.media??(L.pack==='pinned'&&items.length>0),x=letterCv.getContext('2d'),H=LPH*3,F=FONTS[L.font];
 x.fillStyle=LPAL.paper;x.fillRect(0,0,LW,H);grain(x,LW,H,7);
 x.strokeStyle='rgba(30,47,107,.08)';x.lineWidth=2;[LPH,LPH*2].forEach(y=>{x.beginPath();x.moveTo(0,y);x.lineTo(LW,y);x.stroke()});
 if(L.font==='hand'){x.strokeStyle=LPAL.rule;x.lineWidth=1.5;for(let y=120;y<H-40;y+=F.lh){x.beginPath();x.moveTo(70,y+12);x.lineTo(media?610:LW-70,y+12);x.stroke()}}
 x.fillStyle=LPAL.ink;x.font=`${F.w} ${F.px}px ${F.css}`;x.textBaseline='alphabetic';
 const colW=media?520:LW-140,lines=wrapLines(x,L.text,colW);let y=120,i=0;
 for(;i<lines.length;i++){if(y>H-60)break;x.fillText(lines[i],70,y);y+=lines[i]===''?F.lh*.6:F.lh}
 if(i<lines.length){x.font='600 22px "Instrument Sans"';x.fillText('continued on the next page…',70,H-28)}
 PINS=[];
 if(media){const plan=[],P=[[812,205,290,.05],[808,862,280,-.05],[800,1190,280,.03],[818,1532,290,.04]];let pi=0;
  items.forEach((it,idx)=>{if(it.kind==='photo'&&pi<P.length)plan.push([idx,P[pi++]])});
  const vi=items.findIndex(t=>t.kind==='voice');if(vi>=0)plan.push([vi,[800,528,330,-.03]]);
  const di=items.findIndex(t=>t.kind==='video');if(di>=0)plan.push([di,[796,1168,330,.03]]);
  plan.forEach(([idx,[cx,cy,w,r]])=>{const it=items[idx],src=it.cv,h=w*src.height/src.width;x.save();x.translate(cx,cy);x.rotate(r);x.fillStyle='rgba(20,20,30,.16)';x.fillRect(-w/2+7,-h/2+9,w,h);x.drawImage(src,-w/2,-h/2,w,h);
   if(it.kind!=='photo'){x.strokeStyle='#7E858F';x.lineWidth=6;x.beginPath();x.roundRect(-w/2+22,-h/2-26,30,74,15);x.stroke()}x.restore();PINS[idx]={cx,cy,w,r}})}
 letterTex.needsUpdate=true;
 const ox=outerTex.image.getContext('2d');ox.fillStyle=LPAL.paper;ox.fillRect(0,0,LW,LPH);grain(ox,LW,LPH,7);
 ox.fillStyle=LPAL.ink;ox.font='500 20px "JetBrains Mono"';spaced(ox,'by hand, via sealed hello',70,80,1,'left');
 ox.font='52px "Caveat"';ox.fillText('For you,',90,300);ox.fillText('sealed by hand',90,372);
 const n=L.photos.length,v=L.voices.length,vd=L.video?1:0,bits=[n?`${n} photo${n>1?'s':''}`:'',v?`${v} voice note${v>1?'s':''}`:'',vd?'a video':''].filter(Boolean);
 ox.font='500 22px "JetBrains Mono"';ox.globalAlpha=.75;ox.fillText(bits.length?'Enclosed: '+bits.join(', '):'A letter',94,452);ox.globalAlpha=1;
 stampAt(ox,'color',800,50,150,185,LPAL.paper);outerTex.needsUpdate=true}
function makeLetter(){const cw=2.16,ch=1.39,g=new THREE.Group();
 letterCv=document.createElement('canvas');letterCv.width=LW;letterCv.height=LPH*3;letterTex=new THREE.CanvasTexture(letterCv);letterTex.encoding=THREE.sRGBEncoding;letterTex.anisotropy=8;
 const oc=document.createElement('canvas');oc.width=LW;oc.height=LPH;outerTex=new THREE.CanvasTexture(oc);outerTex.encoding=THREE.sRGBEncoding;outerTex.anisotropy=8;
 const fm=new THREE.MeshStandardMaterial({map:letterTex,roughness:.92,envMapIntensity:.3}),bm=letterBackMat=new THREE.MeshStandardMaterial({color:LPAL.paper,roughness:.94,envMapIntensity:.3}),om=new THREE.MeshStandardMaterial({map:outerTex,roughness:.92,envMapIntensity:.3});
 const panel=(third,backMat)=>{const grp=new THREE.Group(),geo=new THREE.PlaneGeometry(cw,ch),uv=geo.attributes.uv;for(let k=0;k<uv.count;k++)uv.setY(k,(uv.getY(k)+(2-third))/3);
  const f=new THREE.Mesh(geo,fm),b=new THREE.Mesh(new THREE.PlaneGeometry(cw,ch),backMat);b.rotation.y=Math.PI;b.position.z=-.0012;[f,b].forEach(m=>{m.castShadow=true;m.receiveShadow=true;grp.add(m)});return grp};
 const mid=panel(1,bm);g.add(mid);
 const top=new THREE.Group();top.position.set(0,ch/2,.007);const tp=panel(0,om);tp.position.y=ch/2;tp.children[1].rotation.z=Math.PI;top.add(tp);top.rotation.x=Math.PI;g.add(top);
 const bot=new THREE.Group();bot.position.set(0,-ch/2,.0035);const bp=panel(2,bm);bp.position.y=-ch/2;bot.add(bp);bot.rotation.x=-Math.PI;g.add(bot);
 g.userData={size:[cw,ch],top,bot};g.position.y=ch/2;return g}


/* ---------- desk: every enclosed thing is an object you can pick up ---------- */
let items=[],desk=[],hovered=null,focused=null,sleeve=null,revealPending=false;
L.pack='pinned';
const SPOTS={letter:[.15,.25,-.03],env:[-2.9,-1.4,.1],seal:[-4.1,.2,.5],sleeve:[2.05,-2.3,-.07],
 media:[[2.62,1.62,-.12],[3.95,.32,.1],[2.62,-.98,-.06],[3.98,-2.2,.08],[-2.8,1.5,-.08],[-4.15,-2.65,.06],[1.35,-2.75,.05],[-1.3,-2.85,-.05]]};
function cvTex(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;const t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;t.anisotropy=8;return [c.getContext('2d'),t]}
function slab(w,h,d,tex,opts={}){const g=new THREE.Group(),m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshPhysicalMaterial({map:tex,roughness:opts.r??.75,clearcoat:opts.cc??0,clearcoatRoughness:.3,envMapIntensity:opts.env??.45}));m.position.z=d/2+.0006;
 const b=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshStandardMaterial({color:opts.edge||'#F2F1EC',roughness:.85,envMapIntensity:.3}));[m,b].forEach(o=>{o.castShadow=true;o.receiveShadow=true;g.add(o)});return g}
function photoItem(ph){const [x,t]=cvTex(512,624);x.fillStyle='#FFFFFF';x.fillRect(0,0,512,624);x.fillStyle='#E9E7E1';x.fillRect(32,32,448,448);
 const ready=loadImg(ph.url).then(im=>{if(!im)return;const s=Math.max(448/im.width,448/im.height);x.save();x.beginPath();x.rect(32,32,448,448);x.clip();x.drawImage(im,32+(448-im.width*s)/2,32+(448-im.height*s)/2,im.width*s,im.height*s);x.restore();
  x.fillStyle=LPAL.ink;x.font='600 40px "Caveat"';const words=(ph.caption||'').split(' ');let line='',y=540;for(const w of words){const tt=line?line+' '+w:w;if(x.measureText(tt).width>440&&line){x.fillText(line,36,y);line=w;y+=40;if(y>600)break}else line=tt}if(y<=600)x.fillText(line,36,y);
  x.fillStyle=LPAL.tape;x.globalAlpha=.85;x.fillRect(196,0,120,26);x.globalAlpha=1;t.needsUpdate=true});
 return {root:slab(1.0,1.22,.008,t,{r:.55,cc:.4}),kind:'photo',data:ph,base:.012,lift:0,cv:x.canvas,w:1.0,ready}}
function voiceItem(v){const [x,t]=cvTex(640,400);const W=640,H=400;
 x.fillStyle='#E9E3D4';x.beginPath();x.roundRect(0,0,W,H,26);x.fill();x.fillStyle='#D8D0BC';x.beginPath();x.roundRect(24,22,W-48,H-44,18);x.fill();
 x.fillStyle=LPAL.tape;x.fillRect(48,44,W-96,92);x.fillStyle=LPAL.ink;x.font='700 46px "Caveat"';x.fillText('Voice note',70,104);x.font='500 20px "JetBrains Mono"';x.textAlign='right';x.fillText(v.dur?fmtT(v.dur):'',W-70,100);x.textAlign='left';
 x.fillStyle='#2A2E36';x.beginPath();x.roundRect(150,160,340,110,55);x.fill();[[215,215],[425,215]].forEach(([cx,cy])=>{x.fillStyle='#F4F1E8';x.beginPath();x.arc(cx,cy,40,0,7);x.fill();x.fillStyle='#2A2E36';x.beginPath();x.arc(cx,cy,16,0,7);x.fill();x.fillStyle='#F4F1E8';for(let k=0;k<6;k++){const a=k*Math.PI/3;x.fillRect(cx+Math.cos(a)*14-3,cy+Math.sin(a)*14-3,6,6)}});
 const p=v.p||[],n=p.length||60,bw=(W-120)/n;x.fillStyle=LPAL.ink;for(let i=0;i<n;i++){const h=Math.max(4,(p[i]??.4)*70);x.fillRect(60+i*bw+bw*.2,330-h/2,bw*.6,h)}
 return {root:slab(1.3,.81,.05,t,{r:.5,cc:.6,edge:'#CFC6B0'}),kind:'voice',data:v,base:.026,lift:0,cv:x.canvas,w:1.3,ready:Promise.resolve()}}
function videoItem(url){const [x,t]=cvTex(640,400);const W=640,H=400;const draw=(frame)=>{x.fillStyle='#14181F';x.fillRect(0,0,W,H);x.fillStyle='#F2EFE6';for(let k=0;k<14;k++){x.beginPath();x.roundRect(20+k*45,16,24,20,4);x.fill();x.beginPath();x.roundRect(20+k*45,H-36,24,20,4);x.fill()}
  x.fillStyle='#262B35';x.fillRect(20,52,W-40,H-104);if(frame){const s=Math.max((W-40)/frame.videoWidth,(H-104)/frame.videoHeight);x.save();x.beginPath();x.rect(20,52,W-40,H-104);x.clip();x.drawImage(frame,20+(W-40-frame.videoWidth*s)/2,52+(H-104-frame.videoHeight*s)/2,frame.videoWidth*s,frame.videoHeight*s);x.restore()}
  x.fillStyle='rgba(20,24,31,.55)';x.beginPath();x.arc(W/2,H/2,44,0,7);x.fill();x.fillStyle='#F2C230';x.beginPath();x.moveTo(W/2-14,H/2-22);x.lineTo(W/2+24,H/2);x.lineTo(W/2-14,H/2+22);x.fill();t.needsUpdate=true};
 draw(null);const ready=new Promise(res=>{setTimeout(res,1500);try{const vd=document.createElement('video');vd.muted=true;vd.playsInline=true;vd.preload='auto';vd.src=url;vd.addEventListener('loadeddata',()=>{try{vd.currentTime=Math.min(.5,(vd.duration||1)/3)}catch(e){res()}});vd.addEventListener('seeked',()=>{draw(vd);res()},{once:true});vd.addEventListener('error',res)}catch(e){res()}});
 return {root:slab(1.3,.81,.012,t,{r:.6,cc:.15,edge:'#20242C',env:.15}),kind:'video',data:url,base:.014,lift:0,cv:x.canvas,w:1.3,ready}}
const SW=1.5,SH=1.2,SF=.26,INSIDE=[[-.22,-.06,.06],[.19,-.04,-.07],[0,-.12,.02],[.05,-.27,-.04],[-.05,-.31,.03],[.12,-.2,0],[-.12,-.22,.02],[0,-.25,-.02]];
function crinkle(x,w,h,seed){let s0=seed;const r=()=>(s0=s0*16807%2147483647)/2147483647;for(let i=0;i<70;i++){const a=r()*Math.PI,len=40+r()*160,cx=r()*w,cy=r()*h;x.strokeStyle=`rgba(255,255,255,${.06+r()*.12})`;x.lineWidth=1+r()*2;x.beginPath();x.moveTo(cx,cy);x.lineTo(cx+Math.cos(a)*len,cy+Math.sin(a)*len*.4);x.stroke()}
 for(let i=0;i<40;i++){x.strokeStyle=`rgba(30,40,70,${.025+r()*.03})`;x.lineWidth=1;const cx=r()*w,cy=r()*h;x.beginPath();x.moveTo(cx,cy);x.lineTo(cx+(r()-.5)*120,cy+(r()-.5)*40);x.stroke()}}
function makeSleeve(){const g=new THREE.Group(),PX=600;
 // back panel with its open flap
 const [bx,bt]=cvTex(900,Math.round(900*(SH+SF)/SW)),BW=900,BH=bx.canvas.height,fl=SF/(SH+SF)*BH;bx.clearRect(0,0,BW,BH);
 bx.fillStyle='rgba(232,237,243,.86)';bx.beginPath();bx.moveTo(0,fl);bx.lineTo(0,BH);bx.lineTo(BW,BH);bx.lineTo(BW,fl);bx.lineTo(BW-60,10);bx.quadraticCurveTo(BW-70,0,BW-90,0);bx.lineTo(90,0);bx.quadraticCurveTo(70,0,60,10);bx.closePath();bx.fill();
 crinkle(bx,BW,BH,7);bx.strokeStyle='rgba(30,40,70,.16)';bx.lineWidth=3;bx.beginPath();bx.moveTo(0,fl);bx.lineTo(BW,fl);bx.stroke();
 const back=new THREE.Mesh(new THREE.PlaneGeometry(SW,SH+SF),new THREE.MeshPhysicalMaterial({map:bt,transparent:true,roughness:.5,clearcoat:.2,envMapIntensity:.5,side:THREE.DoubleSide,depthWrite:false}));back.position.y=SF/2;back.renderOrder=1;back.castShadow=true;back.customDepthMaterial=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,map:bt,alphaTest:.4});
 // front panel: frosted, seams, bottom fold, thumb notch, a small label
 const [fx,ft]=cvTex(900,720),FW=900,FH=720;fx.clearRect(0,0,FW,FH);fx.fillStyle='rgba(240,244,248,.6)';fx.fillRect(0,0,FW,FH);crinkle(fx,FW,FH,19);
 fx.fillStyle='rgba(255,255,255,.32)';fx.fillRect(0,0,26,FH);fx.fillRect(FW-26,0,26,FH);fx.fillRect(0,FH-30,FW,30);
 fx.strokeStyle='rgba(30,40,70,.18)';fx.lineWidth=2;[[26,0,26,FH],[FW-26,0,FW-26,FH],[0,FH-30,FW,FH-30]].forEach(([a,b,c,d])=>{fx.beginPath();fx.moveTo(a,b);fx.lineTo(c,d);fx.stroke()});
 fx.save();fx.globalCompositeOperation='destination-out';fx.beginPath();fx.arc(FW/2,0,70,0,Math.PI);fx.fill();fx.restore();
 fx.strokeStyle='rgba(30,40,70,.2)';fx.lineWidth=2;fx.beginPath();fx.arc(FW/2,0,70,0,Math.PI);fx.stroke();
 fx.save();fx.translate(FW-230,FH-150);fx.rotate(-.04);fx.fillStyle='#FBFAF6';fx.shadowColor='rgba(0,0,0,.15)';fx.shadowBlur=6;fx.fillRect(0,0,190,84);fx.shadowBlur=0;fx.fillStyle='#142257';fx.font='700 40px "Caveat"';fx.fillText('For you',22,56);fx.restore();
 const front=new THREE.Mesh(new THREE.PlaneGeometry(SW,SH),new THREE.MeshPhysicalMaterial({map:ft,transparent:true,roughness:.42,clearcoat:.35,clearcoatRoughness:.4,envMapIntensity:.7,depthWrite:false}));front.position.z=.012;front.renderOrder=3;
 const contents=new THREE.Group();g.add(back,contents,front);g.visible=false;scene.add(g);
 return {root:g,kind:'sleeve',base:.02,lift:0,contents,peek:0}}

async function buildItems(){items.forEach(it=>{if(it.root.parent)it.root.parent.remove(it.root)});if(sleeve){sleeve.root.parent&&sleeve.root.parent.remove(sleeve.root);sleeve=null}items=[];
 L.photos.slice(0,5).forEach(ph=>items.push(photoItem(ph)));L.voices.slice(0,2).forEach(v=>items.push(voiceItem(v)));if(L.video)items.push(videoItem(L.video));
 items.forEach(it=>{it.root.visible=false;scene.add(it.root)});await Promise.all(items.map(i=>i.ready));sleeve=makeSleeve()}
function insideItem(it,i){const p=INSIDE[i%INSIDE.length];sleeve.contents.add(it.root);it.root.visible=true;it.root.position.set(p[0],p[1],.002+i*.0011);it.root.rotation.set(0,0,p[2]);it.root.scale.set(.78,.78,.001);slimItem(it,true);it.inSleeve=true}
function slimItem(it,on){const [face,edge]=it.root.children;edge.visible=!on;face.castShadow=edge.castShadow=!on;face.receiveShadow=!on}
function stowSleeve(){if(!sleeve||!items.length)return;items.forEach((it,i)=>insideItem(it,i));sleeve.peek=0;if(!sleevePivot){sleevePivot=new THREE.Group();envGroup.add(sleevePivot)}sleevePivot.add(sleeve.root);sleeve.root.position.set(0,SH/2,0);sleeve.root.rotation.set(0,0,0);sleeve.root.scale.setScalar(1);sleeve.root.visible=true;spull=0;placeSleeve()}
let sleevePivot=null,spull=0;
function placeSleeve(){if(!sleevePivot)return;sleevePivot.position.set(0,-EH/2+.05+spull*1.62,.003);const k=Math.max(0,Math.min(1,(spull-.7)/.3));sleevePivot.rotation.x=k*k*.5}

const PORTRAIT={letter:[0,.95,-.02],env:[-.05,-2.65,.05],seal:[1.28,-1.56,.5]};
const portrait=()=>cam.aspect<.85,spots=()=>portrait()?PORTRAIT:SPOTS;
let lastPortrait=null;
function relayoutDesk(){if(st!=='desk')return;const SP=spots(),moves=[[card,SP.letter,.02],[envGroup,SP.env,0]];if(sealGroup.parent===scene)moves.push([sealGroup,SP.seal,.012]);
 moves.forEach(([o,[x,y,r],z])=>{const p0=o.position.clone(),r0=o.rotation.z;tween(1.1,k=>{o.position.set(p0.x+(x-p0.x)*k,p0.y+(y-p0.y)*k,o.position.z);o.rotation.z=r0+(r-r0)*k},eio)})}
function pickDesk(){const roots=desk.map(d=>d.root);const h=ray.intersectObjects(roots,true);if(!h.length)return null;let o=h[0].object;while(o&&!roots.includes(o))o=o.parent;return desk.find(d=>d.root===o)||null}
const wait=(sec,fn)=>tween(sec,()=>{},k=>k,fn);
/* move one item along a soft arc to its place on the desk */
function flyTo(it,from,fromScale,fromRot,sp,delay,done){wait(delay,()=>{it.root.visible=true;it.root.position.copy(from);it.root.rotation.set(0,0,fromRot);it.root.scale.setScalar(fromScale);SFX.slideIn();
 tween(.95,k=>{it.root.position.set(from.x+(sp[0]-from.x)*k,from.y+(sp[1]-from.y)*k,from.z+(it.base-from.z)*k+Math.sin(k*Math.PI)*.5);it.root.rotation.z=fromRot+(sp[2]-fromRot)*k;it.root.scale.setScalar(fromScale+(1-fromScale)*k)},eio,()=>{SFX.land();done&&done()})})}
function spillFromEnvelope(done){const er=envGroup.rotation.z,mouth=new THREE.Vector3(0,EH/2-.25,.03);envGroup.localToWorld(mouth);
 tween(.35,k=>{envGroup.rotation.z=er+Math.sin(k*Math.PI*4)*.04*(1-k)},k=>k,()=>{if(!items.length)return done();items.forEach((it,i)=>flyTo(it,mouth,.3,er,SPOTS.media[i%SPOTS.media.length],i*.22,i===items.length-1?done:null))})}
function layoutDesk(){st='busy';camFrame='desk';
 const SP=spots(),[lx,ly,lr]=SP.letter,P0=card.position.clone(),Q0=card.quaternion.clone(),Q1=new THREE.Quaternion().setFromEuler(new THREE.Euler(0,0,lr));
 tween(1.5,k=>{card.position.set(P0.x+(lx-P0.x)*k,P0.y+(ly-P0.y)*k,P0.z+(.02-P0.z)*k+Math.sin(k*Math.PI)*.12);card.quaternion.copy(Q0).slerp(Q1,k)},eio);
 const e0=envGroup.position.clone(),r0=envGroup.rotation.z,[ex,ey,er]=SP.env;
 tween(1.5,k=>{envGroup.position.set(e0.x+(ex-e0.x)*k,e0.y+(ey-e0.y)*k,0);envGroup.rotation.z=r0+(er-r0)*k},eio,()=>{
  if(false){}
  else if(L.pack==='sleeve'&&items.length&&sleeve&&sleeve.root.parent===sleevePivot){st='spull';camFrame='spull';hint('There\'s a sleeve tucked in behind it. Pull it out');lastAct=performance.now()}
  else{revealPending=L.pack==='later'&&items.length>0;deskReady()}})}
function unclip(){card.updateMatrixWorld(true);const [cw,ch]=card.userData.size,lr=SPOTS.letter[2];const starts=items.map((it,idx)=>{const pn=PINS[idx];if(!pn)return null;const v=new THREE.Vector3((pn.cx/LW-.5)*cw,(.5-pn.cy/(LPH*3))*3*ch,.02);card.localToWorld(v);return {v,s:(pn.w/LW*cw)/it.w,r:lr-pn.r}});
 drawLetter({media:false});let left=items.length;const fin=()=>{if(--left===0)deskReady()};
 items.forEach((it,i)=>{const st0=starts[i]||{v:card.position.clone(),s:.4,r:lr};flyTo(it,st0.v,st0.s,st0.r,SPOTS.media[i%SPOTS.media.length],.15+i*.18,fin)})}
function sleeveOut(){st='busy';const p0=spull;setLoop(slideG,.22);tween(.6*(1-p0)+.2,k=>{spull=p0+(1-p0)*k;placeSleeve()},eio,()=>{setLoop(slideG,0);SFX.thwip();
 scene.attach(sleeve.root);const P0=sleeve.root.position.clone(),Q0=sleeve.root.quaternion.clone(),sp=SPOTS.sleeve,Q1=new THREE.Quaternion().setFromEuler(new THREE.Euler(0,0,sp[2]));
 tween(1.3,k=>{sleeve.root.position.set(P0.x+(sp[0]-P0.x)*k,P0.y+(sp[1]-P0.y)*k,P0.z+(sleeve.base-P0.z)*k+Math.sin(k*Math.PI)*.45);sleeve.root.quaternion.copy(Q0).slerp(Q1,k)},eio,()=>{SFX.land();camFrame='desk';deskReady();hint('Tap the sleeve to look inside')})})}

function revealMore(){if(!revealPending)return;revealPending=false;closeReader();st='busy';hint('The rest of what was inside');spillFromEnvelope(deskReady)}
function deskReady(){if(stampOn&&!stampBusy&&stampGroup&&!deskReady.peeling){deskReady.peeling=true;wait(1.4,()=>{deskReady.peeling=false;if(st==='desk'&&stampOn&&!stampBusy&&!insp){stampGrab(.6,.8);finishStamp()}})}
desk=[{root:card,kind:'letter',base:.02,lift:0},{root:envGroup,kind:'env',base:0,lift:0},...(sealGroup.parent===scene?[{root:sealGroup,kind:'seal',base:.012,lift:0}]:[]),...(sleeve&&sleeve.root.visible&&sleeve.root.parent===scene?[sleeve]:[]),...items.filter(i=>i.root.visible&&i.root.parent===scene)];
 st='desk';hint(revealPending?'Read the letter first. There\'s more in the envelope':items.length?'Tap a photo or note on the letter to open it, or the letter to read it':'Tap the letter to read it. Drag things around');lastAct=performance.now()}
function sealBeside(){const e=envGroup.getWorldPosition(new THREE.Vector3());return portrait()?[e.x+1.35,e.y-EH/2-.35,.35]:[e.x-EW/2-.5,e.y+.05,.35]}
/* when the desk is laid out, the peeled seal and stamp glide to their desk places */
function settleOnDesk(){const go=(g,[x,y,r],z)=>{if(!g||g.parent!==scene)return;const p0=g.position.clone(),r0=g.rotation.z;if(Math.hypot(p0.x-x,p0.y-y)<.05)return;tween(.9,k=>{g.position.set(p0.x+(x-p0.x)*k,p0.y+(y-p0.y)*k,z+Math.sin(k*Math.PI)*.25);g.rotation.z=r0+(r-r0)*k},eio)};
 if(sealGroup.visible&&!insp)go(sealGroup,spots().seal,.012);if(!stampOn&&!stampBusy&&!insp)go(stampGroup,stampSpot(),.014)}
/* a recipient first sees the address side: who it's from, who it's for, the stamp */
function showFrontFirst(){envGroup.rotation.y=Math.PI;faceUp='front';camFrame='open';const f=camTarget();camK={...f};placeCam();$('#hint').textContent=stampOn?'Tap the envelope to turn it over, or peel the stamp':'Tap the envelope to turn it over';emit()}
function landSeal(){const [sx,sy,sr]=st==='desk'?spots().seal:sealBeside(),p0=sealGroup.position.clone(),r0=sealGroup.rotation.clone(),s0=sealGroup.scale.x,f0=pF;
 tween(1,k=>{sealGroup.position.set(p0.x+(sx-p0.x)*k,p0.y+(sy-p0.y)*k,p0.z+(.012-p0.z)*k);sealGroup.rotation.set(r0.x*(1-k),r0.y*(1-k),r0.z+(sr-r0.z)*k);sealGroup.scale.setScalar(s0+(.9-s0)*k);setPeel(f0*(1-k))},eio,()=>SFX.land())}
function pinnedAt(){const h=ray.intersectObject(card,true).find(x=>x.object.material&&x.object.material.map===letterTex);if(!h||!h.uv)return null;
 const cx=h.uv.x*LW,cy=(1-h.uv.y)*LPH*3;
 for(let i=0;i<items.length;i++){const pn=PINS[i];if(!pn)continue;const src=items[i].cv,hh=pn.w*src.height/src.width,dx=cx-pn.cx,dy=cy-pn.cy,c=Math.cos(-pn.r),sn=Math.sin(-pn.r),lx=dx*c-dy*sn,ly=dx*sn+dy*c;if(Math.abs(lx)<=pn.w/2&&Math.abs(ly)<=hh/2+20)return items[i]}return null}
function focusItem(d){lastAct=performance.now();
 if(d.kind==='letter'){const it=pinnedAt();if(it){focusItem(it);return}focused=d;openReader();return}
 if(d.kind==='seal'){SFX.flip();const r0=d.root.rotation.y;tween(.7,k=>{d.root.rotation.y=r0+Math.PI*k},eio);return}
 if(d.kind==='env'){if(revealPending){revealMore();return}SFX.flap();const r0=d.root.rotation.z;tween(.5,k=>{d.root.rotation.z=r0+Math.sin(k*Math.PI*3)*.05*(1-k)},k=>k);return}
 if(d.kind==='sleeve'){if(sleeve.contents.children.length)peekSleeve();else{SFX.slideIn();const r0=d.root.rotation.z;tween(.5,k=>{d.root.rotation.z=r0+Math.sin(k*Math.PI*2)*.06*(1-k)},k=>k)}return}
 focused=desk.includes(d)?d:null;
 if(d.kind==='photo'&&hooks.onPhoto){hooks.onPhoto(Math.max(0,L.photos.findIndex(p=>p.url===d.data.url)));return}
 const s=$('#readSheet');s.innerHTML='';
 if(d.kind==='photo'){s.innerHTML=`<p class="from">A photo from the letter</p><figure class="pol" style="--r:-1deg;margin:8px auto 0;max-width:560px"><img alt="Enclosed photo" style="cursor:default"></figure>`;s.querySelector('img').src=d.data.url;if(d.data.caption){const c=document.createElement('p');c.textContent=d.data.caption;s.querySelector('.pol').append(c)}}
 else if(d.kind==='voice'){s.innerHTML='<p class="from">A voice note from the letter</p>';s.append(voiceEl(d.data,false))}
 else if(d.kind==='video'){s.innerHTML='<p class="from">A video from Indigo Heron</p><div class="vid"><video controls playsinline autoplay></video></div>';s.querySelector('video').src=d.data}
 const f=document.createElement('div');f.className='foot';f.innerHTML='<button class="btn pri">Back to the desk</button>';f.querySelector('button').onclick=closeReader;s.append(f);
 $('#read').classList.add('on');$('#read').scrollTop=0}

/* looking inside the sleeve: it comes up to you, its contents rise out of the opening, tap one to take it out */
let peekHome=null,peekTilt={x:0,y:0};
function setPeek(v){sleeve.peek=v;if(dimPlane&&dimPlane.visible)dimPlane.material.opacity=.4+.22*v;const kids=items.filter(i=>i.inSleeve),n=kids.length;kids.forEach((it,j)=>{const p=INSIDE[items.indexOf(it)%INSIDE.length],c=j-(n-1)/2,hh=(it.kind==='photo'?1.22:.81)*.78,topNow=p[1]+hh/2,want=SH/2+.18+((j*.37)%1)*.22+hh*.45;
  it.root.position.x=p[0]*(1-v)+c*Math.min(.36,1.1/Math.max(1,n-1))*v;it.root.position.y=p[1]+v*Math.max(0,want-topNow);it.root.rotation.z=p[2]*(1-v)+c*.11*v;it.root.position.z=.002+items.indexOf(it)*.0011+v*j*.0006})}
let dimPlane=null;function ensureDim(){if(dimPlane)return;dimPlane=new THREE.Mesh(new THREE.PlaneGeometry(60,60),new THREE.MeshBasicMaterial({color:'#0B0E15',transparent:true,opacity:0,depthWrite:false}));dimPlane.renderOrder=0;dimPlane.visible=false;scene.add(dimPlane)}
function peekSleeve(){st='busy';focused=null;hovered=null;ensureDim();const r=sleeve.root;peekHome={p:r.position.clone(),q:r.quaternion.clone()};
 camFrame='peek';const C=camTarget(),t=Math.tan(THREE.MathUtils.degToRad(cam.fov/2)),need=(SH+SF+.9)/.74,dist=C.d,Ds=Math.min(dist-.6,need/(2*t)),rem=dist-Ds;
 const P1=new THREE.Vector3(C.x,C.y-Math.sin(C.t)*rem-.15,Math.cos(C.t)*rem),Q1=new THREE.Quaternion().setFromEuler(new THREE.Euler(C.t,0,0));
 const P0=r.position.clone(),Q0=r.quaternion.clone();SFX.slideIn();
 if(dimPlane){dimPlane.position.set(C.x,C.y-Math.sin(C.t)*rem*.45,P1.z*.55);dimPlane.rotation.set(C.t,0,0);dimPlane.visible=true}
 tween(1.1,k=>{r.position.lerpVectors(P0,P1,k);r.position.z+=Math.sin(k*Math.PI)*.2;r.quaternion.copy(Q0).slerp(Q1,k);if(dimPlane)dimPlane.material.opacity=.4*k},eio,()=>{SFX.unfold();
  tween(.9,k=>setPeek(k),eio,()=>{st='peek';$('#peekbar').hidden=false;$('#hint').style.visibility='hidden';lastAct=performance.now()})})}
function takeOut(it){const idx=items.indexOf(it);it.inSleeve=false;scene.attach(it.root);slimItem(it,false);const from=it.root.position.clone(),fr=it.root.rotation.z,used=items.filter(i=>!i.inSleeve).length-1,sp=SPOTS.media[used%SPOTS.media.length];
 const s0=it.root.scale.clone();it.root.visible=true;SFX.slideIn();st='busy';
 tween(1.0,k=>{it.root.position.set(from.x+(sp[0]-from.x)*k,from.y+(sp[1]-from.y)*k,from.z+(it.base-from.z)*k+Math.sin(k*Math.PI)*.6);it.root.rotation.set(it.root.rotation.x*(1-k),0,fr+(sp[2]-fr)*k);it.root.scale.set(s0.x+(1-s0.x)*k,s0.y+(1-s0.y)*k,s0.z+(1-s0.z)*k)},eio,()=>{SFX.land();
  if(items.some(i=>i.inSleeve)){setPeek(1);st='peek'}else closePeek()});setPeek(1)}
function closePeek(){$('#peekbar').hidden=true;$('#hint').style.visibility='';st='busy';const r=sleeve.root,P0=r.position.clone(),Q0=r.quaternion.clone();
 tween(.6,k=>setPeek(1-k),eio,()=>{SFX.slideIn();tween(1.0,k=>{if(dimPlane){dimPlane.visible=k<1;dimPlane.material.opacity=.4*(1-k)}r.position.lerpVectors(P0,peekHome.p,k);r.position.z+=Math.sin(k*Math.PI)*.2;r.quaternion.copy(Q0).slerp(peekHome.q,k)},eio,()=>{SFX.land();deskReady()})})}
function takeAll(){const kids=items.filter(i=>i.inSleeve);kids.forEach((it,j)=>wait(j*.2,()=>takeOut(it)))}

/* sealing: the letter rises, folds and slides in; the flap closes; the seal presses down */
async function packUp(){closeWriter();closeReader();refreshFront();await buildItems();await drawLetter();audio();
 killTweens();st='busy';desk=[];hovered=focused=null;revealPending=false;glint.intensity=0;
 envGroup.position.set(0,0,0);envGroup.rotation.set(0,0,0);faceUp='back';turning=false;resetStamp();envGroup.visible=true;flapA=1;setFlap(1);
 if(sealGroup.parent!==envGroup)envGroup.add(sealGroup);sealGroup.visible=false;setGrab(.7,-.7);setPeel(0);sealGroup.position.set(0,EH/2-FD,.039);sealGroup.rotation.set(0,0,-.08);sealGroup.scale.setScalar(1);
 const [cw,ch]=card.userData.size;scene.attach(card);card.userData.top.rotation.x=0;card.userData.bot.rotation.x=0;card.scale.setScalar(1);
 camFrame='pack';const ct=camTarget(),t=Math.tan(THREE.MathUtils.degToRad(cam.fov/2));
 const need=Math.max(cw/.78/cam.aspect,3*ch/.8),z=Math.max(.3,ct.d-need/(2*t)),LP=new THREE.Vector3(0,FR.pack[1],z),LS=new THREE.Vector3(0,FR.pack[1]-5.5,z*.6);card.position.copy(LS);card.rotation.set(-.35,0,.06);
 tween(1.4,k=>{card.position.lerpVectors(LS,LP,k);card.rotation.set(-.35*(1-k),0,.06*(1-k))},eio);
 const useSleeve=L.pack==='sleeve'&&items.length&&sleeve;if(!sleevePivot){sleevePivot=new THREE.Group();envGroup.add(sleevePivot)}
 if(useSleeve){items.forEach((it,i)=>insideItem(it,i));scene.add(sleeve.root);sleeve.root.visible=true;sleeve.root.position.set(2.55,-.35,.03);sleeve.root.rotation.set(0,0,.1);sleeve.root.scale.setScalar(1)}
 hint(L.pack==='pinned'&&items.length?'Everything is pinned to the letter. Folding it':'Folding your letter');
 const mouth=new THREE.Vector3(0,EH/2-.2,.03);
 wait(1.7,()=>{SFX.unfold();tween(.75,k=>{card.userData.bot.rotation.x=-Math.PI*k},eio,()=>{SFX.unfold();tween(.75,k=>{card.userData.top.rotation.x=Math.PI*k},eio,()=>{
  if(useSleeve){spull=1;placeSleeve();sleevePivot.updateMatrixWorld(true);const tp=sleevePivot.localToWorld(new THREE.Vector3(0,SH/2,0)),tq=sleevePivot.getWorldQuaternion(new THREE.Quaternion()),P0=sleeve.root.position.clone(),Q0=sleeve.root.quaternion.clone();camFrame='pull';
   wait(.3,()=>tween(1.1,k=>{sleeve.root.position.lerpVectors(P0,tp,k);sleeve.root.position.z+=Math.sin(k*Math.PI)*.25;sleeve.root.quaternion.copy(Q0).slerp(tq,k)},eio,()=>{sleevePivot.attach(sleeve.root);sleeve.root.position.set(0,SH/2,0);sleeve.root.rotation.set(0,0,0);setLoop(slideG,.22);
    tween(.8,k=>{spull=1-k;placeSleeve()},eio,()=>{setLoop(slideG,0);SFX.thwip();letterIn()})}))}
  else letterIn()})})});
 function letterIn(){pull=1;placeCard();cardPivot.updateMatrixWorld(true);const tp=cardPivot.localToWorld(new THREE.Vector3(0,ch/2,0)),tq=cardPivot.getWorldQuaternion(new THREE.Quaternion()),P0=card.position.clone(),Q0=card.quaternion.clone();
  camFrame='pull';wait(.35,()=>tween(1.1,k=>{card.position.lerpVectors(P0,tp,k);card.position.z+=Math.sin(k*Math.PI)*.25;card.quaternion.copy(Q0).slerp(tq,k)},eio,()=>{
   cardPivot.attach(card);card.position.set(0,ch/2,0);card.rotation.set(0,0,0);setLoop(slideG,.25);
   tween(.8,k=>{pull=1-k;placeCard()},eio,()=>{setLoop(slideG,0);SFX.thwip();camFrame='open';
    enterDress()})}))}
}
/* ---------- loop ---------- */
let prev=performance.now(),tilt={x:0,y:0};
const PREVIEW=new URLSearchParams(location.search).has('at');
let _sig='';function frame(now){if(DEAD)return;try{frame2(now);const sg=[st,faceUp,flapA>.5,turning,stampOn,stampBusy,writingFlag,L.photos.length,L.voices.length,L.accent,L.letterAccent,L.lining].join('|');if(sg!==_sig){_sig=sg;emit()}}catch(e){console.log('FRAMEERR',e.message);if(!SNAP)requestAnimationFrame(frame)}}
function frame2(now){const dt=Math.min(PREVIEW?.6:.05,(now-prev)/1000);prev=now;
 camFrame=(st==='busy'||st==='inspect')?camFrame:(st==='sealed'&&faceUp==='front')?'open':(st==='dress'&&dressMin)?'dressMin':st;const ct=camTarget(),ck=RM||SNAP?1:1-Math.pow(.12,dt);camK.d+=(ct.d-camK.d)*ck;camK.y+=(ct.y-camK.y)*ck;camK.t+=(ct.t-camK.t)*ck;camK.x+=(ct.x-camK.x)*ck;placeCam();
 for(let i=tweens.length-1;i>=0;i--){const tw=tweens[i];tw.t+=dt;const k=Math.min(1,tw.t/tw.dur);tw.fn(tw.ease(k));if(k>=1){tweens.splice(i,1);tw.done&&tw.done()}}
 if(!drag&&st!=='busy'&&st!=='card'&&st!=='desk'&&st!=='peek'&&now-lastAct>4200)nudge();
 if(st==='peek'&&sleeve){const tx=ptr.in?ptr.x:Math.sin(now/1800)*.5,ty=ptr.in?ptr.y:Math.cos(now/2300)*.4;peekTilt.x+=(-ty*.22-peekTilt.x)*.08;peekTilt.y+=(tx*.32-peekTilt.y)*.08;sleeve.root.rotation.set(FR.peek[2]+peekTilt.x,peekTilt.y,0)}
 if(st==='desk')desk.forEach(d=>{const tg=d===focused?.5:d.drag?.28:d===hovered?.08:0;d.lift+=(tg-d.lift)*Math.min(1,dt*12);if(!(turning&&d.root===envGroup))d.root.position.z=d.base+d.lift});
 if(st==='card'&&present){const idle=!ptr.in||now-lastAct>2500;const tx=idle&&!RM?Math.sin(now/1900)*.32:ptr.x*.42,ty=idle&&!RM?Math.cos(now/2400)*.2:ptr.y*.3;
  tilt.x+=(ty*-1-tilt.x)*.08;tilt.y+=(tx-tilt.y)*.08;cardFlip+=(cardFlipT-cardFlip)*.12;
  card.rotation.set(tilt.x*.25,tilt.y*.25,0);glint.position.set(tx*3,FR.card[1]+ty*2.2,present.z+1.6)}
 if(insp)stepInspect();R.render(scene,cam);if(!SNAP)requestAnimationFrame(frame)}

/* ---------- start once fonts are in ---------- */
const fonts=['400 30px "Libre Caslon Text"','500 20px "JetBrains Mono"','500 20px "Geist"','500 40px "Caveat"','400 30px "Newsreader"','30px "Courier Prime"','italic 800 40px "Bodoni Moda"','400 20px "Bodoni Moda"','600 20px "Bodoni Moda"','20px "Homemade Apple"','700 20px "Familjen Grotesk"','600 20px "Familjen Grotesk"'];
Promise.race([Promise.all(fonts.map(f=>document.fonts.load(f))),new Promise(r=>setTimeout(r,3500))]).then(()=>{if(DEAD)return;
 build();fit();if(SNAP)every(()=>frame(performance.now()),120);else requestAnimationFrame(frame);
 const LID=opts.letterId||null,QA=new URLSearchParams(location.search).get('accent');if(QA)applyAccent('#'+QA,{items:false});
 if(LID){$('#load').textContent='Opening your letter';
  const gone=(offline)=>{$('#load').classList.add('done');canvas.style.visibility='hidden';$('#hint').hidden=true;hooks.onGone&&hooks.onGone(!!offline)};
  loadShared(LID).then(async ok=>{if(ok!==true)return gone(ok==='offline');await buildItems();await drawLetter();reset();showFrontFirst();$('#load').classList.add('done');canvas.focus({preventScroll:true})}).catch(()=>gone(true))}
 else drawLetter().then(()=>{$('#load').classList.add('done');if(!SNAP)openWriter()});
 const live=()=>emit();
 if(!LID)Promise.all([0,1,2].map(samplePhoto)).then(u=>{L.photos=u.map((url,i)=>({url,caption:['Keyboard no. 3. Every switch lubed by hand.','The terrace, 1 am. That line is the satellite.','Fuel.'][i]})).concat(L.photos);live()});
 if(!LID)sampleVoice().then(async vu=>{const pk=await peaks(vu);L.voices.unshift({url:vu,p:pk.p,dur:pk.dur});live()}).catch(()=>{});
 const at=+new URLSearchParams(location.search).get('at')||0;const pq=+new URLSearchParams(location.search).get('pull');const pk=+new URLSearchParams(location.search).get('peel');if(pk){setGrab(.7,-.7);setPeel(pk);lastAct=1e12}
 const PK=new URLSearchParams(location.search).get('pack');if(PK){setTimeout(()=>packUp(),3500)}
 if(new URLSearchParams(location.search).has('peek'))every(()=>{if(st==='desk'&&sleeve&&sleeve.contents.children.length&&!window.__pk){window.__pk=1;peekSleeve()}},300);
 const snapMs=+new URLSearchParams(location.search).get('snap');if(snapMs)setTimeout(()=>{const im=new Image();im.src=canvas.toDataURL();im.style.cssText='position:fixed;inset:0;width:100%;height:100%;z-index:0';root.prepend(im);canvas.style.visibility='hidden'},snapMs);
 let left=at;if(left){const iv=every(()=>{if(PK&&performance.now()<11000)return;if(left>0&&st!=='busy'&&!nudging){left--;nextStep()}if(!left){clearInterval(iv);setTimeout(()=>{const fq=+new URLSearchParams(location.search).get('flap');if(fq){setFlap(fq);R.render(scene,cam)}if(pq){pull=pq;placeCard();R.render(scene,cam)}const im=new Image();im.src=canvas.toDataURL();im.style.cssText='position:fixed;inset:0;width:100%;height:100%;z-index:0';root.prepend(im);canvas.style.visibility='hidden'},new URLSearchParams(location.search).has('peek')?4200:1600)}},250)}
});

/* ---------- the page talks to the scene through this ---------- */
const API={
 get L(){return L},
 snapshot(){return {inspecting:!!insp,st,faceUp,flapOpen:flapA>.5,turning,stampOn,writing:writingFlag,shared:!!SHARED,muted,
  accent:L.accent,letterAccent:L.letterAccent,lining:L.lining,seal:L.seal,sealText:L.sealText,stamp:L.stamp,font:L.font,from:L.from,to:L.to,text:L.text,
  photos:L.photos.map(p=>({url:p.url,caption:p.caption||''})),voices:L.voices.slice()}},
 linings:LININGS,
 setText(t){L.text=t},
 setFont(f){setFont(f)},
 setLetterAccent:hex=>applyLetterAccent(hex),
 setAccent:hex=>applyAccent(hex),
 setLining(k){if(LINING[k]){L.lining=k;repaint();emit()}},
 setName(k,v){if(k!=='from'&&k!=='to')return;L[k]=String(v).slice(0,40);refreshFront();emit()},
 addPhotos(files){for(const f of files){if(L.photos.length>=MAX_PHOTOS)break;L.photos.push({url:URL.createObjectURL(f),caption:''})}emit()},
 removePhoto(i){L.photos.splice(i,1);emit()},
 setCaption(i,c){if(L.photos[i])L.photos[i].caption=c},
 async addVoice(f){if(L.voices.length>=1)return;if(f.size>3e6)throw new Error('The voice note needs to be under 3 MB. Try a shorter one.');const url=URL.createObjectURL(f),pk=await peaks(url);L.voices.push({url,p:pk.p,dur:pk.dur});emit()},
 voiceEl:(v,removable)=>voiceEl(v,removable),
 removeVoice(){L.voices=[];emit()},
 setSeal(v){L.seal=v||'💌';repaint();emit()},
 setSealText(v){L.sealText=String(v).slice(0,30);repaint();emit()},
 setStamp(v){L.stamp=v||'seal';repaint();if(letterCv)drawLetter();emit()},
 inspectEnvelope(){if(['sealed','desk','dress'].includes(st))inspect(envGroup)},
 putBack:()=>putBack(),
 resetView:()=>resetInspect(),
 setEnvelopeControlsMinimised(m){dressMin=!!m;lastAct=performance.now()},
 drawLining(kind,cv){(LINING[kind]||LINING.dither)(cv.getContext('2d'),cv.width,cv.height)},
 pack(){if(!L.text.trim())throw new Error('Write something before you put it in the envelope.');packUp()},
 async seal(){const {url}=await uploadLetter();leaveDress();return await new Promise(res=>{afterSeal=()=>setTimeout(()=>res(url),900);sealUp()})},
 backToLetter(){leaveDress();reset();openWriter()},
 turnOver:()=>turnOver(),
 async toggleFlap(){if(faceUp==='front')await turnOver();return setFlapOpen(flapA<.5)},
 openAgain(){closeWriter();reset();canvas.focus({preventScroll:true})},
 setMuted(m){muted=!!m;if(master)master.gain.value=muted?0:.9;emit()},
 writeAnother(){L.from='';L.to='';SHARED=null;refreshFront();L.text='';L.photos=[];L.voices=[];L.video=null;reset();openWriter()},
 openWriter:()=>openWriter(),closeWriter:()=>closeWriter(),
 focusCanvas(){canvas.focus({preventScroll:true})},
 closeFocus(){if(!root.querySelector('#read.on')){focused=null}canvas.focus({preventScroll:true})},
 destroy(){DEAD=true;_iv.forEach(clearInterval);_off.forEach(f=>f());try{_ro.disconnect()}catch(e){}try{killTweens()}catch(e){}try{AC&&AC.close()}catch(e){}try{R.dispose();R.forceContextLoss()}catch(e){}}
};
return API;
}
