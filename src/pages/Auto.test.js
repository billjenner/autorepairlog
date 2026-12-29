import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { compileScript, parse } from '@vue/compiler-sfc'
import { createRenderer, h, nextTick, reactive } from 'vue'
import { createServer } from 'vite'

function createTestRenderer() {
  const renderer = createRenderer({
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
  return renderer
}

function find(node, predicate) {
  if (predicate(node)) return node
  for (const child of node.children || []) {
    const match = find(child, predicate)
    if (match) return match
  }
  return null
}

test('auto editing follows the current profile role', async () => {
  const rows = [
    {
      auto_id: 1, make: 'Owner', is_active: true, isTemplate: false,
      schedule: [
        { schedule_id: 1, service: [{ count: 0 }] },
        { schedule_id: 2, service: [{ count: 1 }] },
      ],
    },
    {
      auto_id: 2, make: 'Editor', is_active: true, isTemplate: false,
      schedule: [{ schedule_id: 3, service: [{ count: 0 }] }],
    },
    { auto_id: 3, make: 'Viewer', is_active: true, isTemplate: false, schedule: [] },
    { auto_id: 4, make: 'Template', is_active: true, isTemplate: true },
  ]
  let accessError = null
  const profile = { profile_id: 10, user_id: 'user', default_auto_id: 2, admin_level: 0 }
  const stores = {
    auto: reactive({
      auto: rows,
      loading: false,
      error: null,
      async loadAuto() {
        return this.auto
      },
      async createAuto() {
        const auto = { auto_id: 5, make: 'New', is_active: true, isTemplate: false }
        this.auto = [auto, ...this.auto]
        return auto
      },
    }),
    mileage: { fetchLatestRecord: async () => null },
    profile: reactive({
      currentProfile: null,
      async loadCurrentProfile() {
        await Promise.resolve()
        this.currentProfile = profile
        return this.currentProfile
      },
      setDefaultAutoIfMissing: async () => profile,
    }),
    users: reactive({ currentUser: { user_id: 'user' } }),
  }
  const client = {
    from(table) {
      assert.equal(table, 'profile_auto')
      return {
        select() {
          return this
        },
        eq(field, value) {
          assert.equal(field, 'profile_id')
          assert.equal(value, 10)
          return this
        },
        in() {
          return Promise.resolve({
            data: accessError
              ? null
              : [
                  { auto_id: 1, access_level: 'owner' },
                  { auto_id: 2, access_level: 'editor' },
                  { auto_id: 3, access_level: 'viewer' },
                  { auto_id: 4, access_level: 'owner' },
                ],
            error: accessError,
          })
        },
      }
    },
  }
  globalThis.__autoPageTest = { stores, client }
  const mocks = {
    '@/lib/supabase': 'export const supabase = globalThis.__autoPageTest.client',
    '@/stores/auto': 'export const useAutoStore = () => globalThis.__autoPageTest.stores.auto',
    '@/stores/mileage': 'export const useMileageStore = () => globalThis.__autoPageTest.stores.mileage',
    '@/stores/profile': 'export const useProfileStore = () => globalThis.__autoPageTest.stores.profile',
    '@/stores/users': 'export const useUsersStore = () => globalThis.__autoPageTest.stores.users',
    quasar: 'export const useQuasar = () => ({ notify() {} })',
    '../utils/notify': 'export const notifySuccess = () => {}',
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
    ssr: { noExternal: ['quasar'] },
    plugins: [
      {
        name: 'auto-page-test',
        enforce: 'pre',
        resolveId(id) {
          if (Object.hasOwn(mocks, id)) return `\0mock:${id}`
          const path = id.replaceAll('\\', '/')
          if (path.endsWith('/lib/supabase')) return '\0mock:@/lib/supabase'
          if (path.endsWith('/utils/notify')) return '\0mock:../utils/notify'
          for (const name of ['auto', 'mileage', 'profile', 'users']) {
            if (path.endsWith(`/stores/${name}`)) return `\0mock:@/stores/${name}`
          }
          if (path.endsWith('/components/AutoServiceDueBadges.vue')) return '\0mock:badges'
          if (path.includes('/components/') && path.endsWith('.vue')) return '\0mock:component'
        },
        load(id) {
          if (id === '\0mock:component') return 'export default { render() { return null } }'
          if (id === '\0mock:badges') return `import { h } from 'vue'; export default { render() { return h('badges-test') } }`
          if (id.startsWith('\0mock:')) return mocks[id.slice(6)]
          if (id.replaceAll('\\', '/').endsWith('/src/pages/Auto.vue')) {
            const { descriptor } = parse(readFileSync(id, 'utf8'))
            return compileScript(descriptor, { id: 'auto-page-test', inlineTemplate: true }).content
          }
        },
      },
    ],
  })

  const renderer = createTestRenderer()
  const root = { type: 'root', children: [] }
  let app
  try {
    const { default: Auto } = await server.ssrLoadModule('/src/pages/Auto.vue')
    function mountApp() {
      const instance = renderer.createApp(Auto, { embedded: true })
      const wrapper = { setup: (_, { slots }) => () => h('div', slots.default?.()) }
      for (const name of ['q-card', 'q-td', 'q-banner', 'q-dialog', 'q-card-section', 'q-card-actions']) {
        instance.component(name, wrapper)
      }
      instance.component('q-tr', { setup: (_, { slots }) => () => h('tr-test', slots.default?.()) })
      for (const name of ['q-input', 'q-file', 'q-radio', 'q-img', 'q-icon', 'q-toggle', 'q-tooltip']) {
        instance.component(name, { render: () => null })
      }
      instance.component('q-btn', {
        props: ['label', 'disable'],
        emits: ['click'],
        setup: (props, { emit }) => () =>
          h('button', {
            'data-label': props.label,
            disabled: props.disable,
            onClick: (event) => emit('click', event),
          }),
      })
      instance.component('q-form', {
        emits: ['submit'],
        setup: (_, { emit, slots }) => () =>
          h('form', { onSubmit: (event) => emit('submit', event) }, slots.default?.()),
      })
      instance.component('q-table', {
        props: ['rows', 'columns'],
        setup: (props, { slots }) => () =>
          h('div', props.rows.map((row) =>
            h('section', { 'data-id': row.auto_id }, slots.body({ row, cols: props.columns })),
          )),
      })
      instance.mount(root)
      return instance
    }
    app = mountApp()
    await new Promise((resolve) => setImmediate(resolve))
    await nextTick()

    const editButton = (id) => {
      const row = find(root, (node) => node.props?.['data-id'] === id)
      return find(row, (node) => node.props?.['data-label'] === 'Edit')
    }
    assert.equal(editButton(1).props.disabled, false)
    assert.equal(editButton(2).props.disabled, false)
    assert.equal(editButton(3).props.disabled, true)
    assert.equal(editButton(4).props.disabled, true)
    const tableRow = (id) => find(root, (node) => node.props?.['data-id'] === id)
    const highlighted = (id) =>
      tableRow(id)
        .children.find((node) => node.type === 'tr-test')
        .props.class?.includes('bg-secondary')
    assert.ok(highlighted(2))
    assert.ok(!highlighted(1))
    tableRow(1).children.find((node) => node.type === 'tr-test').props.onClick()
    await nextTick()
    stores.auto.auto = [...stores.auto.auto]
    await nextTick()
    assert.ok(highlighted(1))
    assert.ok(!highlighted(2))
    assert.equal(tableRow(1).children.filter((node) => node.type === 'tr-test').length, 2)
    assert.ok(find(tableRow(1), (node) => node.type === 'badges-test'))
    assert.equal(tableRow(2).children.filter((node) => node.type === 'tr-test').length, 1)
    assert.equal(find(tableRow(2), (node) => node.type === 'badges-test'), null)
    assert.equal(tableRow(3).children.filter((node) => node.type === 'tr-test').length, 1)
    assert.equal(find(tableRow(3), (node) => node.type === 'badges-test'), null)

    editButton(3).props.onClick({ stopPropagation() {} })
    assert.match(stores.auto.error, /do not have permission/i)
    assert.equal(find(root, (node) => node.type === 'form'), null)

    stores.profile.currentProfile.admin_level = 1
    await nextTick()
    assert.equal(editButton(3).props.disabled, true)
    assert.equal(editButton(4).props.disabled, false)
    stores.profile.currentProfile.admin_level = 0

    find(root, (node) => node.props?.['data-label'] === 'Add Auto').props.onClick({})
    await nextTick()
    find(root, (node) => node.type === 'form').props.onSubmit({ preventDefault() {} })
    await new Promise((resolve) => setImmediate(resolve))
    await nextTick()
    assert.equal(editButton(5).props.disabled, false)

    app.unmount()
    accessError = new Error('Permission lookup failed')
    profile.default_auto_id = 99
    stores.auto.auto = rows
    app = mountApp()
    await new Promise((resolve) => setImmediate(resolve))
    await nextTick()
    assert.ok(highlighted(1))
    assert.equal(editButton(1).props.disabled, true)
    assert.match(stores.auto.error, /Permission lookup failed/)
  } finally {
    app?.unmount()
    delete globalThis.__autoPageTest
    await server.close()
  }
})
