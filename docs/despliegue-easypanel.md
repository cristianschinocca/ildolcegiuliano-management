# Despliegue en Easypanel

Esta guía usa un servicio App y otro PostgreSQL 17 en el mismo proyecto. El `compose.yaml` y el `Dockerfile` de la raíz siguen siendo para desarrollo. El VPS debe tener Easypanel instalado, acceso administrativo protegido, espacio libre y DNS administrable. En un VPS de 1 vCPU y 2 GB usá una réplica; la compilación puede requerir memoria adicional o swap del sistema. Vigilá memoria, disco y logs, y compilá fuera del VPS si no alcanza la memoria. No actives réplicas adicionales: los límites de intentos y la caché son locales a cada proceso.

## 1. Preparar la base

1. Creá un proyecto en Easypanel y, en **New Service**, elegí **Postgres**. Configurá la imagen `postgres:17-alpine`, la base, usuario y contraseña. Esperá a que inicie y confirmá que tenga almacenamiento persistente.
2. En **Credentials**, copiá la URL **interna** para usarla como `DATABASE_URL`. Dejá **Expose** desactivado: el puerto 5432 no necesita publicarse. La red interna no cifra por sí misma las conexiones; evaluá TLS si la infraestructura lo requiere.
3. Si vas a trasladar datos existentes, restaurá una copia verificada en esta base antes de iniciar la aplicación. El servicio nuevo no contiene automáticamente los datos del entorno local. Hacé primero un ensayo de restauración en una base aislada. No ejecutes la restauración sobre datos que deban conservarse.

`Dockerfile.postgres` actualiza los paquetes Alpine y recompila `gosu` 1.20 con Go 1.27.4 y `golang.org/x/sys` 0.44.0. Construí la imagen con `docker build --pull -f Dockerfile.postgres -t ildolce-postgres:17-security-gosu-20261204 .` y analizala antes de usarla. En este VPS de un solo nodo, configurá esa etiqueta en Advanced del servicio PostgreSQL. La imagen es local: conservá el Dockerfile y reconstruí la etiqueta antes de restaurar en otro servidor o si se elimina la imagen. Antes de actualizar, verificá una copia restaurable, conservá la imagen anterior para volver atrás y tené en cuenta que reiniciar PostgreSQL interrumpe brevemente la app. Mantené actualizadas las versiones de Go, dependencias y base de acuerdo con nuevos avisos de seguridad.

## 2. Crear la aplicación

1. Creá un servicio **App** en el mismo proyecto. En **Source**, elegí **GitHub**, conectá el repositorio `cristianschinocca/ildolcegiuliano-management`, elegí la rama que querés desplegar y usá `/` como Build Path. Para repositorios privados configurá el acceso de GitHub en Easypanel.
2. En **Build**, elegí Dockerfile y especificá `Dockerfile.production`. No sobrescribas el comando de inicio ni montes el código fuente como volumen. La imagen instala con `pnpm install --frozen-lockfile`, compila React y Express y ejecuta Node como usuario sin privilegios; no ejecuta Vite en desarrollo.
3. En las variables de entorno de la aplicación configurá:

   - `DATABASE_URL`: URL interna del servicio PostgreSQL, con credenciales codificadas correctamente en la URL.
   - `BETTER_AUTH_SECRET`: secreto aleatorio de al menos 32 caracteres. Conservá el mismo valor entre despliegues y respaldalo de forma segura y separada: también protege la contraseña del Wi-Fi.
   - `APP_ORIGIN`: origen HTTPS público exacto, por ejemplo `https://menu.ejemplo.com`, sin ruta. Debe coincidir con el dominio desde el que se abre el panel.
   - `PORT=3001` y `HOST=0.0.0.0`.
   - `BUNNY_STORAGE_ZONE`, `BUNNY_STORAGE_PASSWORD` y `BUNNY_STORAGE_REGION`: los tres valores de la Storage Zone existente. Si los tres faltan, las fotos nuevas se guardan en PostgreSQL; si solo falta alguno, la configuración falla.
   - `RESEND_API_KEY` y `RESEND_FROM_EMAIL`: ambos, si se habilita recuperación de contraseña. El remitente necesita un dominio verificado en Resend.
   - `TRUST_PROXY_HOPS`: configurarlo solo tras verificar la cantidad de proxies confiables entre Easypanel y Express; una configuración incorrecta afecta la IP cliente y los límites de intentos. No asumir que siempre es 1.

   No copies `.env` al repositorio ni a la imagen. No configures `DATABASE_HOST_OVERRIDE` ni `DATABASE_PORT_OVERRIDE`: son para el Compose local y reemplazarían la dirección interna.
4. En **Domains**, asociá el dominio a la aplicación y al puerto interno `3001`. Antes apuntá el DNS al VPS y permití el tráfico web necesario; configurá HTTPS en Easypanel y esperá a que el certificado esté listo. No publiques directamente el puerto de la app. Se puede comenzar con el dominio HTTPS generado por Easypanel si está disponible, pero al cambiar al dominio definitivo hay que actualizar `APP_ORIGIN`, volver a desplegar y descargar de nuevo el QR de la carta.
5. Usá una réplica, activá el reinicio automático y Tini si está disponible. No configures un volumen para la aplicación: los datos están en PostgreSQL y Bunny. En caso de que el build exceda la memoria del VPS, construí la misma imagen en CI y configurá Easypanel para obtenerla de un registro privado.
6. Seleccioná **Deploy** y revisá tanto la salida del despliegue como los logs. El proceso aplica primero las migraciones y solo inicia Express si terminan bien. `/healthz` responde 200 cuando PostgreSQL está disponible y 503 si falla; el healthcheck de Docker lo consulta cada 30 segundos. La comprobación no verifica Bunny ni Resend.

## 3. Primera cuenta y datos existentes

Si restauraste una base con cuentas, usá las cuentas existentes y no ejecutes la inicialización. Para una base nueva, agregá temporalmente `INITIAL_ADMIN_EMAIL` e `INITIAL_ADMIN_PASSWORD` como variables secretas del servicio, desplegá y ejecutá `node dist-server/setup.js` desde la Shell de la app. Usá una contraseña fuerte y única. El comando no cambia una cuenta existente. Después quitá ambas variables y volvé a desplegar; compartí las credenciales únicamente por un medio seguro.

Comprobá la carta, `/login`, el dashboard, la creación y eliminación de una foto de prueba, los enlaces y la descarga del QR. Si activaste Resend, probá recuperación con una cuenta controlada. La contraseña del Wi-Fi no debe aparecer en logs o capturas.

## 4. Migraciones y actualizaciones

En cada inicio, `node dist-server/migrate.js` aplica Better Auth y después las migraciones versionadas de la carta. Un bloqueo advisory de PostgreSQL serializa los procesos de migración; las migraciones de la carta también usan una transacción y su propio bloqueo. El comando no crea cuentas. Ante cualquier error el contenedor no inicia el servidor: revisá los logs, corregí el problema y desplegá de nuevo. No edites manualmente la tabla de versiones para forzar el arranque.

Antes de cada cambio de esquema, generá y verificá una copia restaurable. Las migraciones no revierten automáticamente el esquema y una imagen anterior puede no ser compatible con el nuevo: diseñá cambios futuros compatibles con ambas versiones, verificá la estrategia de rollback y, si no son compatibles, detené la versión anterior durante la actualización. El bloqueo evita migraciones simultáneas, pero no detiene solicitudes de una versión que ya esté ejecutándose. Practicá el rollback con una copia aislada.

En **Overview**, activá **Auto Deploy** si querés desplegar cada push a la rama configurada. Como cada despliegue aplica migraciones, usá una rama de producción protegida y ejecutá las verificaciones antes de fusionar. Desactivá Auto Deploy durante una migración que requiera mantenimiento coordinado.

## Acceso SSH al VPS

El VPS usa el puerto 22022 y acepta autenticación SSH por clave pública; el ingreso por contraseña está deshabilitado. La configuración está en `/etc/ssh/sshd_config.d/00-ildolce-key-only.conf`. Antes de cambiarla, verificá una clave funcional y una vía de recuperación independiente. El firewall permite SSH en ese puerto y Fail2ban protege el servicio.

## 5. Copias de seguridad y recuperación

El temporizador `ildolce-postgres-backup.timer` se ejecuta a las 08:00 de Argentina. El script genera un `pg_dump` temporal, verifica su estructura y lo cifra con `age` usando la clave pública de `/etc/ildolcegiuliano-backup/recipients.txt`. La clave privada de recuperación se guarda fuera del VPS; sin ella no se pueden recuperar las copias. El archivo temporal sin cifrar se elimina al terminar el proceso. Las copias cifradas locales se conservan 14 días.

El sistema sube los archivos `.dump.age` a la zona privada de Bunny, en `postgres/systemd/`, los descarga para comparar su SHA-256 y conserva las últimas dos copias cifradas remotas. Reintenta hasta tres veces si falla; el límite de arranques se restablece después de una hora. Si el servicio falla, systemd ejecuta `ildolce-backup-alert.service`, que envía un aviso por Resend y reintenta el envío si falla. Sus credenciales y destinatario están en `/etc/ildolcegiuliano-backup/alert.json`, con permisos 600 para root: `{"api_key":"…", "from":"…", "to":"…"}`. Al rotar la clave de Resend o cambiar el correo de destino, actualizá también ese archivo. Para probar el envío sin simular un fallo ejecutá `sudo /usr/bin/python3 /usr/local/sbin/ildolce-backup-alert --test`. Un mensaje aceptado por Resend no garantiza su entrega; verificá la bandeja y el estado en Resend. Revisá además `journalctl -u ildolce-postgres-backup.service -u ildolce-backup-alert.service` y `systemctl list-timers ildolce-postgres-backup.timer`. Si el servidor está apagado o sin conexión, el propio servidor no puede enviar la alerta: se requiere monitoreo externo para detectar ese caso. Los archivos históricos `.dump` sin cifrar no se eliminan durante la transición: conservan datos sensibles y deben retirarse solo después de comprobar la recuperación de copias cifradas suficientes.

Para restaurar una copia cifrada descargada, en un entorno aislado y con `age` y `pg_restore` instalados, utilizá `age -d -i /ruta/segura/clave-privada.txt backup.dump.age | pg_restore --no-owner --no-acl --exit-on-error -d base_temporal`. Nunca restaures sobre la base activa para hacer pruebas. La clave privada debe mantenerse en Bitwarden o en otro lugar seguro fuera del VPS; perderla impide descifrar los backups.

1. Bunny es el destino remoto configurado para el temporizador del VPS. El proveedor S3 de Easypanel quedó configurado para pruebas, pero su tarea programada está desactivada; no dependas de ella para las copias diarias.
2. El destinatario de las alertas se configura por separado en `alert.json`; cambiar el correo de la cuenta dueña no lo modifica. Revisá periódicamente los registros, la capacidad y la existencia de las copias en Bunny. Mantené una copia independiente en otro proveedor o cuenta.
3. Respaldá por separado todos los archivos de la Storage Zone de Bunny, incluidos originales y miniaturas. El backup de PostgreSQL no incluye esos objetos. Conservá también `BETTER_AUTH_SECRET` en un gestor de secretos separado y seguro; las variables de la app y las claves de Bunny y Resend deberán poder recuperarse.
4. Practicá la restauración sobre un PostgreSQL aislado, nunca sobre la base activa: Easypanel advierte que restaurar reemplaza datos en la base de destino. Restaurá también los objetos de prueba de Bunny y verificá inicio de sesión, productos, fotos y QR de Wi-Fi. Coordiná copias de base y archivos, y conservá versiones suficientes para recuperar archivos borrados.

Referencias oficiales: [App](https://easypanel.io/docs/services/app), [Postgres](https://easypanel.io/docs/services/postgres) y [backups de bases](https://easypanel.io/docs/backups/database).
