import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRenderer, h, nextTick, reactive } from 'vue'
import { compileScript, parse } from '@vue/compiler-sfc'
import { createServer } from 'vite'

test('deferred services appear without charts, including when no usage can be calculated', async () => {
  const active = {
    service_id: 1,
    name: 'Oil',
    interval_months: 12,
    last_date: '2025-01-01',
    is_deferred: false,
  }
  const deferred = [
    { service_id: 2, name: 'Tires', is_deferred: true },
    { ...active, service_id: 3, name: 'Inspection', is_deferred: true },
  ]
  globalThis.__remindersChartsTest = {
    ids: [1, 2, 3],
    services: [active, ...deferred, { ...deferred[0], service_id: 4, name: 'Other schedule' }],
    latestMiles: null,
  }
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    ssr: { noExternal: ['vue-chartjs'] },
    plugins: [
      {
        name: 'reminders-charts-test-mocks',
        enforce: 'pre',
        resolveId(id) {
          if (
            [
              '@/lib/supabase',
              '@/utils/rules',
              '@/components/AutoHeading.vue',
              '@/components/AutoServiceDueDialog.vue',
              'vue-chartjs',
            ].includes(id)
          ) {
            return `\0test:${id}`
          }
        },
        load(id) {
          if (id.replaceAll('\\', '/').endsWith('/src/components/dashboard/RemindersCharts.vue')) {
            const { descriptor } = parse(readFileSync(id, 'utf8'))
            return compileScript(descriptor, { id: 'reminders-charts-test', inlineTemplate: true })
              .content
          }
          if (id === '\0test:@/lib/supabase') {
            return `export const supabase = { from() { return {
              select() { return this }, eq() { return this },
              then(resolve) { resolve({ data: globalThis.__remindersChartsTest.ids.map(service_id => ({ service_id })), error: null }) }
            } } }`
          }
          if (id === '\0test:@/utils/rules') {
            return `export const predictFutureServices = async () => [{ auto_id: 10, latest_miles: globalThis.__remindersChartsTest.latestMiles, miles_per_day: null, services: globalThis.__remindersChartsTest.services }]
              export const calculateCurrentMileage = () => null`
          }
          if (id === '\0test:@/components/AutoHeading.vue') {
            return `export default { render() { return null } }`
          }
          if (id === '\0test:@/components/AutoServiceDueDialog.vue') {
            return `import { h } from 'vue'
              export default {
                props: ['modelValue', 'autoId', 'services'],
                emits: ['update:modelValue'],
                render() { return h('service-dialog', {
                  autoId: this.autoId, services: this.services,
                  onClose: () => this.$emit('update:modelValue', false),
                }) }
              }`
          }
          if (id === '\0test:vue-chartjs') {
            return `import { h } from 'vue'; export const Pie = { props: ['data'], render() { return h('pie-chart', { chartData: this.data }) } }`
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
    const { default: RemindersCharts } = await server.ssrLoadModule(
      '/src/components/dashboard/RemindersCharts.vue',
    )
    async function render(check) {
      const root = { children: [] }
      const props = reactive({ profileId: 1, autoId: 10, scheduleId: 20 })
      const app = renderer.createApp({ render: () => h(RemindersCharts, props) })
      app.component('q-banner', { render: () => null })
      app.component('q-btn', {
        props: ['label'],
        render() {
          return h('button', this.$attrs, this.label)
        },
      })
      app.mount(root)
      await new Promise((resolve) => setImmediate(resolve))
      await nextTick()
      function getNodes() {
        const nodes = []
        function visit(node) {
          nodes.push(node)
          node.children?.forEach(visit)
        }
        visit(root)
        return nodes
      }
      const nodes = getNodes()
      if (check) await check(getNodes, props)
      app.unmount()
      return nodes
    }

    let nodes = await render(async (getNodes, props) => {
      const clickTitle = async (name) => {
        const title = getNodes().find(
          (node) => node.type === 'button' && node.children[0]?.text === name,
        )
        title.onClick()
        await nextTick()
      }
      await clickTitle('Oil')
      let dialog = getNodes().find((node) => node.type === 'service-dialog')
      assert.equal(dialog.autoId, 10)
      assert.deepEqual(dialog.services, [active])
      dialog.onClose()
      await nextTick()
      assert.equal(getNodes().find((node) => node.type === 'service-dialog'), undefined)
      await clickTitle('Tires')
      dialog = getNodes().find((node) => node.type === 'service-dialog')
      assert.equal(dialog.autoId, 10)
      assert.deepEqual(dialog.services, [deferred[0]])
      props.scheduleId = 21
      await nextTick()
      assert.equal(getNodes().find((node) => node.type === 'service-dialog'), undefined)
    })
    let text = nodes.filter((node) => node.type === 'text').map((node) => node.text.trim())
    assert.equal(nodes.filter((node) => node.type === 'pie-chart').length, 1)
    assert.ok(text.some((value) => /^\(\d+%\)$/.test(value)))
    assert.deepEqual(
      nodes.filter((node) => node.type === 'button').map((node) => node.children[0].text),
      ['Oil', 'Inspection', 'Tires'],
    )
    assert.ok(text.includes('Tires'))
    assert.ok(text.includes('Inspection'))
    assert.equal(
      text.filter((value) => value === 'Is deferred - currently this service is not in use.')
        .length,
      2,
    )
    assert.ok(!text.includes('Other schedule'))

    globalThis.__remindersChartsTest.ids = [5]
    globalThis.__remindersChartsTest.latestMiles = 44600
    globalThis.__remindersChartsTest.services = [
      {
        service_id: 5,
        name: 'Tire replacement',
        interval_miles: 48000,
        interval_months: 24,
        last_miles: 41411,
        last_date: '2026-06-26',
        is_deferred: false,
      },
    ]
    nodes = await render()
    const tireChart = nodes.find((node) => node.type === 'pie-chart')
    assert.equal(tireChart.chartData.datasets[0].data[0], 3189)
    assert.equal(tireChart.chartData.datasets[0].data[1], 44811)
    assert.deepEqual(tireChart.chartData.labels, [
      'Interval Used (3,189 miles)',
      'Remaining (44,811 miles)',
    ])

    globalThis.__remindersChartsTest.ids = [2]
    globalThis.__remindersChartsTest.services = [
      active,
      ...deferred,
      { ...deferred[0], service_id: 4, name: 'Other schedule' },
    ]
    nodes = await render()
    text = nodes.filter((node) => node.type === 'text').map((node) => node.text.trim())
    assert.equal(nodes.filter((node) => node.type === 'pie-chart').length, 0)
    assert.ok(text.includes('Tires'))
    assert.ok(!text.includes('No services to chart for this auto.'))
  } finally {
    delete globalThis.__remindersChartsTest
    await server.close()
  }
})
