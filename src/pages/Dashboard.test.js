import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileScript, parse } from '@vue/compiler-sfc'
import { createRenderer, h, nextTick } from 'vue'
import { createServer } from 'vite'

test('fuel-only autos open costs and exports without schedule reminders', async () => {
  const profile = {
    profile_id: 1,
    user_id: 'user',
    use_maintenance_tracking: true,
    default_auto_id: 1,
  }
  globalThis.__dashboardTest = {
    profile: { currentProfile: profile, loadCurrentProfile: async () => profile },
    users: { currentUser: { user_id: 'user' } },
    service: {
      loadDashboardScheduleOptions: async () => [
        { schedule_id: 7, auto_id: 1, auto: { make: 'Scheduled' } },
        { schedule_id: null, auto_id: 2, auto: { make: 'Fuel only' } },
      ],
    },
  }
  const mocks = {
    '@/stores/service': 'export const useServiceStore = () => globalThis.__dashboardTest.service',
    '@/stores/users': 'export const useUsersStore = () => globalThis.__dashboardTest.users',
    '@/stores/profile': 'export const useProfileStore = () => globalThis.__dashboardTest.profile',
    '@/stores/schedule': 'export const templateAutoLabel = auto => auto.make',
    'vue-router': 'export const useRoute = () => globalThis.__dashboardTest.route || { query: {} }',
  }
  const server = await createServer({
    configFile: false,
    ssr: { noExternal: ['vue-router'] },
    server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    appType: 'custom',
    plugins: [
      {
        name: 'dashboard-test',
        enforce: 'pre',
        resolveId(id) {
          if (Object.hasOwn(mocks, id)) return `\0mock:${id}`
          if (id.startsWith('@/components/dashboard/')) return `\0component:${id}`
        },
        load(id) {
          if (id.startsWith('\0mock:')) return mocks[id.slice(6)]
          if (id.startsWith('\0component:')) {
            return `import { h } from 'vue'; export default { props: ['autoId', 'scheduleId'], render() { return h('${id.includes('CostsSummary') ? 'costs' : id.includes('ExportsList') ? 'exports' : 'reminders'}', { autoId: this.autoId, scheduleId: this.scheduleId }) } }`
          }
          if (id.replaceAll('\\', '/').endsWith('/src/pages/Dashboard.vue')) {
            const { descriptor } = parse(readFileSync(id, 'utf8'))
            return compileScript(descriptor, { id: 'dashboard-test', inlineTemplate: true }).content
          }
        },
      },
    ],
  })
  const renderer = createRenderer({
    createElement: (type) => ({ type, props: {}, children: [] }),
    createText: (text) => ({ type: 'text', text }),
    createComment: (text) => ({ type: 'comment', text }),
    setText: (node, text) => {
      node.text = text
    },
    setElementText: (node, text) => {
      node.children = [{ type: 'text', text }]
    },
    patchProp: (node, key, old, value) => {
      node.props[key] = value
    },
    insert(node, parent, anchor) {
      if (node.parent) {
        const index = node.parent.children.indexOf(node)
        if (index >= 0) node.parent.children.splice(index, 1)
      }
      node.parent = parent
      const index = anchor ? parent.children.indexOf(anchor) : -1
      if (index < 0) parent.children.push(node)
      else parent.children.splice(index, 0, node)
    },
    remove(node) {
      const index = node.parent?.children.indexOf(node) ?? -1
      if (index >= 0) node.parent.children.splice(index, 1)
    },
    parentNode: (node) => node.parent,
    nextSibling(node) {
      const siblings = node.parent?.children || []
      return siblings[siblings.indexOf(node) + 1] || null
    },
  })
  const root = { children: [] }
  let app
  try {
    const { default: Dashboard } = await server.ssrLoadModule('/src/pages/Dashboard.vue')
    app = renderer.createApp(Dashboard)
    app.component('q-page', {
      setup:
        (_, { slots }) =>
        () =>
          h('page', slots.default?.()),
    })
    app.component('q-select', {
      props: ['modelValue', 'options'],
      emits: ['update:modelValue'],
      setup:
        (props, { emit }) =>
        () =>
          h('select-test', {
            options: props.options,
            select: (value) => emit('update:modelValue', value),
          }),
    })
    app.component('q-btn', {
      props: ['label'],
      emits: ['click'],
      setup:
        (props, { emit }) =>
        () =>
          h('button', { label: props.label, click: () => emit('click') }),
    })
    app.mount(root)
    await new Promise((resolve) => setImmediate(resolve))
    await nextTick()
    const find = (type, label) => {
      const visit = (node) => {
        if (node.type === type && (!label || node.props?.label === label)) return node
        return node.children?.map(visit).find(Boolean)
      }
      return visit(root)
    }
    const select = find('select-test')
    assert.deepEqual(
      select.props.options.map((option) => option.value),
      ['schedule:7', 'auto:2'],
    )
    assert.equal(find('reminders').props.scheduleId, 7)
    select.props.select('schedule:7')
    await nextTick()
    assert.equal(find('reminders').props.scheduleId, 7)
    select.props.select('auto:2')
    await nextTick()
    assert.equal(find('costs').props.autoId, 2)
    assert.equal(find('button', 'Reminders'), undefined)
    find('button', 'Exports').props.click()
    await nextTick()
    assert.equal(find('exports').props.autoId, 2)

    select.props.select('schedule:7')
    await nextTick()
    find('button', 'Reminders').props.click()
    await nextTick()
    assert.equal(find('reminders').props.scheduleId, 7)

    const components = ['q-page', 'q-select', 'q-btn'].map((name) => [name, app.component(name)])
    app.unmount()
    globalThis.__dashboardTest.service.loadDashboardScheduleOptions = async () => [
      { schedule_id: null, auto_id: 2, auto: { make: 'Fuel only' } },
    ]
    app = renderer.createApp(Dashboard)
    for (const [name, component] of components) app.component(name, component)
    app.mount(root)
    await new Promise((resolve) => setImmediate(resolve))
    await nextTick()
    assert.equal(find('costs').props.autoId, 2)
    find('button', 'Exports').props.click()
    await nextTick()
    assert.equal(find('exports').props.autoId, 2)

    app.unmount()
    globalThis.__dashboardTest.route = { query: { section: 'reminders' } }
    globalThis.__dashboardTest.profile.currentProfile.default_auto_id = 2
    globalThis.__dashboardTest.service.loadDashboardScheduleOptions = async () => [
      { schedule_id: 7, auto_id: 1, auto: { make: 'Scheduled' } },
      { schedule_id: null, auto_id: 2, auto: { make: 'Fuel only' } },
    ]
    app = renderer.createApp(Dashboard)
    for (const [name, component] of components) app.component(name, component)
    app.mount(root)
    await new Promise((resolve) => setImmediate(resolve))
    await nextTick()
    assert.equal(find('reminders').props.scheduleId, 7)

    app.unmount()
    globalThis.__dashboardTest.route = { query: { section: 'costs' } }
    app = renderer.createApp(Dashboard)
    for (const [name, component] of components) app.component(name, component)
    app.mount(root)
    await new Promise((resolve) => setImmediate(resolve))
    await nextTick()
    assert.equal(find('costs').props.autoId, 2)
  } finally {
    app?.unmount()
    await server.close()
    delete globalThis.__dashboardTest
  }
})
