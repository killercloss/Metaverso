// Las coordenadas coinciden con conferenceLayout: pasillo longitudinal en Z,
// tres salones por costado y dos plantas. La altura es la de cámara/ojos.
export const GALLERY_AUDIO_GEOMETRY = Object.freeze({
    floorHeight:8, buildingWidth:126.4, buildingDepth:142,
    corridorWidth:20, roomWidth:53, roomDepth:47, playerHeight:1.7
});

export function validVoicePosition(position) {
    return !!position && [position.x,position.y,position.z].every(Number.isFinite);
}

export function createAudioZones(geometry=GALLERY_AUDIO_GEOMETRY) {
    const {floorHeight,buildingWidth,buildingDepth,corridorWidth,roomWidth,roomDepth,playerHeight}=geometry;
    function zoneAt(position) {
        if(!validVoicePosition(position)) return null;
        const {x,y,z}=position;
        const floor=y-playerHeight>=floorHeight/2?1:0;
        const ax=Math.abs(x),az=Math.abs(z);
        if(ax>buildingWidth/2||az>buildingDepth/2) return null;
        // Sin histéresis dependiente del cliente: la misma posición significa
        // el mismo canal para todo participante. Las rampas se dividen a media altura.
        if(ax<corridorWidth/2+0.001) return 'pasillo-'+(floor+1);
        if(ax>corridorWidth/2+roomWidth||az>roomDepth*1.5) return null;
        const row=Math.max(0,Math.min(2,Math.floor((z+roomDepth*1.5)/roomDepth)));
        const room=(x<0?1:4)+row+floor*6;
        return 'salon-'+room;
    }
    function volumeBetween(local,remote,{full=5,maximum=20}={}) {
        const zone=zoneAt(local);
        if(!zone||zone!==zoneAt(remote)||!(maximum>full&&full>=0)) return 0;
        const distance=Math.hypot(local.x-remote.x,local.y-remote.y,local.z-remote.z);
        if(distance<=full) return 1;
        if(distance>=maximum) return 0;
        const gain=1-(distance-full)/(maximum-full);
        return gain*gain;
    }
    return {zoneAt,volumeBetween};
}

export function describeAudioZone(zone) {
    if(!zone) return 'Fuera de zona';
    if(zone.startsWith('salon-')) return 'Sala '+zone.slice(6);
    return 'Pasillo · planta '+(zone.endsWith('2')?'alta':'baja');
}
