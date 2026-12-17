'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const url='data:text/javascript;base64,'+fs.readFileSync(path.join(__dirname,'../public/js/modules/voicePeers.js')).toString('base64');

class MockPC{
    constructor(){
        this.signalingState='stable';this.connectionState='new';this.iceConnectionState='new';
        this.localDescription=null;this.remoteDescription=null;this.transceivers=[];
        this.offers=[];this.ice=[];this.closed=false;
    }
    getTransceivers(){return this.transceivers;}
    addTransceiver(kind,{direction}){
        const sender={track:null,async replaceTrack(track){this.track=track;}};
        const t={direction,sender,receiver:{track:{kind}},stopped:false};
        this.transceivers.push(t);return t;
    }
    async createOffer(options){
        this.offers.push(options||{});
        return {type:'offer',sdp:options?.iceRestart?'restart':'initial'};
    }
    async createAnswer(){return {type:'answer',sdp:'answer'};}
    async setLocalDescription(desc){
        if(desc.type==='rollback'){
            this.signalingState='stable';this.localDescription=null;return;
        }
        this.localDescription=desc;
        this.signalingState=desc.type==='offer'?'have-local-offer':'stable';
        // Simula trickle ICE que llega antes que offer/answer.
        this.onicecandidate?.({candidate:{candidate:'candidate:'+desc.type}});
    }
    async setRemoteDescription(desc){
        this.remoteDescription=desc;
        this.signalingState=desc.type==='offer'?'have-remote-offer':'stable';
        if(desc.type==='offer'&&!this.transceivers.length)this.addTransceiver('audio',{direction:'recvonly'});
    }
    async addIceCandidate(candidate){
        if(candidate.candidate==='invalid')throw Error('ICE inválido');
        this.ice.push(candidate);
    }
    close(){this.closed=true;this.connectionState='closed';}
}

async function fixture(){
    const {createVoicePeers}=await import(url);
    const handlers=new Map(),out=[],timers=new Map(),logs=[],streams=[],removed=[];
    let tid=0,trackA={kind:'audio',readyState:'live',enabled:true},trackB=null;
    function side(id,other,getTrack){
        const events=new Map();
        handlers.set(id,events);
        const socket={connected:true,on(name,fn){events.set(name,fn);},emit(name,payload){
            out.push({from:id,name,...payload});
            handlers.get(payload.target)?.get(name)?.({...payload,from:id});
        }};
        const peers=createVoicePeers({socket,getMyId:()=>id,isKnown:x=>x===other,getTrack,rtcConfig:{},
            PeerConnection:MockPC,makeStream:track=>({track}),
            onStream:(id,stream)=>streams.push({id,stream}),onRemove:id=>removed.push(id),
            setTimer:(fn,ms)=>{const id=++tid;timers.set(id,{fn,ms});return id;},
            clearTimer:id=>timers.delete(id),log:(...args)=>logs.push(args)});
        return {socket,peers,events};
    }
    const a=side('a','b',()=>trackA),b=side('b','a',()=>trackB);
    async function settle(){for(let i=0;i<8;i++)await new Promise(resolve=>setImmediate(resolve));}
    function fire(id){const t=timers.get(id);assert.ok(t);timers.delete(id);t.fn();}
    return {a,b,out,timers,logs,streams,removed,settle,fire,
        enableB(){trackB={kind:'audio',readyState:'live',enabled:true};return trackB;},
        trackA};
}
test('WebRTC: un oferente, ICE previo al SDP y audio bidireccional sin renegociar micrófono',async()=>{
    const f=await fixture();
    const pa=f.a.peers.ensure('b'),pb=f.b.peers.ensure('a');
    await f.settle();
    assert.equal(f.out.filter(e=>e.name==='webrtc-offer').length,1);
    assert.equal(f.out.filter(e=>e.name==='webrtc-answer').length,1);
    assert.equal(pa.pc.signalingState,'stable');
    assert.equal(pb.pc.signalingState,'stable');
    assert.equal(pa.pc.ice.length,1);
    assert.equal(pb.pc.ice.length,1);
    assert.equal(pa.pc.getTransceivers()[0].sender.track,f.trackA);
    assert.equal(pb.pc.getTransceivers()[0].direction,'sendrecv');
    assert.equal(pb.pc.getTransceivers()[0].sender.track,null);
    const track=f.enableB();
    f.b.peers.refreshTrack();
    await f.settle();
    assert.equal(pb.pc.getTransceivers()[0].sender.track,track);
    assert.equal(f.out.filter(e=>e.name==='webrtc-offer').length,1);
    const incoming={kind:'audio'};
    pa.pc.ontrack({track:incoming,streams:[]});
    assert.equal(f.streams[0].stream.track,incoming);
    f.a.peers.clear();f.b.peers.clear();
    assert.equal(f.timers.size,0);
    assert.equal(pa.pc.closed,true);
});
test('WebRTC: candidato inválido no interrumpe negociación y se recupera ICE tras desconexión',async()=>{
    const f=await fixture();
    const pa=f.a.peers.ensure('b'),pb=f.b.peers.ensure('a');
    await f.settle();
    f.b.events.get('webrtc-ice')({from:'a',negotiationId:pb.remoteNegotiation,candidate:{candidate:'invalid'}});
    f.b.events.get('webrtc-ice')({from:'a',negotiationId:pb.remoteNegotiation,candidate:{candidate:'valid'}});
    await f.settle();
    assert.ok(pb.pc.ice.some(c=>c.candidate==='valid'));
    assert.ok(f.logs.length>0);
    for(const s of [pa,pb]){
        s.pc.connectionState='connected';s.pc.onconnectionstatechange();
    }
    assert.equal(f.timers.size,0);
    pb.pc.connectionState='failed';pb.pc.iceConnectionState='failed';pb.pc.onconnectionstatechange();
    f.fire(pb.timer); // receptor solicita reinicio al oferente.
    assert.ok(f.out.some(e=>e.name==='webrtc-restart'));
    f.fire(pa.timer);
    await f.settle();
    assert.deepEqual(pa.pc.offers.at(-1),{iceRestart:true});
    assert.equal(pa.pc.signalingState,'stable');
    assert.equal(pb.pc.signalingState,'stable');
    assert.equal(pa.remoteNegotiation,pb.remoteNegotiation);
    assert.equal(pa.pc.ice.length,2);
    f.a.peers.clear();f.b.peers.clear();assert.equal(f.timers.size,0);
});
test('WebRTC: una oferta sin respuesta no bloquea la recuperación y limpiar cancela reintentos',async()=>{
    const f=await fixture();
    // Sólo el oferente tiene un peer activo; descartamos la señalización remota.
    f.b.events.delete('webrtc-offer');f.b.events.delete('webrtc-ice');
    const pa=f.a.peers.ensure('b');
    await f.settle();
    const first=pa.outstanding;
    assert.equal(pa.pc.signalingState,'have-local-offer');
    f.fire(pa.timer);
    await f.settle();
    assert.notEqual(pa.outstanding,first);
    assert.equal(pa.pc.offers.length,2);
    // Una respuesta retrasada no se aplica a la nueva negociación.
    f.a.events.get('webrtc-answer')({from:'b',negotiationId:first,answer:{type:'answer',sdp:'old'}});
    await f.settle();
    assert.equal(pa.pc.signalingState,'have-local-offer');
    f.a.events.get('webrtc-answer')({from:'b',negotiationId:pa.outstanding,answer:{type:'answer',sdp:'new'}});
    await f.settle();
    assert.equal(pa.pc.signalingState,'stable');
    f.a.peers.clear();
    assert.equal(f.timers.size,0);
    assert.ok(pa.pc.closed);
});
