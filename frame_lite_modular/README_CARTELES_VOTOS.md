# Carteles individuales y voto único

- 504 carteles identificados por sala (1-6) y puesto (1-84).
- Los datos del cartel y el voto se guardan en SQLite bajo `DATA_DIR`, sin alterar los votos por sala.
- Cada cuenta puede votar **una sola vez por evento** por un único cartel, sin posibilidad de cambiarlo. El botón elegido cambia de azul a dorado para esa cuenta.
- Para agregar una imagen, copia un archivo `.png`, `.jpg`, `.jpeg` o `.webp` a `public/poster-images/` y configúralo con la API de administración.
- Ejemplo (desde navegador autenticado como administrador):

```js
fetch('/api/posters/config', {
  method:'POST', credentials:'same-origin', headers:{'Content-Type':'application/json'},
  body:JSON.stringify({room:2,index:38,title:'Investigación astronómica',image:'/poster-images/astronomia.webp'})
}).then(r=>r.json()).then(console.log);
```

- Consulta `/api/posters` autenticado para ver rutas, títulos, conteos y tu voto.
- El botón VOTAR de cada puesto funciona por clic o retícula de cámara (cuando se bloquea el puntero), a menos de 7 unidades.
- Las imágenes se sirven como archivos estáticos. Si se actualiza mediante Git, se recomienda preservar `public/poster-images/` o usar almacenamiento persistente compartido, y no borrar archivos cargados.
- Antes de desplegar: hacer respaldo de SQLite, ejecutar `npm test`, reiniciar el servicio y probar desde el navegador. No sobrescribir la base de datos.
