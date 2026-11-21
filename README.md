# Il Dolce Giuliano

Interfaz inicial de la carta digital y acceso para el personal, creada con React, TypeScript, Vite y Tailwind CSS.

## Desarrollo

```bash
pnpm install
pnpm dev
```

La carta y sus precios son datos de ejemplo en `src/menu.ts`. La pantalla `/login` no autentica usuarios: la integración con Better Auth y el servidor todavía están pendientes. Para generar la versión de producción, ejecutar `pnpm build`. El servidor de producción debe redirigir las rutas de la aplicación a `index.html`.

## Vista previa del dashboard

Con `pnpm dev`, abrí `/dashboard` para probar la organización de la carta y la generación de códigos QR. Los cambios de productos, categorías, orden y destacados solo viven en la memoria de esa vista y se pierden al recargar; no modifican la carta pública. La vista no se incluye en producción y no sustituye la autenticación ni la persistencia pendientes. El QR de Wi-Fi contiene la contraseña de la red: compartilo únicamente con quienes deban conocerla.
