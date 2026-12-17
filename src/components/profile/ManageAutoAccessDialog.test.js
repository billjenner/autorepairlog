import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { compileScript, parse } from '@vue/compiler-sfc'
import { effectScope, reactive } from 'vue'
import { createServer } from 'vite'

test('shared autos are visible without granting access management', async () => {
  const calls = []
  let resolveOwnerList
  let accessError = null
  const roles = [
    { auto_id: 1, access_level: 'owner' },
    { auto_id: 2, access_level: 'viewer' },
    { auto_id: 3, access_level: 'editor' },
  ]
  const client = {
    from(table) {
      const query = {
        select(fields) {
          calls.push(['select', table, fields])
          return this
        },
        eq(field, value) {
          calls.push(['eq', table, field, value])
          return this
        },
        in(field, values) {
          calls.push(['in', table, field, values])
          return this
        },
        order() {
          return this
        },
        then(resolve, reject) {
          const result =
            table === 'auto'
              ? {
                  data: [
                    { auto_id: 1, year: 1968, make: 'Ford', model: 'Mustang' },
                    { auto_id: 2, year: 1990, make: 'Chevy', model: 'Nova' },
                    { auto_id: 3, year: null, make: null, model: null },
                  ],
                  error: null,
                }
              : { data: accessError ? null : roles, error: accessError }
          return Promise.resolve(result).then(resolve, reject)
        },
      }
      return query
    },
    rpc(name, args) {
      calls.push(['rpc', name, args])
      if (name === 'accessible_auto_ids') {
        return Promise.resolve({ data: roles.map(({ auto_id }) => ({ auto_id })), error: null })
      }
      if (name === 'list_auto_access') {
        return new Promise((resolve) => {
          resolveOwnerList = resolve
        })
      }
      if (name === 'set_auto_access') {
        roles[0].access_level = args.target_level
        return Promise.resolve({ error: null })
      }
      throw new Error(`Unexpected RPC: ${name}`)
    },
  }
  globalThis.__autoAccessDialogTest = { client }
  const mocks = {
    '@/lib/supabase': 'export const supabase = globalThis.__autoAccessDialogTest.client',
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
    plugins: [
      {
        name: 'auto-access-dialog-test',
        enforce: 'pre',
        resolveId(id) {
          if (Object.hasOwn(mocks, id)) return `\0mock:${id}`
          if (id.replaceAll('\\', '/').endsWith('/lib/supabase')) return '\0mock:@/lib/supabase'
        },
        load(id) {
          if (id.startsWith('\0mock:')) return mocks[id.slice(6)]
          if (id.replaceAll('\\', '/').endsWith('/src/components/profile/ManageAutoAccessDialog.vue')) {
            const { descriptor } = parse(readFileSync(id, 'utf8'))
            return compileScript(descriptor, { id: 'auto-access-dialog-test' }).content
          }
        },
      },
    ],
  })

  const scope = effectScope()
  try {
    const { default: Dialog } = await server.ssrLoadModule(
      '/src/components/profile/ManageAutoAccessDialog.vue',
    )
    const props = reactive({ modelValue: false, profileId: 10, ownEmail: 'owner@example.invalid' })
    const dialog = scope.run(() => Dialog.setup(props, { expose() {}, emit() {} }))

    await dialog.loadAutos()
    assert.equal(dialog.error.value, '')
    assert.deepEqual(dialog.autos.value, [
      { value: 1, label: '1968 Ford Mustang', accessLevel: 'owner' },
      { value: 2, label: '1990 Chevy Nova (shared - viewer)', accessLevel: 'viewer' },
      { value: 3, label: 'Auto 3 (shared - editor)', accessLevel: 'editor' },
    ])
    assert.ok(calls.some((call) => call[0] === 'eq' && call[1] === 'profile_auto' && call[2] === 'profile_id' && call[3] === 10))
    assert.deepEqual(calls.find((call) => call[1] === 'accessible_auto_ids')[2], {
      target_profile_id: 10,
      owners_only: false,
    })

    dialog.autoId.value = 2
    assert.equal(dialog.selectedAuto.value.accessLevel, 'viewer')
    assert.equal(dialog.canManageAccess.value, false)
    await dialog.save('someone@example.invalid', 'owner')
    assert.equal(calls.some((call) => call[1] === 'list_auto_access' || call[1] === 'set_auto_access'), false)

    dialog.autoId.value = 3
    assert.equal(dialog.selectedAuto.value.accessLevel, 'editor')
    assert.equal(dialog.canManageAccess.value, false)
    assert.equal(calls.some((call) => call[1] === 'list_auto_access' || call[1] === 'set_auto_access'), false)

    dialog.autoId.value = 1
    assert.equal(dialog.canManageAccess.value, true)
    assert.equal(dialog.loading.value, true)
    dialog.autoId.value = 2
    resolveOwnerList({ data: [{ email: 'private@example.invalid' }], error: null })
    await new Promise((resolve) => setImmediate(resolve))
    assert.deepEqual(dialog.items.value, [])
    assert.equal(dialog.loading.value, false)

    dialog.autoId.value = 1
    resolveOwnerList({ data: [], error: null })
    await new Promise((resolve) => setImmediate(resolve))
    await dialog.save('owner@example.invalid', 'viewer')
    assert.equal(dialog.autoId.value, null)
    assert.equal(dialog.autos.value[0].accessLevel, 'viewer')
    assert.match(dialog.autos.value[0].label, /\(shared - viewer\)$/)

    accessError = new Error('Access query failed')
    await dialog.loadAutos()
    assert.deepEqual(dialog.autos.value, [])
    assert.match(dialog.error.value, /Access query failed/)
  } finally {
    scope.stop()
    delete globalThis.__autoAccessDialogTest
    await server.close()
  }
})
