import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRenderer, h, nextTick } from 'vue'
import { compileScript, parse } from '@vue/compiler-sfc'
import { createServer } from 'vite'

test('service order records display formatted service types and missing values', async () => {
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    appType: 'custom',
    plugins: [
      {
        name: 'service-order-logs-test',
        enforce: 'pre',
        resolveId(id) {
          if (id === '@/stores/serviceLog') return '\0mock:serviceLog'
        },
        load(id) {
          if (id === '\0mock:serviceLog') {
            return `export const useServiceLogStore = () => ({
            fetchLogsForOrder: async () => [
              { service_log_id: 1, service_type: 'I' },
              { service_log_id: 2, service_type: 'R' },
              { service_log_id: 3, service_type: 'S' },
              { service_log_id: 4, service_type: null }
            ]
          })`
          }
          if (id.replaceAll('\\', '/').endsWith('/src/components/ServiceOrderLogsDialog.vue')) {
            const { descriptor } = parse(readFileSync(id, 'utf8'))
            return compileScript(descriptor, {
              id: 'service-order-logs-test',
              inlineTemplate: true,
            }).content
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
    const { default: Dialog } = await server.ssrLoadModule(
      '/src/components/ServiceOrderLogsDialog.vue',
    )
    const root = { children: [] }
    app = renderer.createApp({ render: () => h(Dialog, { serviceOrderId: 1 }) })
    for (const name of [
      'q-dialog',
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
          return h('div', this.$slots.default?.())
        },
      })
    }
    app.mount(root)
    await new Promise((done) => setImmediate(done))
    await nextTick()
    const text = []
    const visit = (node) => {
      if (node.text) text.push(node.text.trim())
      node.children?.forEach(visit)
    }
    visit(root)
    assert.deepEqual(
      text.filter((value) => value.startsWith('Service type:')),
      [
        'Service type: Inspect',
        'Service type: Replace',
        'Service type: Service',
        'Service type: —',
      ],
    )
  } finally {
    app?.unmount()
    await server.close()
  }
})
