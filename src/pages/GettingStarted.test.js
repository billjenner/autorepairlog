import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRenderer, h, nextTick } from 'vue'
import { compileScript, parse } from '@vue/compiler-sfc'
import { createServer } from 'vite'

test('only Review Services opens the service attention dialog', async () => {
  const progress = {
    disclaimerAcknowledged: true,
    hasAuto: true,
    hasMileage: true,
    preferencesComplete: true,
    maintenanceEnabled: true,
    hasSchedule: true,
    services: [
      {
        service_id: 1,
        schedule_id: 100,
        name: 'Oil',
        auto_id: 10,
        auto: { year: 2020, make: 'Example' },
        interval_miles: 5000,
      },
      { service_id: 2, schedule_id: 101, name: 'Brakes', auto_id: 11 },
      { service_id: 3, name: 'Done', last_miles: 0 },
      { service_id: 4, name: 'Deferred', is_deferred: true },
    ],
  }
  globalThis.__gettingStartedUiTest = {
    progress,
    allowed: true,
    loads: 0,
    schedule: {
      schedules: [
        { schedule_id: 100, auto_id: 10, auto: { make: 'Example' } },
        { schedule_id: 101, auto_id: 11, auto: { make: 'Other' } },
      ],
      error: null,
      async loadServices(id) {
        this.loadedId = id
        this.error = this.loadError || null
        if (this.loadError) return []
        if (this.pending) return await this.pending
        return [{ service_id: 2, name: 'Brakes' }]
      },
      async updateServiceLastValues(updates) {
        this.updates = updates
        return !this.error
      },
      async deleteService(id) {
        this.deletedId = id
        return !this.error
      },
    },
  }
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    plugins: [
      {
        name: 'getting-started-test',
        enforce: 'pre',
        resolveId(id) {
          if (
            id.startsWith('@/stores/') ||
            id === '@/utils/gettingStarted' ||
            id === '@/composables/useAutoEditAccess' ||
            id === '@/components/schedule/ScheduleLastServiceDialog.vue'
          )
            return `\0mock:${id}`
        },
        load(id) {
          if (id.replaceAll('\\', '/').endsWith('/src/pages/GettingStarted.vue')) {
            const { descriptor } = parse(readFileSync(id, 'utf8'))
            return compileScript(descriptor, { id: 'getting-started-test', inlineTemplate: true })
              .content
          }
          if (id === '\0mock:@/utils/gettingStarted') {
            return `export { getSetupSteps, isServiceComplete } from '/src/utils/gettingStarted.js'
            export const loadSetupProgress = async () => {
              globalThis.__gettingStartedUiTest.loads++
              return globalThis.__gettingStartedUiTest.progress
            }`
          }
          if (id === '\0mock:@/composables/useAutoEditAccess') {
            return `import { ref } from 'vue'
              export const useAutoEditAccess = () => ({
                canEditAuto: () => globalThis.__gettingStartedUiTest.allowed,
                accessError: ref(''),
              })`
          }
          if (id === '\0mock:@/components/schedule/ScheduleLastServiceDialog.vue') {
            return `import { h } from 'vue'
              export default {
                props: ['modelValue', 'services', 'error'],
                emits: ['update:modelValue', 'save', 'delete'],
                render() {
                  return this.modelValue ? h('service-editor', {
                    services: this.services, error: this.error,
                    onSave: (updates) => this.$emit('save', updates),
                    onDelete: (id, done) => this.$emit('delete', id, done),
                    onClose: () => this.$emit('update:modelValue', false),
                  }) : null
                },
              }`
          }
          if (id.startsWith('\0mock:@/stores/')) {
            const store = id.slice('\0mock:@/stores/'.length)
            if (store === 'schedule') {
              return 'export const useScheduleStore = () => globalThis.__gettingStartedUiTest.schedule'
            }
            const exports = {
              auto: 'useAutoStore',
              mileage: 'useMileageStore',
              profile: 'useProfileStore',
              schedule: 'useScheduleStore',
              service: 'useServiceStore',
              serviceLog: 'useServiceLogStore',
              users: 'useUsersStore',
            }
            return `export const ${exports[store]} = () => ({
            currentUser: { user_id: 1 },
            loadCurrentProfile: async () => ({ profile_id: 1 }),
          })`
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
    const { default: GettingStarted } = await server.ssrLoadModule('/src/pages/GettingStarted.vue')
    const root = { children: [] }
    const app = renderer.createApp(GettingStarted)
    for (const component of [
      'q-page',
      'q-stepper',
      'q-card',
      'q-card-section',
      'q-card-actions',
      'q-list',
      'q-item',
      'q-item-section',
      'q-item-label',
      'q-banner',
    ]) {
      app.component(component, {
        render() {
          return h('div', this.$attrs, this.$slots.default?.())
        },
      })
    }
    app.component('q-step', {
      props: ['name', 'title'],
      render() {
        return h('section', { ...this.$attrs, step: this.name }, [
          h('div', { class: 'q-stepper__title' }, this.title),
          this.$slots.default?.(),
        ])
      },
    })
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
    app.component('q-btn', {
      props: ['label', 'to', 'disable'],
      render() {
        return h('q-button', {
          ...this.$attrs,
          label: this.label,
          to: this.to,
          disable: this.disable,
        })
      },
    })
    app.component('q-select', {
      props: ['modelValue', 'options'],
      emits: ['update:modelValue'],
      render() {
        return h('vehicle-select', {
          options: this.options,
          onChoose: (id) => this.$emit('update:modelValue', id),
        })
      },
    })
    app.component('q-icon', {
      render() {
        return null
      },
    })
    app.component('q-option-group', {
      render() {
        return null
      },
    })
    app.directive('close-popup', {})
    app.mount(root)
    const flush = async () => {
      await new Promise((done) => setImmediate(done))
      await nextTick()
    }
    const nodes = (start = root) => {
      const all = []
      const visit = (node) => {
        all.push(node)
        node.children?.forEach(visit)
      }
      visit(start)
      return all
    }
    const text = (node) => {
      if (node.type === 'text') return node.text
      return (node.children || []).map(text).join(' ')
    }
    const dialog = () => nodes().find((node) => node.type === 'dialog')
    const close = async () => {
      dialog().onClose()
      await nextTick()
    }
    await flush()
    const step = nodes().find((node) => node.type === 'section' && node.step === 6)
    assert.equal(step.onClick, undefined)
    assert.equal(step.onKeydownCapture, undefined)
    assert.ok(
      nodes(step).some(
        (node) =>
          node.type === 'p' &&
          text(node).trim() ===
            'Enter a last mileage or date for every active scheduled service or defer.' &&
          !node.onClick,
      ),
    )
    assert.ok(
      nodes(step).some(
        (node) => node.type === 'span' && text(node).trim() === 'Needs attention' && !node.onClick,
      ),
    )
    const review = nodes().find(
      (node) => node.type === 'q-button' && node.label === 'Review Services',
    )
    assert.equal(review.to, undefined)
    review.onClick()
    await nextTick()
    assert.match(text(dialog()), /Oil/)
    assert.match(text(dialog()), /2020 Example/)
    assert.match(text(dialog()), /5,000/)
    assert.match(text(dialog()), /Brakes/)
    assert.match(text(dialog()), /Auto 11/)
    assert.doesNotMatch(text(dialog()), /Done|Deferred/)
    const select = nodes().find((node) => node.type === 'vehicle-select')
    assert.deepEqual(
      select.options.map((option) => option.value),
      [100, 101],
    )
    let edit = nodes().find(
      (node) => node.type === 'q-button' && node.label === 'Enter last service details',
    )
    assert.equal(edit.disable, true)
    select.onChoose(101)
    await nextTick()
    edit = nodes().find(
      (node) => node.type === 'q-button' && node.label === 'Enter last service details',
    )
    assert.equal(edit.disable, false)
    globalThis.__gettingStartedUiTest.allowed = false
    edit.onClick()
    await flush()
    assert.match(text(dialog()), /do not have permission/)
    assert.equal(globalThis.__gettingStartedUiTest.schedule.loadedId, undefined)
    globalThis.__gettingStartedUiTest.allowed = true
    globalThis.__gettingStartedUiTest.schedule.loadError = 'Network error'
    edit.onClick()
    await flush()
    assert.match(text(dialog()), /Unable to load services: Network error/)
    globalThis.__gettingStartedUiTest.schedule.loadError = null
    let finishLoad
    globalThis.__gettingStartedUiTest.schedule.pending = new Promise((resolve) => {
      finishLoad = resolve
    })
    edit.onClick()
    await nextTick()
    globalThis.__gettingStartedUiTest.allowed = false
    finishLoad([{ service_id: 2, name: 'Brakes' }])
    await flush()
    assert.match(text(dialog()), /do not have permission/)
    assert.equal(
      nodes().find((node) => node.type === 'service-editor'),
      undefined,
    )
    globalThis.__gettingStartedUiTest.allowed = true
    globalThis.__gettingStartedUiTest.schedule.pending = null
    edit.onClick()
    await flush()
    assert.equal(globalThis.__gettingStartedUiTest.schedule.loadedId, 101)
    let editor = nodes().find((node) => node.type === 'service-editor')
    assert.deepEqual(editor.services, [{ service_id: 2, name: 'Brakes' }])
    globalThis.__gettingStartedUiTest.schedule.error = 'Update failed'
    editor.onSave([{ service_id: 2, last_miles: 100 }])
    await flush()
    editor = nodes().find((node) => node.type === 'service-editor')
    assert.match(editor.error, /Update failed/)
    globalThis.__gettingStartedUiTest.allowed = false
    editor.onSave([{ service_id: 2, last_miles: 200 }])
    await flush()
    editor = nodes().find((node) => node.type === 'service-editor')
    assert.match(editor.error, /do not have permission/)
    assert.deepEqual(globalThis.__gettingStartedUiTest.schedule.updates, [
      { service_id: 2, last_miles: 100 },
    ])
    globalThis.__gettingStartedUiTest.allowed = true
    let deleted = false
    globalThis.__gettingStartedUiTest.schedule.error = 'Delete failed'
    editor.onDelete(2, () => {
      deleted = true
    })
    await flush()
    editor = nodes().find((node) => node.type === 'service-editor')
    assert.match(editor.error, /Delete failed/)
    assert.equal(deleted, false)
    globalThis.__gettingStartedUiTest.schedule.error = null
    editor.onDelete(2, () => {
      deleted = true
    })
    await flush()
    assert.equal(deleted, true)
    assert.equal(globalThis.__gettingStartedUiTest.schedule.deletedId, 2)
    editor = nodes().find((node) => node.type === 'service-editor')
    const loads = globalThis.__gettingStartedUiTest.loads
    editor.onSave([{ service_id: 2, last_miles: 300 }])
    await flush()
    assert.equal(
      nodes().find((node) => node.type === 'service-editor'),
      undefined,
    )
    assert.equal(globalThis.__gettingStartedUiTest.loads, loads + 1)

    globalThis.__gettingStartedUiTest.progress = { ...progress, services: [] }
    nodes()
      .find((node) => node.type === 'q-button' && node.label === 'Refresh checklist')
      .onClick()
    await flush()
    nodes()
      .find((node) => node.type === 'q-button' && node.label === 'Review Services')
      .onClick()
    await nextTick()
    assert.match(text(dialog()), /No active scheduled services found/)
    assert.equal(
      nodes().find(
        (node) => node.type === 'q-button' && node.label === 'Enter last service details',
      ).disable,
      true,
    )
    await close()

    globalThis.__gettingStartedUiTest.progress = {
      ...progress,
      services: [{ service_id: 1, schedule_id: 100, auto_id: 10, name: 'Oil', last_miles: 0 }],
    }
    nodes()
      .find((node) => node.type === 'q-button' && node.label === 'Refresh checklist')
      .onClick()
    await flush()
    assert.equal(dialog(), undefined)
    nodes()
      .find((node) => node.type === 'q-button' && node.label === 'Review Services')
      .onClick()
    await nextTick()
    assert.match(text(dialog()), /All active scheduled services are complete or deferred/)
    assert.equal(
      nodes().find((node) => node.type === 'vehicle-select'),
      undefined,
    )
    assert.equal(
      nodes().find(
        (node) => node.type === 'q-button' && node.label === 'Enter last service details',
      ).disable,
      false,
    )
    nodes()
      .find((node) => node.type === 'q-button' && node.label === 'Enter last service details')
      .onClick()
    await flush()
    assert.equal(globalThis.__gettingStartedUiTest.schedule.loadedId, 100)
    const previousLoads = globalThis.__gettingStartedUiTest.loads
    nodes().find((node) => node.type === 'service-editor').onClose()
    await flush()
    assert.equal(globalThis.__gettingStartedUiTest.loads, previousLoads + 1)
    app.unmount()
  } finally {
    delete globalThis.__gettingStartedUiTest
    await server.close()
  }
})
