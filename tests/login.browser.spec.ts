import { test, expect } from '@playwright/test'

const email = process.env.TEST_AUTH_EMAIL
const password = process.env.TEST_AUTH_PASSWORD
if (!email || !password) throw new Error('Definí TEST_AUTH_EMAIL y TEST_AUTH_PASSWORD')
const testEmail: string = email
const testPassword: string = password
const origin = new URL(process.env.APP_ORIGIN ?? 'http://localhost:5173')
if (!['localhost', '127.0.0.1'].includes(origin.hostname)) throw new Error('Las pruebas solo se ejecutan en local')

for (const width of [1440, 390]) {
  test(`inicio y cierre de sesión en ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 })
    await page.goto('/dashboard')
    await page.waitForURL('**/login')
    await page.getByLabel('Correo electrónico').fill(testEmail)
    await page.getByLabel('Contraseña', { exact: true }).fill('contraseña-incorrecta')
    await page.getByRole('button', { name: 'Ingresar al sistema' }).click()
    await expect(page.getByRole('alert')).toBeVisible()
    await page.getByLabel('Contraseña', { exact: true }).fill(testPassword)
    await page.getByRole('button', { name: 'Ingresar al sistema' }).click()
    await page.waitForURL('**/dashboard')
    await expect(page.getByRole('heading', { name: 'Carta digital' })).toBeVisible()
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Carta digital' })).toBeVisible()
    await page.getByRole('button', { name: 'Abrir menú de cuenta' }).click()
    await expect(page.getByText(testEmail, { exact: true })).toBeVisible()
    if (width === 390) {
      await page.getByRole('menuitem', { name: 'Configuración' }).click()
      await expect(page.getByLabel('Correo electrónico')).toHaveValue(testEmail)
      await page.getByRole('button', { name: 'Cerrar sesión' }).click()
    } else {
      await page.getByRole('menuitem', { name: 'Cerrar sesión' }).click()
    }
    await page.waitForURL('**/login')
    await page.goto('/dashboard')
    await page.waitForURL('**/login')
  })
}
