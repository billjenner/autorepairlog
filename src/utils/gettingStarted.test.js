import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getSetupSteps, isServiceComplete, loadSetupProgress } from './gettingStarted.js'

function fixture() {
  const profile = {
    profile_id: 1,
    disclaimer_acknowledged: true,
    tracking_preferences_confirmed: true,
    use_maintenance_tracking: true,
  }
  const records = {
    autos: [{ auto_id: 2, purchase_mileage: 0 }],
    mileage: [{ auto_id: 2 }],
    options: [{ schedule_id: 3 }],
    schedules: [{ schedule_id: 3, service: [{ service_id: 4, last_miles: 0 }] }],
    serviceLogs: [],
  }
  const stores = {
    autoStore: { error: null, loadAuto: async () => records.autos },
    mileageStore: { error: null, loadMileage: async () => records.mileage },
    serviceStore: { error: null, loadScheduleOptions: async () => records.options },
    scheduleStore: { error: null, loadSchedules: async () => records.schedules },
    serviceLogStore: { error: null, loadServiceLogs: async () => records.serviceLogs },
  }
  return { profile, records, stores }
}

test('setup is incomplete only when an applicable checklist step needs attention', async () => {
  const { profile, records, stores } = fixture()
  const check = async () =>
    getSetupSteps(await loadSetupProgress(profile, stores)).some((step) => !step.complete)

  assert.equal(await check(), false)

  profile.disclaimer_acknowledged = false
  assert.equal(await check(), true)
  profile.disclaimer_acknowledged = true

  records.autos = []
  assert.equal(await check(), true)
  records.autos = [{ auto_id: 2, purchase_mileage: 0 }]

  profile.tracking_preferences_confirmed = false
  assert.equal(await check(), true)
  profile.tracking_preferences_confirmed = true

  records.mileage = []
  assert.equal(await check(), true)
  records.mileage = [{ auto_id: 2 }]

  records.options = []
  assert.equal(await check(), true)
  records.options = [{ schedule_id: 3 }]

  records.schedules[0].service.push({ last_miles: null, last_date: null })
  assert.equal(await check(), true)

  records.schedules[0].service[1].service_id = 5
  records.serviceLogs = [{ service_id: 5, service_date: '2026-03-20', service_miles: 242848 }]
  assert.equal(await check(), false)

  records.schedules[0].service[1].is_deferred = true
  assert.equal(await check(), false)

  profile.use_maintenance_tracking = false
  assert.equal(await check(), false)
})

test('setup progress includes associated records and propagates load errors', async () => {
  const { profile, records, stores } = fixture()
  records.options.push({ schedule_id: 4 })
  records.schedules.push({ schedule_id: 99, service: [{ last_miles: null }] })
  const progress = await loadSetupProgress(profile, stores)
  assert.equal(
    getSetupSteps(progress).every((step) => step.complete),
    true,
  )
  assert.equal(progress.services.length, 1)

  stores.mileageStore.error = 'connection lost'
  await assert.rejects(loadSetupProgress(profile, stores), /Unable to load mileage records/)
})

test('disclaimer completion comes only from the saved profile acknowledgment', async () => {
  const { profile, stores } = fixture()
  for (const [value, complete] of [
    [false, false],
    [undefined, false],
    [true, true],
  ]) {
    profile.disclaimer_acknowledged = value
    const steps = getSetupSteps(await loadSetupProgress(profile, stores))
    assert.equal(steps[0].id, 0)
    assert.equal(steps[0].complete, complete)
    assert.equal(
      steps.slice(1).every((step) => step.complete),
      true,
    )
  }
})

test('service attention follows recorded and logged history without treating missing mileage as zero', async () => {
  const { profile, records, stores } = fixture()
  records.schedules = [
    {
      schedule_id: 3,
      auto_id: 2,
      auto: { year: 2020, make: 'Example', model: 'Car' },
      service: [
        { service_id: 4, name: 'Missing' },
        { service_id: 5, name: 'Deferred', is_deferred: true },
        { service_id: 6, name: 'Zero', last_miles: 0 },
        { service_id: 7, name: 'Logged', last_miles: '' },
      ],
    },
  ]
  records.serviceLogs = [
    { service_id: 4, service_miles: null, service_date: null },
    { service_id: 7, service_miles: 12, service_date: null },
  ]
  const progress = await loadSetupProgress(profile, stores)
  assert.deepEqual(
    progress.services
      .filter((service) => !isServiceComplete(service))
      .map((service) => service.name),
    ['Missing'],
  )
  assert.equal(progress.services[0].auto_id, 2)
  assert.equal(progress.services[0].schedule_id, 3)
  assert.equal(progress.services[0].auto.model, 'Car')
  assert.equal(getSetupSteps(progress).find((step) => step.id === 6).complete, false)
  records.schedules[0].service[0].last_date = '2026-01-01'
  assert.equal(
    getSetupSteps(await loadSetupProgress(profile, stores)).find((step) => step.id === 6).complete,
    true,
  )
})
