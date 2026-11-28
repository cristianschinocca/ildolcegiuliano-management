# Il Dolce Giuliano

Carta digital y sistema de gestión con React, TypeScript, Express, PostgreSQL y Better Auth.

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

El comando no modifica una cuenta existente y el registro público está deshabilitado. No agregues las credenciales al código ni al repositorio. Si querés cargar la carta inicial de ejemplo, ejecutá `docker compose exec app pnpm db:seed-menu`; solo agrega datos si todavía no existen categorías.

Docker mantiene los servicios iniciados y los vuelve a iniciar cuando se reinicia Docker, salvo que los detengas manualmente. La base conserva sus datos en un volumen. Los cambios en el código se recargan automáticamente; después de modificar dependencias ejecutá `docker compose up -d --build`. Para detenerlos, usá `docker compose stop`; para volver a iniciarlos, `docker compose start`.

La ruta `/login` inicia una sesión con Better Auth. `/dashboard` requiere sesión; el menú de cuenta permite cerrarla. Desde Configuración se puede cambiar el nombre y la contraseña; al cambiar la contraseña se cierran las demás sesiones. El correo no se puede modificar desde el panel.

El dueño puede administrar hasta cinco cuentas en total, incluida la propia, desde Equipo. Los dueños gestionan el equipo, los códigos QR y la carta; los empleados pueden gestionar la carta y su propia cuenta, pero no acceden al equipo ni a los QR. Cada integrante ingresa con su correo y contraseña; el dueño define una contraseña inicial y debe compartirla de forma privada. Al eliminar una cuenta se revocan sus sesiones. No se puede cambiar el rol ni eliminar la propia cuenta desde Equipo.

El panel admite hasta seis sesiones activas en total, sumando todas las cuentas y dispositivos. Para ingresar cuando se alcanza el límite, primero hay que cerrar una sesión o esperar a que venza; la carta pública no requiere sesión.

## Carta y dashboard

Los productos y las categorías se guardan en PostgreSQL. Desde el dashboard se pueden crear y editar, ordenar y destacar; los cambios se publican al guardarlos. La carta consulta los productos de la categoría seleccionada. Las fotos se pueden subir en formato JPG, PNG o WebP (hasta 5 MB) y se guardan en PostgreSQL; también se puede indicar una URL pública. Los datos de `src/menu.ts` se usan únicamente para la carga inicial opcional. La configuración de los QR se guarda en la base y los códigos se generan en el navegador. El QR de Wi-Fi contiene la contraseña de la red. Esta se guarda cifrada con una clave derivada de BETTER_AUTH_SECRET: conservá esa variable junto con las copias de seguridad; si la cambiás, no se podrá recuperar la configuración cifrada hasta restaurar la clave anterior.

Las migraciones de la carta se aplican automáticamente cuando arranca el contenedor de la aplicación.

El QR de la carta usa automáticamente el origen desde el que se abre el panel. En desarrollo apunta a `localhost` y no sirve para los teléfonos de los clientes. Al publicar el sitio, configurá `APP_ORIGIN` con el dominio HTTPS definitivo y descargá nuevamente el QR desde ese dominio; los QR descargados anteriormente conservan su dirección original.

## Validación

Con los servicios en ejecución y Node.js y pnpm instalados localmente, exportá temporalmente `TEST_AUTH_EMAIL` y `TEST_AUTH_PASSWORD` para correr `pnpm test:auth`. Para probar el flujo en navegador, instalá Chromium con `pnpm exec playwright install chromium` y ejecutá `pnpm test:auth:browser`. Borrá esas variables del entorno después de usarlas. Las pruebas solo aceptan orígenes locales.

Con PostgreSQL local activo y Chromium instalado, `pnpm test:menu` verifica la API y el flujo completo de la carta en un esquema temporal aislado, que se elimina al finalizar. `pnpm test:sessions` verifica el límite de sesiones en otro esquema aislado.

`pnpm build` verifica TypeScript y genera la aplicación y el servidor. En producción, `APP_ORIGIN` debe usar HTTPS y `pnpm start` sirve la aplicación y la API desde el mismo origen. Si se usa un proxy inverso, configurá `TRUST_PROXY_HOPS` únicamente con la cantidad de proxies confiables de la infraestructura. El límite de intentos usa memoria local: para múltiples instancias se necesita un almacén compartido.
