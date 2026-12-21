import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileScript, parse } from '@vue/compiler-sfc'
import { createRenderer, h, nextTick, reactive } from 'vue'
import { createServer } from 'vite'

test('schedule descriptions and expansion follow the selected auto', async () => {
  globalThis.__scheduleLabelTest = reactive({
    schedules: [],
    templateSchedules: [],
    templateAutos: [{ auto_id: 2, year: 2001, make: 'Ford', model: 'Focus', color: 'Red' }],
  })
  const mocks = {
    quasar: 'export const useQuasar = () => ({})',
    'vue-router': 'export const useRoute = () => ({ query: {} })',
    '@/composables/useAutoEditAccess':
      'export const useAutoEditAccess = () => ({ canEditAuto: () => true, accessError: null })',
    '@/stores/schedule':
      'export const useScheduleStore = () => globalThis.__scheduleLabelTest; export const templateAutoLabel = () => "unchanged"',
    '@/stores/users': 'export const useUsersStore = () => ({ currentUser: null })',
    '@/stores/profile': 'export const useProfileStore = () => ({})',
    '../utils/notify': 'export const notifySuccess = () => {}',
    '@/utils/lastServiceCompletion': 'export const lastServiceCompletion = () => ({})',
  }
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    appType: 'custom',
    ssr: { noExternal: ['quasar', 'vue-router'] },
    plugins: [
      {
        name: 'schedule-label-test',
        enforce: 'pre',
        resolveId(id) {
          if (Object.hasOwn(mocks, id)) return `\0mock:${id}`
          if (id.startsWith('@/components/')) return '\0mock:component'
        },
        load(id) {
          if (id === '\0mock:component') return 'export default {}'
          if (id.startsWith('\0mock:')) return mocks[id.slice(6)]
          if (id.replaceAll('\\', '/').endsWith('/src/pages/Schedule.vue')) {
            const { descriptor } = parse(readFileSync(id, 'utf8'))
            return compileScript(descriptor, { id: 'schedule-label-test' }).content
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
    insert(node, parent) {
      parent.children.push(node)
    },
    remove: () => {},
    parentNode: () => null,
    nextSibling: () => null,
  })
  let app
  try {
    const { default: Schedule } = await server.ssrLoadModule('/src/pages/Schedule.vue')
    Schedule.render = function (_ctx, _cache, _props, setup) {
      return h('labels', [
        h(
          'label',
          setup.autoDescription({
            auto: { year: 1995, make: 'Mazda', model: 'Protoje', color: 'Beige' },
          }),
        ),
        h('label', setup.autoDescription({ auto_id: 2 })),
        h('label', setup.autoDescription({ auto: { make: 'Mazda' } })),
        h('label', setup.autoDescription({ auto_id: 3 })),
      ])
    }
    const root = { children: [] }
    app = renderer.createApp(Schedule)
    app.mount(root)
    assert.deepEqual(
      root.children[0].children.map((node) => node.text),
      ['Mazda Protoje', 'Ford Focus', 'Mazda', '—'],
    )
    const setup = app._instance.setupState
    globalThis.__scheduleLabelTest.schedules = [{ auto_id: 8 }]
    setup.scheduleExpanded = false
    setup.form.auto_id = 7
    await nextTick()
    assert.equal(setup.scheduleExpanded, true)

    setup.scheduleExpanded = false
    setup.form.auto_id = 8
    await nextTick()
    assert.equal(setup.scheduleExpanded, false)

    setup.form.auto_id = 9
    await nextTick()
    assert.equal(setup.scheduleExpanded, true)
    setup.scheduleExpanded = false
    await nextTick()
    assert.equal(setup.scheduleExpanded, false)

    setup.scheduleDataLoaded = false
    setup.form.auto_id = 10
    await nextTick()
    assert.equal(setup.scheduleExpanded, false)
    setup.scheduleDataLoaded = true
    await nextTick()
    assert.equal(setup.scheduleExpanded, true)

    setup.scheduleStore = globalThis.__scheduleLabelTest
    setup.form.auto_id = null
    await nextTick()
    assert.equal(setup.hasScheduleForSelectedAuto, false)
    assert.deepEqual(setup.visibleSchedules, [])

    globalThis.__scheduleLabelTest.schedules = [
      { schedule_id: 41, auto_id: 8, service: [{ count: 1 }] },
    ]
    setup.form.auto_id = 8
    await nextTick()
    assert.equal(setup.hasScheduleForSelectedAuto, true)
    assert.deepEqual(setup.visibleSchedules, globalThis.__scheduleLabelTest.schedules)

    setup.openServices({ schedule_id: 99, service: [{ count: 9 }] })
    assert.equal(setup.servicesDialogOpen, false)
    assert.deepEqual(setup.servicesForDialog, [])

    setup.openServices(globalThis.__scheduleLabelTest.schedules[0])
    assert.equal(setup.servicesDialogOpen, true)
    assert.deepEqual(setup.servicesForDialog, [{ count: 1 }])

    setup.form.auto_id = 9
    await nextTick()
    assert.equal(setup.hasScheduleForSelectedAuto, false)
    assert.equal(setup.servicesDialogOpen, false)

    setup.scheduleExpanded = false
    setup.form.auto_id = null
    await nextTick()
    assert.equal(setup.scheduleExpanded, false)

    globalThis.__scheduleLabelTest.error = 'Unable to load schedules'
    setup.form.auto_id = 11
    await nextTick()
    assert.equal(setup.scheduleExpanded, false)
  } finally {
    app?.unmount()
    await server.close()
    delete globalThis.__scheduleLabelTest
  }
})
