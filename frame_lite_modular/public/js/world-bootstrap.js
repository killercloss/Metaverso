// La máscara ya está en el HTML: se pinta antes de importar e inicializar Three.js.
// Los mensajes son orientativos; no representan porcentajes reales de descarga.
export async function initializeWorld({
    doc=document,
    now=()=>performance.now(),
    load=()=>import('./app.js'),
    delay=ms=>new Promise(resolve=>setTimeout(resolve,ms)),
    nextPaint=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))),
    setTimer=setTimeout,
    clearTimer=clearTimeout,
    reload=()=>location.reload()
}={}){
    const overlay=doc.getElementById('worldLoading');
    const message=doc.getElementById('worldLoadingMessage');
    const minimumMs=9000;
    const started=now();
    const timers=[
        setTimer(()=>{message.textContent='Preparando los recursos gráficos…';},3000),
        setTimer(()=>{message.textContent='Ajustando la vista del mundo virtual…';},6000)
    ];
    try{
        // Dos frames permiten que el navegador muestre la interfaz antes del trabajo pesado.
        await nextPaint();
        await load(); // app.js incluye su primer render síncrono.
        await delay(Math.max(0,minimumMs-(now()-started)));
        overlay.hidden=true;
        for(const id of ['app','hud','mobileControls','enterScreen']){
            doc.getElementById(id)?.removeAttribute('inert');
        }
    }catch(error){
        console.error('No se pudo inicializar el metaverso:',error);
        overlay.dataset.error='';
        doc.getElementById('worldLoadingTitle').textContent='No se pudo iniciar el metaverso';
        message.textContent='Comprueba tu conexión y vuelve a intentarlo.';
        doc.getElementById('worldLoadingActions').hidden=false;
        doc.getElementById('worldLoadingRetry').onclick=reload;
    }finally{
        for(const timer of timers)clearTimer(timer);
    }
}

if(typeof document!=='undefined') initializeWorld();
