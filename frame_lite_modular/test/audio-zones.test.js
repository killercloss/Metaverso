'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const url='data:text/javascript;base64,'+fs.readFileSync(path.join(__dirname,'../public/js/modules/audioZones.js')).toString('base64');

test('zonas: los 12 salones coinciden con el edificio actual y ambas plantas',async()=>{
    const {createAudioZones,GALLERY_AUDIO_GEOMETRY}=await import(url);
    const zones=createAudioZones();
    const {floorHeight,playerHeight,corridorWidth,roomWidth,roomDepth}=GALLERY_AUDIO_GEOMETRY;
    for(const floor of [0,1]){
        for(const side of [-1,1]){
            for(let i=0;i<3;i++){
                const p={x:side*(corridorWidth/2+roomWidth/2),y:floor*floorHeight+playerHeight,z:(i-1)*roomDepth};
                assert.equal(zones.zoneAt(p),'salon-'+((side<0?1:4)+i+floor*6));
            }
        }
        assert.equal(zones.zoneAt({x:0,y:floor*floorHeight+playerHeight,z:65}),'pasillo-'+(floor+1));
    }
    assert.equal(zones.zoneAt({x:59,y:1.7,z:-60}),'salon-4');
    assert.equal(zones.zoneAt({x:0,y:1.7,z:60}),'pasillo-1');
    assert.equal(zones.zoneAt({x:0,y:9.7,z:60}),'pasillo-2');
    assert.equal(zones.zoneAt({x:100,y:1.7,z:60}),null);
    assert.equal(zones.zoneAt({x:1,y:NaN,z:2}),null);
});
test('proximidad: ganancia gradual, simétrica, cero fuera de alcance y entre salas/plantas',async()=>{
    const {createAudioZones}=await import(url);
    const zones=createAudioZones();
    const local={x:-30,y:1.7,z:0}, limits={full:5,maximum:20};
    const at=offset=>({...local,x:local.x+offset});
    assert.equal(zones.volumeBetween(local,at(3),limits),1);
    assert.equal(zones.volumeBetween(local,at(5),limits),1);
    assert.equal(zones.volumeBetween(local,at(-12.5),limits),.25);
    assert.equal(zones.volumeBetween(at(-12.5),local,limits),.25);
    assert.equal(zones.volumeBetween(local,at(-20),limits),0);
    assert.equal(zones.volumeBetween(local,at(-30),limits),0);
    assert.equal(zones.volumeBetween(local,{...local,y:9.7},limits),0);
    assert.equal(zones.volumeBetween({x:9.9,y:1.7,z:0},{x:10.2,y:1.7,z:0},limits),0);
    assert.equal(zones.volumeBetween({x:25,y:1.7,z:-23.6},{x:25,y:1.7,z:-23.4},limits),0);
    assert.equal(zones.volumeBetween({x:0,y:1.7,z:43},{x:0,y:9.7,z:43},limits),0);
    assert.equal(zones.volumeBetween(local,null,limits),0);
});
test('zonas: cambiar de sala o planta restaura audio automáticamente sin depender del avatar',async()=>{
    const {createAudioZones}=await import(url);
    const zones=createAudioZones();
    const local={x:9.8,y:1.7,z:0};
    const remote={x:10.4,y:1.7,z:0};
    assert.equal(zones.volumeBetween(local,remote),0);
    local.x=11;
    assert.equal(zones.volumeBetween(local,remote),1);
    remote.y=9.7;
    assert.equal(zones.volumeBetween(local,remote),0);
    local.y=9.7;
    assert.equal(zones.volumeBetween(local,remote),1);
    assert.equal(zones.zoneAt({x:4.5,y:5.6,z:42}),'pasillo-1');
    assert.equal(zones.zoneAt({x:4.5,y:5.8,z:42}),'pasillo-2');
});
