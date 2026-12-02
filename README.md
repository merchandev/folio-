# Folio

Plataforma de literatura independiente en español. React 19, TypeScript, Tailwind CSS 4, Vite, Express, PostgreSQL 17 y PostgREST 14. Docker Compose ejecuta la aplicación completa.

## Abrir la plataforma

Con Docker Desktop activo, abre **http://localhost:8080**. Crea tu cuenta con el botón «Iniciar sesión» → «Crea tu cuenta». No hay contraseña de demostración ni cuentas administrativas preconfiguradas.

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
- Un voto por cuenta y libro; puedes retirarlo pulsando de nuevo. El ranking desempata por descargas y título.
- Interfaz adaptable a escritorio y móvil, estados vacíos, avisos, navegación por teclado y ventanas con gestión de foco.

El primer inicio incorpora seis autores y libros ficticios, con portadas SVG originales y PDF de muestra explícitamente identificados. Los votos y descargas empiezan en cero. Las cuentas ficticias no se pueden usar para iniciar sesión. `SEED_DEMO=false` evita crear muestras en una base nueva.

## Servicios

| Servicio | Función |
| --- | --- |
| web | Nginx sirve el frontend y dirige las peticiones a la API y PostgREST. Único puerto publicado: `127.0.0.1:8080`. |
| api | Express valida datos, gestiona autenticación, archivos, perfiles y votos. |
| db | PostgreSQL almacena todos los datos y restricciones de integridad. |
| postgrest | Expone `/rest/public_catalog` con catálogo público de solo lectura; el rol anónimo no puede consultar usuarios, correos ni contraseñas. |

Rutas útiles:

```text
GET /api/health
GET /api/books
GET /api/authors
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
```

La prueba de integración requiere los contenedores activos. Crea datos temporales, prueba registro, acceso, carga de PDF, perfil, votos y permisos de PostgREST, y elimina sus propios registros y archivos al terminar. Para desarrollar fuera de Docker necesitas `DATABASE_URL`, `JWT_SECRET` y `APP_ORIGIN=http://localhost:5173` en el entorno de la API. Ejecuta `npm --prefix server run dev` y `npm --prefix web run dev`; Vite dirige `/api` y `/uploads` a `localhost:3001`.

## Alcance del despliegue

Este despliegue es local en Docker Desktop. Para abrirlo a Internet configura un dominio y TLS, ajusta `APP_ORIGIN`, cambia `COOKIE_SECURE=true` y configura el puerto o proxy de entrada. La versión actual no incluye verificación de correo, recuperación de contraseña, moderación, pagos ni análisis antivirus de PDF. Las descargas son públicas; el contador refleja transferencias completadas, no lectores únicos. Haz copias de seguridad de ambos volúmenes antes de migrar o actualizar.
