import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

test('registration session is isolated from the app session', async () => {
  const originalFetch = globalThis.fetch
  const requests = []
  globalThis.fetch = async (url) => {
    requests.push(String(url))
    if (String(url).includes('/signup')) {
      return Response.json({
        access_token: 'temporary-access-token',
        refresh_token: 'temporary-refresh-token',
        token_type: 'bearer',
        expires_in: 3600,
        user: { id: 'new-user', email: 'new@example.invalid' },
      })
    }
    if (String(url).includes('/logout')) return new Response(null, { status: 204 })
    throw new Error(`Unexpected request: ${url}`)
  }
  const server = await createServer({
    configFile: false,
    envDir: false,
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify('http://127.0.0.1:12345'),
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify('test-key'),
    },
  })

  try {
    const { supabase, createRegistrationClient } = await server.ssrLoadModule('/src/lib/supabase.js')
    const registration = createRegistrationClient()
    const { data, error } = await registration.auth.signUp({
      email: 'new@example.invalid',
      password: 'password',
    })
    assert.equal(error, null)
    assert.equal(data.session.user.id, 'new-user')
    assert.equal((await registration.auth.getSession()).data.session.user.id, 'new-user')
    assert.equal((await supabase.auth.getSession()).data.session, null)
    assert.equal((await registration.auth.signOut({ scope: 'local' })).error, null)
    assert.equal((await registration.auth.getSession()).data.session, null)
    assert.equal((await supabase.auth.getSession()).data.session, null)
    assert.equal(requests.length, 2)
  } finally {
    globalThis.fetch = originalFetch
    await server.close()
  }
})
