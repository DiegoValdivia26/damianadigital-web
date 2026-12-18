# Publicación automática en Instagram y Facebook

- Cada carpeta en `publicaciones/` es un día: `AAAA-MM-DD` (IG y FB), `AAAA-MM-DD_solo-IG` o `AAAA-MM-DD_solo-FB`.
- Dentro, una subcarpeta por post en orden de publicación (`1-...`, `2-...`, `3-...` = derecha, centro, izquierda), con `01.jpg`, `02.jpg`... y `copy.txt`. Varias imágenes = carrusel.
- El Action `Publicar en redes` corre todos los días y publica a la 1:00 pm de La Paz lo que toca ese día. Si no hay carpeta para el día, no hace nada.
- `publicado.json` registra lo ya publicado; nada se publica dos veces.
- Para probar a mano: Actions → Publicar en redes → Run workflow (con "prueba" marcado solo muestra lo que haría).
- Necesita el secret `META_PAGE_TOKEN` (token de la página de Facebook con permisos de publicación en IG y FB).
