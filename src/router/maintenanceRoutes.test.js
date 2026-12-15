import { test } from 'node:test'
import assert from 'node:assert/strict'
import routes from './routes.js'

test('maintenance pages require maintenance tracking, but dashboard remains available', () => {
  const children = routes[0].children
  const setup = children.find((item) => item.path === 'setup')
  assert.equal(setup.meta.requiresAuth, true)
  assert.notEqual(setup.meta.requiresMaintenanceTracking, true)

  for (const path of ['schedule', 'service', 'service-order', 'service-log']) {
    const route = children.find((item) => item.path === path)
    assert.equal(route.meta.requiresAuth, true)
    assert.equal(route.meta.requiresMaintenanceTracking, true)
  }
  assert.notEqual(
    children.find((item) => item.path === 'dashboard').meta.requiresMaintenanceTracking,
    true,
  )
})

test('auto page has a single route that requires authentication', () => {
  const autoRoutes = routes[0].children.filter((item) => item.path === 'auto')
  assert.equal(autoRoutes.length, 1)
  assert.equal(autoRoutes[0].meta.requiresAuth, true)
})

test('manage autos requires authentication and administrator access', () => {
  const route = routes[0].children.find((item) => item.path === 'manage-autos')
  assert.equal(route.meta.requiresAuth, true)
  assert.equal(route.meta.requiresAdmin, true)
})

test('manage schedules requires authentication and administrator access', () => {
  const route = routes[0].children.find((item) => item.path === 'manage-schedules')
  assert.equal(route.meta.requiresAuth, true)
  assert.equal(route.meta.requiresAdmin, true)
})

test('help page is public', () => {
  const helpRoutes = routes[0].children.filter((item) => item.path === 'help')
  assert.equal(helpRoutes.length, 1)
  assert.notEqual(helpRoutes[0].meta.requiresAuth, true)
})
