# Producción en feriadellibro.espressivo.cloud

Feria del Libro utiliza el proxy Traefik existente del servidor 72.61.77.167 y una regla exclusiva `Host(feriadellibro.espressivo.cloud)`. Los demás dominios conservan sus reglas y certificados. El resolver `letsencrypt` existente emite y renueva automáticamente el certificado del dominio. Este cambio no requiere modificar ni reiniciar el proxy global.

## Estructura

- `/opt/folio/releases/<commit>`: código obtenido del repositorio público, identificado por commit.
- `/opt/folio/current`: enlace a la versión activa.
- `/opt/folio/shared/.env`: secretos de producción (permisos 600), nunca versionados.
- `/opt/folio/backups`: copias de PostgreSQL y archivos subidos.
- Volúmenes `folio-production_database` y `folio-production_uploads`: datos persistentes.

La aplicación no publica PostgreSQL, PostgREST ni la API. Nginx tiene un puerto de diagnóstico enlazado solamente a `127.0.0.1:8081`; el público accede por HTTPS mediante Traefik. Las cookies son HttpOnly, SameSite=Lax y Secure. Los registros del contenedor tienen rotación por tamaño y los servicios tienen límites de memoria.

## Despliegue

Después de publicar el commit en GitHub, clona el repositorio en un directorio nuevo dentro de `releases`, selecciona el commit exacto y enlaza `.env` al archivo de `shared`. Desde ese directorio:

```sh
docker compose -p folio-production -f compose.yaml -f compose.production.yaml up -d --build --wait
```

El archivo de ejemplo es `production.env.example`; genera secretos diferentes de los de desarrollo. `SEED_DEMO=false` inicia una biblioteca real sin autores ni libros ficticios. Para cambiar el dominio hay que actualizar `PUBLIC_HOST`, `APP_ORIGIN` y, si corresponde, `TLS_CERT_RESOLVER`. Conserva `COOKIE_SECURE=true`.

## Acceso administrativo

Las cuentas creadas desde el sitio siempre tienen rol de autor/lector. El primer administrador se crea desde la consola del servidor con una contraseña aleatoria y bcrypt. Sus credenciales se entregan fuera de Git. No se reutiliza la contraseña SSH ni la contraseña administrativa de desarrollo.

## Copias y recuperación

Ejecuta `bash deploy/backup.sh` desde la versión activa. La copia incluye una base en formato `pg_dump -Fc`, los archivos subidos y el commit. Copia también los respaldos fuera del servidor. La primera instalación incorpora una tarea diaria a las 03:20 UTC. Para volver a una versión anterior, entra a su directorio y ejecuta Compose con el mismo nombre de proyecto y `.env`; conserva ambos volúmenes. Las migraciones actuales son aditivas y compatibles con la versión anterior.

## Comprobaciones

```sh
docker compose -p folio-production -f compose.yaml -f compose.production.yaml ps
curl -f https://feriadellibro.espressivo.cloud/api/health
curl -f https://feriadellibro.espressivo.cloud/rest/public_catalog
```

Verifica periódicamente la fecha de vencimiento del certificado y los errores de renovación del proxy. Traefik debe continuar en ejecución y poder renovar por el puerto 80.

El dominio anterior `folio.espressivo.cloud` se conserva como redirección permanente al nuevo dominio, con rutas y parámetros. La identidad pública es Feria del Libro; los nombres internos de servicios y volúmenes se conservan para no crear bases de datos ni almacenes nuevos.

## Preparación de videos

El servicio `video-worker` prepara las cargas MP4, MOV, AVI y WebM en segundo plano con FFmpeg. Publica un MP4 H.264/AAC de hasta 720p, con inicio rápido y una imagen de presentación. Procesa un video a la vez, con 1 CPU y un límite de 768 MiB, sin bloquear la API. Las fuentes pendientes permanecen privadas. El perfil conserva su video anterior hasta que la conversión termina correctamente.

Los estados `queued`, `processing`, `ready` y `failed` están disponibles únicamente para el autor y la administración. Si el servicio se reinicia, recupera los trabajos interrumpidos; una carga más reciente o la eliminación del video impiden que se publique un trabajo antiguo.

Para preparar los videos que ya existían, ejecuta primero `bash deploy/backup.sh` y después `bash deploy/optimize-existing-videos.sh`. El segundo script es idempotente y conserva el video publicado mientras se prepara su reemplazo. Revisa el resultado con `docker compose -p folio-production -f compose.yaml -f compose.production.yaml logs --tail=50 video-worker`.

Las cargas grandes requieren que el proxy HTTPS permita recibir el cuerpo completo. En el servidor compartido se configuró `--entrypoints.websecure.transport.respondingtimeouts.readtimeout=20m` con autorización del propietario, conservando una copia de la configuración anterior en `/opt/folio/proxy-before-upload-timeout-*.yml`. El límite predeterminado de 60 segundos cortaba cargas lentas antes de llegar a la API.

El panel consulta `/api/admin/video-status` para todos los autores en una única petición: muestra la posición en cola y el porcentaje de conversión que FFmpeg informa. El worker registra inicio, finalización y errores por perfil.
