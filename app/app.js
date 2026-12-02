'use strict';
const D=Object.fromEntries(DATA.designs.map(d=>[d.id,d]));
const FONTS={fredoka:'Gordita',pacifico:'Redonda',lobster:'Clásica'};
const MINX=5, KEY='laserqueue-v1', COL=['#b51f2a','#1f5f9f','#1d7a4c','#8a4a9e','#a86a08','#3d4a55'];
const blank=()=>({next:1,plateNext:1,orders:[],plates:[],cfg:{w:300,h:300,margin:5,gap:4,pieceMin:3,price:{cutPasses:1,round:5}}});
const newDraft=(font='fredoka')=>({items:[],design:'D01',picked:false,size:null,pay:null,step:'cliente',font,name:'',client:'',ok:false});
let S=blank(),storageOK=true,tab='pedido',draft=newDraft(),sel=null,cat='Todos',filter='listos',query='';
function load(){try{const t=localStorage.getItem(KEY);if(t)S=JSON.parse(t)}catch(e){storageOK=false}}
function save(){try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){storageOK=false}}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $=i=>document.getElementById(i);
/* ---------- texto ---------- */
function lineGeom(str,fk){const G=DATA.fonts[fk].g;let x=0,parts=[];for(const ch of str){const g=G[ch];for(const p of g.p)parts.push([p.map(r=>r.map(q=>[q[0]+x,q[1]]))]);x+=g.a}
 if(!parts.length)return null;return polygonClipping.union(...parts)}
function bounds(mp){let a=1e9,b=1e9,c=-1e9,d=-1e9;for(const p of mp)for(const q of p[0]){a=Math.min(a,q[0]);b=Math.min(b,q[1]);c=Math.max(c,q[0]);d=Math.max(d,q[1])}return[a,b,c,d]}
const mapPts=(mp,f)=>mp.map(p=>p.map(r=>r.map(f)));
function textGeom(name,fk,id){const nb=D[id].box,G=DATA.fonts[fk].g,bad=[...new Set([...name].filter(c=>!G[c]))];
 if(bad.length)return{error:'Estos caracteres no están disponibles: '+bad.join(' ')};
 if(D[id].dyn)return name.trim()?{mp:D[id].text,xh:99,lines:1}:{error:'Escribe el nombre.'};
 const fit=mp=>{const[a,b,c,d]=bounds(mp),s=Math.min(nb[2]/(c-a),nb[3]/(d-b));return{s,xh:DATA.fonts[fk].xh*s,mp:mapPts(mp,q=>[nb[0]+(q[0]-(a+c)/2)*s,nb[1]-(q[1]-(b+d)/2)*s])}};
 let one=lineGeom(name,fk);if(!one)return{error:'Escribe el nombre.'};let best=fit(one),lines=1;
 if(best.xh<MINX&&name.includes(' ')){const w=name.split(' ');for(let i=1;i<w.length;i++){const A=lineGeom(w.slice(0,i).join(' '),fk),B=lineGeom(w.slice(i).join(' '),fk);
   const a=bounds(A),b=bounds(B),gap=DATA.fonts[fk].xh*.35,dx=(a[0]+a[2])/2-(b[0]+b[2])/2,dy=a[1]-gap-b[3];
   const r=fit(polygonClipping.union(A,mapPts(B,q=>[q[0]+dx,q[1]+dy])));if(r.xh>best.xh){best=r;lines=2}}}
 if(best.xh<MINX)return{error:`El nombre quedaría muy pequeño en este diseño (minúsculas de ${best.xh.toFixed(1)} mm; mínimo ${MINX} mm). Abrévialo o elige otro diseño.`,mp:best.mp};
 return{mp:best.mp,xh:best.xh,lines}}
const ringD=r=>'M'+r.map(q=>q[0].toFixed(2)+','+q[1].toFixed(2)).join('L')+'Z';
const mpD=mp=>mp.map(p=>p.map(ringD).join('')).join('');
const cutD=d=>d.rings.map(ringD).join('');
const woodPiece=(d,mp)=>`<path d="${cutD(d)}" fill="url(#wood)" fill-rule="evenodd" stroke="#8a5d2e" stroke-width=".6" stroke-linejoin="round"/><path d="${cutD(d)}" fill="url(#grain)" fill-rule="evenodd"/>${mp&&mp.length?`<path d="${mpD(mp)}" fill="#5a3818" fill-rule="evenodd" fill-opacity=".92"/>`:''}`;
function thumb(id,mp){const d=D[id],[a,b,c,e]=d.b;return `<svg viewBox="${a-2} ${b-2} ${c-a+4} ${e-b+4}" aria-hidden="true">${woodPiece(d,mp)}</svg>`}
/* ---------- estados ---------- */
const items=()=>S.orders.flatMap(o=>o.items.map(it=>({o,it})));
function ostate(o){if(o.cancelled)return'Cancelado';const s=o.items.map(i=>i.st);if(s.every(x=>x==='delivered'))return'Entregado';if(s.every(x=>x==='ok'||x==='delivered'))return'Listo';
 if(s.some(x=>x==='cut'))return'En corte';if(s.some(x=>x!=='pend'))return'Preparando';return'Pendiente'}
const TONE={Pendiente:'neutro',Preparando:'info','En corte':'aviso',Listo:'bien',Entregado:'neutro',Cancelado:'neutro'};
const pill=s=>`<span class="pill ${TONE[s]}">${s}</span>`;
const find=uid=>items().find(x=>x.it.uid===uid);
const itemLabel=x=>`${x.o.folio} · ${esc(x.o.client)} · ${x.it.design} ${D[x.it.design].name} · “${esc(x.it.name)}”`;
/* ---------- acomodo ---------- */
/* acomodo por silueta: cuadricula de 1.5 mm, 4 giros; las piezas nunca quedan a menos de la separacion */
const CELL=1.5,mc={},pc={};
function rotPt(id,rot){const[a,b,c,e]=D[id].b,W=c-a,H=e-b;return q=>{const x=q[0]-a,y=q[1]-b;return[[x,y],[H-y,x],[W-x,H-y],[y,W-x]][rot]}}
function mask(id,rot){const key=id+'|'+rot+'|'+S.cfg.gap;if(mc[key])return mc[key];
 const r=S.cfg.gap/2+CELL*.71,k=Math.ceil(r/CELL),f=rotPt(id,rot),P=D[id].rings[0].map(f),[a,b,c,e]=D[id].b,pw=rot%2?e-b:c-a,ph=rot%2?c-a:e-b,cells=[];
 for(let j=-k;j<=Math.ceil(ph/CELL)+k;j++){const y=(j+.5)*CELL;for(let i=-k;i<=Math.ceil(pw/CELL)+k;i++){const x=(i+.5)*CELL;let inside=false,near=false;
  for(let n=0,m=P.length-1;n<P.length;m=n++){const[x1,y1]=P[m],[x2,y2]=P[n];if((y1>y)!==(y2>y)&&x<x1+(y-y1)*(x2-x1)/(y2-y1))inside=!inside;
   if(!near){const dx=x2-x1,dy=y2-y1,u=Math.max(0,Math.min(1,((x-x1)*dx+(y-y1)*dy)/(dx*dx+dy*dy||1)));if((x-x1-u*dx)**2+(y-y1-u*dy)**2<=r*r)near=true}}
  if(inside||near)cells.push([i,j])}}
 return mc[key]={cells,pw,ph,k}}
function tryPack(list,score){const{w,h,margin}=S.cfg,K=12,GW=Math.ceil(w/CELL)+2*K,occ=new Uint8Array(GW*(Math.ceil(h/CELL)+2*K)),placed=[],left=[];
 for(const x of list){let best=null;for(let rot=0;rot<4;rot++){const m=mask(itk(x.it),rot),off=m.cells.map(([i,j])=>(j+K)*GW+i+K),ni=Math.floor((w-2*margin-m.pw)/CELL),nj=Math.floor((h-2*margin-m.ph)/CELL);
   for(let j=0;j<=nj;j++)for(let i=0;i<=ni;i++){const sc=score(i*CELL,j*CELL,m.pw,m.ph);if(best&&sc>=best.sc)continue;const base=j*GW+i;let free=true;for(let n=0;n<off.length;n++)if(occ[base+off[n]]){free=false;break}
    if(free)best={sc,i,j,rot,off,m}}}
  if(!best){left.push(x);continue}
  for(const o of best.off)occ[best.j*GW+best.i+o]=1;
  placed.push({uid:x.it.uid,x:margin+best.i*CELL,y:margin+best.j*CELL,rot:best.rot,w:best.m.pw,h:best.m.ph})}
 return{placed,left}}
function pack(list){const key=JSON.stringify([S.cfg,list.map(x=>[x.it.uid,x.it.design,x.it.size||0,x.it.name,x.it.font])]);if(pc.key===key)return pc.val;
 const{w,h}=S.cfg,sc=[(x,y,pw,ph)=>(y+ph)*1000+x,(x,y,pw,ph)=>(x+pw)*1000+y,(x,y,pw,ph)=>Math.min(x,w-x-pw)+Math.min(y,h-y-ph)+(y+x/1000)/1000];
 let best=null;for(const s of sc){const r=tryPack(list,s);if(!best||r.placed.length>best.placed.length)best=r;if(!best.left.length)break}
 best.placed.sort((a,b)=>(Math.round(a.y/40)-Math.round(b.y/40))||a.x-b.x);best.placed.forEach((p,i)=>p.pos=i+1);pc.key=key;pc.val=best;return best}
const tf=(p,id)=>{const f=rotPt(id,p.rot);return q=>{const r=f(q);return[p.x+r[0],p.y+r[1]]}};
function geomOf(p){const{it}=find(p.uid),k=itk(it),t=textGeom(it.name,it.font,k),f=tf(p,k);return{rings:D[k].rings.map(r=>r.map(f)),text:mapPts(t.mp,f)}}
/* verificación del acomodo con las coordenadas finales (no con la cuadrícula del acomodo):
   separación mínima entre contornos, margen al borde y porcentaje del área útil que ocupan las piezas */
function segDist(p,a,b){const dx=b[0]-a[0],dy=b[1]-a[1],l=dx*dx+dy*dy;let t=l?((p[0]-a[0])*dx+(p[1]-a[1])*dy)/l:0;t=Math.max(0,Math.min(1,t));return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy)}
function ringDist(A,B){let m=Infinity;for(const p of A)for(let i=0,n=B.length;i<n;i++){const d=segDist(p,B[i],B[(i+1)%n]);if(d<m)m=d}
 for(const p of B)for(let i=0,n=A.length;i<n;i++){const d=segDist(p,A[i],A[(i+1)%n]);if(d<m)m=d}return m}
const statsCache=new Map();
function plateStats(placed,w,h,margin){const key=JSON.stringify([placed.map(p=>[p.uid,p.x,p.y,p.rot]),w,h]);if(statsCache.has(key))return statsCache.get(key);
 const R=placed.map(p=>{const k=itk(find(p.uid).it),f=tf(p,k);return D[k].rings[0].map(f)});
 let edge=Infinity,gap=Infinity,used=0;const bb=R.map(r=>{let a=1e9,b=1e9,c=-1e9,d=-1e9;for(const q of r){a=Math.min(a,q[0]);b=Math.min(b,q[1]);c=Math.max(c,q[0]);d=Math.max(d,q[1])}
  edge=Math.min(edge,a,b,w-c,h-d);return[a,b,c,d]});
 R.forEach(r=>used+=ringArea(r));
 for(let i=0;i<R.length;i++)for(let j=i+1;j<R.length;j++){const A=bb[i],B=bb[j];if(Math.max(A[0]-B[2],B[0]-A[2],A[1]-B[3],B[1]-A[3])>=gap)continue;gap=Math.min(gap,ringDist(R[i],R[j]))}
 const uw=w-2*margin,uh=h-2*margin,out={gap,edge,pct:uw>0&&uh>0?used/(uw*uh)*100:0,n:R.length};
 if(statsCache.size>60)statsCache.clear();statsCache.set(key,out);return out}
const plateOK=(st,gap,margin)=>st.edge>=margin-.05&&st.gap>=gap-.05;
const mm1=n=>n===Infinity?'—':n.toFixed(1).replace('.',',');
function statsLine(placed,w,h,gap,margin){if(!placed.length)return '';const st=plateStats(placed,w,h,margin),ok=plateOK(st,gap,margin);
 return `<p class="${ok?'muted':'alert'} stats" role="${ok?'status':'alert'}">${ok?'Acomodo verificado':'Revisa este acomodo'}: ${st.n>1?`separación mínima ${mm1(st.gap)} mm (pedida ${gap})`:'una sola pieza, sin separación que medir'}, margen al borde ${mm1(st.edge)} mm (pedido ${margin}). Las piezas ocupan ${Math.round(st.pct)} % del área útil de ${cmTxt(w-2*margin)} × ${cmTxt(h-2*margin)} cm.</p>`}
const size=pl=>({w:pl.w||S.cfg.w,h:pl.h||S.cfg.h});
const svgHead=({w,h})=>`<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">`;
function prodSVG(pl){const G=pl.placed.map(geomOf);let s='<?xml version="1.0" encoding="UTF-8"?>\n'+svgHead(size(pl))+'\n';
 s+=G.filter(g=>g.text.length).map(g=>`<path fill="#000000" stroke="none" fill-rule="evenodd" d="${mpD(g.text)}"/>`).join('\n')+'\n';
 for(const g of G){for(const r of[...g.rings.slice(1),g.rings[0]])s+=`<path fill="none" stroke="#FF0000" stroke-width="0.1" d="${ringD(r)}"/>\n`}
 return s+'</svg>\n'}
function plateColors(pl){const f=[...new Set(pl.placed.map(p=>find(p.uid).o.folio))];return Object.fromEntries(f.map((x,i)=>[x,COL[i%COL.length]]))}
function mapSVG(pl,simple){const C=plateColors(pl);let s=svgHead(size(pl))+`<rect width="${size(pl).w}" height="${size(pl).h}" fill="#fff" stroke="${simple?'none':'#000'}" stroke-width="1"/>`;
 for(const p of pl.placed){const x=find(p.uid),g=geomOf(p),c=C[x.o.folio],cx=p.x+p.w/2,cy=p.y+p.h/2;
  s+=`<path d="${g.rings.map(ringD).join('')}" fill="${c}" fill-opacity=".38" stroke="${c}" stroke-width="1" fill-rule="evenodd"/><path d="${mpD(g.text)}" fill="#222" fill-opacity=".35"/>`;
  if(simple){s+=`<circle cx="${cx}" cy="${cy}" r="15" fill="#fff" stroke="${c}" stroke-width="3"/><text x="${cx}" y="${cy+6}" font-family="Arial" font-size="17" font-weight="bold" text-anchor="middle" fill="#111">${p.pos}</text>`;continue}
  s+=`<rect x="${cx-34}" y="${cy-18}" width="68" height="36" rx="5" fill="#fff" stroke="${c}" stroke-width="2.5"/><g font-family="Arial" text-anchor="middle" fill="#000"><text x="${cx}" y="${cy-4}" font-size="14" font-weight="bold">${p.pos}) ${x.o.folio}</text><text x="${cx}" y="${cy+7}" font-size="8">${esc(x.o.client.slice(0,16))}</text><text x="${cx}" y="${cy+15}" font-size="7">${x.it.design} · ${esc(x.it.name.slice(0,14))}</text></g>`}
 return s+'</svg>'}
function download(name,text,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000)}
const plateFile=pl=>`PLACA-${String(pl.n).padStart(3,'0')}_${Object.keys(plateColors(pl)).join('_')}`;
/* ---------- utilidades de interfaz ---------- */
const CATS={Todos:()=>true,Personajes:o=>o[0]==='P',Familia:o=>/^(D|N|AB|FAM|MAM)/.test(o),Nombres:o=>o==='Z1',Caladas:o=>/^F\d/.test(o),Esferas:o=>o[0]==='E',Arbolitos:o=>/^A\d/.test(o),'Copos y estrellas':o=>/^[CS]/.test(o)};
const plural=(n,una,varias)=>`${n} ${n===1?una:varias}`;
const orderOf=f=>S.orders.find(o=>o.folio===f);
const plate=n=>S.plates.find(p=>p.n==n);
const pending=()=>items().filter(x=>!x.o.cancelled&&x.it.st==='pend').sort((a,b)=>(b.it.repeat?1:0)-(a.it.repeat?1:0)||a.o.n-b.o.n);
const toCut=()=>items().filter(x=>!x.o.cancelled&&['pend','prep','cut'].includes(x.it.st)).length;
/* tamaños: los diseños miden ~10 cm; otro tamaño es una copia escalada de la geometría (nombre incluido) */
const BASE_CM=10,MIN_CM=BASE_CM*2/2.3,DEF_SIZES=[{n:'Chico',cm:10},{n:'Mediano',cm:12},{n:'Grande',cm:15}];
const sizes=()=>Array.isArray(S.cfg.sizes)&&S.cfg.sizes.length?S.cfg.sizes:DEF_SIZES;
const ensureSizes=()=>{if(!Array.isArray(S.cfg.sizes)||!S.cfg.sizes.length)S.cfg.sizes=DEF_SIZES.map(z=>({...z}))};
/* ---------- nombre calado: la pieza es el propio nombre, con raya y argolla ---------- */
/* El contorno de corte rodea el nombre con NC_R mm de margen (así ningún trazo queda menor de 2 mm y el texto grabado
   queda a más de 2,4 mm de cualquier corte), se cierran los huecos angostos y se rellenan los internos; el nombre va grabado.
   Se calcula una vez a 10 cm y se escala a los demás tamaños. */
const NC_R=3,NC_GAP=1.3,NC_C=.25,NC_XH=14,NC_HOLE=99;
const DYN={id:'D29',old:'Z1',name:'Nombre calado',dyn:true,rings:[],box:[0,0,1,1],b:[0,0,1,1]};D[DYN.id]=DYN;
const ALLD=()=>[...DATA.designs,DYN];
function edt(mask,nx,ny){const INF=1e20,g=new Float64Array(nx*ny),n=Math.max(nx,ny),v=new Int32Array(n),z=new Float64Array(n+1),f=new Float64Array(n),d=new Float64Array(n);
 for(let i=0;i<g.length;i++)g[i]=mask[i]?0:INF;
 const run=len=>{let k=0;v[0]=0;z[0]=-INF;z[1]=INF;
  for(let q=1;q<len;q++){let s=((f[q]+q*q)-(f[v[k]]+v[k]*v[k]))/(2*q-2*v[k]);while(s<=z[k]){k--;s=((f[q]+q*q)-(f[v[k]]+v[k]*v[k]))/(2*q-2*v[k])}k++;v[k]=q;z[k]=s;z[k+1]=INF}
  k=0;for(let q=0;q<len;q++){while(z[k+1]<q)k++;d[q]=(q-v[k])*(q-v[k])+f[v[k]]}};
 for(let x=0;x<nx;x++){for(let y=0;y<ny;y++)f[y]=g[y*nx+x];run(ny);for(let y=0;y<ny;y++)g[y*nx+x]=d[y]}
 for(let y=0;y<ny;y++){for(let x=0;x<nx;x++)f[x]=g[y*nx+x];run(nx);for(let x=0;x<nx;x++)g[y*nx+x]=d[x]}
 for(let i=0;i<g.length;i++)g[i]=Math.sqrt(g[i]);return g}
/* contornos (marching squares) del campo f>0 sobre una rejilla de nodos separados c */
function contours(f,nx,ny,x0,y0,c){const pts=new Map(),segs=[],hk=(i,j)=>(j*nx+i)*2,vk=(i,j)=>(j*nx+i)*2+1;
 const H=(i,j)=>{const k=hk(i,j);if(!pts.has(k)){const a=f[j*nx+i],b=f[j*nx+i+1],t=a/(a-b);pts.set(k,[x0+(i+t)*c,y0+j*c])}return k};
 const V=(i,j)=>{const k=vk(i,j);if(!pts.has(k)){const a=f[j*nx+i],b=f[(j+1)*nx+i],t=a/(a-b);pts.set(k,[x0+i*c,y0+(j+t)*c])}return k};
 for(let j=0;j<ny-1;j++)for(let i=0;i<nx-1;i++){const tl=f[j*nx+i]>0,tr=f[j*nx+i+1]>0,br=f[(j+1)*nx+i+1]>0,bl=f[(j+1)*nx+i]>0,m=(tl?1:0)|(tr?2:0)|(br?4:0)|(bl?8:0);if(m===0||m===15)continue;
  const T=()=>H(i,j),R=()=>V(i+1,j),B=()=>H(i,j+1),L=()=>V(i,j),ctr=(f[j*nx+i]+f[j*nx+i+1]+f[(j+1)*nx+i+1]+f[(j+1)*nx+i])>0;
  const add=(a,b)=>segs.push([a(),b()]);
  switch(m){case 1:add(L,T);break;case 2:add(T,R);break;case 3:add(L,R);break;case 4:add(R,B);break;
   case 5:if(ctr){add(T,R);add(L,B)}else{add(L,T);add(R,B)}break;case 6:add(T,B);break;case 7:add(L,B);break;case 8:add(L,B);break;case 9:add(T,B);break;
   case 10:if(ctr){add(L,T);add(R,B)}else{add(T,R);add(L,B)}break;case 11:add(R,B);break;case 12:add(L,R);break;case 13:add(T,R);break;case 14:add(L,T);break}}
 const adj=new Map();segs.forEach((sg,n)=>{for(const k of sg){if(!adj.has(k))adj.set(k,[]);adj.get(k).push(n)}});
 const used=new Uint8Array(segs.length),loops=[];
 for(let n=0;n<segs.length;n++){if(used[n])continue;used[n]=1;const start=segs[n][0];let cur=segs[n][1];const loop=[pts.get(start)];
  while(cur!==start){loop.push(pts.get(cur));const nx_=(adj.get(cur)||[]).find(m=>!used[m]);if(nx_===undefined)break;used[nx_]=1;cur=segs[nx_][0]===cur?segs[nx_][1]:segs[nx_][0]}
  loop.push(pts.get(start));loops.push(loop)}
 return loops}
function simplify(p,tol){const n=p.length-1;if(n<8)return p;let far=0,fd=0;for(let i=1;i<n;i++){const d=Math.hypot(p[i][0]-p[0][0],p[i][1]-p[0][1]);if(d>fd){fd=d;far=i}}
 const keep=new Uint8Array(n+1);keep[0]=keep[far]=keep[n]=1;
 const rec=(a,b)=>{let m=-1,md=tol;const A=p[a],B=p[b],dx=B[0]-A[0],dy=B[1]-A[1],l=Math.hypot(dx,dy)||1e-9;for(let i=a+1;i<b;i++){const d=Math.abs((p[i][0]-A[0])*dy-(p[i][1]-A[1])*dx)/l;if(d>md){md=d;m=i}}if(m>=0){keep[m]=1;rec(a,m);rec(m,b)}};
 rec(0,far);rec(far,n);return p.filter((_,i)=>keep[i])}
const ringA=r=>{let t=0;for(let i=0;i<r.length-1;i++)t+=r[i][0]*r[i+1][1]-r[i+1][0]*r[i][1];return t/2};
const ncCache=new Map();
function ncBase(name,font){const ck=font+'|'+name;if(ncCache.has(ck))return ncCache.get(ck);
 const one=lineGeom(name,font);if(!one)return null;
 const sc=NC_XH/DATA.fonts[font].xh,mp=mapPts(one,q=>[q[0]*sc,-q[1]*sc]),[a,b,c,e]=bounds(mp);
 const hx=a+Math.max(7,(c-a)*.08);let ty=Infinity;for(const p of mp)for(const q of p[0])if(Math.abs(q[0]-hx)<11)ty=Math.min(ty,q[1]);if(ty===Infinity)ty=b;
 const hy=ty-5,HR=5.6,mar=NC_R+NC_GAP+4,X0=a-mar,Y0=Math.min(b,hy-HR)-mar,X1=c+mar,Y1=Math.max(e,3.2)+mar,nx=Math.ceil((X1-X0)/NC_C),ny=Math.ceil((Y1-Y0)/NC_C),N=nx*ny;
 const m1=new Uint8Array(N),cross=Array.from({length:ny},()=>[]);
 for(const p of mp)for(const r of p)for(let i=0,n=r.length;i<n;i++){const A=r[i],B=r[(i+1)%n];if(A[1]===B[1])continue;
  const lo=Math.min(A[1],B[1]),hi=Math.max(A[1],B[1]);for(let j=Math.max(0,Math.ceil((lo-Y0)/NC_C));j<ny;j++){const y=Y0+j*NC_C;if(y>=hi)break;if(y>=lo)cross[j].push(A[0]+(y-A[1])*(B[0]-A[0])/(B[1]-A[1]))}}
 cross.forEach((xs,j)=>{xs.sort((p,q)=>p-q);for(let k=0;k+1<xs.length;k+=2)for(let i=Math.max(0,Math.ceil((xs[k]-X0)/NC_C));i<=Math.min(nx-1,Math.floor((xs[k+1]-X0)/NC_C));i++)m1[j*nx+i]=1});
 for(let j=0;j<ny;j++){const y=Y0+j*NC_C;for(let i=0;i<nx;i++){const x=X0+i*NC_C;
  if(x>=a&&x<=c&&y>=-.8&&y<=2.6)m1[j*nx+i]=1;                                  /* raya bajo el nombre: une las letras */
  if(Math.hypot(x-hx,y-hy)<=HR-NC_R)m1[j*nx+i]=1}}                              /* argolla */
 const d1=edt(m1,nx,ny),A1=new Uint8Array(N);for(let i=0;i<N;i++)A1[i]=d1[i]*NC_C<=NC_R?1:0;
 const d2=edt(A1,nx,ny),out=new Uint8Array(N);for(let i=0;i<N;i++)out[i]=d2[i]*NC_C<=NC_GAP?0:1;
 const d3=edt(out,nx,ny),f=new Float32Array(N);for(let i=0;i<N;i++)f[i]=d3[i]*NC_C-NC_C/2-NC_GAP;
 /* huecos internos más chicos que 2,4 mm se rellenan */
 const inside=new Uint8Array(N);for(let i=0;i<N;i++)inside[i]=f[i]>0?1:0;const din=edt(inside,nx,ny),lab=new Int32Array(N);let L=0;
 for(let s0=0;s0<N;s0++){if(inside[s0]||lab[s0])continue;L++;const st=[s0],cells=[];let border=false,mx=0;lab[s0]=L;
  while(st.length){const q=st.pop();cells.push(q);const x=q%nx,y=(q/nx)|0;if(x===0||y===0||x===nx-1||y===ny-1)border=true;if(din[q]>mx)mx=din[q];
   for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=nx||Y>=ny)continue;const w=Y*nx+X;if(!inside[w]&&!lab[w]){lab[w]=L;st.push(w)}}}
  if(!border&&mx*NC_C-NC_C/2<NC_HOLE)for(const q of cells)f[q]=.05}
 for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const k=j*nx+i;f[k]=Math.min(f[k],Math.hypot(X0+i*NC_C-hx,Y0+j*NC_C-hy)-2.2)}   /* agujero de la argolla */
 const loops=contours(f,nx,ny,X0,Y0,NC_C).map(l=>simplify(l,.08)).filter(l=>l.length>5);
 if(!loops.length)return null;
 const areas=loops.map(ringA),oi=areas.reduce((m,v,i)=>Math.abs(v)>Math.abs(areas[m])?i:m,0),outer=loops[oi];
 const px=(p,r)=>{let ins=false;for(let i=0,n=r.length-1;i<n;i++){const A=r[i],B=r[i+1];if((A[1]>p[1])!==(B[1]>p[1])&&p[0]<A[0]+(p[1]-A[1])*(B[0]-A[0])/(B[1]-A[1]))ins=!ins}return ins};
 const holes=loops.filter((l,i)=>i!==oi&&Math.abs(areas[i])>3&&px(l[0],outer)),rings=[outer,...holes].map(r=>r.map(q=>[+q[0].toFixed(2),+q[1].toFixed(2)]));
 let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const q of outer){x0=Math.min(x0,q[0]);y0=Math.min(y0,q[1]);x1=Math.max(x1,q[0]);y1=Math.max(y1,q[1])}
 const res={rings,text:mapPts(mp,q=>[+q[0].toFixed(2),+q[1].toFixed(2)]),b:[+x0.toFixed(2),+y0.toFixed(2),+x1.toFixed(2),+y1.toFixed(2)]};ncCache.set(ck,res);return res}
function ncKey(name,font,cm){name=(name||'').trim().replace(/\s+/g,' ');font=DATA.fonts[font]?font:'pacifico';const G=DATA.fonts[font].g;
 let base=name&&[...name].every(ch=>G[ch])?ncBase(name,font):null,nm=name;if(!base){nm='Nombre';base=ncBase(nm,font)}
 const k=`N|${font}|${nm}|${cm}`;if(!D[k]){const f=cm/BASE_CM,sc=r=>r.map(q=>[q[0]*f,q[1]*f]);D[k]={...DYN,rings:base.rings.map(sc),text:mapPts(base.text,q=>[q[0]*f,q[1]*f]),b:base.b.map(n=>n*f)}}return k}
const pruneNC=()=>{if(ncCache.size>150){ncCache.clear();for(const k of Object.keys(D))if(k[0]==='N'&&k[1]==='|')delete D[k]}};
function dk(id,cm,name,font){cm=+cm||BASE_CM;if(D[id]&&D[id].dyn)return ncKey(name,font,cm);if(cm===BASE_CM)return id;const k=id+'@'+cm;
 if(!D[k]){const f=cm/BASE_CM,d=D[id],sc=r=>r.map(q=>[q[0]*f,q[1]*f]);D[k]={...d,rings:d.rings.map(sc),box:d.box.map(n=>n*f),b:d.b.map(n=>n*f)}}return k}
const itk=it=>dk(it.design,it.size,it.name,it.font);
const szTag=it=>it.size?` · ${it.size} cm`:'';
function fitsPlate(key){const[a,b,c,e]=D[key].b,W=c-a,H=e-b,m=S.cfg.margin,aw=S.cfg.w-2*m,ah=S.cfg.h-2*m;return(W<=aw&&H<=ah)||(H<=aw&&W<=ah)}
/* precio: tiempo de láser (corte + grabado) x precio por minuto, más material, margen y redondeo hacia arriba */
const PR=()=>S.cfg.price||{};
const ringArea=r=>{let t=0;for(let i=0,n=r.length;i<n;i++){const p=r[i],q=r[(i+1)%n];t+=p[0]*q[1]-q[0]*p[1]}return Math.abs(t)/2};
const ringLen=r=>{let t=0;for(let i=0,n=r.length;i<n;i++){const p=r[i],q=r[(i+1)%n];t+=Math.hypot(q[0]-p[0],q[1]-p[1])}return t};
const mpArea=mp=>mp.reduce((t,p)=>t+ringArea(p[0])-p.slice(1).reduce((u,h)=>u+ringArea(h),0),0);
const laserOK=()=>{const p=PR();return p.cutSpeed>0&&p.engSpeed>0&&p.engStep>0};
const priced=()=>laserOK()&&PR().perMin>0;
function laserMin(key,mp){const p=PR(),cut=D[key].rings.reduce((t,r)=>t+ringLen(r),0)*(p.cutPasses>0?p.cutPasses:1)/p.cutSpeed,eng=mp?mpArea(mp)/p.engStep/p.engSpeed:0;return{cut:cut/60,eng:eng/60}}
function quote(id,cm,mp,name,font){if(!laserOK())return null;const p=PR(),L=laserMin(dk(id,cm,name,font),mp),f=(+cm||BASE_CM)/BASE_CM,
 mat=p.material>0?p.material*f*f:0,cost=(p.perMin>0?(L.cut+L.eng)*p.perMin:0)+mat,raw=cost*(1+(p.margin>0?p.margin:0)/100);
 return{...L,min:L.cut+L.eng,mat,cost,price:p.round>0?Math.ceil(raw/p.round-1e-9)*p.round:Math.round(raw)}}
/* pago: solo efectivo o transferencia; el concepto de la transferencia se arma con el turno y el cliente */
const PAY=()=>S.cfg.pay||{};
const payOK=()=>!!(PAY().account||'').trim();
const stripAcc=t=>String(t).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
const concept=(n,client)=>`FS T${String(n).padStart(3,'0')} ${stripAcc(client).slice(0,14).trim()}`.trim();
const PAYNAME={efectivo:'Efectivo',transferencia:'Transferencia'};
const payNote=o=>o.pay?(o.pay.method==='transferencia'?`Pago por transferencia · concepto <b>${esc(o.pay.concept)}</b>`:'Pago en efectivo'):'';
const money=n=>'$'+Math.round(n).toLocaleString('es-MX');
const hasPrice=i=>typeof i.price==='number';
const orderTotal=o=>o.items.length&&o.items.every(hasPrice)?o.items.reduce((t,i)=>t+i.price,0):null;
/* espera estimada: minutos de láser de lo que falta (o minutos por pieza si aún no hay velocidades) */
const pieceMin=()=>S.cfg.pieceMin>0?S.cfg.pieceMin:3;
const itemMin=it=>it.min>0?it.min:pieceMin();
const queueMin=()=>items().filter(x=>!x.o.cancelled&&['pend','prep','cut'].includes(x.it.st)).reduce((t,x)=>t+itemMin(x.it),0);
function waitText(min){const m=Math.max(5,Math.ceil(min/5)*5),h=Math.floor(m/60),r=m%60;return '≈ '+(h?h+' h'+(r?' '+r+' min':''):m+' min')}
const mini=(it,cls='mini')=>`<span class="${cls}">${thumb(itk(it),textGeom(it.name,it.font,itk(it)).mp)}</span>`;
let toastTimer=0;
function toast(text){const el=$('toast');el.textContent=text;el.classList.add('on');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('on'),2800)}
function ask({title,body='',action,value='',label,danger=false,extra='',cancel='Volver',cls=''}){const d=$('dlg');
 d.className=cls;d.innerHTML=`<h2 id="dlgtitle">${title}</h2>${body}<div class="actions">${cancel?`<button class="ghost" data-a="close">${cancel}</button>`:''}${extra}${action?`<button class="${danger?'danger':'primary'}" data-a="${action}" data-v="${value}" id="dlgok">${label}</button>`:''}</div>`;
 if(!d.open)d.showModal()}
const closeDlg=()=>{if($('dlg').open)$('dlg').close()};
const empty=(title,text,button='')=>`<div class="empty"><h2>${title}</h2><p>${text}</p>${button}</div>`;

/* ---------- nuevo pedido, paso a paso ---------- */
const curCm=()=>sizes().some(z=>z.cm===draft.size)?draft.size:sizes()[0].cm;
const STEPS=[['cliente','Cliente'],['diseno','Diseño'],['nombre','Nombre'],['resumen','Pedido'],['pago','Pago']];
const canGo=k=>k==='cliente'||(k==='diseno'&&!!draft.client.trim())||(k==='nombre'&&!!draft.client.trim()&&draft.picked)||(k==='resumen'&&!!draft.client.trim()&&draft.items.length>0)||(k==='pago'&&!!draft.client.trim()&&draft.items.length>0&&!draft.name.trim());
const progress=()=>{const cur=STEPS.findIndex(x=>x[0]===draft.step);
 return `<ol class="progress" aria-label="Pasos del pedido">${STEPS.map(([k,l],i)=>`<li class="${i<cur?'done':i===cur?'now':''}"><button data-a="step" data-v="${k}" ${i===cur?'aria-current="step"':''} ${canGo(k)?'':'disabled'}><span class="n">${i<cur?'✓':i+1}</span><span class="l">${l}</span></button></li>`).join('')}</ol>`};
const who=()=>`<button class="link whochip" data-a="step" data-v="cliente">Para <b>${esc(draft.client.trim())}</b> · Cambiar</button>`;
const queueLine=()=>{const n=toCut();return n?`En la fila hay ${plural(n,'pieza','piezas')} por cortar. Una pieza nueva estaría lista en ${waitText(queueMin()+pieceMin()).slice(2)}.`:'La fila está vacía.'};
function vPedido(){const st=draft.step;let body='';
 if(st==='cliente')body=`<section class="card step"><h2>¿Quién recoge el pedido?</h2><p class="muted">Su nombre aparece en el turno y al entregar.</p>
  <label class="sr" for="cl">Nombre del cliente</label>
  <input type="text" id="cl" class="big-input" maxlength="30" value="${esc(draft.client)}" autocomplete="off" autocapitalize="words" placeholder="Nombre del cliente">
  <p class="queue">${queueLine()}</p>
  <div class="stepbar"><button class="primary" id="next1" data-a="step" data-v="diseno">Elegir diseño</button></div></section>`;
 else if(st==='diseno'){const list=ALLD().filter(d=>CATS[cat](d.old));
  body=`<section class="card step"><div class="stephead"><div><h2>Elige el diseño</h2><p class="muted">Toca uno para continuar.</p></div>${who()}</div>
  <div class="chips" role="group" aria-label="Categoría">${Object.keys(CATS).map(c=>`<button class="chip" data-a="cat" data-v="${c}" aria-pressed="${cat===c}">${c}</button>`).join('')}</div>
  <div class="grid" id="cat">${list.map(d=>`<button class="tile" data-a="design" data-v="${d.id}" aria-pressed="${draft.picked&&draft.design===d.id}" title="${d.id} ${d.name}">${d.dyn?(k=>thumb(k,D[k].text))(dk(d.id,BASE_CM,'Nombre','pacifico')):thumb(d.id)}<span><b>${d.id}</b> ${d.name}</span></button>`).join('')}</div></section>`}
 else if(st==='nombre')body=`<section class="card step"><div class="stephead"><div><h2>Escribe el nombre</h2><p class="muted">Se graba en la pieza. Revísalo con el cliente.</p></div>${who()}</div>
  <div class="namegrid">
   <div class="previewbox"><div id="prev"></div><button class="link" data-a="step" data-v="diseno">Cambiar diseño</button></div>
   <div class="nameform">
    <label class="field" for="nm">Nombre grabado</label>
    <input type="text" id="nm" class="big-input" maxlength="24" value="${esc(draft.name)}" autocomplete="off" autocapitalize="words" placeholder="Ej. Darien">
    <span class="field" id="fontlbl">Letra</span>
    <div class="segment" role="group" aria-labelledby="fontlbl">${Object.entries(FONTS).map(([k,v])=>`<button data-a="font" data-v="${k}" aria-pressed="${draft.font===k}">${v}</button>`).join('')}</div>
    <span class="field" id="sizelbl">Tamaño</span>
    <div class="sizes" role="group" aria-labelledby="sizelbl">${sizes().map(z=>`<button class="sizeopt" data-a="size" data-v="${z.cm}" aria-pressed="${curCm()===z.cm}"><b>${esc(z.n)}</b><span>${z.cm} cm</span><em class="sp" data-cm="${z.cm}"></em></button>`).join('')}</div>
    <div class="pricebox" id="pricebox"></div>
    <label class="check box"><input type="checkbox" id="okk" ${draft.ok?'checked':''}><span>El cliente revisó que el nombre está bien escrito</span></label>
    <div class="stepbar"><button class="primary" id="add" data-a="add">Agregar al pedido</button></div>
   </div></div></section>`;
 else if(st==='pago'){const total=orderTotal({items:draft.items}),cn=concept(S.next,draft.client),p=PAY();
  body=`<section class="card step"><div class="stephead"><div><h2>¿Cómo paga?</h2><p class="muted">Se acepta efectivo o transferencia.</p></div>${who()}</div>
  ${total!==null?`<div class="pricebox total"><span>Total a pagar</span><b>${money(total)}</b></div>`:''}
  <div class="payopts" role="group" aria-label="Forma de pago">
   <button class="payopt" data-a="pay" data-v="efectivo" aria-pressed="${draft.pay==='efectivo'}"><b>Efectivo</b><span>Se cobra el total en efectivo</span></button>
   <button class="payopt" data-a="pay" data-v="transferencia" aria-pressed="${draft.pay==='transferencia'}"><b>Transferencia</b><span>Muestra la cuenta y genera el concepto</span></button></div>
  ${draft.pay==='transferencia'?`<div class="transfer"><h3>Datos para la transferencia</h3>${payOK()?`<dl class="paydata">
    <div><dt>Banco</dt><dd>${esc(p.bank||'—')}</dd></div><div><dt>Titular</dt><dd>${esc(p.holder||'—')}</dd></div>
    <div><dt>CLABE o cuenta</dt><dd class="acct" id="acct">${esc(p.account)}</dd><button class="secondary" data-a="copy" data-v="account">Copiar</button></div>
    ${total!==null?`<div><dt>Importe</dt><dd class="acct">${money(total)}</dd></div>`:''}
    <div><dt>Concepto</dt><dd class="acct" id="concept">${esc(cn)}</dd><button class="secondary" data-a="copy" data-v="concept">Copiar</button></div></dl>
    <p class="muted">El cliente debe escribir este concepto tal cual para identificar su pago.</p>`:`<p class="alert">Falta la cuenta. <button class="link" data-a="tab" data-v="ajustes">Agrégala en Ajustes</button> y regresa a este paso.</p>`}</div>`:''}
  ${draft.pay==='efectivo'&&total!==null?`<p class="muted payhint">Cobra ${money(total)} en efectivo.</p>`:''}
  <div class="stepbar split"><button class="secondary" data-a="step" data-v="resumen">Volver al pedido</button><button class="primary" id="confirm" data-a="confirm">Dar turno</button></div>
  <p class="hint" id="why" role="status"></p></section>`}
 else{const n=draft.items.length,pend=draft.name.trim();
  body=`<section class="card step"><div class="stephead"><div><h2>Revisa el pedido</h2><p class="muted">${plural(n,'pieza','piezas')} para <b>${esc(draft.client.trim())}</b></p></div><button class="link whochip" data-a="step" data-v="cliente">Cambiar cliente</button></div>
  ${pend?`<div class="alert" role="alert"><p><b>Hay un nombre sin agregar:</b> “${esc(pend)}”.</p><div class="actions left"><button class="secondary" data-a="step" data-v="nombre">Volver a agregarlo</button><button class="ghost" data-a="dropname">Descartarlo</button></div></div>`:''}
  <ul class="lines big">${draft.items.map((it,i)=>`<li>${mini(it)}<span><b>${esc(it.name)}</b><small>${D[it.design].name} · ${FONTS[it.font]}${szTag(it)}</small></span>${hasPrice(it)?`<span class="lp">${money(it.price)}</span>`:''}<button class="icon" data-a="rm" data-v="${i}" aria-label="Quitar ${esc(it.name)}">✕</button></li>`).join('')}</ul>
  ${orderTotal({items:draft.items})!==null?`<div class="pricebox total"><span>Total del pedido</span><b>${money(orderTotal({items:draft.items}))}</b></div>`:''}
  <div class="stepbar split"><button class="secondary" data-a="another">Agregar otra pieza</button><button class="primary" id="topay" data-a="step" data-v="pago">Continuar al pago</button></div>
  <p class="hint" id="why" role="status"></p></section>`}
 return `<div class="flow">${progress()}${body}</div>`}
/* medidas reales de la pieza escalada: ancho y alto totales (con argolla, moños y orejas), en mm */
const dims=key=>{const[a,b,c,e]=D[key].b;return{w:c-a,h:e-b}};
const cmTxt=mm=>(mm/10).toFixed(1).replace('.',',');
function hangPt(d){const[a,b,c,e]=d.b,H=e-b;let best=null;
 for(const r of d.rings.slice(1)){const cx=r.reduce((t,q)=>t+q[0],0)/r.length,cy=r.reduce((t,q)=>t+q[1],0)/r.length;
  if(cy<b+H*.2&&ringArea(r)<H*H*.02&&(!best||cy<best[1]))best=[cx,cy]}
 return best||[(a+c)/2,b+H*.03]}
function viewHang(key,mp){const d=D[key],[a,b,c,e]=d.b,h=hangPt(d),pad=12,top=b-46,W=c-a+2*pad,H=e-top+pad;
 const bokeh=[[.12,.2,9],[.85,.15,6],[.2,.72,7],[.9,.6,10],[.55,.08,5]].map(([x,y,r])=>`<circle cx="${a-pad+x*W}" cy="${top+y*H}" r="${r}" fill="#ffd98a" fill-opacity=".16"/>`).join('');
 return `<svg viewBox="${a-pad} ${top} ${W} ${H}" aria-hidden="true"><rect x="${a-pad}" y="${top}" width="${W}" height="${H}" fill="url(#night)"/>${bokeh}<g transform="rotate(-4 ${h[0]} ${h[1]})"><path d="M${h[0]} ${top} V${h[1]}" stroke="#e9d9b8" stroke-width="1.1" fill="none"/>${woodPiece(d,mp)}</g></svg>`}
function viewRuler(key,mp){const d=D[key],[a,b,c,e]=d.b,L=Math.ceil((c-a+1)/10)*10,pad=10,y0=e+8;
 const ticks=Array.from({length:L/10+1},(_,i)=>`<path d="M${a+i*10} ${y0}v${i%5===0?9:6}" stroke="#7a6a4a" stroke-width=".5"/><text x="${a+i*10}" y="${y0+16}" font-size="5.5" text-anchor="middle" fill="#5b6781" font-family="Arial">${i}</text>`).join('');
 return `<svg viewBox="${a-pad} ${b-pad} ${L+2*pad} ${e-b+pad+34}" aria-hidden="true"><rect x="${a-pad}" y="${b-pad}" width="${L+2*pad}" height="${e-b+pad+34}" fill="#fff"/>${woodPiece(d,mp)}<rect x="${a}" y="${y0}" width="${L}" height="6" rx="1" fill="#f6e7c6" stroke="#9a8a6a" stroke-width=".4"/>${ticks}<text x="${a+L}" y="${y0+23}" font-size="5.5" text-anchor="end" fill="#5b6781" font-family="Arial">cm (tamaño real)</text></svg>`}
function viewSizes(id,name,font){let x=0,H=0;const it=sizes().map(z=>{const k=dk(id,z.cm,name,font),d=D[k],t=name?textGeom(name,font,k):{},w=d.b[2]-d.b[0],h=d.b[3]-d.b[1],o={z,k,d,mp:t.error?null:t.mp,w,h,x};x+=w+16;H=Math.max(H,h);return o}),W=x-16;
 const g=it.map(o=>{const q=priced()?quote(id,o.z.cm,o.mp,name,font):null;return `<g transform="translate(${o.x-o.d.b[0]} ${H-o.d.b[3]})">${woodPiece(o.d,o.mp)}</g><text x="${o.x+o.w/2}" y="${H+11}" font-size="8" text-anchor="middle" fill="#14233f" font-family="Arial" font-weight="bold">${esc(o.z.n)} · ${o.z.cm} cm</text>${q?`<text x="${o.x+o.w/2}" y="${H+21}" font-size="7.5" text-anchor="middle" fill="#5b6781" font-family="Arial">${money(q.price)}</text>`:''}`}).join('');
 return `<svg viewBox="-8 -6 ${W+16} ${H+32}" aria-hidden="true">${g}</svg>`}
let slideIx=0;
const carousel=slides=>`<div class="carousel" role="group" aria-roledescription="carrusel" aria-label="Vistas de la pieza"><div class="track" id="track" tabindex="0">${slides.map((s,i)=>`<figure class="slide" role="group" aria-roledescription="vista" aria-label="${i+1} de ${slides.length}: ${s.t}">${s.svg}<figcaption>${s.t}</figcaption></figure>`).join('')}</div>
 <button type="button" class="car-btn prev" data-car="-1" aria-label="Vista anterior">‹</button><button type="button" class="car-btn next" data-car="1" aria-label="Vista siguiente">›</button>
 <div class="dots">${slides.map((s,i)=>`<button type="button" data-car-to="${i}" aria-label="Ver: ${s.t}" ${i===slideIx?'aria-current="true"':''}></button>`).join('')}</div></div>`;
const syncDots=()=>document.querySelectorAll('.dots button').forEach((d,i)=>i===slideIx?d.setAttribute('aria-current','true'):d.removeAttribute('aria-current'));
function preview(){const el=$('prev');if(!el)return;const cm=curCm(),name=draft.name.trim().replace(/\s+/g,' '),key=dk(draft.design,cm,name,draft.font),t=name?textGeom(name,draft.font,key):{},fits=fitsPlate(key),dm=dims(key),mp=t.mp||null;
 const slides=[{t:'De frente',svg:thumb(key,mp)},{t:'Colgada',svg:viewHang(key,mp)},{t:`Tamaño real, ${cm} cm`,svg:viewRuler(key,mp)},{t:'Todos los tamaños',svg:viewSizes(draft.design,name,draft.font)}];
 el.innerHTML=`${carousel(slides)}<p class="stage-name"><b>${draft.design}</b> ${D[draft.design].name} · mide ${cmTxt(dm.w)} × ${cmTxt(dm.h)} cm${t.lines>1?' · nombre en dos líneas':''}</p>${t.error?`<p class="alert" role="alert">${esc(t.error)}</p>`:''}${fits?'':`<p class="alert" role="alert">Esta pieza no cabe en la placa: mide ${cmTxt(dm.w)} × ${cmTxt(dm.h)} cm y el área útil es ${cmTxt(S.cfg.w-2*S.cfg.margin)} × ${cmTxt(S.cfg.h-2*S.cfg.margin)} cm. Elige un tamaño más chico.</p>`}`;
 const tr=$('track');if(tr)tr.scrollLeft=slideIx*tr.clientWidth;
 const add=$('add');if(add)add.disabled=!name||!!t.error||!draft.ok||!fits;
 const pb=$('pricebox');if(pb){const ok=name&&!t.error,q=priced()?quote(draft.design,cm,ok?t.mp:null,name,draft.font):null;
  pb.innerHTML=q?`<span>Precio de esta pieza</span><b>${ok?'':'desde '}${money(q.price)}</b>`:'<span class="muted">Falta configurar el precio en Ajustes.</span>'}
 document.querySelectorAll('.sp').forEach(e=>{const c=+e.dataset.cm,k=dk(draft.design,c,name,draft.font);if(!fitsPlate(k)){e.textContent='No cabe';return}
  const g=name?textGeom(name,draft.font,k):{};if(name&&g.error){e.textContent='Nombre muy chico';return}
  const q=priced()?quote(draft.design,c,name?g.mp:null,name,draft.font):null;e.textContent=q?(name?'':'desde ')+money(q.price):''})}
function ready(){const n1=$('next1');if(n1)n1.disabled=!draft.client.trim();
 const pend=draft.name.trim(),base=!draft.client.trim()?'Escribe quién recoge.':!draft.items.length?'Primero agrega al menos una pieza.':pend?'Resuelve el nombre sin agregar.':'';
 const tp=$('topay');if(tp)tp.disabled=!!base;
 const cf=$('confirm');if(cf)cf.disabled=!!base||!draft.pay;
 const w=$('why');if(!w)return;const ahead=toCut(),mine=draft.items.reduce((t,i)=>t+itemMin(i),0);
 const info=ahead?`${plural(ahead,'pieza','piezas')} por cortar antes de este pedido. Espera ${waitText(queueMin()+mine)}.`:`No hay piezas antes en la fila. Espera ${waitText(mine)}.`;
 w.textContent=base||(cf&&!draft.pay?'Elige efectivo o transferencia.':info)}
function createOrder(){const client=draft.client.trim(),ahead=toCut(),qm=queueMin(),n=S.next++,folio='T-'+String(n).padStart(3,'0');
 const mine=draft.items;S.orders.push({n,folio,client,pay:{method:draft.pay,concept:draft.pay==='transferencia'?concept(n,client):''},items:mine.map((it,i)=>({...it,uid:folio+'-'+(i+1),st:'pend'}))});const count=mine.length;draft=newDraft(draft.font);
 /* pantalla pensada para mostrársela al cliente: turno grande, sus piezas y la espera */
 ask({title:'Tu turno',cls:'ticketdlg',body:`<img class="tk-mark" src="img/mark.webp" alt="" width="56" height="56"><p class="folio-hero">${folio}</p><p class="center who-big">${esc(client)}</p><ul class="lines">${mine.map(it=>`<li>${mini(it)}<span><b>${esc(it.name)}</b><small>${D[it.design].name}${szTag(it)}</small></span>${hasPrice(it)?`<span class="lp">${money(it.price)}</span>`:''}</li>`).join('')}</ul>${orderTotal({items:mine})!==null?`<p class="center total-big">Total <b>${money(orderTotal({items:mine}))}</b></p>`:''}<p class="center pay-big">${payNote(S.orders[S.orders.length-1])}</p><p class="center wait-big">Listo en aprox. <b>${waitText(qm+mine.reduce((t,i)=>t+itemMin(i),0)).slice(2)}</b></p><p class="center muted">${ahead?`${plural(ahead,'pieza','piezas')} antes en la fila.`:'Eres el siguiente en la fila.'} Es un estimado: el corte puede tardar más.</p>`,action:'close',label:'Siguiente cliente',cancel:''})}

/* ---------- cortar ---------- */
function selection(){const folios=[...new Set(pending().map(x=>x.o.folio))];if(sel===null)return folios.slice(0,3);return sel.filter(f=>folios.includes(f))}
function owners(pl){const C=plateColors(pl),review=pl.state==='revision';
 return `<div class="owners">${Object.keys(C).map(f=>`<section style="--owner:${C[f]}"><h3><span class="folio">${f}</span> ${esc(orderOf(f).client)}</h3><ul>${pl.placed.filter(p=>find(p.uid).o.folio===f).map(p=>{const{it}=find(p.uid),waiting=it.st==='cut'&&it.plate===pl.n;
  return `<li><span class="pos">${p.pos}</span><span class="what"><b>${esc(it.name)}</b><small>${it.design} ${D[it.design].name}${szTag(it)}${it.repeat&&!review?' · repetición':''}</small></span>${review?(waiting?`<span class="verdict"><button class="secondary" data-a="askrep" data-v="${p.uid}">Repetir</button><button class="primary" data-a="ok" data-v="${p.uid}">Aprobar</button></span>`:`<span class="pill ${p.redo?'aviso':'bien'}">${p.redo?'Va a repetirse':'Aprobada'}</span>`):''}</li>`}).join('')}</ul></section>`).join('')}</div>`}
function plateCard(pl){const step={armada:0,cortando:1,revision:2}[pl.state],cutting=S.plates.some(p=>p.state==='cortando');
 const act={
  armada:`<p class="muted">${pl.dl?'Ábrelo en LightBurn y revisa medidas y capas antes de cortar.':'Descarga el archivo y ábrelo en LightBurn.'}</p>
   <button class="${pl.dl?'secondary':'primary'} wide" data-a="svg" data-v="${pl.n}">${pl.dl?'Descargar otra vez':'Descargar SVG de corte'}</button>
   <button class="${pl.dl?'primary':'secondary'} wide" data-a="askstart" data-v="${pl.n}" ${cutting?'disabled':''}>Empezar corte</button>${cutting?'<p class="hint">Termina primero la placa que está en el láser.</p>':''}`,
  cortando:`<p class="alert">El láser nunca se queda sin vigilancia.</p><button class="primary wide" data-a="done" data-v="${pl.n}">Terminó el corte</button>`,
  revision:`<p class="muted">Revisa cada pieza. Colócala en la bandeja de su turno.</p><button class="secondary wide" data-a="askall" data-v="${pl.n}">Aprobar todas las que faltan</button>`}[pl.state];
 return `<article class="panel plate" data-state="${pl.state}"><header><h2>Placa ${pl.n}</h2><ol class="steps">${['Preparar','Cortar','Revisar'].map((s,i)=>`<li class="${i<step?'done':i===step?'now':''}" ${i===step?'aria-current="step"':''}>${s}</li>`).join('')}</ol></header>
 <div class="plate-body"><div class="map">${mapSVG(pl,true)}</div><div class="side">${act}${statsLine(pl.placed,size(pl).w,size(pl).h,pl.gap??S.cfg.gap,pl.margin??S.cfg.margin)}${owners(pl)}
 <div class="minor"><button class="link" data-a="mapdl" data-v="${pl.n}">Descargar mapa de dueños</button>${pl.state==='armada'?`<button class="link" data-a="undo" data-v="${pl.n}">Deshacer placa</button>`:''}</div></div></div></article>`}
function builder(){const P=pending(),folios=[...new Set(P.map(x=>x.o.folio))],chosen=selection(),R=pack(P.filter(x=>chosen.includes(x.o.folio))),preview_={placed:R.placed,state:'vista'};
 return `<article class="panel plate"><header><h2>Siguiente placa</h2><p class="muted">Hasta 3 clientes. Primero repeticiones y turnos más antiguos.</p></header>
 <div class="chips">${folios.map(f=>{const on=chosen.includes(f);return `<button class="chip client" data-a="pick" data-v="${f}" aria-pressed="${on}" ${!on&&chosen.length>=3?'disabled':''}><b>${f}</b> ${esc(orderOf(f).client)} <span class="count">${P.filter(x=>x.o.folio===f).length}</span></button>`}).join('')}</div>
 ${R.placed.length?`<div class="plate-body"><div class="map">${mapSVG(preview_,true)}</div><div class="side"><button class="primary wide" data-a="mkplate">Crear placa con ${plural(R.placed.length,'pieza','piezas')}</button>${statsLine(R.placed,S.cfg.w,S.cfg.h,S.cfg.gap,S.cfg.margin)}${R.left.some(x=>!fitsPlate(itk(x.it)))?`<p class="alert" role="alert">Hay piezas más grandes que el área útil de la placa (${cmTxt(S.cfg.w-2*S.cfg.margin)} × ${cmTxt(S.cfg.h-2*S.cfg.margin)} cm): ${R.left.filter(x=>!fitsPlate(itk(x.it))).map(x=>`${x.o.folio} ${esc(x.it.name)} (${cmTxt(dims(itk(x.it)).w)} × ${cmTxt(dims(itk(x.it)).h)} cm)`).join(', ')}. Cámbiales el tamaño o amplía el área en Ajustes.</p>`:''}${R.left.length?`<p class="alert">${plural(R.left.length,'pieza no cabe','piezas no caben')} y ${R.left.length===1?'queda':'quedan'} para la siguiente: ${R.left.map(x=>`${x.o.folio} ${esc(x.it.name)}`).join(', ')}.</p>`:''}${owners(preview_)}</div></div>`:'<p class="muted">Elige al menos un cliente.</p>'}</article>`}
function vPlacas(){const rank={revision:0,cortando:1,armada:2},open=S.plates.filter(p=>p.state!=='cerrada').sort((a,b)=>rank[a.state]-rank[b.state]||a.n-b.n),has=pending().length;
 if(!open.length&&!has)return empty('Nada por cortar','Los pedidos nuevos aparecerán aquí.','<button class="primary" data-a="tab" data-v="pedido">Tomar un pedido</button>');
 return open.map(plateCard).join('')+(has?builder():'')}

/* ---------- entregar ---------- */
const FILTERS={listos:['Listos',s=>s==='Listo'],proceso:['En proceso',s=>['Pendiente','Preparando','En corte'].includes(s)],entregados:['Entregados',s=>s==='Entregado'],todos:['Todos',()=>true]};
const fold=s=>s.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
function orderList(){const q=fold(query.trim()),hit=o=>!q||fold([o.folio,o.client,...o.items.map(i=>i.name)].join(' ')).includes(q);
 /* al buscar se revisan todos los pedidos, sin importar el filtro */
 const L=S.orders.filter(o=>hit(o)&&(q||FILTERS[filter][1](ostate(o))));if(filter!=='listos'||q)L.reverse();
 if(!L.length)return empty(q?'Sin resultados':filter==='listos'?'Nada listo todavía':'Sin pedidos aquí',q?'Busca por turno, cliente o nombre grabado.':filter==='listos'?'Un pedido aparece aquí cuando apruebas todas sus piezas.':'Cambia de filtro para ver otros pedidos.');
 return `<div class="cards">${L.map(o=>{const s=ostate(o),label={pend:'En espera',prep:'En placa',cut:'En el láser o en revisión',ok:'Aprobada',delivered:'Entregada'};
  return `<article class="panel ordercard" data-state="${s}"><header><span class="folio">${o.folio}</span><span class="who">${esc(o.client)}</span>${pill(s)}</header><ul class="lines">${o.items.map(it=>`<li>${mini(it)}<span><b>${esc(it.name)}</b><small>${it.design} ${D[it.design].name}${szTag(it)}</small></span><small class="state">${o.cancelled?'':label[it.st]+(it.plate&&(it.st==='prep'||it.st==='cut')?' · placa '+it.plate:'')}${it.repeat?' · repetición: '+esc(it.repeat):''}</small></li>`).join('')}</ul>
  ${orderTotal(o)!==null?`<p class="ordertotal"><span>Total</span><b>${money(orderTotal(o))}</b></p>`:''}${o.pay?`<p class="paynote">${payNote(o)}</p>`:''}
  ${s==='Listo'?`<button class="primary wide" data-a="askdeliver" data-v="${o.folio}">Entregar</button>`:''}${s==='Pendiente'?`<button class="link" data-a="askcancel" data-v="${o.folio}">Cancelar pedido</button>`:''}</article>`}).join('')}</div>`}
function vCola(){return `<div class="toolbar"><input type="search" id="q" value="${esc(query)}" placeholder="Buscar turno, cliente o nombre" aria-label="Buscar pedido" autocomplete="off">
 <div class="segment" role="group" aria-label="Filtro">${Object.entries(FILTERS).map(([k,[l,f]])=>`<button data-a="filter" data-v="${k}" aria-pressed="${filter===k}">${l} <span>${S.orders.filter(o=>f(ostate(o))).length}</span></button>`).join('')}</div></div><div id="olist">${orderList()}</div>`}

/* ---------- turnos y ajustes ---------- */
function vTurnos(){const g=(st,none)=>{const L=S.orders.filter(o=>st.includes(ostate(o)));return L.length?L.map(o=>`<span>${o.folio}</span>`).join(''):`<i>${none}</i>`};
 return `<div class="board"><header class="board-top"><span class="board-brand"><img class="mark" src="img/mark.webp" alt="" width="52" height="52">Filament Studio</span><div class="board-tools"><button class="ghost-light" data-a="fs">Pantalla completa</button><button class="ghost-light exit" data-a="tab" data-v="cola">Salir</button></div></header>
 <section class="board-ready"><h2>Listo para recoger</h2><div class="nums">${g(['Listo'],'Aún no hay pedidos listos')}</div></section>
 <div class="board-cols"><section><h2>En preparación</h2><div class="nums mid">${g(['Preparando','En corte'],'Ninguno por ahora')}</div></section><section class="wait"><h2>En espera</h2><div class="nums mid">${g(['Pendiente'],'Nadie esperando')}</div></section></div>
 <div class="eta"><p>Un pedido nuevo de 1 pieza estaría listo en aprox. <b>${waitText(queueMin()+pieceMin()).slice(2)}</b></p><img class="board-logo" src="img/logo.webp" alt="Filament Studio" width="96" height="96"></div></div>`}
const backupAge=()=>S.lastBackup?Math.round((Date.now()-S.lastBackup)/60000):null;
const nf=(k,l,hint,attrs='')=>`<label class="field">${l}<input type="number" inputmode="decimal" data-pr="${k}" value="${PR()[k]||''}" ${attrs}>${hint?`<small>${hint}</small>`:''}</label>`;
function payCard(){const p=PAY();const f=(k,l,ph)=>`<label class="field">${l}<input type="text" data-payf="${k}" value="${esc(p[k]||'')}" placeholder="${ph}" maxlength="60" autocomplete="off"></label>`;
 return `<section class="card"><h2>Pago por transferencia</h2><p class="muted">Estos datos se muestran al cliente cuando elige transferencia. El concepto se genera solo con el turno y el nombre.</p>${f('bank','Banco','Ej. BBVA')}${f('holder','Titular de la cuenta','Nombre completo')}${f('account','CLABE o número de cuenta','18 dígitos de la CLABE')}</section>`}
function sizesCard(){const L=sizes();return `<section class="card"><h2>Tamaños</h2><p class="muted">Los diseños miden unos ${BASE_CM} cm de ancho. Otro tamaño escala toda la pieza, nombre incluido. La medida es el ancho del cuerpo; la pieza completa puede medir más por la argolla, el moño o las orejas, y la app te muestra la medida real.</p>
 ${L.map((z,i)=>`<div class="sizerow"><input type="text" aria-label="Nombre del tamaño ${i+1}" data-sz="n" data-i="${i}" value="${esc(z.n)}" maxlength="16"><input type="number" aria-label="Centímetros del tamaño ${i+1}" inputmode="decimal" data-sz="cm" data-i="${i}" value="${z.cm}" min="5" max="40" step="0.5"><span class="unit">cm</span><button class="icon" data-a="rmsize" data-v="${i}" aria-label="Quitar tamaño ${esc(z.n)}" ${L.length<2?'disabled':''}>✕</button>${z.cm<MIN_CM?`<p class="alert wide-row">Con ${z.cm} cm las paredes de varios diseños quedan menores de 2 mm y pueden romperse.</p>`:''}</div>`).join('')}
 ${L.length<5?'<button class="secondary" data-a="addsize">Agregar tamaño</button>':''}</section>`}
function priceDemo(){if(!laserOK())return '<p class="alert">Escribe velocidad y paso para ver un ejemplo con tus números.</p>';
 return `<p class="muted demo-t">Ejemplo con D15 y el nombre “Darien”</p><table class="demo">${sizes().map(z=>{const k=dk('D15',z.cm),t=textGeom('Darien','fredoka',k),q=quote('D15',z.cm,t.error?null:t.mp);return `<tr><td>${esc(z.n)} · ${z.cm} cm</td><td>corte ${q.cut.toFixed(1)} min</td><td>grabado ${q.eng.toFixed(1)} min</td><td><b>${priced()?money(q.price):'—'}</b></td></tr>`}).join('')}</table>`}
function priceCard(){return `<section class="card"><h2>Precio</h2><p class="muted">La app calcula el tiempo de láser de cada pieza con estos datos y muestra el precio mientras se arma el pedido. Las velocidades van en mm/s; si LightBurn las muestra en mm/min, divide entre 60.</p>
 <div class="fields">${nf('perMin','Precio por minuto de láser ($)','','min="0" step="0.5"')}${nf('material','Material por pieza de '+BASE_CM+' cm ($)','Se escala con el área del tamaño.','min="0"')}</div>
 <h3 class="subh">Corte</h3><div class="fields">${nf('cutSpeed','Velocidad (mm/s)','','min="0"')}${nf('cutPasses','Pasadas','','min="1" max="10" step="1"')}</div>
 <h3 class="subh">Grabado del nombre</h3><div class="fields">${nf('engSpeed','Velocidad (mm/s)','','min="0"')}${nf('engStep','Paso (mm)','Intervalo entre líneas.','min="0" step="0.01"')}</div>
 <h3 class="subh">Total</h3><div class="fields">${nf('margin','Margen o ganancia (%)','','min="0" max="1000"')}${nf('round','Redondear hacia arriba a múltiplos de ($)','0 para no redondear.','min="0"')}</div>
 ${priceDemo()}</section>`}
function vAjustes(){const m=backupAge();return `<div class="settings">
 <section class="card"><h2>Respaldo</h2><p class="muted">Los pedidos se guardan solo en este navegador. ${m===null?'Aún no has descargado un respaldo.':m<1?'Respaldo descargado hace un momento.':`Último respaldo hace ${m<60?m+' min':Math.floor(m/60)+' h'}.`}</p><button class="primary" data-a="backup">Descargar respaldo</button>
 <label class="field" for="restore">Restaurar un respaldo</label><input type="file" id="restore" accept=".json"></section>
 ${sizesCard()}
 ${priceCard()}
 ${payCard()}
 <section class="card"><h2>Espera estimada</h2><label class="field">Minutos por pieza (si aún no hay velocidades)<input type="number" inputmode="decimal" data-cfg="pieceMin" min="1" max="60" value="${pieceMin()}"></label><p class="muted">Con las velocidades del apartado Precio, la espera usa el tiempo real de láser de cada pieza. Este número solo se usa como respaldo.</p></section>
 <section class="card"><h2>Área de la máquina (mm)</h2><div class="fields">${[['w','Ancho'],['h','Alto'],['margin','Margen'],['gap','Separación']].map(([k,l])=>`<label class="field">${l}<input type="number" inputmode="decimal" data-cfg="${k}" value="${S.cfg[k]}"></label>`).join('')}</div><p class="muted">Las placas ya creadas no cambian.</p></section>
 <section class="card"><h2>Empezar de cero</h2><p class="muted">Borra todos los pedidos y placas de este navegador.</p><button class="danger" data-a="askreset">Borrar todo</button></section></div>`}

/* ---------- pintado ---------- */
const TITLES={pedido:'Nuevo pedido',placas:'Cortar',cola:'Entregar',turnos:'Pantalla de turnos',ajustes:'Ajustes'};
const SUBS={placas:'Arma placas, descarga el archivo de corte y revisa cada pieza.',cola:'Busca un pedido y entrégalo al cliente.',ajustes:'Respaldo, medidas de la máquina y espera estimada.'};
const pageHead=()=>tab==='turnos'?`<h1 class="sr">${TITLES[tab]}</h1>`:`<header class="pagehead"><h1>${TITLES[tab]}</h1>${SUBS[tab]?`<p>${SUBS[tab]}</p>`:''}</header>`;
const IC={
 pedido:'<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
 placas:'<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M4 12h16M12 4v16"/>',
 cola:'<path d="M5 8h14l-1 12H6L5 8z"/><path d="M9 8a3 3 0 016 0"/>',
 turnos:'<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
 ajustes:'<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>'};
function renderNav(){const ready_=S.orders.filter(o=>ostate(o)==='Listo').length,n=toCut(),old=S.orders.length&&(backupAge()===null||backupAge()>30);
 const b=(k,l,count,dot)=>`<button data-a="tab" data-v="${k}" ${tab===k?'aria-current="page"':''}><svg viewBox="0 0 24 24" aria-hidden="true">${IC[k]}</svg><span class="lbl">${l}</span>${count?`<span class="count">${count}</span>`:''}${dot?'<span class="dot" title="Conviene descargar un respaldo"></span>':''}</button>`;
 const brand='<img class="mark" src="img/mark.webp" alt="" width="36" height="36"><span class="bt"><b>Filament Studio</b><small>LaserQueue</small></span>';
 $('appbar').innerHTML=`<span class="brand">${brand}</span>`;
 $('nav').innerHTML=`<span class="brand">${brand}</span><div class="navmain">${b('pedido','Pedido')}${b('placas','Cortar',n)}${b('cola','Entregar',ready_)}</div><div class="navmore">${b('turnos','Turnos')}${b('ajustes','Ajustes',0,old)}</div>`}
let lastKey='';
function render(){pruneNC();const f=document.activeElement,key=f&&f.dataset&&f.dataset.a?`[data-a="${f.dataset.a}"]`+(f.dataset.v!==undefined?`[data-v="${CSS.escape(f.dataset.v)}"]`:''):null,sc=$('cat')?[$('cat').scrollTop,$('cat').scrollLeft]:null;
 const vk=tab+(tab==='pedido'?'/'+draft.step:''),was=lastKey,enter=vk!==was;lastKey=vk;
 document.body.dataset.tab=tab;renderNav();
 $('view').className=enter?'enter':'';
 $('view').innerHTML=pageHead()+{pedido:vPedido,placas:vPlacas,cola:vCola,turnos:vTurnos,ajustes:vAjustes}[tab]();
 if(sc&&$('cat')){$('cat').scrollTop=sc[0];$('cat').scrollLeft=sc[1]}preview();ready();
 if(enter&&was&&tab==='pedido'&&!$('dlg').open){const el=$({cliente:'cl',nombre:'nm'}[draft.step]||'x');if(el)el.focus({preventScroll:true})}
 else if(key&&!$('dlg').open){const el=document.querySelector(key);if(el)el.focus({preventScroll:true})}
 $('storewarn').innerHTML=storageOK?'':'<p class="alert"><b>Este navegador no está guardando los pedidos.</b> Descarga un respaldo y anota los turnos en papel.</p>'}

/* ---------- acciones ---------- */
function closeIfDone(pl){if(pl.placed.every(p=>find(p.uid).it.st!=='cut'||find(p.uid).it.plate!==pl.n))pl.state='cerrada'}
function approve(uid){const it=find(uid).it;if(it.st!=='cut')return;const pl=plate(it.plate);it.st='ok';delete it.repeat;closeIfDone(pl);
 const o=find(uid).o;if(ostate(o)==='Listo')toast(`${o.folio} listo para recoger`)}
const A={
 tab:v=>{if(v!==tab)window.scrollTo(0,0);tab=v},close:()=>closeDlg(),
 cat:v=>{cat=v;if($('cat')){$('cat').scrollTop=0;$('cat').scrollLeft=0}},
 step:v=>{if(!canGo(v))return;draft.step=v;window.scrollTo(0,0)},
 design:v=>{draft.design=v;draft.picked=true;draft.ok=false;draft.step='nombre';window.scrollTo(0,0)},font:v=>{draft.font=v;draft.ok=false},size:v=>{draft.size=+v},pay:v=>{draft.pay=v},
 copy:v=>{const t=v==='account'?PAY().account:concept(S.next,draft.client);try{navigator.clipboard.writeText(t).then(()=>toast('Copiado'),()=>toast('No se pudo copiar'))}catch(e){toast('No se pudo copiar')}},
 addsize:()=>{ensureSizes();if(S.cfg.sizes.length<5)S.cfg.sizes.push({n:'Tamaño '+(S.cfg.sizes.length+1),cm:Math.max(...S.cfg.sizes.map(z=>z.cm))+2})},
 rmsize:v=>{ensureSizes();if(S.cfg.sizes.length>1)S.cfg.sizes.splice(+v,1)},
 another:()=>{draft.picked=false;draft.ok=false;draft.step='diseno';window.scrollTo(0,0)},
 dropname:()=>{draft.name='';draft.ok=false},
 fs:()=>{try{if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen()}catch(e){}},
 rm:v=>{draft.items.splice(+v,1);if(!draft.items.length){draft.picked=false;draft.step='diseno'}},
 add:()=>{const name=draft.name.trim().replace(/\s+/g,' '),cm=curCm(),key=dk(draft.design,cm,name,draft.font),t=name?textGeom(name,draft.font,key):{error:1};if(!draft.ok||!name||t.error||!fitsPlate(key))return;const q=quote(draft.design,cm,t.mp,name,draft.font);draft.items.push({design:draft.design,font:draft.font,name,size:cm,min:q?+q.min.toFixed(3):undefined,price:q&&priced()?q.price:null});draft.name='';draft.ok=false;draft.step='resumen';window.scrollTo(0,0);toast(`${name} agregado al pedido`)},
 confirm:()=>{const client=draft.client.trim();if(!client||!draft.items.length||draft.name.trim())return;const sig=L=>JSON.stringify(L.map(i=>[i.design,i.name,i.size||0]));
  if(S.orders.some(o=>!o.cancelled&&ostate(o)!=='Entregado'&&o.client.toLowerCase()===client.toLowerCase()&&sig(o.items)===sig(draft.items)))
   ask({title:'¿Pedido repetido?',body:`<p>${esc(client)} ya tiene un pedido igual sin entregar.</p>`,action:'confirmdup',label:'Sí, es uno nuevo'});else createOrder()},
 confirmdup:()=>{closeDlg();createOrder()},
 pick:v=>{const c=selection();sel=c.includes(v)?c.filter(f=>f!==v):[...c,v].slice(0,3)},
 mkplate:()=>{const chosen=selection(),R=pack(pending().filter(x=>chosen.includes(x.o.folio)));if(!R.placed.length)return;
  if(!plateOK(plateStats(R.placed,S.cfg.w,S.cfg.h,S.cfg.margin),S.cfg.gap,S.cfg.margin)){toast('El acomodo no pasó la verificación. No se creó la placa.');return}
  const pl={n:S.plateNext++,state:'armada',w:S.cfg.w,h:S.cfg.h,gap:S.cfg.gap,margin:S.cfg.margin,placed:R.placed};S.plates.push(pl);for(const p of R.placed){const it=find(p.uid).it;it.st='prep';it.plate=pl.n}sel=null;window.scrollTo(0,0);toast(`Placa ${pl.n} creada`)},
 undo:v=>{const pl=plate(v);for(const p of pl.placed){const it=find(p.uid).it;it.st='pend';delete it.plate}S.plates=S.plates.filter(p=>p!==pl)},
 svg:v=>{const pl=plate(v);download(plateFile(pl)+'_CORTE.svg',prodSVG(pl),'image/svg+xml');pl.dl=true},
 mapdl:v=>download(plateFile(plate(v))+'_MAPA-no-cortar.svg',mapSVG(plate(v)),'image/svg+xml'),
 askstart:v=>ask({title:`Empezar corte de la placa ${v}`,body:'<p>Antes de continuar confirma:</p><ul><li>En LightBurn, las medidas son correctas.</li><li>Negro graba primero y rojo corta después.</li><li>Hay una persona vigilando el láser.</li></ul>',action:'start',value:v,label:'Confirmado, empezar'}),
 start:v=>{closeDlg();if(S.plates.some(p=>p.state==='cortando'))return;const pl=plate(v);pl.state='cortando';pl.placed.forEach(p=>find(p.uid).it.st='cut')},
 done:v=>{plate(v).state='revision'},
 ok:v=>approve(v),
 askall:v=>ask({title:'¿Revisaste todas las piezas?',body:'<p>Se aprobarán las que faltan. Si alguna salió mal, vuelve y márcala con “Repetir”.</p>',action:'okall',value:v,label:'Sí, todas están bien'}),
 okall:v=>{closeDlg();const pl=plate(v);pl.placed.filter(p=>{const it=find(p.uid).it;return it.st==='cut'&&it.plate===pl.n}).forEach(p=>approve(p.uid))},
 askrep:v=>{const{it,o}=find(v);ask({title:`Repetir “${esc(it.name)}”`,body:`<p>${o.folio} · ${esc(o.client)}. ¿Qué pasó? Volverá primero en la fila.</p>`,extra:`<button class="secondary" data-a="rep" data-v="${v}|error">Tiene un error</button>`,action:'rep',value:v+'|rota',label:'Se rompió'})},
 rep:v=>{closeDlg();const[u,why]=v.split('|'),it=find(u).it,pl=plate(it.plate);it.st='pend';it.repeat=why;pl.placed.find(p=>p.uid===u).redo=true;delete it.plate;closeIfDone(pl)},
 filter:v=>{filter=v;query=''},
 askdeliver:v=>{const o=orderOf(v);ask({title:'Entregar pedido',body:`<p class="folio-hero">${o.folio}</p><p class="center"><b>${esc(o.client)}</b></p><ul class="lines">${o.items.map(it=>`<li>${mini(it)}<span><b>${esc(it.name)}</b><small>${D[it.design].name}${szTag(it)}</small></span>${hasPrice(it)?`<span class="lp">${money(it.price)}</span>`:''}</li>`).join('')}</ul>${orderTotal(o)!==null?`<p class="center total-big dark">${o.pay&&o.pay.method==='transferencia'?'Total':'Cobrar'} <b>${money(orderTotal(o))}</b></p>`:''}${o.pay?`<p class="center paynote">${payNote(o)}${o.pay.method==='transferencia'?'. Verifica el depósito antes de entregar.':''}</p>`:''}<p class="muted">Confirma turno, nombre y piezas con el cliente.</p>`,action:'deliver',value:v,label:'Entregado'})},
 deliver:v=>{closeDlg();const o=orderOf(v);if(ostate(o)!=='Listo')return;o.items.forEach(i=>i.st='delivered');query='';toast(`${v} entregado`)},
 askcancel:v=>ask({title:`Cancelar ${v}`,body:`<p>Se cancelará el pedido de ${esc(orderOf(v).client)}.</p>`,action:'cancel',value:v,label:'Cancelar pedido',danger:true}),
 cancel:v=>{closeDlg();const o=orderOf(v);if(ostate(o)==='Pendiente')o.cancelled=true},
 backup:()=>{download('laserqueue-respaldo.json',JSON.stringify(S),'application/json');S.lastBackup=Date.now()},
 askreset:()=>ask({title:'¿Borrar todo?',body:'<p>Se borrarán todos los pedidos y placas. No se puede deshacer sin un respaldo.</p>',action:'reset',label:'Borrar todo',danger:true}),
 reset:()=>{closeDlg();S=blank();sel=null;draft=newDraft();toast('Todo borrado')}};
document.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(!b||b.disabled)return;A[b.dataset.a](b.dataset.v);save();render()});
function goSlide(ix,smooth){const tr=$('track');if(!tr)return;ix=Math.max(0,Math.min(tr.children.length-1,ix));slideIx=ix;tr.scrollTo({left:ix*tr.clientWidth,behavior:smooth?'smooth':'auto'});syncDots()}
document.addEventListener('click',e=>{const b=e.target.closest('[data-car],[data-car-to]');if(!b)return;goSlide(b.dataset.carTo!==undefined?+b.dataset.carTo:slideIx+ +b.dataset.car,true)});
document.addEventListener('scroll',e=>{const t=e.target;if(t&&t.id==='track'&&t.clientWidth){const ix=Math.round(t.scrollLeft/t.clientWidth);if(ix!==slideIx){slideIx=ix;syncDots()}}},true);
document.addEventListener('keydown',e=>{if(e.key!=='Enter')return;const t=e.target;
 if(t.id==='cl'&&draft.client.trim()){e.preventDefault();A.step('diseno');save();render()}
 else if(t.id==='nm'&&$('add')&&!$('add').disabled){e.preventDefault();A.add();save();render()}});
document.addEventListener('input',e=>{const t=e.target;
 if(t.id==='cl'){draft.client=t.value;ready()}
 if(t.id==='nm'){draft.name=t.value;draft.ok=false;$('okk').checked=false;preview()}
 if(t.id==='okk'){draft.ok=t.checked;preview()}
 if(t.id==='q'){query=t.value;$('olist').innerHTML=orderList()}});
document.addEventListener('change',e=>{const t=e.target;
 if(t.dataset.payf){S.cfg.pay=S.cfg.pay||{};S.cfg.pay[t.dataset.payf]=t.value.trim().slice(0,60);save();render()}
 if(t.dataset.sz!==undefined){ensureSizes();const i=+t.dataset.i,z=S.cfg.sizes[i];if(z){if(t.dataset.sz==='n'){if(t.value.trim())z.n=t.value.trim().slice(0,16)}
   else{const v=+t.value;if(v>=5&&v<=40&&!S.cfg.sizes.some((o,j)=>j!==i&&o.cm===v))z.cm=v}}save();render()}
 if(t.dataset.pr){S.cfg.price=S.cfg.price||{};const k=t.dataset.pr,v=t.value===''?0:+t.value,lim={cutPasses:[1,10],margin:[0,1000]}[k]||[0,100000];if(v>=lim[0]&&v<=lim[1])S.cfg.price[k]=v;save();render()}
 if(t.dataset.cfg){const k=t.dataset.cfg,v=+t.value,c=S.cfg,lim={w:[100,2000],h:[100,2000],gap:[2,50],pieceMin:[1,60],margin:[0,Math.floor(Math.min(c.w,c.h)/2)-20]}[k]||[0,1e4];
  if(t.value!==''&&v>=lim[0]&&v<=lim[1]){c[k]=v;save()}else toast(`Escribe un valor entre ${lim[0]} y ${lim[1]}`);render()}
 if(t.id==='restore'&&t.files[0])t.files[0].text().then(x=>{try{const n=JSON.parse(x);if(!Array.isArray(n.orders)||!n.cfg)throw 0;
   ask({title:'¿Restaurar este respaldo?',body:`<p>Tiene ${plural(n.orders.length,'pedido','pedidos')}. Reemplazará lo que hay ahora.</p>`,action:'dorestore',label:'Restaurar'});restoring=n}catch(err){toast('Ese archivo no es un respaldo válido')}t.value=''})});
let restoring=null;
A.dorestore=()=>{closeDlg();if(restoring){S=restoring;restoring=null;sel=null;toast('Respaldo restaurado')}};
window.addEventListener('storage',e=>{if(e.key===KEY){load();render()}});
load();render();
