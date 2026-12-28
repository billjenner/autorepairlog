import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { compileScript, parse } from '@vue/compiler-sfc'
import { createRenderer, h } from 'vue'
import { createServer } from 'vite'

test("Let's Go chooses the first available destination", async () => {
  const state = {
    user: { currentUser: { user_id: 'user', email: 'user@example.com' } },
    profile: { currentProfile: { user_id: 'user', profile_id: 1 } },
    service: {},
    destinations: [],
    notifications: [],
  }
  globalThis.__homeTest = state
  const mocks = {
    'vue-router':
      'export const useRouter = () => ({ push: async path => globalThis.__homeTest.destinations.push(path) })',
    quasar:
      'export const useQuasar = () => ({ notify: message => globalThis.__homeTest.notifications.push(message) })',
    '@/stores/users': 'export const useUsersStore = () => globalThis.__homeTest.user',
    '@/stores/profile': 'export const useProfileStore = () => globalThis.__homeTest.profile',
    '@/stores/service': 'export const useServiceStore = () => globalThis.__homeTest.service',
  }
  const server = await createServer({
    configFile: false,
    ssr: { noExternal: ['vue-router', 'quasar'] },
    server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    appType: 'custom',
    plugins: [
      {
        name: 'home-test',
        enforce: 'pre',
        resolveId(id) {
          if (Object.hasOwn(mocks, id)) return `\0mock:${id}`
          if (id === '@/utils/navAvailability') return resolve('src/utils/navAvailability.js')
        },
        load(id) {
          if (id.startsWith('\0mock:')) return mocks[id.slice(6)]
          if (id.replaceAll('\\', '/').endsWith('/src/pages/Home.vue')) {
            const { descriptor } = parse(readFileSync(id, 'utf8'))
            return compileScript(descriptor, { id: 'home-test', inlineTemplate: true }).content
          }
        },
      },
    ],
  })
  const renderer = createRenderer({
    createElement: (type) => ({ type, children: [] }),
    createText: (text) => ({ text }),
    createComment: (text) => ({ text }),
    setText: (node, text) => {
      node.text = text
    },
    setElementText: (node, text) => {
      node.text = text
    },
    patchProp: (node, key, old, value) => {
      node[key] = value
    },
    insert: (node, parent) => {
      parent.children.push(node)
      node.parent = parent
    },
    remove: () => {},
    parentNode: (node) => node.parent,
    nextSibling: () => null,
  })
  let click
  let app
  try {
    const { default: Home } = await server.ssrLoadModule('/src/pages/Home.vue')
    app = renderer.createApp(Home)
    app.component('q-page', {
      setup:
        (_, { slots }) =>
        () =>
          h('page', slots.default?.()),
    })
    app.component('q-btn', {
      setup: (_, { attrs }) => {
        click = attrs.onClick
        return () => h('button')
      },
    })
    app.mount({ children: [] })

    const run = async (schedules, availability, profile = {}) => {
      state.destinations.length = 0
      state.notifications.length = 0
      Object.assign(state.profile.currentProfile, {
        use_maintenance_tracking: true,
        use_fuel_tracking: true,
        ...profile,
      })
      state.service.loadDashboardScheduleOptions = async () => schedules
      state.service.loadNavAvailability = async () => availability
      await click()
      return state.destinations[0]
    }

    const scheduled = [{ schedule_id: 1 }, { schedule_id: null }]
    assert.deepEqual(await run(scheduled, null), {
      path: '/dashboard',
      query: { section: 'reminders' },
    })
    assert.deepEqual(await run(scheduled, null, { use_maintenance_tracking: false }), {
      path: '/dashboard',
      query: { section: 'costs' },
    })
    assert.deepEqual(await run([{ schedule_id: null }], null), {
      path: '/dashboard',
      query: { section: 'costs' },
    })
    assert.equal(await run([], { hasAuto: true }), '/fuel-log')
    assert.equal(await run([], { hasAuto: true }, { use_fuel_tracking: false }), '/auto')
    assert.equal(await run([], { hasAuto: false }), '/auto')
    assert.equal(await run(null, null), undefined)
    assert.equal(state.notifications.length, 1)
    assert.equal(await run([], null), undefined)
    assert.equal(state.notifications.length, 1)
    state.user.currentUser = null
    assert.equal(await run([], null), '/auto')
  } finally {
    app?.unmount()
    await server.close()
    delete globalThis.__homeTest
  }
})
