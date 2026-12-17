'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const html=fs.readFileSync(path.join(__dirname,'../private/metaverse.html'),'utf8');
const moduleURL='data:text/javascript;base64,'+fs.readFileSync(path.join(__dirname,'../public/js/world-bootstrap.js')).toString('base64');

function fixture(){
    const nodes=new Map();
    for(const id of ['worldLoading','worldLoadingMessage','worldLoadingTitle','worldLoadingActions','worldLoadingRetry','app','hud','mobileControls','enterScreen']){
        nodes.set(id,{hidden:id==='worldLoadingActions',dataset:{},inert:true,removeAttribute(attr){if(attr==='inert')this.inert=false;}});
    }
    const order=[],timers=[],cleared=[];
    let now=0;
    const options={
        doc:{getElementById:id=>nodes.get(id)},
        now:()=>now,
        nextPaint:async()=>order.push('paint'),
        load:async()=>{order.push('load');now+=250;},
        delay:async ms=>{order.push(ms);now+=ms;},
        setTimer:(fn,ms)=>{timers.push({fn,ms});return ms;},
        clearTimer:id=>cleared.push(id),
        reload:()=>order.push('reload')
    };
    return {nodes,order,timers,cleared,options,advance:ms=>{now+=ms;}};
}
test('pantalla de carga aparece en HTML antes de inicializar la aplicación',()=>{
    assert.ok(html.indexOf('id="worldLoading"')<html.indexOf('src="/js/world-bootstrap.js"'));
    for(const id of ['app','hud','mobileControls','enterScreen'])assert.match(html,new RegExp('id="'+id+'" inert'));
    assert.ok(!html.includes('src="/js/app.js"'));
});
test('pantalla espera el primer render y al menos nueve segundos',async()=>{
    const {initializeWorld}=await import(moduleURL);
    const f=fixture();
    await initializeWorld(f.options);
    assert.deepEqual(f.order,['paint','load',8750]);
    assert.deepEqual(f.timers.map(t=>t.ms),[3000,6000]);
    assert.deepEqual(f.cleared,[3000,6000]);
    assert.equal(f.nodes.get('worldLoading').hidden,true);
    for(const id of ['app','hud','mobileControls','enterScreen'])assert.equal(f.nodes.get(id).inert,false);
    const slow=fixture();slow.options.load=async()=>{slow.advance(10000);};
    await initializeWorld(slow.options);
    assert.deepEqual(slow.order,['paint',0]);
    assert.equal(slow.nodes.get('worldLoading').hidden,true);
});
test('si falla iniciar, permanece el bloqueo y se ofrece reintentar',async()=>{
    const {initializeWorld}=await import(moduleURL);
    const f=fixture();
    const expected=new Error('fixture: error importando');
    f.options.load=async()=>{throw expected;};
    const previousError=console.error;
    console.error=(...args)=>assert.equal(args[1],expected);
    try{await initializeWorld(f.options);}finally{console.error=previousError;}
    assert.equal(f.nodes.get('worldLoading').hidden,false);
    assert.equal(f.nodes.get('worldLoadingActions').hidden,false);
    assert.equal(f.nodes.get('app').inert,true);
    assert.deepEqual(f.cleared,[3000,6000]);
    f.nodes.get('worldLoadingRetry').onclick();
    assert.ok(f.order.includes('reload'));
});
