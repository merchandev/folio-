# Feria del Libro

Plataforma de literatura independiente en español. React 19, TypeScript, Tailwind CSS 4, Vite, Express, PostgreSQL 17 y PostgREST 14. Docker Compose ejecuta la aplicación completa.

## Abrir la plataforma

Con Docker Desktop activo, abre **http://localhost:8080**. Crea tu cuenta con el botón «Iniciar sesión» → «Crea tu cuenta». El acceso administrativo local se entrega en `.local/admin-access.txt` cuando se crea mediante el script de administración.

## Iniciar o reconstruir

Desde PowerShell, en esta carpeta:

```powershell
.\setup.ps1
```

El script genera `.env` con secretos aleatorios si todavía no existe y ejecuta `docker compose up -d --build --wait`. Es compatible con Windows PowerShell y PowerShell 7. Alternativamente, copia `.env.example` a `.env` y reemplaza los dos secretos por valores aleatorios antes de ejecutar Compose.

```powershell
docker compose ps
docker compose logs --tail 100
docker compose stop
docker compose start
```

Los volúmenes `folio_database` y `folio_uploads` conservan cuentas, libros, fotos, PDF y votos entre reinicios. `docker compose down` conserva esos volúmenes; no agregues `-v` si quieres mantener los datos.

## Funcionalidades

- Registro e inicio de sesión con contraseña cifrada mediante bcrypt y sesión JWT en cookie HttpOnly.
- Perfil de autor editable con fotografía, imagen de portada y biografía.
- Publicación con título, género, sinopsis, portada y PDF; límite de 25 MB por archivo, con verificación de firma binaria.
- Catálogo con búsqueda por libro, autor y género, filtros y orden por fecha, votos o descargas.
- Ficha de libro, perfil público del autor y descarga gratuita del PDF.
- Votación sin registro: una cookie firmada recuerda el voto del navegador por libro. Las cuentas conservan sus votos históricos; puedes retirar tu voto pulsando de nuevo. Borrar cookies o cambiar de navegador permite otra identidad de visitante. El ranking desempata por descargas y título.
- Apertura y pausa de las votaciones desde Administración. Empiezan en pausa; solo una cuenta administradora puede habilitarlas. El estado se conserva entre reinicios.
- Interfaz adaptable a escritorio y móvil, estados vacíos, avisos, navegación por teclado y ventanas con gestión de foco.

El primer inicio incorpora seis autores y libros ficticios, con portadas SVG originales y PDF de muestra explícitamente identificados. Los votos y descargas empiezan en cero. Las cuentas ficticias no se pueden usar para iniciar sesión. `SEED_DEMO=false` evita crear muestras en una base nueva.

## Servicios

| Servicio | Función |
| --- | --- |
| web | Nginx sirve el frontend y dirige las peticiones a la API y PostgREST. Único puerto publicado: `127.0.0.1:8080`. |
| api | Express valida datos, gestiona autenticación, archivos, perfiles y votos. |
| video-worker | Prepara videos en segundo plano con FFmpeg y publica versiones ligeras con su imagen de presentación. |
| db | PostgreSQL almacena todos los datos y restricciones de integridad. |
| postgrest | Expone `/rest/public_catalog` con catálogo público de solo lectura; el rol anónimo no puede consultar usuarios, correos ni contraseñas. |

Rutas útiles:

```text
GET /api/health
GET /api/books
GET /api/authors
GET /api/voting
GET /api/books/:id/download
GET /rest/public_catalog?order=votes.desc
```

## Desarrollo y verificaciones

```powershell
npm install --prefix server
npm install --prefix web
npm run build
npm test
node scripts/smoke.mjs
node scripts/voting-control-test.mjs
node scripts/uploads-test.mjs
node scripts/profile-video-test.mjs
```

La prueba de integración requiere los contenedores activos. Crea datos temporales, prueba registro, acceso, carga de PDF, perfil, votos y permisos de PostgREST, y elimina sus propios registros y archivos al terminar. Para desarrollar fuera de Docker necesitas `DATABASE_URL`, `JWT_SECRET` y `APP_ORIGIN=http://localhost:5173` en el entorno de la API. Ejecuta `npm --prefix server run dev` y `npm --prefix web run dev`; Vite dirige `/api` y `/uploads` a `localhost:3001`.

## Alcance del despliegue

Este despliegue es local en Docker Desktop. Para abrirlo a Internet configura un dominio y TLS, ajusta `APP_ORIGIN`, cambia `COOKIE_SECURE=true` y configura el puerto o proxy de entrada. La versión actual no incluye verificación de correo, recuperación de contraseña, moderación automática, pagos ni análisis antivirus de PDF. Las descargas son públicas; el contador refleja transferencias completadas, no lectores únicos. Haz copias de seguridad de ambos volúmenes antes de migrar o actualizar.

## Panel de autor y administración

Al iniciar sesión se abre el panel correspondiente. El botón de cuenta del encabezado permite volver al panel en cualquier momento. El panel de autor muestra votos recibidos, libros, descargas, publicaciones y perfil; permite editar título, género, sinopsis, portada y PDF, retirar una publicación y volver a publicarla. Retirar conserva los datos y votos, pero oculta el libro del catálogo y PostgREST e impide descargarlo o votarlo.

El panel administrativo incorpora estadísticas, todos los libros, edición y retirada/restauración de publicaciones, y una tabla privada de usuarios. Los permisos se verifican en PostgreSQL en cada solicitud. El registro público siempre crea cuentas de autor y rechaza cualquier intento de registrar otro rol.

Para habilitar una cuenta existente como administradora, desde la carpeta del proyecto:

```powershell
node scripts/admin.mjs correo@ejemplo.com
```

Para crear una cuenta administrativa local con contraseña aleatoria:

```powershell
node scripts/admin.mjs admin@folio.local --create
```

Las credenciales nuevas se guardan en `.local/admin-access.txt`, excluido del repositorio. Si la cuenta ya existe, se conserva su contraseña y solo se cambia su rol. Este comando requiere acceso local a Docker; no existe una ruta pública para elevar privilegios. En el dashboard administrativo puedes alternar entre Administración y tu panel personal de autor. El panel no permite consultar contraseñas ni eliminar cuentas.

## Publicación sin categorías

Feria del Libro no utiliza categorías ni géneros. El catálogo se busca por título o autor. Para publicar o editar un libro solo se requieren su título, sinopsis, portada y PDF. No hay gestión de categorías en el panel administrativo. La migración desactiva la antigua relación de clasificación sin eliminar libros, archivos, votos ni metadatos históricos.

### Administración de autores
El panel administrativo incluye una sección Autores con búsqueda por nombre/correo, filtros de acceso, estadísticas y publicaciones por autor. Permite editar nombre, correo, biografía, foto y portada; retirar imágenes; suspender y reactivar el acceso. Suspender bloquea el inicio de sesión y las rutas protegidas de las sesiones existentes. Los libros y votos se conservan y permanecen públicos hasta que el administrador retire cada publicación. Las cuentas administradoras están protegidas frente a estas operaciones; el rol y la contraseña no se modifican desde esta sección.

Cada ficha de autor permite subir, reemplazar o quitar un video de presentación. Los perfiles públicos muestran un acceso de gestión exclusivo para administradores. En Administración → Autores → Gestionar perfil se reúnen los datos personales, las imágenes, el video y los libros de esa persona. «Editar o reemplazar» permite sustituir la portada y el PDF sin crear otra publicación; al guardar o cancelar se vuelve al mismo autor.

### Videos en los perfiles

El autor puede gestionar su video desde «Editar perfil», y el administrador puede hacerlo en cualquier cuenta de autor. Se admiten MP4, MOV, AVI y WebM hasta 200 MiB. La selección muestra una vista previa cuando el navegador admite el archivo original; los formatos que no puede previsualizar se preparan igualmente después de guardar. El perfil público y la sinopsis incluyen un reproductor con controles, sin reproducción automática, adaptable a móvil.

La carga se prepara en segundo plano mediante `video-worker`: genera MP4 H.264/AAC, hasta 720p y 30 fotogramas por segundo, con inicio rápido y una imagen de presentación. El perfil muestra el estado de preparación y conserva el video anterior hasta que el reemplazo está listo. La cola sobrevive a reinicios; los archivos inválidos muestran un error sin retirar el video previo. El reproductor carga los metadatos al acercarse a la pantalla y pausa los demás videos al iniciar la reproducción. Consulta [las instrucciones de despliegue](deploy/README.md#preparación-de-videos) para optimizar videos existentes después de hacer una copia de respaldo.

Los videos se guardan en el volumen persistente de archivos. `GET /api/authors/:id/video` transmite el video actual con soporte de rangos y búsqueda temporal; `GET /api/authors/:id/video/poster` entrega su imagen de presentación cuando está optimizado. Las URL incluyen una versión que cambia al reemplazar el archivo, para actualizar el reproductor inmediatamente. Un video omitido conserva el actual; `remove_video=true` lo retira del perfil y cancela cualquier reemplazo pendiente. Los videos no se sirven directamente por `/uploads`. La carga valida tamaño, tipo y estructura; las solicitudes rechazadas conservan el video previo y eliminan los archivos nuevos de esa solicitud.

### Control de las votaciones

En Administración, el interruptor «Votaciones públicas» permite abrir o pausar la participación en cualquier momento. En pausa, el público no ve los botones de voto, los resultados ni el ranking. Leer, descargar y compartir libros sigue disponible. Los votos anteriores se conservan y el administrador puede consultar sus estadísticas privadas.

El servidor rechaza emitir y retirar votos mientras las votaciones están pausadas, incluso desde una pestaña antigua. La interfaz actualiza el estado al recuperar el foco y cada diez segundos. `PATCH /api/admin/voting` acepta únicamente `{ "enabled": true }` o `{ "enabled": false }`, con sesión administrativa. La configuración es privada en PostgreSQL y no puede modificarse mediante PostgREST. Las pruebas de integración solo operan sobre el Docker local y restauran el estado que había antes de ejecutarse.

### Lector de libros virtuales

El botón «Leer libro» abre un flipbook con páginas del PDF original, animación de pliegues y sombras, doble página en escritorio y una página en móvil. Incluye flechas, teclado, salto por número de página, ampliación, pantalla completa cuando el navegador la admite y texto extraíble de las páginas visibles. Respeta la preferencia de movimiento reducido. Los PDF de una página se muestran sin avance; los documentos protegidos o inválidos ofrecen descarga y un aviso.

En móvil, deslizar un dedo a la izquierda avanza y a la derecha retrocede. Los gestos lentos también funcionan. Con movimiento reducido, las páginas cambian sin animación y el táctil sigue disponible. El lector descarta toques breves, desplazamientos verticales, gestos cancelados y gestos con varios dedos, y evita que un mismo deslizamiento pase dos páginas. Se mantiene la ampliación nativa con dos dedos.

La lectura usa `GET /api/books/:id/read`, una ruta pública exclusiva para libros publicados, con soporte de rangos y sin incrementar descargas. Los libros retirados siguen bloqueados. PDF.js y StPageFlip se cargan al abrir el lector; sus recursos, fuentes y worker se sirven desde la aplicación. Las páginas se renderizan por proximidad y sus imágenes se liberan al salir de la ventana de lectura. `web/scripts/patch-page-flip.mjs` corrige la limpieza del ciclo de animación de StPageFlip 2.0.7 y se aplica en `prebuild`/`predev`; requiere revisar el parche al actualizar esa dependencia.

### Carga de imágenes y documentos

Publicación, edición de libros y perfiles comparten validación y vista previa: JPG, PNG o WebP para imágenes y PDF para documentos, hasta 25 MiB por archivo. La interfaz avisa antes de enviar archivos vacíos, demasiado grandes o incompatibles. Los controles opcionales sin archivo se omiten para conservar las imágenes actuales.

El servidor comprueba tipo y estructura del archivo, admite los tipos genéricos que algunos selectores móviles envían cuando la extensión es conocida, y rechaza archivos incompletos o con contenido que no coincide. Las solicitudes rechazadas eliminan los archivos nuevos y conservan los archivos que ya estaban asociados al libro o perfil. Nginx permite una portada de 25 MiB y un PDF de 25 MiB en la misma solicitud, o dos imágenes de 25 MiB más un video de 200 MiB al editar un perfil. Los límites por archivo se aplican durante la escritura, antes de completar una carga demasiado grande. `scripts/uploads-test.mjs` y `scripts/profile-video-test.mjs` verifican límites, formatos, permisos, reemplazos y limpieza exclusivamente en Docker local; `npm test` incluye las pruebas de validación del navegador y gestos táctiles (Node.js 24).
