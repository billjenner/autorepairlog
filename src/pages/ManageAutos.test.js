import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createSSRApp, h } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { compileScript, parse } from '@vue/compiler-sfc'
import { createServer } from 'vite'

test('service counts are displayed beside each schedule, including zero and no schedules', async () => {
  globalThis.__manageAutosRenderTest = {
    managedAutos: [
      {
        auto_id: 1,
        isTemplate: true,
        is_active: true,
        schedule: [
          { schedule_id: 9, is_active: true, service: [{ count: 3 }] },
          { schedule_id: 10, is_active: false, service: [{ count: 0 }] },
        ],
      },
      { auto_id: 2, isTemplate: false, is_active: true, schedule: [] },
    ],
    loadManagedAutos: async () => {},
  }
  const mocks = {
    '@/stores/auto': 'export const useAutoStore = () => globalThis.__manageAutosRenderTest',
    '@/stores/profile':
      "export const useProfileStore = () => ({ currentProfile: { user_id: 'u', admin_level: 1 } })",
    '@/stores/users': "export const useUsersStore = () => ({ currentUser: { user_id: 'u' } })",
    '@/utils/notify': 'export const notifySuccess = () => {}',
    '@/utils/manageAutos': 'export const sortManagedAutos = (autos) => autos',
    quasar: 'export const useQuasar = () => ({ notify() {} })',
  }
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
    ssr: { noExternal: ['quasar'] },
    plugins: [
      {
        name: 'manage-autos-render-test',
        enforce: 'pre',
        resolveId(id) {
          if (Object.hasOwn(mocks, id)) return `\0mock:${id}`
        },
        load(id) {
          if (id.startsWith('\0mock:')) return mocks[id.slice(6)]
          if (id.replaceAll('\\', '/').endsWith('/src/pages/ManageAutos.vue')) {
            const { descriptor } = parse(readFileSync(id, 'utf8'))
            return compileScript(descriptor, { id: 'manage-autos-test', inlineTemplate: true })
              .content
          }
        },
      },
    ],
  })

  try {
    const { default: ManageAutos } = await server.ssrLoadModule('/src/pages/ManageAutos.vue')
    const app = createSSRApp(ManageAutos)
    const wrapper = {
      setup:
        (_, { slots }) =>
        () =>
          h('div', slots.default?.()),
    }
    for (const name of ['q-page', 'q-card', 'q-td', 'q-card-section', 'q-card-actions', 'q-form']) {
      app.component(name, wrapper)
    }
    for (const name of [
      'q-banner',
      'q-btn',
      'q-dialog',
      'q-input',
      'q-file',
      'q-img',
      'q-toggle',
    ]) {
      app.component(name, { render: () => null })
    }
    app.component('q-table', {
      props: ['rows', 'columns'],
      setup:
        (props, { slots }) =>
        () =>
          h(
            'div',
            props.rows.map((row) =>
              h(
                'section',
                { 'data-auto': row.auto_id },
                props.columns
                  .filter((column) => slots[`body-cell-${column.name}`])
                  .map((column) =>
                    h(
                      'section',
                      { 'data-col': column.name },
                      slots[`body-cell-${column.name}`]({ row }),
                    ),
                  ),
              ),
            ),
          ),
    })
    const html = await renderToString(app)
    assert.match(html, /data-col="schedules"[\s\S]*?#9 \(Active\)[\s\S]*?#10 \(Inactive\)/)
    assert.match(html, /data-col="service-count"[\s\S]*?<div>3<\/div>[\s\S]*?<div>0<\/div>/)
    assert.match(html, /data-auto="2"[\s\S]*?data-col="service-count"[\s\S]*?<span>—<\/span>/)
  } finally {
    delete globalThis.__manageAutosRenderTest
    await server.close()
  }
})
