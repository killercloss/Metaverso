// Selección común para eventos de mouse con Pointer Lock y con cursor libre.
export function worldClickMode({entered, blocked, locked, target, canvas, lockElement, button}) {
    if (!entered || blocked || button !== 0) return null;
    if (locked) return target === lockElement || target === canvas ? 'center' : null;
    return target === canvas ? 'cursor' : null;
}

export function isWorldObjectVisible(object) {
    for (let node=object; node; node=node.parent) if (node.visible === false) return false;
    return true;
}

// Solo se interactúa desde el frente del cartel. Entre los candidatos válidos gana el más cercano.
export function selectPosterHit(buttons, images, directionZ, maxDistance=9) {
    let chosen=null;
    for (const [kind,hits] of [['vote',buttons],['image',images]]) {
        for (const hit of hits) {
            if (hit.distance > maxDistance || !isWorldObjectVisible(hit.object)) continue;
            if (directionZ * hit.object.userData.posterFacing >= 0) continue;
            if (!chosen || hit.distance < chosen.hit.distance) chosen={kind,hit};
        }
    }
    return chosen;
}
