const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const fs = require('fs');
const auth = require('./auth');
const authRoutes = require('./auth-routes');

const app = express();
app.set('trust proxy','loopback');
const server = http.createServer(app);

const io = new Server(server);
app.set('io', io);
app.disable('x-powered-by');
const uploadDir=path.join(process.env.DATA_DIR||path.join(__dirname,'data'),'poster-uploads');
fs.mkdirSync(uploadDir,{recursive:true,mode:0o700});
function presenterGuard(req,res,next){const user=authRoutes.current(req);if(!user)return res.status(401).json({error:'Debes iniciar sesión'});if(user.role!=='ponente')return res.status(403).json({error:'Acceso reservado a ponentes'});if(!sameOrigin(req))return res.status(403).json({error:'Origen no autorizado'});req.presenter=user;next();}
app.get('/registro-cartel',(req,res)=>{const u=authRoutes.current(req);res.set('Cache-Control','no-store');if(!u)return res.redirect('/');if(u.role!=='ponente')return res.status(403).send('Registro exclusivo para ponentes. <a href="/">Volver</a>');res.sendFile(path.join(__dirname,'private','poster-register.html'));});
app.get('/api/posters/areas',presenterGuard,(req,res)=>res.set('Cache-Control','no-store').json(auth.areas().filter(a=>a.enabled)));
app.get('/api/posters/availability',presenterGuard,(req,res)=>res.set('Cache-Control','no-store').json(auth.roomAvailability()));
app.post('/api/posters/register',presenterGuard,express.json({limit:'14mb'}),(req,res)=>{
  let file;
  try {
    const {room,image,...data}=req.body||{};
    if(typeof image!=='string'||image.length>14000000)throw new Error('Imagen demasiado grande');
    const bytes=Buffer.from(image,'base64');
    if(bytes.length>10*1024*1024||bytes.length<16)throw new Error('Imagen inválida o superior a 10 MB');
    const ext=bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'png':bytes[0]===255&&bytes[1]===216&&bytes[2]===255?'jpg':bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'?'webp':null;
    if(!ext)throw new Error('Usa PNG, JPEG o WebP');
    const name=require('crypto').randomBytes(16).toString('hex')+'.'+ext;
    file=path.join(uploadDir,name);fs.writeFileSync(file,bytes,{flag:'wx',mode:0o600});
    const result=auth.registerPoster(req.presenter.id,room,data,'/poster-uploads/'+name);
    file=null;io.emit('posterCatalogUpdated');res.status(201).json(result);
  }catch(e){if(file)try{fs.unlinkSync(file);}catch{}res.status(400).json({error:e.message});}
});
app.use('/poster-uploads',(req,res,next)=>{if(!authRoutes.current(req))return res.sendStatus(401);res.set('X-Content-Type-Options','nosniff');next();},express.static(uploadDir,{index:false,dotfiles:'deny'}));
app.use(express.json({limit:'12kb'}));
app.use('/api/auth', authRoutes.router);
function adminGuard(req,res,next){const u=authRoutes.current(req);res.set('Cache-Control','no-store');if(!u)return res.sendStatus(401);if(u.role!=='administrador')return res.sendStatus(403);if(!sameOrigin(req))return res.sendStatus(403);next();}
app.get('/api/admin/dashboard',adminGuard,(req,res)=>{const data=auth.dashboard();const connected=[...new Set([...io.sockets.sockets.values()].map(s=>s.data.userId))];res.json({...data,connected,connections:io.sockets.sockets.size,updatedAt:new Date().toISOString()});});
app.post('/api/admin/areas',adminGuard,(req,res)=>{try{res.json(auth.saveArea(req.body.id,req.body.name,req.body.enabled));}catch(e){res.status(400).json({error:e.message});}});

app.get('/api/votes', (req,res) =>
{
    const user=authRoutes.current(req);
    if(!user) return res.status(401).json({error:'Debes iniciar sesión'});
    res.json(auth.voteSummary(user.id));
});
app.post('/api/votes', (req,res) =>
{
    const user=authRoutes.current(req);
    if(!user) return res.status(401).json({error:'Debes iniciar sesión'});
    const origin=req.get('origin');
    if(origin)
    {
        try
        {
            const url=new URL(origin);
            if(url.host!==req.get('host') || url.protocol!==(req.secure?'https:':'http:')) return res.status(403).json({error:'Origen no autorizado'});
        }
        catch { return res.status(403).json({error:'Origen no autorizado'}); }
    }
    try
    {
        const result=auth.castVote(user.id,req.body?.room);
        io.emit('votesUpdated',auth.voteSummary());
        res.json(result);
    }
    catch(error) { res.status(400).json({error:error.message}); }
});

// Catálogo y voto individual por cartel: un voto irrevocable por usuario y evento.
app.get('/api/posters',(req,res)=>{
    const user=authRoutes.current(req);
    if(!user) return res.status(401).json({error:'Debes iniciar sesión'});
    res.set('Cache-Control','no-store').json(auth.posterCatalog(user.id));
});
function sameOrigin(req){
    const origin=req.get('origin');
    if(!origin) return true;
    try { const u=new URL(origin); return u.host===req.get('host') && (u.protocol===(req.secure?'https:':'http:')); }
    catch { return false; }
}
app.post('/api/posters/vote',(req,res)=>{
    const user=authRoutes.current(req);
    if(!user) return res.status(401).json({error:'Debes iniciar sesión'});
    if(!sameOrigin(req)) return res.status(403).json({error:'Origen no autorizado'});
    try {
        const result=auth.castPosterVote(user.id,req.body?.room,req.body?.index);
        io.emit('posterVotesUpdated');
        res.json(result);
    } catch(error) { res.status(400).json({error:error.message}); }
});
app.post('/api/posters/config',(req,res)=>{
    const user=authRoutes.current(req);
    if(!user||user.role!=='administrador') return res.status(403).json({error:'Solo administradores'});
    if(!sameOrigin(req)) return res.status(403).json({error:'Origen no autorizado'});
    try {
        const {room,index,title,image}=req.body||{};
        if(image) {
            if(typeof image!=='string'||!/^\/poster-images\/[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp)$/.test(image)) return res.status(400).json({error:'Ruta inválida'});
            if(!fs.existsSync(path.join(__dirname,'public',image.slice(1)))) return res.status(400).json({error:'La imagen no existe en public/poster-images'});
        }
        auth.configurePoster(room,index,title,image);
        io.emit('posterCatalogUpdated');
        res.json({ok:true});
    } catch(error) { res.status(400).json({error:error.message}); }
});

app.get(['/metaverso', '/metaverso/'], (req,res) =>
{
    res.sendFile(path.join(__dirname,'private','metaverse.html'));
});

app.get('/perfil', (req,res) =>
{
    if(!authRoutes.current(req)) return res.redirect('/');
    res.sendFile(path.join(__dirname,'private','profile.html'));
});
app.get('/admin', (req,res) =>
{
    const user = authRoutes.current(req);
    if(!user || user.role !== 'administrador') return res.status(403).send('Acceso restringido');
    res.sendFile(path.join(__dirname,'private','admin.html'));
});
io.use((socket,next) =>
{
    const cookie=String(socket.handshake.headers.cookie||'');
    const match=cookie.match(/(?:^|;\s*)metaverso_session=([a-f0-9]{64})(?:;|$)/);
    const user=auth.sessionUser(match?.[1]);
    if(!user) return next(new Error('Autenticación requerida'));
    socket.data.userId=user.id;
    next();
});

// Catálogo dinámico: basta copiar imágenes a public/sponsors/.
// Solo se devuelven nombres de archivos de imagen (no rutas arbitrarias).
app.get('/api/sponsors', (req, res) => {
    const dir = path.join(__dirname, 'public', 'sponsors');
    try {
        const files = fs.readdirSync(dir, {withFileTypes:true})
            .filter(entry => entry.isFile() && /\.(png|jpe?g|webp)$/i.test(entry.name))
            .map(entry => entry.name)
            .sort((a,b) => a.localeCompare(b, 'es'));
        res.set('Cache-Control', 'no-store').json(files);
    } catch(error) {
        if(error.code === 'ENOENT') return res.json([]);
        res.status(500).json({error:'No se pudo leer el catálogo'});
    }
});

app.use(
    express.static(
        path.join(__dirname, 'public')
    )
);


/* =========================================================
   JUGADORES
========================================================= */

const players = {};

/* Estado compartido de la presentación */
const mediaState =
{
    pdfPage: 1,
    video:
    {
        playing: false,
        time: 0,
        updatedAt: Date.now()
    }
};

function currentVideoState()
{
    const video = mediaState.video;
    return {
        playing: video.playing,
        time: Math.max(0, video.time +
            (video.playing ? (Date.now() - video.updatedAt) / 1000 : 0)),
        updatedAt: Date.now()
    };
}




/* =========================================================
   SOCKET.IO
========================================================= */

io.on('connection', socket => {
    socket.on('refreshProfile', () =>
    {
        const updated=auth.getUser(socket.data.userId);
        const player=players[socket.id];
        if(!updated || !player) return;
        player.name=updated.name;
        player.color=updated.avatar_color || '#3da5ff';
        io.emit('playerUpdated',player);
    });

    // El chat se retransmite a todos los participantes conectados.
    let lastChatAt=0;
    socket.on('chatMessage',data =>
    {
        const now=Date.now();
        const message=typeof data?.text==='string' ? data.text.trim() : '';
        if(!message || message.length>300 || now-lastChatAt<350) return;
        const sender=auth.getUser(socket.data.userId);
        if(!sender || !sender.enabled) return;
        lastChatAt=now;
        io.emit('chatMessage',{name:sender.name,text:message,userId:sender.id});
    });

    console.log('Usuario conectado:', socket.id);
    const account = auth.getUser(socket.data.userId);
    if(!account || !account.enabled) return socket.disconnect(true);
    socket.join('user:'+account.id);

    // Se envía también a quienes ingresan después.
    socket.emit('mediaState',
    {
        pdfPage: mediaState.pdfPage,
        video: currentVideoState()
    });

    socket.on('pdfChangePage', page =>
    {
        if(!Number.isSafeInteger(page) || page < 1 || page > 10000)
        {
            return;
        }

        mediaState.pdfPage = page;
        io.emit('pdfPageChanged', { page });
    });

    socket.on('videoControl', data =>
    {
        const action = data?.action;
        if(!['play', 'pause', 'stop', 'seek'].includes(action))
        {
            return;
        }

        const current = currentVideoState();
        let time = current.time;

        if(action === 'seek')
        {
            if(!Number.isFinite(data.time) || data.time < 0)
            {
                return;
            }
            time = data.time;
        }
        else if(action === 'stop')
        {
            time = 0;
        }

        mediaState.video =
        {
            playing: action === 'play' ? true :
                     action === 'pause' || action === 'stop' ? false :
                     mediaState.video.playing,
            time,
            updatedAt: Date.now()
        };

        io.emit('videoState', currentVideoState());
    });



    /* -----------------------------------------------------
       CREAR JUGADOR
    ----------------------------------------------------- */

    players[socket.id] = {

        id: socket.id,

        name: account.name,
        color: account.avatar_color || '#3da5ff',
        userId: account.id,
        role: account.role,

        x: 0,
        y: 1.7,
        z: 5,

        ry: 0,

        micEnabled: false

    };


    /* -----------------------------------------------------
       INICIALIZACIÓN
    ----------------------------------------------------- */

    socket.emit(
        'init',
        {
            id: socket.id,
            players
        }
    );


    socket.broadcast.emit(
        'playerJoined',
        players[socket.id]
    );


    /* =====================================================
       NOMBRE
    ===================================================== */

    // El nombre proviene de la cuenta autenticada; el cliente no puede suplantarlo.

    /* =====================================================
       MOVIMIENTO
    ===================================================== */

    socket.on(
        'move',
        state => {

            const p =
                players[socket.id];

            if (!p)
                return;


            if (!state || ![state.x,state.y,state.z,state.ry].every(Number.isFinite)) return;
            p.x=state.x;
            p.y=state.y;
            p.z=state.z;
            p.ry=state.ry;


            socket.broadcast.emit(
                'playerMoved',
                p
            );

        }
    );


    /* =====================================================
       ESTADO DEL MICRÓFONO

       Esto NO transmite audio.
       Solamente informa a los demás jugadores
       si este usuario tiene el micrófono activo.
    ===================================================== */

    socket.on(
        'micState',
        enabled => {

            const p =
                players[socket.id];

            if (!p)
                return;


            p.micEnabled =
                !!enabled;


            socket.broadcast.emit(
                'playerMicState',
                {
                    id: socket.id,
                    enabled: p.micEnabled
                }
            );

        }
    );


    /* =====================================================
       WEBRTC SIGNALING

       El servidor NO recibe el audio.

       Únicamente transporta:
       OFFER
       ANSWER
       ICE CANDIDATES
    ===================================================== */


    /* -----------------------------------------------------
       OFFER
    ----------------------------------------------------- */

    socket.on(
        'webrtc-offer',
        data => {

            if (
                !data ||
                typeof data.target!=='string' ||
                data.target===socket.id ||
                !Object.hasOwn(players,data.target)
            )
                return;


            io.to(
                data.target
            ).emit(
                'webrtc-offer',
                {
                    from: socket.id,
                    offer: data.offer,
                    negotiationId: data.negotiationId
                }
            );

        }
    );


    /* -----------------------------------------------------
       ANSWER
    ----------------------------------------------------- */

    socket.on(
        'webrtc-answer',
        data => {

            if (
                !data ||
                typeof data.target!=='string' ||
                data.target===socket.id ||
                !Object.hasOwn(players,data.target)
            )
                return;


            io.to(
                data.target
            ).emit(
                'webrtc-answer',
                {
                    from: socket.id,
                    answer: data.answer,
                    negotiationId: data.negotiationId
                }
            );

        }
    );


    /* -----------------------------------------------------
       ICE
    ----------------------------------------------------- */

    socket.on(
        'webrtc-ice',
        data => {

            if (
                !data ||
                typeof data.target!=='string' ||
                data.target===socket.id ||
                !Object.hasOwn(players,data.target)
            )
                return;


            io.to(
                data.target
            ).emit(
                'webrtc-ice',
                {
                    from: socket.id,
                    candidate: data.candidate,
                    negotiationId: data.negotiationId
                }
            );

        }
    );


    // Aviso de recuperación ICE desde el extremo que responde ofertas.
    const restartRequests=new Map();
    socket.on('webrtc-restart',data=>{
        const target=data?.target;
        if(typeof target!=='string'||target===socket.id||!Object.hasOwn(players,target))return;
        const now=Date.now();
        if(now-(restartRequests.get(target)||0)<3000)return;
        restartRequests.set(target,now);
        io.to(target).emit('webrtc-restart',{from:socket.id});
    });
    /* =====================================================
       DESCONEXIÓN
    ===================================================== */

    socket.on(
        'disconnect',
        () => {

            console.log(
                'Usuario desconectado:',
                socket.id
            );


            delete players[
                socket.id
            ];


            io.emit(
                'playerLeft',
                socket.id
            );

        }
    );

});


/* =========================================================
   SERVIDOR
========================================================= */

const PORT =
    process.env.PORT || 3000;


server.listen(
    PORT,
    process.env.HOST || "127.0.0.1",
    () => {

        console.log(
            `Frame Lite: http://localhost:${PORT}`
        );

    }
);