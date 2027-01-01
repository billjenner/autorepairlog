import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createRenderer, h, nextTick, reactive } from 'vue'
import { compileScript, parse } from '@vue/compiler-sfc'
import { createServer } from 'vite'

test('nonempty badges open reusable service details with matching vehicle history', async () => {
  const requests = []
  const now = new Date()
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  const futureDate = (days) => new Date(today + days * 86400000).toISOString().slice(0, 10)
  globalThis.__dueDialogTest = {
    predict: async () => [
      {
        auto_id: 1,
        services: [
          { service_id: 1, name: 'Oil', next_date: '2000-01-01', next_miles: 10000 },
          { service_id: 2, name: 'Tires', next_date: '2000-01-01' },
          { service_id: 4, name: 'Deferred overdue', next_date: '2000-01-01', is_deferred: true },
          { service_id: 5, name: 'Deferred 30', next_date: futureDate(15), is_deferred: true },
          { service_id: 6, name: 'Deferred 90', next_date: futureDate(60), is_deferred: true },
          { service_id: 7, name: 'Deferred year', next_date: futureDate(180), is_deferred: true },
        ],
      },
      { auto_id: 2, services: [{ service_id: 3, name: 'Brakes', next_date: '2000-01-01' }] },
    ],
    fetch: (autoId, names) =>
      new Promise((resolve, reject) => requests.push({ autoId, names, resolve, reject })),
  }
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    plugins: [
      {
        name: 'due-dialog-test',
        enforce: 'pre',
        resolveId(id) {
          if (id === '@/components/AutoServiceDueDialog.vue') {
            return resolve('src/components/AutoServiceDueDialog.vue')
          }
          if (
            [
              '@/utils/rules',
              '@/utils/serviceHistory',
              '@/components/ServiceLogDetailsDialog.vue',
            ].includes(id)
          ) {
            return `\0mock:${id}`
          }
        },
        load(id) {
          const path = id.replaceAll('\\', '/')
          if (
            path.endsWith('/AutoServiceDueBadges.vue') ||
            path.endsWith('/AutoServiceDueDialog.vue')
          ) {
            const { descriptor } = parse(readFileSync(id, 'utf8'))
            return compileScript(descriptor, { id: path, inlineTemplate: true }).content
          }
          if (id === '\0mock:@/utils/rules') {
            return 'export const predictFutureServices = (...args) => globalThis.__dueDialogTest.predict(...args)'
          }
          if (id === '\0mock:@/utils/serviceHistory') {
            return 'export const fetchServiceHistory = (...args) => globalThis.__dueDialogTest.fetch(...args)'
          }
          if (id === '\0mock:@/components/ServiceLogDetailsDialog.vue') {
            return 'export default { render() { return null } }'
          }
        },
      },
    ],
  })
  const renderer = createRenderer({
    createElement: (type) => ({ type, children: [] }),
    createText: (text) => ({ type: 'text', text }),
    createComment: (text) => ({ type: 'comment', text }),
    setText: (node, text) => {
      node.text = text
    },
    setElementText: (node, text) => {
      node.children = [{ type: 'text', text }]
    },
    patchProp: (node, key, old, value) => {
      node[key] = value
    },
    insert(node, parent, anchor) {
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

  try {
    const { default: Badges } = await server.ssrLoadModule(
      '/src/components/AutoServiceDueBadges.vue',
    )
    const state = reactive({ autoId: 1 })
    const root = { children: [] }
    const app = renderer.createApp({
      render: () => h(Badges, { profileId: 1, autoId: state.autoId }),
    })
    for (const name of [
      'q-card',
      'q-card-section',
      'q-list',
      'q-item',
      'q-item-section',
      'q-item-label',
      'q-card-actions',
      'q-btn',
      'q-banner',
    ]) {
      app.component(name, {
        render() {
          return h('div', this.$attrs, this.$slots.default?.())
        },
      })
    }
    app.component('q-dialog', {
      props: ['modelValue'],
      emits: ['update:modelValue'],
      render() {
        return this.modelValue
          ? h(
              'dialog',
              { onClose: () => this.$emit('update:modelValue', false) },
              this.$slots.default?.(),
            )
          : null
      },
    })
    app.component('q-badge', {
      props: ['label'],
      render() {
        return h('badge', { ...this.$attrs, label: this.label })
      },
    })
    app.directive('close-popup', {})
    app.mount(root)
    const flush = async () => {
      await new Promise((done) => setImmediate(done))
      await nextTick()
    }
    const nodes = () => {
      const all = []
      const visit = (node) => {
        all.push(node)
        node.children?.forEach(visit)
      }
      visit(root)
      return all
    }
    const text = () =>
      nodes()
        .filter((node) => node.type === 'text')
        .map((node) => node.text)
        .join(' ')
    await flush()
    let badges = nodes().filter((node) => node.type === 'badge')
    assert.deepEqual(
      badges.map((badge) => badge.label),
      ['Overdue (2)', '30 days (0)', '90 days (0)', '1 year (0)'],
    )
    badges[1].onClick()
    await nextTick()
    assert.equal(requests.length, 0)
    badges[0].onClick()
    await nextTick()
    assert.deepEqual(requests[0].names, ['Oil', 'Tires'])
    assert.equal(requests[0].autoId, 1)
    assert.match(text(), /Loading service history/)
    requests[0].resolve([
      {
        service_log_id: 1,
        name: 'Oil',
        service_date: '2024-01-02',
        service_miles: 5000,
        total_cost: 25,
      },
      { service_log_id: 2, name: 'Other', service_date: '2024-02-02' },
    ])
    await flush()
    assert.match(text(), /2024-01-02/)
    assert.match(text(), /No matching service history/)
    assert.doesNotMatch(text(), /2024-02-02/)

    const serviceLink = nodes().find((node) => node.label === 'Oil')
    assert.deepEqual(serviceLink.to, {
      path: '/service',
      query: { autoId: 1, serviceId: 1, search: 'Oil' },
    })
    serviceLink.onClick()
    await nextTick()
    assert.equal(
      nodes().some((node) => node.type === 'dialog'),
      false,
    )
    badges[0].onClick()
    await nextTick()

    nodes()
      .find((node) => node.type === 'dialog')
      .onClose()
    await nextTick()
    badges[0].onClick()
    await nextTick()
    assert.equal(requests[2].autoId, 1)
    state.autoId = 2
    await flush()
    badges = nodes().filter((node) => node.type === 'badge')
    badges[0].onClick()
    await nextTick()
    assert.equal(requests[3].autoId, 2)
    requests[2].resolve([{ service_log_id: 3, name: 'Brakes', service_date: '1999-01-01' }])
    await flush()
    assert.match(text(), /Loading service history/)
    assert.doesNotMatch(text(), /1999-01-01/)
    requests[3].reject(new Error('History unavailable'))
    await flush()
    assert.match(text(), /History unavailable/)
    app.unmount()
  } finally {
    delete globalThis.__dueDialogTest
    await server.close()
  }
})
