import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileScript, parse } from '@vue/compiler-sfc'
import { createServer } from 'vite'

test('registration requires matching password confirmation', async () => {
  const calls = []
  const routes = []
  let registrationResult = null
  globalThis.__createLoginTest = {
    registerUser: async (...args) => {
      calls.push(args)
      return registrationResult
    },
    push: (path) => routes.push(path),
    error: 'Registration failed',
  }
  const mocks = {
    'vue-router': 'export const useRouter = () => ({ push: globalThis.__createLoginTest.push })',
    quasar: 'export const useQuasar = () => ({})',
    '@/stores/users': 'export const useUsersStore = () => globalThis.__createLoginTest',
    '@/stores/profile': 'export const useProfileStore = () => ({})',
    '../utils/notify': 'export const notifySuccess = () => {}',
  }
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
    ssr: { noExternal: ['quasar', 'vue-router'] },
    plugins: [
      {
        name: 'create-login-test',
        enforce: 'pre',
        resolveId(id) {
          if (Object.hasOwn(mocks, id)) return `\0mock:${id}`
        },
        load(id) {
          if (id.startsWith('\0mock:')) return mocks[id.slice(6)]
          if (id.replaceAll('\\', '/').endsWith('/src/pages/CreateLogin.vue')) {
            const { descriptor } = parse(readFileSync(id, 'utf8'))
            return compileScript(descriptor, { id: 'create-login-test' }).content
          }
        },
      },
    ],
  })

  try {
    const { default: CreateLogin } = await server.ssrLoadModule('/src/pages/CreateLogin.vue')
    const form = CreateLogin.setup({}, { expose() {} })
    form.fname.value = 'Test'
    form.lname.value = 'User'
    form.email.value = 'test@example.invalid'
    form.password.value = 'password'

    await form.handleSubmit()
    assert.equal(calls.length, 0)
    assert.equal(form.message.value, 'Please enter matching passwords.')

    form.confirmPassword.value = 'different'
    await form.handleSubmit()
    assert.equal(calls.length, 0)

    form.confirmPassword.value = 'password'
    form.password.value = 'changed'
    await form.handleSubmit()
    assert.equal(calls.length, 0)

    form.password.value = 'password'
    await form.handleSubmit()
    assert.deepEqual(calls, [
      ['test@example.invalid', 'password', { fname: 'Test', lname: 'User' }],
    ])

    registrationResult = { user_id: 'new-user', email: 'test@example.invalid' }
    await form.handleSubmit()
    assert.equal(form.message.value, 'User created for test@example.invalid. Please log in.')
    await new Promise((resolve) => setTimeout(resolve, 2100))
    assert.deepEqual(routes, ['/login'])
  } finally {
    delete globalThis.__createLoginTest
    await server.close()
  }
})
