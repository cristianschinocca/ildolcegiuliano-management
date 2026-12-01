# Il Dolce Giuliano

Carta digital y sistema de gestión con React, TypeScript, Express, PostgreSQL y Better Auth.

## Estructura del proyecto

- `src/features/dashboard`: panel y secciones de gestión; `src/features/auth`: recuperación de contraseña.
- `src/components` y `src/lib`: componentes y utilidades compartidas del frontend.
- `src/assets`: imágenes de la aplicación y logo original.
- `server/menu`: rutas, caché, migración y gestión de fotos de la carta. Los archivos restantes de `server` contienen el arranque, autenticación, configuración y equipo.
- `tests`: pruebas del backend y del navegador; `docs`: documentación de despliegue.

## Desarrollo local

Requisito: Docker con Compose en ejecución. Node.js y pnpm solo son necesarios para las pruebas o para ejecutar la aplicación fuera de Docker.

1. Copiá `.env.example` a `.env`. Generá valores únicos para `POSTGRES_PASSWORD` y `BETTER_AUTH_SECRET` (por ejemplo con `openssl rand -hex 32`). Colocá la misma contraseña de PostgreSQL también en `DATABASE_URL`. Mantené `.env` privado.
2. Iniciá los servicios con `docker compose up -d --build` y abrí `http://localhost:5173`. La primera compilación puede tardar unos minutos. El puerto 5173 debe estar libre y el origen debe coincidir con `APP_ORIGIN`.
3. Solo en una instalación nueva, creá la primera cuenta desde la terminal:

```bash
read -r -p 'Correo inicial: ' INITIAL_ADMIN_EMAIL
read -r -s -p 'Contraseña inicial: ' INITIAL_ADMIN_PASSWORD
printf '\n'
export INITIAL_ADMIN_EMAIL INITIAL_ADMIN_PASSWORD
docker compose run --rm --no-deps -e INITIAL_ADMIN_EMAIL -e INITIAL_ADMIN_PASSWORD app pnpm db:setup
unset INITIAL_ADMIN_EMAIL INITIAL_ADMIN_PASSWORD
```

El comando no modifica una cuenta existente y el registro público está deshabilitado. No agregues las credenciales al código ni al repositorio.

Docker mantiene los servicios iniciados y los vuelve a iniciar cuando se reinicia Docker, salvo que los detengas manualmente. La base conserva sus datos en un volumen. Los cambios en el código se recargan automáticamente; después de modificar dependencias ejecutá `docker compose up -d --build`. Para detenerlos, usá `docker compose stop`; para volver a iniciarlos, `docker compose start`.

La ruta `/login` inicia una sesión con Better Auth. `/dashboard` requiere sesión; el menú de cuenta permite cerrarla. Desde Configuración se puede cambiar el nombre y la contraseña; al cambiar la contraseña se cierran las demás sesiones. El correo no se puede modificar desde el panel.

El dueño puede administrar hasta cinco cuentas en total, incluida la propia, desde Equipo. Los dueños gestionan el equipo, los códigos QR y la carta; los empleados pueden gestionar la carta y su propia cuenta, pero no acceden al equipo ni a los QR. Cada integrante ingresa con su correo y contraseña; el dueño define una contraseña inicial y debe compartirla de forma privada. Al eliminar una cuenta se revocan sus sesiones. No se puede cambiar el rol ni eliminar la propia cuenta desde Equipo.

El panel admite hasta seis sesiones activas en total, sumando todas las cuentas y dispositivos. Para ingresar cuando se alcanza el límite, primero hay que cerrar una sesión o esperar a que venza; la carta pública no requiere sesión.

## Carta y dashboard

Los productos y las categorías se guardan en PostgreSQL. Desde el dashboard se pueden crear y editar, ordenar y destacar; los cambios se publican al guardarlos. La carta consulta los productos de la categoría seleccionada. Las fotos se pueden subir en formato JPG, PNG o WebP (hasta 5 MB). Con Bunny Storage configurado se guardan en la Storage Zone; si no hay credenciales de Bunny, se guardan en PostgreSQL. También se puede indicar una URL pública. La configuración de los QR se guarda en la base y los códigos se generan en el navegador. El QR de Wi-Fi contiene la contraseña de la red. Esta se guarda cifrada con una clave derivada de BETTER_AUTH_SECRET: conservá esa variable junto con las copias de seguridad; si la cambiás, no se podrá recuperar la configuración cifrada hasta restaurar la clave anterior.

Para activar Bunny Storage, configurá `BUNNY_STORAGE_ZONE`, `BUNNY_STORAGE_PASSWORD` y `BUNNY_STORAGE_REGION` en `.env` y recreá el contenedor con `docker compose up -d --force-recreate app`. La contraseña es la de la Storage Zone y la región debe ser su región principal (`br`, `de`, `uk`, `ny`, `la`, `sg`, `se`, `jh` o `syd`). La Storage Zone puede mantenerse privada: el servidor entrega las imágenes a la carta. Si Bunny está configurado pero falla, la subida da error; no cambia silenciosamente a PostgreSQL. Las fotos ya guardadas en PostgreSQL permanecen allí. Los respaldos deben incluir tanto PostgreSQL como los archivos de Bunny Storage.

Las fotos nuevas se convierten a WebP (máximo 1600 px) y se guarda una miniatura de hasta 320 px para los listados. Las fotos anteriores siguen disponibles y no se modifican automáticamente. Las URL externas no se procesan. La carta y el listado del panel usan revalidación HTTP y una caché de cinco segundos por instancia que se invalida al guardar cambios; en un despliegue con varias instancias, otra instancia puede tardar hasta cinco segundos en reflejarlos. Los datos de cuenta y el QR de Wi-Fi no se guardan en esa caché. Los archivos de la aplicación con nombres versionados se cachean en producción.

La carta pública también conserva en memoria, durante cinco segundos y hasta para 32 categorías, los productos consultados en esa pestaña. Al volver rápidamente a una categoría evita otra petición; después de ese plazo vuelve a consultarla. La caché se pierde al recargar o cerrar la página y no incluye datos privados.

El panel carga cada sección al abrirla y mantiene sus datos en memoria al cambiar entre secciones. Al recargar, vuelve a la última sección de la pestaña y consulta sus datos; las secciones de equipo y Wi-Fi no se guardan en almacenamiento persistente. Recargá para ver los cambios realizados desde otro dispositivo.

En la administración de la carta se consultan los productos de la categoría seleccionada de a diez. Las páginas ya abiertas se conservan en memoria y se invalidan al guardar cambios; «Ver menos» solo reduce lo que se muestra.

Al eliminar un producto o categoría se eliminan también sus fotos subidas que no se compartan con otros productos. Las imágenes alojadas en URL externas no se pueden borrar desde el sistema. Si Bunny no responde, la eliminación queda pendiente y se reintenta automáticamente mientras el servidor esté en ejecución.

Las migraciones de autenticación y de la carta se aplican automáticamente cuando arranca el contenedor de desarrollo.

El QR de la carta usa automáticamente el origen desde el que se abre el panel. En desarrollo apunta a `localhost` y no sirve para los teléfonos de los clientes. Al publicar el sitio, configurá `APP_ORIGIN` con el dominio HTTPS definitivo y descargá nuevamente el QR desde ese dominio; los QR descargados anteriormente conservan su dirección original.

## Validación

Con los servicios en ejecución y Node.js y pnpm instalados localmente, exportá temporalmente `TEST_AUTH_EMAIL` y `TEST_AUTH_PASSWORD` para correr `pnpm test:auth`. Para probar el flujo en navegador, instalá Chromium con `pnpm exec playwright install chromium` y ejecutá `pnpm test:auth:browser`. Borrá esas variables del entorno después de usarlas. Las pruebas solo aceptan orígenes locales.

Con PostgreSQL local activo y Chromium instalado, `pnpm test:menu` verifica la API y el flujo completo de la carta en un esquema temporal aislado, que se elimina al finalizar. `pnpm test:sessions` verifica el límite de sesiones en otro esquema aislado; `pnpm test:cache` comprueba la invalidación de la caché y `pnpm test:bunny` prueba Bunny Storage con un servidor local simulado, sin usar una Storage Zone real.

`pnpm build` verifica TypeScript y genera la aplicación y el servidor. En producción, `APP_ORIGIN` debe usar HTTPS y `pnpm start` sirve la aplicación y la API desde el mismo origen. Si se usa un proxy inverso, configurá `TRUST_PROXY_HOPS` únicamente con la cantidad de proxies confiables de la infraestructura. El límite de intentos usa memoria local: para múltiples instancias se necesita un almacén compartido.

### Recuperación de contraseña y sesiones

Para habilitar la recuperación por correo configurá `RESEND_API_KEY` y `RESEND_FROM_EMAIL` en el entorno del servidor. El remitente debe pertenecer a un dominio verificado en Resend. Configurá también `APP_ORIGIN` con la dirección HTTPS pública definitiva: los enlaces de recuperación usan ese origen, duran una hora y solo funcionan una vez. Sin ambas variables, la opción de recuperación permanece deshabilitada. No compartas la clave de Resend ni la subas al repositorio. Al recuperar o cambiar la contraseña se cierran las demás sesiones. En Configuración se pueden cerrar las sesiones propias de otros dispositivos; el dueño también puede cerrar las sesiones de un integrante desde Equipo.

`pnpm test:recovery` verifica el flujo con un servidor de correo simulado, sin enviar mensajes reales.

Las sesiones vencen después de 24 horas sin actividad; al usar el panel, la sesión y su cookie se renuevan. Las sesiones vencidas no ocupan uno de los seis lugares disponibles. La migración también aplica este plazo a las sesiones existentes.

### Imagen para producción y respaldos

`docker build -f Dockerfile.production -t il-dolce:production .` prepara una imagen de producción. Antes de arrancarla se deben configurar las variables de entorno, PostgreSQL, HTTPS y el proxy. Al iniciar, la imagen aplica las migraciones y solo arranca el servidor si finalizan correctamente. La imagen no incluye `.env`. No publiques los puertos de PostgreSQL ni de la aplicación directamente en internet; usá un proxy HTTPS. Ajustá `TRUST_PROXY_HOPS` a la infraestructura real. Consultá la [guía de despliegue en Easypanel](docs/despliegue-easypanel.md) para el procedimiento completo.

Para generar manualmente una copia de PostgreSQL del entorno Docker local, desde la raíz del proyecto:

```sh
umask 077
docker compose exec -T postgres pg_dump -U ildolce -d ildolcegiuliano -Fc > respaldo-postgres.dump
```

La copia contiene datos privados: cifrala antes de sacarla del servidor y comprobá su restauración en una base aislada con `pg_restore`. Para un respaldo completo también se necesitan todos los archivos de Bunny Storage y una copia segura y separada de `BETTER_AUTH_SECRET`. Conservá el archivo de respaldo fuera del repositorio. La exportación anterior no incluye las fotos guardadas en Bunny; tampoco configura backups automáticos ni una conexión a HostGator, cuyo acceso todavía debe definirse.
