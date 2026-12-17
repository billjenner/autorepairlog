import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'
import { createServer } from 'vite'

test('registration uses a temporary session and preserves signed-out app state', async () => {
  const calls = []
  let signUpSession = true
  let profileError = null
  let signOutError = null
  const user = { id: 'new-user', email: 'new@example.invalid', identities: [{}] }
  const registrationClient = {
    auth: {
      async signUp(payload) {
        calls.push(['signUp', payload])
        return { data: { user, session: signUpSession ? { user } : null }, error: null }
      },
      async signOut(options) {
        calls.push(['signOut', options])
        return { error: signOutError }
      },
    },
    from(table) {
      calls.push(['from', table])
      return {
        upsert(payload) {
          calls.push(['upsert', payload])
          return {
            select() {
              return {
                async single() {
                  return { data: profileError ? null : { ...payload, profile_id: 7 }, error: profileError }
                },
              }
            },
          }
        },
      }
    },
  }
  globalThis.__usersRegistrationClient = registrationClient
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
    plugins: [
      {
        name: 'users-registration-test',
        enforce: 'pre',
        resolveId(id) {
          if (id.replaceAll('\\', '/').endsWith('/lib/supabase')) {
            return '\0users-registration-supabase'
          }
        },
        load(id) {
          if (id === '\0users-registration-supabase') {
            return `
              export const supabase = {}
              export const createRegistrationClient = () => globalThis.__usersRegistrationClient
            `
          }
        },
      },
    ],
  })

  try {
    const [{ useUsersStore }, { useProfileStore }] = await Promise.all([
      server.ssrLoadModule('/src/stores/users.js'),
      server.ssrLoadModule('/src/stores/profile.js'),
    ])
    setActivePinia(createPinia())
    const users = useUsersStore()
    const profiles = useProfileStore()
    const profile = { fname: 'New', lname: 'User' }

    const result = await users.registerUser(' NEW@EXAMPLE.INVALID ', 'password', profile)
    assert.equal(result.user_id, user.id)
    assert.equal(users.currentUser, null)
    assert.equal(profiles.currentProfile, null)
    assert.deepEqual(calls, [
      [
        'signUp',
        {
          email: 'new@example.invalid',
          password: 'password',
          options: { data: profile },
        },
      ],
      ['from', 'profile'],
      [
        'upsert',
        { user_id: user.id, fname: 'New', lname: 'User', email: 'new@example.invalid' },
      ],
      ['signOut', { scope: 'local' }],
    ])

    calls.length = 0
    signUpSession = false
    assert.equal(await users.registerUser(user.email, 'password', profile), null)
    assert.match(users.error, /check your email to confirm/i)
    assert.deepEqual(calls.map(([name]) => name), ['signUp'])
    assert.equal(users.currentUser, null)

    calls.length = 0
    signUpSession = true
    profileError = { message: 'profile denied' }
    assert.equal(await users.registerUser(user.email, 'password', profile), null)
    assert.match(users.error, /account created.*profile denied/i)
    assert.equal(calls.at(-1)[0], 'signOut')
    assert.equal(users.currentUser, null)

    profileError = null
    signOutError = { message: 'sign-out failed' }
    assert.equal(await users.registerUser(user.email, 'password', profile), null)
    assert.match(users.error, /account created.*sign-out failed/i)
    assert.equal(users.currentUser, null)
  } finally {
    delete globalThis.__usersRegistrationClient
    await server.close()
  }
})
