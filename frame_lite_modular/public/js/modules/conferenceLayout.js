import * as THREE from 'three';
import { GALLERY_AUDIO_GEOMETRY } from './audioZones.js';

// Seis salas (tres a cada lado del pasillo CENTRAL), dos plantas de exhibición.
// Cada sala tiene galerías de carteles en ambos niveles: 84 puestos por sala.
export function createConferenceLayout(scene) {
  const group = new THREE.Group(); group.name = 'Galería UANL · 6 salas · 2 plantas'; scene.add(group);
  const colliders = [], voteButtons = [], posterSlots = [], posterVoteButtons = [], posterImageFaces = [], rooms = [], ramps = [];
  const {floorHeight:H,buildingWidth:W,buildingDepth:D,corridorWidth:corridor,roomWidth:roomW,roomDepth:roomD}=GALLERY_AUDIO_GEOMETRY;
  const material=(color,roughness=.78)=>new THREE.MeshStandardMaterial({color,roughness,side:THREE.DoubleSide});
  // Paleta corporativa tomada de los logotipos Luminar y Esencia.
  const wall=material(0x003399), trim=material(0xD4A017,.45),
        floor=material(0xe5e7eb,.86), poster=material(0xffffff,.78);
  const posterTrim=material(0x003399,.45);
  const ceiling=material(0xf7f9fc,.84);
  const yellow=material(0xD4A017,.46);
  const blue=material(0x003399,.48);
  const line=new THREE.MeshBasicMaterial({color:0xD4A017});
  const glass=new THREE.MeshPhysicalMaterial({color:0xa3e7f4,transparent:true,opacity:.25,roughness:.12,metalness:0,depthWrite:false,side:THREE.DoubleSide});
  function block(x,y,z,w,h,d,mat,solid=false){const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);o.position.set(x,y,z);o.receiveShadow=true;group.add(o);if(solid)colliders.push(new THREE.Box3().setFromObject(o));return o;}
  function label(text,x,y,z,rotation=0){const c=document.createElement('canvas');c.width=512;c.height=128;const p=c.getContext('2d');p.fillStyle='#003399';p.fillRect(0,0,512,128);p.fillStyle='#fff';p.font='bold 54px Arial';p.textAlign='center';p.textBaseline='middle';p.fillText(text,256,64);const m=new THREE.Mesh(new THREE.PlaneGeometry(6.5,1.6),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c),side:THREE.DoubleSide}));m.position.set(x,y,z);m.rotation.y=rotation;group.add(m);}
  // Planta rectangular compacta. Pasillo central a lo largo de Z; salas 1-3 a la izquierda y 4-6 a la derecha.
  block(0,-.16,0,W,.3,D,floor);
  block(0,17,0,W,.3,D,ceiling);
  // Franjas de orientación institucional a ambos lados del pasillo central.
  for (const side of [-1,1]) {
    block(side*9.35,.035,0,.55,.07,D-2,yellow);
    block(side*10.15,16.80,0,.28,.12,D-2,blue);
  }
  block(0,8.5,-D/2,W,17,.3,wall,true);
  block(-W/2,8.5,0,.3,17,D,wall,true);block(W/2,8.5,0,.3,17,D,wall,true);
  // Entrada principal: abertura de 8 unidades, cerrada con puertas de cristal esmerilado.
  // El acceso queda sellado físicamente; no se modifica el resto de las puertas de salas.
  const entranceWidth=8, entranceZ=D/2;
  const sideWidth=(W-entranceWidth)/2;
  block(-(entranceWidth+sideWidth)/2,8.5,entranceZ,sideWidth,17,.3,wall,true);
  block( (entranceWidth+sideWidth)/2,8.5,entranceZ,sideWidth,17,.3,wall,true);
  block(0,13.5,entranceZ,entranceWidth,7,.3,wall,true);
  const frostedGlass=new THREE.MeshPhysicalMaterial({color:0xaccbd5,transparent:true,opacity:.78,roughness:.92,metalness:0,side:THREE.DoubleSide});
  for(const side of [-1,1]){
    const doorX=side*entranceWidth/4;
    block(doorX,5,entranceZ,entranceWidth/2-.10,10,.22,frostedGlass,true);
    block(doorX,5,entranceZ-.18,.09,10,.12,trim);
    block(doorX-side*.7,5,entranceZ-.34,.09,1.2,.12,trim);
  }
  block(0,10.08,entranceZ,entranceWidth,.18,.42,trim,true);
  // Logotipos PNG optimizados para WebGL; SVG originales conservados.
  const loader=new THREE.TextureLoader();
  const logos=[
    {name:'Luminar',url:'/branding/LOGO_LUMINAR_COLOR_WEBGL.png'},
    {name:'Esencia',url:'/branding/LOGO_ESENCIA_COLOR_WEBGL.png'}
  ];
  function logoPanel(item,x,y,z,w,h,rotation=0){
    const panel=new THREE.Group();
    const backing=new THREE.Mesh(new THREE.BoxGeometry(w+.38,h+.30,.08),ceiling);
    panel.add(backing);
    const rim=new THREE.Mesh(new THREE.BoxGeometry(w+.55,h+.47,.045),item.name==='Luminar'?trim:yellow);
    rim.position.z=-.065;panel.add(rim);
    const face=new THREE.Mesh(new THREE.PlaneGeometry(w,h),
      new THREE.MeshBasicMaterial({map:loader.load(item.url),transparent:true,side:THREE.DoubleSide,depthWrite:false}));
    face.position.z=.057;panel.add(face);
    panel.position.set(x,y,z);panel.rotation.y=rotation;
    panel.name='Identidad corporativa · '+item.name;
    group.add(panel);
  }
  // Fachada, vestíbulo y pared posterior. Los paneles son decorativos y no alteran colisiones.
  logoPanel(logos[0],0,15.15,entranceZ+.25,6.9,1.75);
  logoPanel(logos[1],0,12.7,-D/2+.27,9.2,2.55);
  // Señalética lateral en el corredor: un emblema por marca y planta.
  for(const level of [0,1]){
    logoPanel(logos[0],-9.57,level*H+4.35,61,4.8,1.35,Math.PI/2);
    logoPanel(logos[1],9.57,level*H+4.35,-61,4.8,1.35,-Math.PI/2);
  }
  // Segunda planta: siete tramos sólidos. El pasillo central no cubre las rampas.
  // La espina central conecta las salas; los seis tramos laterales forman
  // dos bandas interrumpidas donde se ubican los cuatro accesos inclinados.
  const upperDeck=material(0xe5e7eb,.83);
  const deckY=H-.12, deckThickness=.24;
  const rampHalfWidth=1.75, rampX=4.5;
  const openingEdgeInner=rampX-rampHalfWidth-.12; // 2.63
  const openingEdgeOuter=rampX+rampHalfWidth+.12; // 6.37
  const deckEdge= corridor/2; // 10
  const deckEnd=D/2-.25; // 70.75, junto al muro de fachada
  const rampOuterZ=70, rampInnerZ=24;
  // Plataforma principal: franja longitudinal central y cruce transversal.
  block(0,deckY,0,openingEdgeInner*2,deckThickness,D-2,upperDeck);
  block(0,deckY,0,corridor-.25,deckThickness,rampInnerZ*2,upperDeck);
  // Seis plataformas laterales, tres por cada lado. Los tramos de los extremos
  // son angostos junto a la rampa; el central es ancho para conectar puertas.
  for(const side of [-1,1]){
    const stripW=deckEdge-openingEdgeOuter;
    const stripX=side*(openingEdgeOuter+stripW/2);
    for(const end of [-1,1]){
      const zCenter=end*(rampInnerZ+deckEnd)/2;
      block(stripX,deckY,zCenter,stripW,deckThickness,deckEnd-rampInnerZ,upperDeck);
    }
    // Plataforma central del costado (sin interrupciones frente a las salas).
    block(side*(openingEdgeInner+deckEdge)/2,deckY,0,deckEdge-openingEdgeInner,deckThickness,rampInnerZ*2,upperDeck);
  }
  // Barandales de cristal sobre los bordes de los cuatro huecos de rampa.
  // No se cierran los extremos de la rampa para permitir subir y bajar.
  const railHeight=1.18;
  function guard(x,z,len){
    block(x,H+railHeight/2,z,.10,railHeight,len,glass,true);
    block(x,H+railHeight+.02,z,.12,.08,len,line);
  }
  for(const side of [-1,1])for(const end of [-1,1]){
    const z=end*(rampInnerZ+rampOuterZ)/2;
    const len=rampOuterZ-rampInnerZ;
    guard(side*openingEdgeInner,z,len);
    guard(side*openingEdgeOuter,z,len);
  }
  // Protección de borde exterior del corredor, interrumpida frente a puertas.
  for(const side of [-1,1]){
    const x=side*(corridor/2-.32);
    for(const z of [-69,-23,23,69]){
      const len=Math.abs(z)===69?10:12;
      block(x,H+.9,z,.13,1.8,len,glass,true);
      block(x,H+1.85,z,.16,.08,len,line);
    }
  }
  for(const side of [-1,1])for(let i=0;i<3;i++){
    const id=side<0?i+1:i+4, z=-47+i*47, x=side*(corridor/2+roomW/2);
    rooms.push({name:`SALA ${id}`,x,z,front:-side,level:'ambas plantas',capacity:84});
    // Muros externos y divisiones entre salas; no se construye un muro central macizo.
    block(x,H-.10,z,roomW,.20,roomD,upperDeck);
    block(side*(corridor/2+roomW),8.5,z,.25,17,roomD,wall,true);
    for(const dz of [-roomD/2,roomD/2])block(x,8.5,z+dz,roomW,17,.25,wall,true);
    // Pared que mira al pasillo: dos puertas alineadas, una por planta.
    const inner=side*corridor/2;
    for(const level of [0,1]){
      const y=level*H, door=9, flank=(roomD-door)/2;
      for(const s of [-1,1])block(inner,y+4,z+s*(door/2+flank/2),.24,8,flank,wall,true);
      block(inner,y+6.9,z,.24,2.2,door,wall,true);
      block(inner-side*.15,y+7.75,z,.08,.18,roomD-.1,yellow);
      label(`SALA ${id+level*6}`,inner-side*.20,y+6.15,z,side<0?Math.PI/2:-Math.PI/2);
    }
    // 42 carteles por nivel, 84 por sala: 7 filas × 6 puestos.
    for(const level of [0,1])for(let row=0;row<7;row++)for(let col=0;col<6;col++){
      // Dos hileras de tres carteles: las caras azules quedan enfrentadas
      // en el centro de cada pareja (col 0/3, 1/4 y 2/5).
      const yy=level*H, px=x-19+(col%3)*13.5;
      const isBack=col>=3;
      const pairCenter=z-17+row*5.6;
      const pz=pairCenter+(isBack?0.62:-0.62);
      const facing=isBack?1:-1; // frente del cartel: +Z o -Z
      const board=block(px,yy+2.45,pz,3.5,3.3,.13,poster);
      block(px,yy+.7,pz,.13,1.4,.13,posterTrim);
      // El marco azul siempre queda hacia el centro de la pareja.
      block(px,yy+2.45,pz-facing*.09,3.7,3.5,.07,posterTrim);
      board.userData.posterSlot={room:id,index:level*42+row*6+col+1};
      posterSlots.push(board);
      // Imagen individual en el frente de cada cartel, cargada desde el catálogo.
      // Los carteles se mantienen en sus coordenadas originales.
      const imageFace=new THREE.Mesh(new THREE.PlaneGeometry(3.20,2.68),
        new THREE.MeshBasicMaterial({color:0xffffff,side:THREE.DoubleSide}));
      imageFace.position.set(px,yy+2.68,pz+facing*.081);
      imageFace.rotation.y=isBack?Math.PI:0;
      imageFace.userData.posterSlot={room:id,index:level*42+row*6+col+1};
      group.add(imageFace);
      board.userData.imageFace=imageFace;
      posterImageFaces.push(imageFace);
      const voteButton=new THREE.Mesh(new THREE.BoxGeometry(1.95,.34,.11),
        new THREE.MeshBasicMaterial({color:0x0073ff}));
      voteButton.position.set(px,yy+.65,pz+facing*.14);
      const c=document.createElement('canvas');c.width=256;c.height=64;
      const ctx=c.getContext('2d');ctx.fillStyle='#ffffff';ctx.font='bold 39px Arial';
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('VOTAR',128,32);
      const tag=new THREE.Mesh(new THREE.PlaneGeometry(1.80,.29),
        new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c),transparent:true,side:THREE.DoubleSide,depthWrite:false}));
      // El texto mira hacia la cara visible, no hacia la parte posterior.
      tag.position.set(0,0,facing*.061);
      tag.rotation.y=isBack?0:Math.PI;
      voteButton.add(tag);
      voteButton.userData.posterSlot={room:id,index:level*42+row*6+col+1};
      group.add(voteButton);
      board.userData.voteButton=voteButton;
      posterVoteButtons.push(voteButton);
    }
    const vote=new THREE.Mesh(new THREE.PlaneGeometry(2.5,.65),new THREE.MeshBasicMaterial({color:0x0015f4,side:THREE.DoubleSide}));
    vote.position.set(inner-side*.25,4.5,z);
    vote.rotation.y=side<0?Math.PI/2:-Math.PI/2;
    vote.userData.voteRoom=id;group.add(vote);
    voteButtons.push(vote);
  }
  // Cuatro accesos mediante rampas longitudinales dentro del pasillo central.
  // Dos pares, uno en cada extremo, permiten subir gradualmente desde PB a P1.
  for(const side of [-1,1])for(const end of [-1,1]){
    const x=side*4.5, z0=end*60, z1=end*24, len=Math.abs(z1-z0), center=(z0+z1)/2;
    const angle=Math.atan2(H,len);
    const ramp=new THREE.Mesh(new THREE.BoxGeometry(3.5,.18,len),glass);
    ramp.position.set(x,H/2-.08,center);ramp.rotation.x=end*angle;group.add(ramp);
    for(const dx of [-1.83,1.83]){
      const rail=new THREE.Mesh(new THREE.BoxGeometry(.09,1.3,len),glass);
      rail.position.set(x+dx,H/2+.8,center);rail.rotation.x=end*angle;group.add(rail);
      const accent=new THREE.Mesh(new THREE.BoxGeometry(.10,.07,len),line);
      accent.position.set(x+dx,H/2+.16,center);accent.rotation.x=end*angle;group.add(accent);
    }
    ramps.push({x,z0,z1,width:3.5});
  }
  function groundHeight(position,previousFeetY=0){
    let h=0;
    for(const r of ramps){const t=(position.z-r.z0)/(r.z1-r.z0);if(t>=0&&t<=1&&Math.abs(position.x-r.x)<r.width/2-.15){const rise=H*t;if(Math.abs(rise-previousFeetY)<1.5)h=Math.max(h,rise);}}
    // Solo existe suelo superior donde hay una plataforma real.
    // En los huecos de las rampas NO se fuerza la altura H: así se puede
    // descender por la pendiente y no caminar sobre un suelo invisible.
    const ax=Math.abs(position.x), az=Math.abs(position.z);
    const inBuilding=ax<W/2&&az<D/2;
    const inRoom=ax>=corridor/2 && ax<=corridor/2+roomW && az<=70.5;
    const inCentralSpine=ax<=openingEdgeInner && az<=deckEnd;
    const inCentralCrossing=ax<deckEdge && az<=rampInnerZ;
    const inSideWalkway=ax>=openingEdgeOuter && ax<deckEdge && az<=deckEnd;
    const hasUpperFloor=inRoom||inCentralSpine||inCentralCrossing||inSideWalkway;
    if(inBuilding&&hasUpperFloor&&previousFeetY>H-1.35)h=Math.max(h,H);
    return h;
  }
  function collides(position,radius=.4){const feet=position.y-1.7;for(const b of colliders){if(feet+1.7<=b.min.y+.1||feet>=b.max.y-.1)continue;const x=THREE.MathUtils.clamp(position.x,b.min.x,b.max.x),z=THREE.MathUtils.clamp(position.z,b.min.z,b.max.z);if((position.x-x)**2+(position.z-z)**2<radius*radius)return true;}return false;}
  return {group,rooms,collides,colliders,voteButtons,posterSlots,posterVoteButtons,posterImageFaces,groundHeight,ramps};
}
