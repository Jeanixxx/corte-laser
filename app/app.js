'use strict';
const D=Object.fromEntries(DATA.designs.map(d=>[d.id,d]));
const FONTS={fredoka:'Gordita (recomendada)',pacifico:'Cursiva redonda',lobster:'Cursiva clásica'};
const MINX=5, KEY='laserqueue-v1', COL=['#b51f2a','#1f5f9f','#1d7a4c','#8a4a9e','#a86a08','#3d4a55'];
const blank=()=>({next:1,plateNext:1,orders:[],plates:[],cfg:{w:300,h:300,margin:5,gap:4}});
let S=blank(),storageOK=true,tab='pedido',draft={items:[],design:'D01',font:'fredoka',name:'',client:'',ok:false},msg='',sel=null,confirmKey='';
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
function thumb(id,mp,color='#b51f2a'){const d=D[id],[a,b,c,e]=d.b;return `<svg viewBox="${a-2} ${b-2} ${c-a+4} ${e-b+4}" aria-hidden="true"><path d="${cutD(d)}" fill="${color}" fill-rule="evenodd"/>${mp?`<path d="${mpD(mp)}" fill="#33080c" fill-rule="evenodd"/>`:''}</svg>`}
/* ---------- estados ---------- */
const items=()=>S.orders.flatMap(o=>o.items.map(it=>({o,it})));
function ostate(o){if(o.cancelled)return'Cancelado';const s=o.items.map(i=>i.st);if(s.every(x=>x==='delivered'))return'Entregado';if(s.every(x=>x==='ok'||x==='delivered'))return'Listo';
 if(s.some(x=>x==='cut'))return'En corte';if(s.some(x=>x!=='pend'))return'Preparando';return'Pendiente'}
const SCOL={Pendiente:'#6f655c',Preparando:'#2d5f93','En corte':'#8f5a06',Listo:'#1d6b47',Entregado:'#33513f',Cancelado:'#777'};
const pill=s=>`<span class="pill" style="background:${SCOL[s]}">${s}</span>`;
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
 for(const x of list){let best=null;for(let rot=0;rot<4;rot++){const m=mask(x.it.design,rot),off=m.cells.map(([i,j])=>(j+K)*GW+i+K),ni=Math.floor((w-2*margin-m.pw)/CELL),nj=Math.floor((h-2*margin-m.ph)/CELL);
   for(let j=0;j<=nj;j++)for(let i=0;i<=ni;i++){const sc=score(i*CELL,j*CELL,m.pw,m.ph);if(best&&sc>=best.sc)continue;const base=j*GW+i;let free=true;for(let n=0;n<off.length;n++)if(occ[base+off[n]]){free=false;break}
    if(free)best={sc,i,j,rot,off,m}}}
  if(!best){left.push(x);continue}
  for(const o of best.off)occ[best.j*GW+best.i+o]=1;
  placed.push({uid:x.it.uid,x:margin+best.i*CELL,y:margin+best.j*CELL,rot:best.rot,w:best.m.pw,h:best.m.ph})}
 return{placed,left}}
function pack(list){const key=JSON.stringify([S.cfg,list.map(x=>[x.it.uid,x.it.design])]);if(pc.key===key)return pc.val;
 const{w,h}=S.cfg,sc=[(x,y,pw,ph)=>(y+ph)*1000+x,(x,y,pw,ph)=>(x+pw)*1000+y,(x,y,pw,ph)=>Math.min(x,w-x-pw)+Math.min(y,h-y-ph)+(y+x/1000)/1000];
 let best=null;for(const s of sc){const r=tryPack(list,s);if(!best||r.placed.length>best.placed.length)best=r;if(!best.left.length)break}
 best.placed.sort((a,b)=>(Math.round(a.y/40)-Math.round(b.y/40))||a.x-b.x);best.placed.forEach((p,i)=>p.pos=i+1);pc.key=key;pc.val=best;return best}
const tf=(p,id)=>{const f=rotPt(id,p.rot);return q=>{const r=f(q);return[p.x+r[0],p.y+r[1]]}};
function geomOf(p){const{it}=find(p.uid),t=textGeom(it.name,it.font,it.design),f=tf(p,it.design);return{rings:D[it.design].rings.map(r=>r.map(f)),text:mapPts(t.mp,f)}}
const size=pl=>({w:pl.w||S.cfg.w,h:pl.h||S.cfg.h});
const svgHead=({w,h})=>`<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">`;
function prodSVG(pl){const G=pl.placed.map(geomOf);let s='<?xml version="1.0" encoding="UTF-8"?>\n'+svgHead(size(pl))+'\n';
 s+=G.map(g=>`<path fill="#000000" stroke="none" fill-rule="evenodd" d="${mpD(g.text)}"/>`).join('\n')+'\n';
 for(const g of G){for(const r of[...g.rings.slice(1),g.rings[0]])s+=`<path fill="none" stroke="#FF0000" stroke-width="0.1" d="${ringD(r)}"/>\n`}
 return s+'</svg>\n'}
function plateColors(pl){const f=[...new Set(pl.placed.map(p=>find(p.uid).o.folio))];return Object.fromEntries(f.map((x,i)=>[x,COL[i%COL.length]]))}
function mapSVG(pl){const C=plateColors(pl);let s=svgHead(size(pl))+`<rect width="${size(pl).w}" height="${size(pl).h}" fill="#fff" stroke="#000" stroke-width="1"/>`;
 for(const p of pl.placed){const x=find(p.uid),g=geomOf(p),c=C[x.o.folio],cx=p.x+p.w/2,cy=p.y+p.h/2;
  s+=`<path d="${g.rings.map(ringD).join('')}" fill="${c}" fill-opacity=".38" stroke="${c}" stroke-width="1" fill-rule="evenodd"/><path d="${mpD(g.text)}" fill="#222" fill-opacity=".35"/>`;
  s+=`<rect x="${cx-34}" y="${cy-18}" width="68" height="36" rx="5" fill="#fff" stroke="${c}" stroke-width="2.5"/><g font-family="Arial" text-anchor="middle" fill="#000"><text x="${cx}" y="${cy-4}" font-size="14" font-weight="bold">${p.pos}) ${x.o.folio}</text><text x="${cx}" y="${cy+7}" font-size="8">${esc(x.o.client.slice(0,16))}</text><text x="${cx}" y="${cy+15}" font-size="7">${x.it.design} · ${esc(x.it.name.slice(0,14))}</text></g>`}
 return s+'</svg>'}
function download(name,text,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000)}
const plateFile=pl=>`PLACA-${String(pl.n).padStart(3,'0')}_${Object.keys(plateColors(pl)).join('_')}`;
/* ---------- vistas ---------- */
function vPedido(){return `<div class="two"><div class="card"><h2>1. Datos del cliente</h2><label for="cl">Nombre del cliente (quien recoge)</label><input type="text" id="cl" maxlength="30" value="${esc(draft.client)}" autocomplete="off">
<label>2. Diseño</label><div class="cat" id="cat">${DATA.designs.map(d=>`<button data-a="design" data-v="${d.id}" aria-pressed="${draft.design===d.id}">${thumb(d.id)}${d.id}<br>${d.name}</button>`).join('')}</div></div>
<div class="card"><h2>3. Personaliza</h2><label for="nm">Nombre que va grabado</label><input type="text" id="nm" maxlength="24" value="${esc(draft.name)}" autocomplete="off">
<label for="ft">Letra</label><select id="ft">${Object.entries(FONTS).map(([k,v])=>`<option value="${k}" ${draft.font===k?'selected':''}>${v}</option>`).join('')}</select>
<div id="prev" style="text-align:center"></div><label><input type="checkbox" id="okk" ${draft.ok?'checked':''}>El cliente revisó que el nombre está bien escrito</label>
<button class="pri" id="add" data-a="add">Agregar pieza al pedido</button></div></div>
<div class="card"><h2>Pedido del cliente</h2>${draft.items.length?`<table>${draft.items.map((it,i)=>`<tr><td style="width:70px">${thumb(it.design,textGeom(it.name,it.font,it.design).mp).replace('<svg','<svg width="60" height="70"')}</td><td>${it.design} ${D[it.design].name}<br><b>${esc(it.name)}</b> <span class="muted">${FONTS[it.font]}</span></td><td><button data-a="rm" data-v="${i}">Quitar</button></td></tr>`).join('')}</table>`:'<p class="muted">Aún no hay piezas. Un pedido puede llevar varias.</p>'}
<p>Piezas por cortar antes de este pedido: <b>${items().filter(x=>!x.o.cancelled&&['pend','prep','cut'].includes(x.it.st)).length}</b></p>
<button class="pri" data-a="confirm" ${draft.items.length?'':'disabled'}>Confirmar pedido y dar turno</button> <span role="status"><b>${msg}</b></span></div>`}
function preview(){const el=$('prev');if(!el)return;const t=draft.name.trim()?textGeom(draft.name.trim(),draft.font,draft.design):{error:'Escribe el nombre para ver la vista previa.'};
 el.innerHTML=thumb(draft.design,t.mp).replace('<svg','<svg style="width:100%;height:300px"')+(t.error?`<div class="warn">${esc(t.error)}</div>`:`<div class="muted">Letra minúscula: ${t.xh.toFixed(1)} mm${t.lines>1?' · en dos líneas':''}</div>`);
 $('add').disabled=!!t.error||!draft.ok}
function vCola(){const L=S.orders.slice().reverse();return `<div class="card"><h2>Pedidos de todos los clientes</h2>${L.length?'':'<p class="muted">Sin pedidos todavía.</p>'}${L.map(o=>{const s=ostate(o);return `<div class="card" style="border:1px solid #ddd3c2"><div class="row"><b style="font-size:22px">${o.folio}</b> <b>${esc(o.client)}</b> ${pill(s)}</div><table>${o.items.map(it=>`<tr><td>${it.design} ${D[it.design].name} · “${esc(it.name)}”${it.repeat?` <b>· Repetición: ${esc(it.repeat)}</b>`:''}</td><td class="muted">${{pend:'Pendiente',prep:'En placa '+it.plate,cut:'Placa '+it.plate+' (corte o revisión)',ok:'Aprobada',delivered:'Entregada'}[it.st]}</td></tr>`).join('')}</table>
<div class="row">${s==='Listo'?`<button class="pri" data-a="deliver" data-v="${o.folio}">${confirmKey==='d'+o.folio?'Sí, folio y nombre coinciden':'Entregar'}</button>`:''}${s==='Pendiente'?`<button data-a="cancel" data-v="${o.folio}">${confirmKey==='c'+o.folio?'Toca otra vez para cancelar':'Cancelar pedido'}</button>`:''}</div></div>`}).join('')}</div>
<div class="card"><h2>Respaldo</h2><div class="row"><button data-a="backup">Descargar respaldo</button><label>Restaurar: <input type="file" id="restore" accept=".json"></label><button data-a="reset">${confirmKey==='reset'?'Toca otra vez: se borra todo':'Empezar de cero'}</button></div></div>`}
const pending=()=>items().filter(x=>!x.o.cancelled&&x.it.st==='pend').sort((a,b)=>(b.it.repeat?1:0)-(a.it.repeat?1:0)||a.o.n-b.o.n);
function selection(){const P=pending(),folios=[...new Set(P.map(x=>x.o.folio))];if(sel===null)return folios.slice(0,3);return sel.filter(f=>folios.includes(f))}
function mapBlock(pl){const C=plateColors(pl);return `<div id="map">${mapSVG(pl)}</div><table><tr><th>Posición</th><th>De quién es</th>${pl.state==='revision'?'<th>Revisión</th>':''}</tr>${pl.placed.map(p=>{const x=find(p.uid);return `<tr><td><span class="sw" style="background:${C[x.o.folio]}"></span><b>${p.pos}</b></td><td>${itemLabel(x)}</td>${pl.state==='revision'?`<td>${x.it.st==='cut'&&x.it.plate===pl.n?`<button class="pri" data-a="ok" data-v="${p.uid}">Aprobar</button> <button data-a="rep" data-v="${p.uid}|rota">Repetir: rota</button> <button data-a="rep" data-v="${p.uid}|error">Repetir: error</button>`:(p.redo?'Va a repetirse':'Aprobada')}</td>`:''}</tr>`}).join('')}</table>`}
function vPlacas(){const P=pending(),folios=[...new Set(P.map(x=>x.o.folio))],chosen=selection(),list=P.filter(x=>chosen.includes(x.o.folio)),R=pack(list),open=S.plates.filter(p=>p.state!=='cerrada'),cutting=S.plates.some(p=>p.state==='cortando');
let h=`<div class="card"><h2>Armar placa nueva</h2><p class="muted">Elige hasta 3 clientes. Van primero las repeticiones y luego los turnos más antiguos.</p><div class="row">${folios.map(f=>{const o=S.orders.find(o=>o.folio===f);return `<label><input type="checkbox" data-sel="${f}" ${chosen.includes(f)?'checked':''} ${!chosen.includes(f)&&chosen.length>=3?'disabled':''}>${f} ${esc(o.client)} (${P.filter(x=>x.o.folio===f).length})</label>`}).join('')||'<span class="muted">No hay piezas pendientes.</span>'}</div>
<details><summary>Área de la máquina y separación (mm)</summary><div class="row">${[['w','Ancho'],['h','Alto'],['margin','Margen'],['gap','Separación']].map(([k,l])=>`<label>${l} <input type="number" data-cfg="${k}" value="${S.cfg[k]}" style="width:100px"></label>`).join('')}</div></details>`;
if(R.placed.length){h+=mapBlock({placed:R.placed,state:'vista'});if(R.left.length)h+=`<div class="warn">No caben en esta placa y quedan pendientes:<br>${R.left.map(itemLabel).join('<br>')}</div>`;h+=`<p><button class="pri" data-a="mkplate">Crear placa con ${R.placed.length} pieza(s)</button></p>`}
h+='</div>';
for(const pl of open){h+=`<div class="card"><h2>Placa ${pl.n} · ${{armada:'Lista para revisar en LightBurn',cortando:'En corte',revision:'Revisión de calidad'}[pl.state]}</h2>${mapBlock(pl)}<div class="row" style="margin-top:8px"><button class="pri" data-a="svg" data-v="${pl.n}">Descargar SVG de corte</button><button data-a="mapdl" data-v="${pl.n}">Descargar mapa de dueños</button>
${pl.state==='armada'?`<button data-a="start" data-v="${pl.n}" ${cutting?'disabled':''}>Ya revisé en LightBurn: empezar corte</button><button data-a="undo" data-v="${pl.n}">Deshacer placa</button>`:''}${pl.state==='cortando'?`<button class="pri" data-a="done" data-v="${pl.n}">Terminó el corte: revisar piezas</button>`:''}</div>
<div class="warn">El mapa es solo para ti: no lo importes para cortar. Antes de mover las piezas, pásalas a la bandeja con su turno. El láser nunca se queda sin vigilancia.</div></div>`}
return h}
function vTurnos(){const g=s=>S.orders.filter(o=>s.includes(ostate(o))).map(o=>`<span class="big">${o.folio}</span>`).join('')||'<span class="muted">—</span>';
return `<div class="card" style="background:#26211f;color:#fff"><h2 style="color:#8fe0b3;font-size:30px">Listo para recoger</h2><div>${g(['Listo'])}</div><h2 style="color:#f0c56b;font-size:30px;margin-top:20px">En preparación</h2><div>${g(['Preparando','En corte'])}</div><h2 style="font-size:24px;margin-top:20px">En espera</h2><div>${g(['Pendiente'])}</div></div>`}
function render(){$('nav').innerHTML=[['pedido','Pedido del cliente'],['placas','Placas de corte'],['cola','Pedidos'],['turnos','Turnos (público)']].map(([k,l])=>`<button data-a="tab" data-v="${k}" aria-pressed="${tab===k}">${l}</button>`).join('');
 const sc=$('cat')?$('cat').scrollTop:0;$('view').innerHTML={pedido:vPedido,placas:vPlacas,cola:vCola,turnos:vTurnos}[tab]();if($('cat'))$('cat').scrollTop=sc;preview();
 $('storewarn').innerHTML=storageOK?'':'<div class="warn"><b>Este navegador no está guardando los pedidos.</b> Descarga un respaldo y anota los turnos en papel.</div>'}
const plate=n=>S.plates.find(p=>p.n==n);
function closeIfDone(pl){if(pl.placed.every(p=>find(p.uid).it.st!=='cut'||find(p.uid).it.plate!==pl.n))pl.state='cerrada'}
const A={tab:v=>{tab=v;msg=''},design:v=>{draft.design=v;draft.ok=false},rm:v=>draft.items.splice(+v,1),
add:()=>{const name=draft.name.trim().replace(/\s+/g,' ');if(!draft.ok||textGeom(name,draft.font,draft.design).error)return;draft.items.push({design:draft.design,font:draft.font,name});draft.name='';draft.ok=false;msg=''},
confirm:()=>{const client=draft.client.trim();if(!client){msg='Falta el nombre del cliente.';return}if(!draft.items.length)return;
 const dup=S.orders.some(o=>!o.cancelled&&ostate(o)!=='Entregado'&&o.client.toLowerCase()===client.toLowerCase()&&JSON.stringify(o.items.map(i=>[i.design,i.name]))===JSON.stringify(draft.items.map(i=>[i.design,i.name])));
 if(dup&&confirmKey!=='dup'){confirmKey='dup';msg='Ya hay un pedido igual de este cliente. Toca otra vez si es uno nuevo.';return 'keep'}
 const n=S.next++,folio='T-'+String(n).padStart(3,'0');S.orders.push({n,folio,client,items:draft.items.map((it,i)=>({...it,uid:folio+'-'+(i+1),st:'pend'}))});draft={items:[],design:'D01',font:draft.font,name:'',client:'',ok:false};msg='Turno asignado: '+folio},
mkplate:()=>{const list=pending().filter(x=>selection().includes(x.o.folio)),R=pack(list);if(!R.placed.length)return;const pl={n:S.plateNext++,state:'armada',w:S.cfg.w,h:S.cfg.h,placed:R.placed};S.plates.push(pl);for(const p of R.placed){const it=find(p.uid).it;it.st='prep';it.plate=pl.n}sel=null},
undo:v=>{const pl=plate(v);for(const p of pl.placed){const it=find(p.uid).it;it.st='pend';delete it.plate}S.plates=S.plates.filter(p=>p!==pl)},
start:v=>{if(S.plates.some(p=>p.state==='cortando'))return;const pl=plate(v);pl.state='cortando';pl.placed.forEach(p=>find(p.uid).it.st='cut')},
done:v=>{plate(v).state='revision'},
ok:v=>{const it=find(v).it,pl=plate(it.plate);it.st='ok';delete it.repeat;closeIfDone(pl)},
rep:v=>{const[u,why]=v.split('|'),it=find(u).it,pl=plate(it.plate);it.st='pend';it.repeat=why;pl.placed.find(p=>p.uid===u).redo=true;delete it.plate;closeIfDone(pl)},
svg:v=>download(plateFile(plate(v))+'_CORTE.svg',prodSVG(plate(v)),'image/svg+xml'),
mapdl:v=>download(plateFile(plate(v))+'_MAPA-no-cortar.svg',mapSVG(plate(v)),'image/svg+xml'),
deliver:v=>{if(confirmKey!=='d'+v){confirmKey='d'+v;return'keep'}S.orders.find(o=>o.folio===v).items.forEach(i=>i.st='delivered')},
cancel:v=>{if(confirmKey!=='c'+v){confirmKey='c'+v;return'keep'}S.orders.find(o=>o.folio===v).cancelled=true},
backup:()=>download('laserqueue-respaldo.json',JSON.stringify(S),'application/json'),
reset:()=>{if(confirmKey!=='reset'){confirmKey='reset';return'keep'}S=blank();sel=null}};
/* placas cerradas conservan su historial; una pieza repetida sale de la placa anterior */
document.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(!b||b.disabled)return;const r=A[b.dataset.a](b.dataset.v);if(r!=='keep')confirmKey='';save();render()});
document.addEventListener('input',e=>{const t=e.target;if(t.id==='cl')draft.client=t.value;if(t.id==='nm'){draft.name=t.value;draft.ok=false;$('okk').checked=false;preview()}if(t.id==='okk'){draft.ok=t.checked;preview()}if(t.id==='ft'){draft.font=t.value;draft.ok=false;$('okk').checked=false;preview()}});
document.addEventListener('change',e=>{const t=e.target;if(t.dataset.sel){const c=selection();sel=t.checked?[...c,t.dataset.sel].slice(0,3):c.filter(f=>f!==t.dataset.sel);render()}
 if(t.dataset.cfg){const v=+t.value;if(v>=0&&(t.dataset.cfg==='margin'||t.dataset.cfg==='gap'||v>=100)){S.cfg[t.dataset.cfg]=v;save()}render()}
 if(t.id==='restore'&&t.files[0])t.files[0].text().then(x=>{try{const n=JSON.parse(x);if(!Array.isArray(n.orders)||!n.cfg)throw 0;S=n;save();msg='';render()}catch(e){$('storewarn').innerHTML='<div class="warn">Ese archivo no es un respaldo válido.</div>'}})});
window.addEventListener('storage',e=>{if(e.key===KEY){load();render()}});
load();render();
