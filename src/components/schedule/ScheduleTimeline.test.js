import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createRenderer, h, nextTick, reactive } from 'vue'
import { compileScript, parse } from '@vue/compiler-sfc'
import { createServer } from 'vite'

test('timeline rows open the selected vehicle service, including history without a schedule', async () => {
  const oil = {
    service_id: 1,
    name: 'Oil',
    next_date: '2030-01-01',
    last_date: '2025-01-01',
    interval_months: 12,
    is_deferred: true,
  }
  const brakes = { service_id: 1, name: 'Brakes', next_date: '2031-01-01', next_miles: 9000 }
  const logs = [
    { service_log_id: 1, service_id: 1, name: 'Old oil name', service_order: { auto_id: 1 } },
    { service_log_id: 2, service_id: 1, name: 'Brakes', service_order: { auto_id: 2 } },
    { service_log_id: 3, service_id: 0, name: 'Custom repair', service_order: { auto_id: 1 } },
  ]
  const orders = [{ service_order_id: 7, auto_id: 1, total_cost: 30 }]
  globalThis.__timelineDialogTest = {
    predict: async () => [
      { auto_id: 1, services: [oil] },
      { auto_id: 2, services: [brakes] },
    ],
    supabase: {
      from(table) {
        let autoIds = []
        return {
          select() { return this },
          in(field, values) { autoIds = values; return this },
          eq() { return this },
          order() { return this },
          async range() {
            const rows = table === 'service_log' ? logs : orders
            return {
              data: rows.filter((row) =>
                autoIds.includes(row.service_order?.auto_id ?? row.auto_id),
              ),
            }
          },
        }
      },
    },
  }
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    plugins: [{
      name: 'timeline-dialog-test',
      enforce: 'pre',
      resolveId(id) {
        if (
          [
            '@/lib/supabase',
            '@/utils/rules',
            '@/components/AutoServiceDueDialog.vue',
            '@/components/ServiceOrderDetailsDialog.vue',
          ].includes(id)
        ) {
          return `\0mock:${id}`
        }
        if (id.startsWith('@/utils/')) return resolve(`src/${id.slice(2)}.js`)
      },
      load(id) {
        if (id.replaceAll('\\', '/').endsWith('/ScheduleTimeline.vue')) {
          const { descriptor } = parse(readFileSync(id, 'utf8'))
          return compileScript(descriptor, { id: 'timeline-test', inlineTemplate: true }).content
        }
        if (id === '\0mock:@/lib/supabase') {
          return 'export const supabase = globalThis.__timelineDialogTest.supabase'
        }
        if (id === '\0mock:@/utils/rules') {
          return 'export const predictFutureServices = (...args) => globalThis.__timelineDialogTest.predict(...args)'
        }
        if (id === '\0mock:@/components/ServiceOrderDetailsDialog.vue') {
          return `import { h } from 'vue'
            export default {
              props: ['order', 'logs'],
              render() { return h('order-dialog', { order: this.order, logs: this.logs }) }
            }`
        }
        if (id === '\0mock:@/components/AutoServiceDueDialog.vue') {
          return `import { h } from 'vue'
            export default {
              props: ['modelValue', 'autoId', 'services', 'label'],
              emits: ['update:modelValue'],
              render() { return h('service-dialog', {
                autoId: this.autoId, services: this.services, label: this.label,
                onClose: () => this.$emit('update:modelValue', false),
              }) }
            }`
        }
      },
    }],
  })
  const renderer = createRenderer({
    createElement: (type) => ({ type, children: [] }),
    createText: (text) => ({ type: 'text', text }),
    createComment: (text) => ({ type: 'comment', text }),
    setText: (node, text) => { node.text = text },
    setElementText: (node, text) => { node.children = [{ type: 'text', text }] },
    patchProp: (node, key, old, value) => { node[key] = value },
    insert(node, parent, anchor) {
      const oldIndex = node.parent?.children.indexOf(node) ?? -1
      if (oldIndex >= 0) node.parent.children.splice(oldIndex, 1)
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
    const { default: Timeline } = await server.ssrLoadModule('/src/components/schedule/ScheduleTimeline.vue')
    const state = reactive({ autoId: null })
    const root = { children: [] }
    const app = renderer.createApp({
      render: () => h(Timeline, { profileId: 1, autoId: state.autoId }),
    })
    app.component('q-markup-table', { render() { return h('table', this.$slots.default?.()) } })
    app.component('q-icon', { render() { return null } })
    app.component('q-banner', { render() { return h('div', this.$slots.default?.()) } })
    app.component('q-btn', {
      props: ['label', 'color'],
      emits: ['click'],
      render() {
        return h(
          'button',
          {
            class: this.color === 'primary' ? 'text-primary' : '',
            onClick: (event) => this.$emit('click', event),
          },
          this.label,
        )
      },
    })
    app.mount(root)
    const flush = async () => { await new Promise((done) => setImmediate(done)); await nextTick() }
    const nodes = () => {
      const all = []
      const visit = (node) => { all.push(node); node.children?.forEach(visit) }
      visit(root)
      return all
    }
    const button = (name) => nodes().find((node) =>
      node.type === 'button' && node.children.some((child) => child.text === name),
    )
    const dialog = () => nodes().find((node) => node.type === 'service-dialog')
    const clickButton = async (name) => {
      button(name).onClick({ stopPropagation() {} })
      await nextTick()
    }
    await flush()
    const rowFor = (name) => button(name).parent.parent
    const assertDeferredRows = () => {
      assert.match(rowFor('Oil').class, /\bbg-grey-5\b/)
      assert.match(rowFor('Old oil name').class, /\bbg-grey-5\b/)
      assert.doesNotMatch(rowFor('Brakes').class, /\bbg-grey-5\b/)
      assert.doesNotMatch(rowFor('Custom repair (uncategorized)').class, /\bbg-grey-5\b/)
    }
    assertDeferredRows()
    assert.match(button('Brakes').class, /\btext-primary\b/)
    nodes().find((node) => node.type === 'th' && node.onClick).onClick()
    await nextTick()
    assertDeferredRows()
    await clickButton('Brakes')
    assert.equal(dialog().autoId, 2)
    assert.deepEqual(dialog().services, [brakes])
    dialog().onClose()
    await nextTick()
    const historicalRow = button('Old oil name').parent.parent
    historicalRow.onClick()
    await nextTick()
    assert.equal(dialog().autoId, 1)
    assert.deepEqual(dialog().services, [oil])
    await clickButton('Custom repair (uncategorized)')
    assert.deepEqual(dialog().services, [{ service_id: 0, name: 'Custom repair' }])
    await clickButton('Uncategorized (Order #7)')
    const orderDialog = nodes().find((node) => node.type === 'order-dialog')
    assert.deepEqual(orderDialog.order, orders[0])
    assert.deepEqual(orderDialog.logs, [])
    for (const name of ['Custom repair (uncategorized)', 'Uncategorized (Order #7)']) {
      assert.match(rowFor(name).class, /\bbg-grey-3\b/)
    }
    assert.doesNotMatch(rowFor('Old oil name').class, /\bbg-grey-3\b/)

    state.autoId = '2'
    await flush()
    assert.equal(dialog(), undefined)
    assert.equal(button('Oil'), undefined)
    await clickButton('Brakes')
    assert.equal(dialog().autoId, 2)
    assert.deepEqual(dialog().services, [brakes])
    app.unmount()
  } finally {
    delete globalThis.__timelineDialogTest
    await server.close()
  }
})
