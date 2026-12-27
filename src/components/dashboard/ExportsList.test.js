import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createRenderer, h, nextTick } from 'vue'
import { compileScript, parse } from '@vue/compiler-sfc'
import { createServer } from 'vite'

test('uncategorized order differences appear in exports and the cost summary', async () => {
  const data = {
    fuel_log: [],
    service_log: [
      {
        service_log_id: 1,
        service_id: 1,
        name: 'Oil',
        service_date: '2021-01-01',
        total_cost: 40,
        service_order: { service_order_id: 10 },
      },
    ],
    service_order: [
      {
        service_order_id: 10,
        total_cost: 100,
        service_date: '2021-01-01',
        mileage_at_service: 2000,
      },
      {
        service_order_id: 11,
        total_cost: 25,
        service_date: '2021-02-01',
        mileage_at_service: 2100,
      },
    ],
  }
  const queries = []
  globalThis.__exportsListTest = {
    data,
    queries,
    tables: [],
    jsPDF: class {
      internal = { pageSize: { getWidth: () => 200 } }
      setFontSize() {}
      setFont() {}
      text() {}
      save() {}
    },
    autoTable(doc, options) {
      globalThis.__exportsListTest.tables.push(options)
      doc.lastAutoTable = { finalY: 40 }
    },
    supabase: {
      from(table) {
        let start = 0
        let end = Infinity
        let minDate = null
        let maxDate = null
        return {
          select() {
            return this
          },
          eq(field, value) {
            queries.push([table, field, value])
            return this
          },
          order() {
            return this
          },
          gte(field, value) {
            if (field === 'service_date' || field === 'date') minDate = value
            return this
          },
          lte(field, value) {
            if (field === 'service_date' || field === 'date') maxDate = value
            return this
          },
          maybeSingle() {
            return Promise.resolve({ data: { purchase_date: '2020-01-01' }, error: null })
          },
          range(from, to) {
            start = from
            end = to
            return this
          },
          then(resolve) {
            const rows = data[table].filter((row) => {
              const date = row.service_date || row.date
              return (!minDate || date >= minDate) && (!maxDate || date <= maxDate)
            })
            resolve({ data: rows.slice(start, end + 1), error: null })
          },
        }
      },
    },
  }
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    plugins: [
      {
        name: 'exports-list-test-mocks',
        enforce: 'pre',
        resolveId(id) {
          if (id.startsWith('@/utils/')) {
            return fileURLToPath(
              new URL(`../../utils/${id.slice('@/utils/'.length)}.js`, import.meta.url),
            )
          }
          if (
            [
              '@/lib/supabase',
              '@/stores/serviceOrder',
              '@/components/AutoHeading.vue',
              '@/components/NotesViewer.vue',
            ].includes(id)
          )
            return `\0test:${id}`
        },
        load(id) {
          if (
            /\/src\/components\/dashboard\/(ExportsList|CostsSummary)\.vue$/.test(
              id.replaceAll('\\', '/'),
            )
          ) {
            const { descriptor } = parse(readFileSync(id, 'utf8'))
            return compileScript(descriptor, { id: 'exports-list-test', inlineTemplate: true })
              .content.replace(
                "import jsPDF from 'jspdf'",
                'const jsPDF = globalThis.__exportsListTest.jsPDF',
              )
              .replace(
                "import autoTable from 'jspdf-autotable'",
                'const autoTable = globalThis.__exportsListTest.autoTable',
              )
          }
          if (id === '\0test:@/lib/supabase')
            return 'export const supabase = globalThis.__exportsListTest.supabase'
          if (id === '\0test:@/stores/serviceOrder')
            return 'export const useServiceOrderStore = () => ({ getInvoiceUrl: async () => null })'
          if (
            id === '\0test:@/components/AutoHeading.vue' ||
            id === '\0test:@/components/NotesViewer.vue'
          )
            return 'export default { render() { return null } }'
        },
      },
    ],
  })
  const renderer = createRenderer({
    createElement: (type) => ({ type, children: [] }),
    createText: (text) => ({ type: 'text', text }),
    createComment: (text) => ({ type: 'comment', text }),
    setText(node, text) {
      node.text = text
    },
    setElementText(node, text) {
      node.children = [{ type: 'text', text }]
    },
    patchProp(node, key, old, value) {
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
  const oldDocument = globalThis.document
  const oldCreateObjectURL = URL.createObjectURL
  const oldRevokeObjectURL = URL.revokeObjectURL
  let csvBlob
  globalThis.document = { createElement: () => ({ click() {} }) }
  URL.createObjectURL = (blob) => {
    csvBlob = blob
    return 'blob:test'
  }
  URL.revokeObjectURL = () => {}
  try {
    const { default: ExportsList } = await server.ssrLoadModule(
      '/src/components/dashboard/ExportsList.vue',
    )
    const root = { children: [] }
    const app = renderer.createApp(ExportsList, { autoId: 7 })
    app.component('q-banner', { render: () => null })
    app.component('q-markup-table', {
      render() {
        return h('table', this.$slots.default?.())
      },
    })
    app.component('q-btn', {
      render() {
        return h('button', { onClick: this.$attrs.onClick }, this.$attrs.label)
      },
    })
    app.component('q-toggle', { render: () => null })
    app.component('q-separator', { render: () => null })
    app.mount(root)
    await new Promise((resolve) => setImmediate(resolve))
    await nextTick()
    const nodes = []
    function visit(node) {
      nodes.push(node)
      node.children?.forEach(visit)
    }
    visit(root)
    const text = nodes.filter((node) => node.type === 'text').map((node) => node.text)
    assert.ok(text.includes('Uncategorized (Order #10)'))
    assert.ok(text.includes('Uncategorized (Order #11)'))
    assert.ok(text.includes('$60.00'))
    assert.ok(text.includes('$25.00'))
    assert.ok(
      queries.some(
        ([table, field, value]) => table === 'service_order' && field === 'auto_id' && value === 7,
      ),
    )
    assert.ok(
      queries.some(
        ([table, field, value]) =>
          table === 'service_order' && field === 'is_active' && value === true,
      ),
    )
    nodes
      .find((node) => node.type === 'button' && node.children[0]?.text === 'Export CSV')
      .onClick()
    const csv = await csvBlob.text()
    assert.match(csv, /Uncategorized \(Order #10\),2021-01-01,2000,,,60\.00,No/)
    assert.match(csv, /Uncategorized \(Order #11\),2021-02-01,2100,,,25\.00,No/)
    nodes
      .find((node) => node.type === 'button' && node.children[0]?.text === 'Export PDF')
      .onClick()
    assert.deepEqual(
      globalThis.__exportsListTest.tables[0].body.slice(-2).map((row) => [row[0], row[5]]),
      [
        ['Uncategorized (Order #10)', '60.00'],
        ['Uncategorized (Order #11)', '25.00'],
      ],
    )
    app.unmount()

    data.service_log.push({
      service_log_id: 2,
      service_id: 1,
      name: 'Oil',
      service_date: '2019-01-01',
      total_cost: 10,
      service_order: { service_order_id: 10 },
    })
    data.service_order.push(
      { service_order_id: 12, total_cost: 100, service_date: '2019-01-01' },
      { service_order_id: 13, total_cost: 100, service_date: '2999-01-01' },
    )
    const { default: CostsSummary } = await server.ssrLoadModule(
      '/src/components/dashboard/CostsSummary.vue',
    )
    const summaryRoot = { children: [] }
    const summary = renderer.createApp(CostsSummary, { autoId: 7 })
    for (const component of ['q-markup-table', 'q-card', 'q-card-section']) {
      summary.component(component, {
        render() {
          return h('div', this.$slots.default?.())
        },
      })
    }
    summary.component('q-banner', { render: () => null })
    summary.mount(summaryRoot)
    await new Promise((resolve) => setImmediate(resolve))
    await nextTick()
    nodes.length = 0
    visit(summaryRoot)
    const summaryText = nodes.filter((node) => node.type === 'text').map((node) => node.text.trim())
    assert.ok(summaryText.some((value) => value.includes('Uncategorized')))
    assert.ok(summaryText.includes('Order #10'))
    assert.ok(summaryText.includes('Order #11'))
    assert.ok(!summaryText.includes('Order #12'))
    assert.ok(!summaryText.includes('Order #13'))
    assert.ok(summaryText.includes('$50.00'))
    assert.ok(summaryText.includes('$75.00'))
    assert.ok(summaryText.includes('$115.00'))
    summary.unmount()
  } finally {
    globalThis.document = oldDocument
    URL.createObjectURL = oldCreateObjectURL
    URL.revokeObjectURL = oldRevokeObjectURL
    delete globalThis.__exportsListTest
    await server.close()
  }
})
