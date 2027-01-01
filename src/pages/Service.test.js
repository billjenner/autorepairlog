import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileScript, parse } from '@vue/compiler-sfc'
import { createRenderer, h, nextTick, reactive } from 'vue'
import { createServer } from 'vite'

test('service links select the vehicle, schedule, and search on initial and same-page navigation', async () => {
  globalThis.__serviceNavigationTest = reactive({
    route: { query: { autoId: '2', serviceId: '22', search: 'Brake & rotor' } },
    store: {
      services: [
        { service_id: 11, schedule_id: 1, name: 'Oil' },
        { service_id: 22, schedule_id: 3, name: 'Brake & rotor' },
        { service_id: 23, schedule_id: 2, name: 'Tires' },
      ],
      scheduleOptions: [
        { schedule_id: 1, auto_id: 1 },
        { schedule_id: 2, auto_id: 2 },
        { schedule_id: 3, auto_id: 2 },
      ],
      loadScheduleOptions: async () => {},
      loadServices: async () => {},
    },
  })
  const mocks = {
    quasar: 'export const useQuasar = () => ({})',
    'vue-router': 'export const useRoute = () => globalThis.__serviceNavigationTest.route',
    '@/composables/useAutoEditAccess':
      'export const useAutoEditAccess = () => ({ canEditAuto: () => true, accessError: null })',
    '@/stores/service':
      'export const useServiceStore = () => globalThis.__serviceNavigationTest.store',
    '@/stores/schedule': 'export const templateAutoLabel = () => "Auto"',
    '@/utils/rules': 'export const predictFutureServices = async () => []',
    '@/stores/users': 'export const useUsersStore = () => ({ currentUser: { user_id: 1 } })',
    '@/stores/profile':
      'export const useProfileStore = () => ({ loadCurrentProfile: async () => ({ profile_id: 1, default_auto_id: 1 }) })',
    '@/lib/supabase': 'export const supabase = null',
    '@/utils/fetchAllPages': 'export const fetchAllPages = async () => []',
    '@/utils/notesText': 'export const notesText = (value) => value || ""',
    '@/utils/uncategorizedServiceOrders':
      'export const serviceOrderNoteRows = () => []; export const uncategorizedServiceLogRows = () => []; export const uncategorizedServiceOrders = () => []',
    '../utils/notify': 'export const notifySuccess = () => {}',
  }
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    appType: 'custom',
    ssr: { noExternal: ['quasar', 'vue-router'] },
    plugins: [
      {
        name: 'service-navigation-test',
        enforce: 'pre',
        resolveId(id) {
          if (Object.hasOwn(mocks, id)) return `\0mock:${id}`
          if (id.startsWith('@/components/')) return '\0mock:component'
        },
        load(id) {
          if (id === '\0mock:component') return 'export default {}'
          if (id.startsWith('\0mock:')) return mocks[id.slice(6)]
          if (id.replaceAll('\\', '/').endsWith('/src/pages/Service.vue')) {
            const { descriptor } = parse(readFileSync(id, 'utf8'))
            return compileScript(descriptor, { id: 'service-navigation-test' }).content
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
    patchProp: () => {},
    insert: (node, parent) => parent.children.push(node),
    remove: () => {},
    parentNode: () => null,
    nextSibling: () => null,
  })
  let app
  try {
    const { default: Service } = await server.ssrLoadModule('/src/pages/Service.vue')
    Service.render = () => h('div')
    app = renderer.createApp(Service)
    app.mount({ children: [] })
    await new Promise((done) => setImmediate(done))
    await nextTick()
    const setup = app._instance.setupState
    assert.equal(setup.selectedScheduleId, 3)
    assert.equal(setup.searchText, 'Brake & rotor')
    assert.deepEqual(
      setup.visibleServices.map((service) => service.service_id),
      [22],
    )

    setup.searchText = 'different search'
    setup.applyServiceNavigation({ autoId: 2, serviceId: 22, search: 'Brake & rotor' })
    assert.equal(setup.searchText, 'Brake & rotor')
    assert.equal(setup.selectedScheduleId, 3)

    globalThis.__serviceNavigationTest.route.query = { autoId: '1', serviceId: '11', search: 'Oil' }
    await nextTick()
    assert.equal(setup.selectedScheduleId, 1)
    assert.equal(setup.searchText, 'Oil')
    assert.deepEqual(
      setup.visibleServices.map((service) => service.service_id),
      [11],
    )
  } finally {
    app?.unmount()
    await server.close()
    delete globalThis.__serviceNavigationTest
  }
})
