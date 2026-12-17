'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const moduleURL='data:text/javascript;base64,'+fs.readFileSync(path.join(__dirname,'../public/js/modules/worldInteraction.js')).toString('base64');

test('interacción central bajo Pointer Lock y cursor libre no interceptan interfaces',async()=>{
    const {worldClickMode}=await import(moduleURL);
    const body={},canvas={},hud={};
    const base={entered:true,blocked:false,canvas,lockElement:body,button:0};
    assert.equal(worldClickMode({...base,locked:true,target:body}),'center');
    assert.equal(worldClickMode({...base,locked:true,target:canvas}),'center');
    assert.equal(worldClickMode({...base,locked:false,target:canvas}),'cursor');
    assert.equal(worldClickMode({...base,locked:false,target:body}),null);
    assert.equal(worldClickMode({...base,locked:true,target:hud}),null);
    assert.equal(worldClickMode({...base,locked:false,target:hud}),null);
    assert.equal(worldClickMode({...base,locked:true,target:body,blocked:true}),null);
    assert.equal(worldClickMode({...base,locked:true,target:body,entered:false}),null);
    assert.equal(worldClickMode({...base,locked:true,target:body,button:2}),null);
});
test('selecciona solo el cartel visible más próximo, respetando frente y alcance',async()=>{
    const {selectPosterHit}=await import(moduleURL);
    const hit=(distance,posterFacing,visible=true,parent=null)=>({distance,object:{userData:{posterFacing},visible,parent}});
    const vote=hit(3,-1),image=hit(4,-1),back=hit(1,1),hidden=hit(2,-1,true,{visible:false});
    assert.deepEqual(selectPosterHit([vote,back],[image,hidden],1),{kind:'vote',hit:vote});
    assert.deepEqual(selectPosterHit([vote],[hit(2,-1)],1).kind,'image');
    assert.equal(selectPosterHit([hit(10,-1)],[],1),null);
    assert.equal(selectPosterHit([back],[],1),null);
    assert.equal(selectPosterHit([hit(2,-1,false)],[],1),null);
    assert.equal(selectPosterHit([],[],1),null);
    assert.deepEqual(selectPosterHit([back],[],-1),{kind:'vote',hit:back});
});
