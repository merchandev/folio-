# Producción en 72.61.77.167

Folio utiliza el proxy Traefik existente del servidor y una regla exclusiva `Host(72.61.77.167)`. Los demás dominios conservan sus reglas y certificados. El resolver `folioip` usa ACME con perfil `shortlived`, `disableCommonName=true`, HTTP challenge en `web` y almacenamiento independiente `/letsencrypt/folio-ip.json`. Traefik renueva automáticamente el certificado de la IP; el almacenamiento vive en el volumen persistente del proxy.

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

El archivo de ejemplo es `production.env.example`; genera secretos diferentes de los de desarrollo. `SEED_DEMO=false` inicia una biblioteca real sin autores ni libros ficticios. Para cambiar el dominio hay que actualizar `PUBLIC_HOST`, `APP_ORIGIN` y el resolver TLS de la regla.

## Acceso administrativo

Las cuentas creadas desde el sitio siempre tienen rol de autor/lector. El primer administrador se crea desde la consola del servidor con una contraseña aleatoria y bcrypt. Sus credenciales se entregan fuera de Git. No se reutiliza la contraseña SSH ni la contraseña administrativa de desarrollo.

## Copias y recuperación

Ejecuta `bash deploy/backup.sh` desde la versión activa. La copia incluye una base en formato `pg_dump -Fc`, los archivos subidos y el commit. Copia también los respaldos fuera del servidor. La primera instalación incorpora una tarea diaria a las 03:20 UTC. Para volver a una versión anterior, entra a su directorio y ejecuta Compose con el mismo nombre de proyecto y `.env`; conserva ambos volúmenes. Las migraciones actuales son aditivas y compatibles con la versión anterior.

## Comprobaciones

```sh
docker compose -p folio-production -f compose.yaml -f compose.production.yaml ps
curl -f https://72.61.77.167/api/health
curl -f https://72.61.77.167/rest/public_catalog
```

Verifica periódicamente la fecha de vencimiento del certificado y los errores de renovación del proxy. Su corta duración exige que Traefik continúe en ejecución y pueda renovar por el puerto 80.
