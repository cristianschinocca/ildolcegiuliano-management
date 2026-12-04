import 'dotenv/config'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { test } from 'node:test'

test('envía el código de acceso y comunica fallas de Resend', async () => {
  let responseStatus = 200
  const messages: Array<{ subject: string; text: string; html: string }> = []
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = []
    for await (const chunk of request) chunks.push(Buffer.from(chunk))
    messages.push(JSON.parse(Buffer.concat(chunks).toString()))
    response.writeHead(responseStatus).end()
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  process.env.NODE_ENV = 'test'
  process.env.RESEND_API_KEY = 'test-key'
  process.env.RESEND_FROM_EMAIL = 'Prueba <test@example.com>'
  process.env.RESEND_TEST_ENDPOINT = `http://127.0.0.1:${address.port}/emails`
  try {
    const { sendLoginCode } = await import('../server/mailer.js')
    await sendLoginCode('owner@example.com', '123456')
    assert.match(messages[0].subject, /ingreso/)
    assert.match(messages[0].html, /123456/)
    assert.match(messages[0].text, /123456/)
    assert.doesNotMatch(messages[0].html, /cambiar la contraseña de tu cuenta/)
    await assert.rejects(sendLoginCode('owner@example.com', 'invalid'))
    responseStatus = 503
    await assert.rejects(sendLoginCode('owner@example.com', '123456'))
  } finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())) }
})
