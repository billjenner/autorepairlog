import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { compileScript, parse } from '@vue/compiler-sfc'
import { createRenderer, effectScope, h, nextTick, reactive, ref } from 'vue'
import { createServer } from 'vite'

function renderer() {
  return createRenderer({
    createElement: (type) => ({ type, props: {}, children: [] }),
    createText: (text) => ({ type: '#text', text }),
    createComment: (text) => ({ type: '#comment', text }),
    setText: (node, text) => (node.text = text),
    setElementText: (node, text) => (node.children = [{ type: '#text', text }]),
    patchProp: (node, key, _old, value) => (node.props[key] = value),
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
}

function find(node, predicate) {
  if (predicate(node)) return node
  for (const child of node.children || []) {
    const result = find(child, predicate)
    if (result) return result
  }
  return null
}

function fixtures(role, { admin = false, template = false, error = false } = {}) {
  const auto = { auto_id: 1, make: 'Test', isTemplate: template, is_active: true }
  const schedule = { schedule_id: 2, auto_id: 1, auto, service: [] }
  const service = { service_id: 3, schedule_id: 2, name: 'Oil' }
  const order = { service_order_id: 4, auto_id: 1, auto, shop_name: 'Shop' }
  const log = { service_log_id: 5, service_order_id: 4, name: 'Oil', service_order: order }
  const profile = {
    profile_id: 10,
    user_id: 'user',
    default_auto_id: 1,
    admin_level: admin ? 1 : 0,
  }
  const stores = {
    users: reactive({ currentUser: { user_id: 'user' } }),
    profile: reactive({ currentProfile: profile, loadCurrentProfile: async () => profile }),
    schedule: reactive({
      schedules: [schedule],
      templateAutos: [auto],
      templateSchedules: [],
      loading: false,
      error: null,
      async loadTemplateAutos() {},
      async loadSchedules() {},
      async loadTemplateSchedules() {},
      async loadServices() {
        return [service]
      },
    }),
    service: reactive({
      services: [service],
      scheduleOptions: [schedule],
      loading: false,
      error: null,
      async loadScheduleOptions() {},
      async loadServices() {},
    }),
    serviceOrder: reactive({
      serviceOrders: [order],
      autoOptions: [auto],
      loading: false,
      error: null,
      async loadAutoOptions() {},
      async loadServiceOrders() {},
    }),
    serviceLog: reactive({
      serviceLogs: [log],
      orderOptions: [order],
      loading: false,
      error: null,
      async loadOrderOptions() {},
      async loadServiceLogs() {},
      async fetchLogCountsForOrders() {
        return {}
      },
      async fetchLogsForOrder() {
        return []
      },
    }),
    mileage: reactive({ error: null }),
  }
  const notifications = []
  const client = {
    from(table) {
      assert.equal(table, 'profile_auto')
      return {
        select() {
          return this
        },
        eq(field, id) {
          assert.equal(field, 'profile_id')
          assert.equal(id, 10)
          return this
        },
        in(field, ids) {
          assert.equal(field, 'auto_id')
          assert.deepEqual(ids, ['1'])
          return Promise.resolve({
            data: role ? [{ auto_id: 1, access_level: role }] : [],
            error: error ? new Error('lookup failed') : null,
          })
        },
      }
    },
  }
  return { stores, notifications, client }
}

test('schedule and service edit actions follow auto access', async () => {
  const mocks = {
    '@/lib/supabase':
      'export const supabase = { from: (...args) => globalThis.__editActions.client.from(...args) }',
    '@/stores/users': 'export const useUsersStore = () => globalThis.__editActions.stores.users',
    '@/stores/profile':
      'export const useProfileStore = () => globalThis.__editActions.stores.profile',
    '@/stores/schedule':
      'export const useScheduleStore = () => globalThis.__editActions.stores.schedule; export const templateAutoLabel = () => "Auto"',
    '@/stores/service':
      'export const useServiceStore = () => globalThis.__editActions.stores.service',
    '@/stores/serviceOrder':
      'export const useServiceOrderStore = () => globalThis.__editActions.stores.serviceOrder',
    '@/stores/serviceLog':
      'export const useServiceLogStore = () => globalThis.__editActions.stores.serviceLog',
    '@/stores/mileage':
      'export const useMileageStore = () => globalThis.__editActions.stores.mileage',
    '@/utils/rules': 'export const predictFutureServices = async () => []',
    '../utils/serviceOrderNames':
      'export const fetchServiceOrderNames = async () => ({ shops: [], mechanics: [] }); export const distinctServiceOrderNames = () => []',
    quasar:
      'export const useQuasar = () => ({ notify: (message) => globalThis.__editActions.notifications.push(message) })',
    'vue-router': 'export const useRoute = () => ({ query: {} })',
  }
  const server = await createServer({
    configFile: false,
    envDir: false,
    define: {
      'import.meta.env.VITE_SUPABASE_URL': '""',
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': '""',
      'import.meta.env.VITE_SUPABASE_ANON_KEY': '""',
    },
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
    resolve: { alias: { '@': resolve('src') } },
    ssr: { noExternal: ['quasar', 'vue-router'] },
    plugins: [
      {
        name: 'edit-action-test',
        enforce: 'pre',
        resolveId(id) {
          if (Object.hasOwn(mocks, id)) return `\0mock:${id}`
          const path = id.replaceAll('\\', '/')
          if (path.endsWith('/lib/supabase')) return '\0mock:@/lib/supabase'
          if (path.endsWith('/utils/serviceOrderNames')) return '\0mock:../utils/serviceOrderNames'
          if (path.endsWith('/utils/rules')) return '\0mock:@/utils/rules'
          for (const name of [
            'users',
            'profile',
            'schedule',
            'service',
            'serviceOrder',
            'serviceLog',
            'mileage',
          ]) {
            if (path.endsWith(`/stores/${name}`)) return `\0mock:@/stores/${name}`
          }
          if (path.includes('/components/') && path.endsWith('.vue')) return '\0mock:component'
        },
        load(id) {
          if (id === '\0mock:component') return 'export default { render() { return null } }'
          if (id.startsWith('\0mock:')) return mocks[id.slice(6)]
          if (
            /\/src\/pages\/(Schedule|Service|ServiceOrder|ServiceLog)\.vue$/.test(
              id.replaceAll('\\', '/'),
            )
          ) {
            const { descriptor } = parse(readFileSync(id, 'utf8'))
            return compileScript(descriptor, { id: 'edit-action-test', inlineTemplate: true })
              .content
          }
        },
      },
    ],
  })
  const scenarios = [
    { role: 'viewer', disabled: true },
    { role: 'editor', disabled: false },
    { role: 'owner', disabled: false },
    { role: 'viewer', admin: true, disabled: true },
    { role: null, admin: true, disabled: false },
    { role: null, disabled: true },
    { role: 'owner', template: true, disabled: true },
    { role: 'owner', template: true, admin: true, disabled: false },
    { role: 'owner', error: true, disabled: true },
  ]
  try {
    for (const page of ['Schedule', 'Service', 'ServiceOrder', 'ServiceLog']) {
      const { default: component } = await server.ssrLoadModule(`/src/pages/${page}.vue`)
      for (const scenario of scenarios) {
        globalThis.__editActions = fixtures(scenario.role, scenario)
        const root = { type: 'root', children: [] }
        const app = renderer().createApp(component)
        const wrapper = {
          setup:
            (_, { slots }) =>
            () =>
              h('div', slots.default?.()),
        }
        for (const name of [
          'q-page',
          'q-card',
          'q-card-actions',
          'q-card-section',
          'q-td',
          'q-banner',
          'q-expansion-item',
          'q-item',
          'q-item-label',
          'q-item-section',
        ]) {
          app.component(name, wrapper)
        }
        for (const name of [
          'q-input',
          'q-select',
          'q-file',
          'q-icon',
          'q-toggle',
          'q-tooltip',
          'q-dialog',
        ]) {
          app.component(name, { render: () => null })
        }
        app.component('q-form', {
          emits: ['submit'],
          setup:
            (_, { slots, emit }) =>
            () =>
              h('form', { onSubmit: (event) => emit('submit', event) }, slots.default?.()),
        })
        app.component('q-btn', {
          props: ['label', 'disable'],
          emits: ['click'],
          setup:
            (props, { emit }) =>
            () =>
              h('button', {
                'data-label': props.label,
                disabled: props.disable,
                onClick: () => emit('click'),
              }),
        })
        app.component('q-table', {
          props: ['rows'],
          setup:
            (props, { slots }) =>
            () =>
              h(
                'div',
                (props.rows || []).map((row) =>
                  h('section', { 'data-row': true }, slots['body-cell-actions']?.({ row })),
                ),
              ),
        })
        app.directive('close-popup', {})
        app.mount(root)
        await new Promise((resolve) => setImmediate(resolve))
        await nextTick()
        const row = find(root, (node) => node.props?.['data-row'])
        assert.ok(row, `${page} row is visible`)
        const button = find(row, (node) =>
          page === 'Schedule'
            ? node.props?.['data-label']?.startsWith('Last service Dates')
            : node.props?.['data-label'] === 'Edit',
        )
        assert.ok(button, `${page} edit button exists`)
        assert.equal(
          Boolean(button.props.disabled),
          scenario.disabled,
          `${page}: ${JSON.stringify(scenario)}`,
        )
        if (scenario.role === 'viewer' && !scenario.admin) {
          button.props.onClick()
          await nextTick()
          assert.match(globalThis.__editActions.notifications.at(-1)?.message || '', /permission/i)
          assert.equal(
            find(root, (node) => node.type === 'form'),
            null,
          )
        }
        if (
          page !== 'Schedule' &&
          scenario.role === 'owner' &&
          !scenario.template &&
          !scenario.error
        ) {
          button.props.onClick()
          await nextTick()
          const form = find(root, (node) => node.type === 'form')
          assert.ok(form, `${page} edit form is visible`)
          globalThis.__editActions.stores.users.currentUser = null
          form.props.onSubmit({ preventDefault() {} })
          await nextTick()
          assert.match(globalThis.__editActions.notifications.at(-1)?.message || '', /permission/i)
        }
        if (scenario.error) {
          assert.ok(
            find(root, (node) => node.text?.includes('Unable to load auto access: lookup failed')),
          )
        }
        app.unmount()
      }
    }

    const { useAutoEditAccess } = await server.ssrLoadModule(
      '/src/composables/useAutoEditAccess.js',
    )
    const state = fixtures('owner')
    const requests = []
    state.client.from = () => ({
      select() {
        return this
      },
      eq(_field, id) {
        this.profileId = id
        return this
      },
      in() {
        return new Promise((resolve) => requests.push({ profileId: this.profileId, resolve }))
      },
    })
    globalThis.__editActions = state
    const scope = effectScope()
    const access = scope.run(() => useAutoEditAccess(ref([1])))
    const auto = { auto_id: 1, isTemplate: false }
    assert.equal(access.canEditAuto(auto), false)
    state.stores.users.currentUser = { user_id: 'other' }
    assert.equal(access.canEditAuto(auto), false)
    state.stores.profile.currentProfile = { profile_id: 11, user_id: 'other', admin_level: 0 }
    assert.deepEqual(
      requests.map((request) => request.profileId),
      [10, 11],
    )
    requests[1].resolve({ data: [{ auto_id: 1, access_level: 'viewer' }], error: null })
    await nextTick()
    requests[0].resolve({ data: [{ auto_id: 1, access_level: 'owner' }], error: null })
    await nextTick()
    assert.equal(access.canEditAuto(auto), false)
    scope.stop()
  } finally {
    await server.close()
    delete globalThis.__editActions
  }
})
