'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');

const dir=fs.mkdtempSync(path.join(os.tmpdir(),'metaverso-dashboard-'));
process.env.DATA_DIR=dir;
const auth=require('../auth');

test('dashboard: cuenta votos por puesto y planta; cambiar de cartel descuenta el anterior',()=>{
    auth.configurePoster(2,5,'Planta baja','/poster-images/baja.jpg');
    auth.configurePoster(2,47,'Planta alta','/poster-images/alta.jpg');
    auth.configurePoster(3,5,'Sin votos','/poster-images/otro.jpg');
    const a=auth.createUser('Oyente','a@example.test','password1234');
    const b=auth.createUser('Juez','b@example.test','password1234');
    auth.updateUser(b.id,'juez',true);
    const votes=(room,idx)=>auth.dashboard().posters.find(p=>p.room===room&&p.idx===idx)?.votes;
    assert.equal(votes(2,5),0);
    assert.equal(votes(2,47),0);
    assert.equal(votes(3,5),0);
    auth.castPosterVote(a.id,2,5);
    auth.castPosterVote(b.id,2,5);
    assert.equal(votes(2,5),2);
    assert.equal(votes(2,47),0);
    assert.equal(auth.dashboard().posterVotes,2);
    auth.castPosterVote(a.id,2,47);
    auth.castPosterVote(a.id,2,47);
    assert.equal(votes(2,5),1);
    assert.equal(votes(2,47),1);
    assert.equal(votes(3,5),0);
    assert.equal(auth.dashboard().posterVotes,2);
    auth.db.prepare('INSERT INTO poster_votes(event_id,user_id,room_id,slot_index) VALUES(?,?,?,?)').run('otro-evento',a.id,3,5);
    assert.equal(votes(3,5),0);
    assert.equal(auth.dashboard().posterVotes,2);
    assert.equal(auth.dashboard().posters.find(p=>p.room===2&&p.idx===6),undefined);
});
test.after(()=>{auth.db.close();fs.rmSync(dir,{recursive:true,force:true});});
