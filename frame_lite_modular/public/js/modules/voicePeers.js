// WebRTC de voz: un oferente determinista por par de sockets y una pista
// bidireccional estable. Activar/silenciar no ocasiona una nueva oferta.
export function createVoicePeers({
    socket,getMyId,isKnown,getTrack,rtcConfig,onStream=()=>{},onRemove=()=>{},onState=()=>{},
    PeerConnection=globalThis.RTCPeerConnection, makeStream=track=>new MediaStream([track]),
    setTimer=setTimeout,clearTimer=clearTimeout,log=(...args)=>console.warn('[VOICE]',...args)
}){
    const peers=new Map();
    let serial=0;
    const alive=s=>peers.get(s.id)===s&&socket.connected&&isKnown(s.id);
    const isOfferer=id=>String(getMyId())<String(id);
    function send(event,id,payload){if(socket.connected)socket.emit(event,{target:id,...payload});}
    function enqueue(s,job){
        s.queue=s.queue.then(async()=>{if(alive(s))await job();}).catch(error=>{
            if(alive(s)){log(s.id,error);scheduleRetry(s,3000);}
        });
        return s.queue;
    }
    function cancelRetry(s){if(s.timer!==null){clearTimer(s.timer);s.timer=null;}}
    async function attachTrack(s){
        const transceiver=s.pc.getTransceivers().find(t=>t.receiver.track.kind==='audio'&&!t.stopped);
        if(!transceiver) return;
        if(transceiver.direction!=='sendrecv')transceiver.direction='sendrecv';
        const track=getTrack()||null;
        if(transceiver.sender.track!==track) await transceiver.sender.replaceTrack(track);
    }
    async function addCandidate(s,candidate){
        try{await s.pc.addIceCandidate(candidate);}
        catch(error){if(alive(s))log('Candidato ICE descartado',s.id,error);}
    }
    async function flushIce(s){
        if(!s.pc.remoteDescription) return;
        const candidates=s.pendingIce.splice(0);
        for(const item of candidates){
            if(!alive(s))return;
            if(item.negotiationId===s.remoteNegotiation)await addCandidate(s,item.candidate);
            else if(item.negotiationId>s.remoteNegotiation)s.pendingIce.push(item);
        }
    }
    async function offer(s,restart=false){
        const pc=s.pc;
        if(!alive(s)||!s.offerer) return;
        // Una oferta anterior sin respuesta no debe impedir la recuperación.
        if(pc.signalingState==='have-local-offer'&&restart) await pc.setLocalDescription({type:'rollback'});
        if(pc.signalingState!=='stable') return;
        if(!pc.getTransceivers().length)pc.addTransceiver('audio',{direction:'sendrecv'});
        await attachTrack(s);
        if(!alive(s))return;
        const negotiationId=++serial;
        const description=await pc.createOffer(restart?{iceRestart:true}:undefined);
        if(!alive(s))return;
        s.localNegotiation=negotiationId;
        await pc.setLocalDescription(description);
        if(!alive(s))return;
        s.outstanding=negotiationId;
        send('webrtc-offer',s.id,{offer:pc.localDescription,negotiationId});
        // Incluso si nunca llega respuesta ni cambia connectionState, reintentar.
        scheduleRetry(s,12000);
    }
    function scheduleRetry(s,delay=4000,force=false){
        if(!alive(s))return;
        if(force)s.forceRestart=true;
        if(s.timer!==null||s.attempts>=5)return;
        if(!s.forceRestart&&s.pc.connectionState==='connected')return;
        s.timer=setTimer(()=>{
            s.timer=null;
            if(!alive(s)||(!s.forceRestart&&s.pc.connectionState==='connected'))return;
            s.forceRestart=false;
            s.attempts++;
            if(s.offerer) enqueue(s,()=>offer(s,true));
            else {
                send('webrtc-restart',s.id,{});
                scheduleRetry(s,Math.min(30000,12000+3000*s.attempts));
            }
        },delay);
    }
    function ensure(id){
        if(!getMyId()||!id||id===getMyId()||!isKnown(id)||!socket.connected)return null;
        if(peers.has(id))return peers.get(id);
        if(typeof PeerConnection!=='function')return null;
        const pc=new PeerConnection(rtcConfig);
        const s={id,pc,offerer:isOfferer(id),queue:Promise.resolve(),pendingIce:[],timer:null,attempts:0,forceRestart:false,outstanding:null,localNegotiation:null,remoteNegotiation:null};
        peers.set(id,s);
        pc.onicecandidate=event=>{
            if(alive(s)&&event.candidate)send('webrtc-ice',id,{candidate:event.candidate,negotiationId:s.localNegotiation});
        };
        pc.ontrack=event=>{
            if(alive(s)&&event.track.kind==='audio')onStream(id,event.streams?.[0]||makeStream(event.track));
        };
        function connectionChanged(){
            if(!alive(s))return;
            if(pc.connectionState==='connected'){
                s.attempts=0;s.forceRestart=false;cancelRetry(s);
            }else if(pc.connectionState==='failed'||pc.iceConnectionState==='failed')scheduleRetry(s,1000);
            else if(pc.connectionState==='disconnected'||pc.iceConnectionState==='disconnected')scheduleRetry(s,4000);
            onState();
        }
        pc.onconnectionstatechange=connectionChanged;
        pc.oniceconnectionstatechange=connectionChanged;
        if(s.offerer)enqueue(s,()=>offer(s));
        else scheduleRetry(s,12000); // watchdog por si no llega la oferta.
        onState();
        return s;
    }
    function refreshTrack(){
        for(const s of peers.values())enqueue(s,()=>attachTrack(s));
    }
    function retry(id){
        const s=ensure(id);
        if(s&&s.pc.connectionState!=='connected'){
            s.attempts=0;
            scheduleRetry(s,1000);
        }
    }
    function close(id){
        const s=peers.get(id);
        if(!s)return;
        peers.delete(id);cancelRetry(s);
        s.pc.ontrack=s.pc.onicecandidate=s.pc.onconnectionstatechange=s.pc.oniceconnectionstatechange=null;
        try{s.pc.close();}catch{}
        onRemove(id);onState();
    }
    function clear(){for(const id of [...peers.keys()])close(id);}
    socket.on('webrtc-offer',data=>{
        if(data?.offer?.type!=='offer'||!Number.isSafeInteger(data.negotiationId)||!isKnown(data.from))return;
        const s=ensure(data.from);
        if(!s||s.offerer)return; // sólo el extremo designado genera ofertas.
        enqueue(s,async()=>{
            if(s.remoteNegotiation!==null&&data.negotiationId<=s.remoteNegotiation)return;
            await s.pc.setRemoteDescription(data.offer);
            if(!alive(s))return;
            s.remoteNegotiation=data.negotiationId;
            await attachTrack(s);
            await flushIce(s);
            if(!alive(s))return;
            const answer=await s.pc.createAnswer();
            if(!alive(s))return;
            s.localNegotiation=data.negotiationId;
            await s.pc.setLocalDescription(answer);
            if(alive(s))send('webrtc-answer',s.id,{answer:s.pc.localDescription,negotiationId:data.negotiationId});
        });
    });
    socket.on('webrtc-answer',data=>{
        const s=peers.get(data?.from);
        if(!s||!s.offerer||data?.answer?.type!=='answer')return;
        enqueue(s,async()=>{
            if(s.pc.signalingState!=='have-local-offer'||data.negotiationId!==s.outstanding)return;
            await s.pc.setRemoteDescription(data.answer);
            if(!alive(s))return;
            s.remoteNegotiation=data.negotiationId;
            s.outstanding=null;
            await flushIce(s);
        });
    });
    socket.on('webrtc-ice',data=>{
        if(!data?.candidate||!Number.isSafeInteger(data.negotiationId)||!isKnown(data.from))return;
        const s=ensure(data.from);
        if(!s)return;
        enqueue(s,async()=>{
            // Los ICE que llegan antes del SDP se encolan sin perder los válidos.
            if(s.remoteNegotiation!==null&&data.negotiationId<s.remoteNegotiation)return;
            if(!s.pc.remoteDescription||data.negotiationId!==s.remoteNegotiation){
                if(s.pendingIce.length<128)s.pendingIce.push({candidate:data.candidate,negotiationId:data.negotiationId});
            }else await addCandidate(s,data.candidate);
        });
    });
    socket.on('webrtc-restart',data=>{
        if(!isKnown(data?.from)||!isOfferer(data.from))return;
        const s=ensure(data.from);
        if(s)scheduleRetry(s,1000,true);
    });
    return {ensure,refreshTrack,retry,close,clear,
        connectedCount:()=>[...peers.values()].filter(s=>s.pc.connectionState==='connected').length};
}
