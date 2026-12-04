import 'dotenv/config'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer, type Server } from 'node:http'
import { test } from 'node:test'
import { Pool } from 'pg'
import { betterAuth } from 'better-auth'
const url = process.env.DATABASE_URL!
if (!url || !['localhost','127.0.0.1','::1','[::1]'].includes(new URL(url).hostname)) throw Error('Solo PostgreSQL local')
const root = new Pool({connectionString:url}); const schema = `twofactor_${randomUUID().replaceAll('-','')}`
test('activa por correo con seis sesiones y permite confiar en el dispositivo', {timeout:120000}, async () => {
 await root.query(`CREATE SCHEMA "${schema}"`)
 const messages: Array<{text:string}> = []; let mailStatus = 200
 const mail = createServer(async (req,res) => { const chunks:Buffer[]=[]; for await (const chunk of req) chunks.push(Buffer.from(chunk)); messages.push(JSON.parse(Buffer.concat(chunks).toString())); res.writeHead(mailStatus).end() }).listen(0,'127.0.0.1')
 await once(mail,'listening'); const address=mail.address(); assert.ok(address && typeof address !== 'string')
 const local=new URL(url); local.searchParams.set('options',`-c search_path=${schema}`); process.env.DATABASE_URL=local.toString(); process.env.APP_ORIGIN='http://localhost:5173'; process.env.NODE_ENV='test'; process.env.RESEND_API_KEY='test-key'; process.env.RESEND_FROM_EMAIL='Prueba <test@example.com>'; process.env.RESEND_TEST_ENDPOINT=`http://127.0.0.1:${address.port}/emails`
 let pool:Pool|undefined; let server:Server|undefined
 try {
  const authModule=await import('../server/auth.js'); pool=authModule.pool; const setup=authModule.createAuth(true)
  const {getMigrations}=await import('better-auth/db/migration'); const previous=betterAuth({...setup.options,plugins:[]})
  await (await getMigrations(previous.options)).runMigrations(); await (await import('../server/menu/menu-migration.js')).migrateMenu()
  const email='owner@example.com', password='temporary-password-123456'; const user=await previous.api.signUpEmail({body:{email,password,name:'Owner'}}); await pool.query('UPDATE "user" SET team_role=$1 WHERE id=$2',['owner',user.user.id])
  await (await getMigrations(setup.options)).runMigrations()
  assert.notEqual((await pool.query('SELECT "twoFactorEnabled" FROM "user" WHERE id=$1',[user.user.id])).rows[0].twoFactorEnabled,true)
  server=(await import('../server/app.js')).createApp().listen(0,'127.0.0.1'); await once(server,'listening'); const listen=server.address(); assert.ok(listen && typeof listen !== 'string'); const api=`http://127.0.0.1:${listen.port}`
  const post=(path:string,body:object,cookie?:string)=>fetch(`${api}${path}`,{method:'POST',headers:{Origin:process.env.APP_ORIGIN!,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(body)})
  const cookies:string[]=[]; for(let i=0;i<6;i++){const login=await post('/api/auth/sign-in/email',{email,password}); assert.equal(login.status,200);cookies.push(login.headers.getSetCookie().map(c=>c.split(';')[0]).join('; '))}
  assert.equal((await post('/api/admin/security/two-factor/send',{password:'incorrecta'},cookies[0])).status,400)
  assert.equal((await post('/api/auth/two-factor/enable',{password,method:'otp'},cookies[0])).status,404)
  assert.equal((await post('/api/admin/security/two-factor/send',{password},cookies[0])).status,200)
  const code=messages.at(-1)?.text.match(/\b\d{6}\b/)?.[0]; assert.ok(code)
  assert.equal((await post('/api/admin/security/two-factor/activate',{otp:code === '000000' ? '111111' : '000000'},cookies[0])).status,400)
  assert.equal((await post('/api/admin/security/two-factor/activate',{otp:code},cookies[0])).status,200)
  assert.equal((await pool.query('SELECT count(*)::int n FROM "session" WHERE "expiresAt">now()')).rows[0].n,6)
  assert.equal((await pool.query('SELECT "twoFactorEnabled" enabled FROM "user" WHERE id=$1',[user.user.id])).rows[0].enabled,true)
  await post('/api/auth/sign-out',{},cookies[0]); const challenge=await post('/api/auth/sign-in/email',{email,password}); assert.equal(challenge.status,200); assert.equal((await challenge.json()).twoFactorRedirect,true)
  const pending=challenge.headers.getSetCookie().map(c=>c.split(';')[0]).join('; '); assert.equal((await post('/api/auth/two-factor/send-otp',{},pending)).status,200)
  const loginCode=messages.at(-1)?.text.match(/\b\d{6}\b/)?.[0]; assert.ok(loginCode)
  assert.notEqual((await post('/api/auth/two-factor/verify-otp',{code:loginCode === '000000' ? '111111' : '000000',trustDevice:false},pending)).status,200)
  const verified=await post('/api/auth/two-factor/verify-otp',{code:loginCode,trustDevice:true},pending); assert.equal(verified.status,200)
  const setCookies=verified.headers.getSetCookie(); assert.ok(setCookies.some(c=>c.includes('trust_device')))
  const fullCookies=setCookies.filter(c=>!c.includes('Max-Age=0')).map(c=>c.split(';')[0]).join('; ')
  await post('/api/auth/sign-out',{},fullCookies)
  const trusted=setCookies.find(c=>c.includes('trust_device'))!.split(';')[0]
  const trustedLogin=await post('/api/auth/sign-in/email',{email,password},trusted)
  assert.equal(trustedLogin.status,200); assert.notEqual((await trustedLogin.json()).twoFactorRedirect,true)
  await post('/api/auth/sign-out',{},trustedLogin.headers.getSetCookie().map(c=>c.split(';')[0]).join('; '))
  const untrustedLogin=await post('/api/auth/sign-in/email',{email,password}); assert.equal((await untrustedLogin.clone().json()).twoFactorRedirect,true)
  const untrustedCookie=untrustedLogin.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ')
  mailStatus=503; assert.equal((await post('/api/auth/two-factor/send-otp',{},untrustedCookie)).status,503)
  await pool.query('DELETE FROM "session"')
  const employee=await setup.api.signUpEmail({body:{email:'employee@example.com',password,name:'Employee'}})
  const employeeLogin=await post('/api/auth/sign-in/email',{email:employee.user.email,password})
  const employeeCookie=employeeLogin.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ')
  assert.equal((await post('/api/admin/security/two-factor/send',{password},employeeCookie)).status,403)
 } finally { if(server) await new Promise<void>(resolve=>server!.close(()=>resolve())); if(pool) await pool.end(); await new Promise<void>(resolve=>mail.close(()=>resolve())); await root.query(`DROP SCHEMA "${schema}" CASCADE`); await root.end() }
})
