import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getSetupSteps, loadSetupProgress, redirectToSetupIfNeeded } from './gettingStarted.js'

function fixture() {
  const profile = {
    profile_id: 1,
    tracking_preferences_confirmed: true,
    use_maintenance_tracking: true,
  }
  const records = {
    autos: [{ auto_id: 2, purchase_mileage: 0 }],
    mileage: [{ auto_id: 2 }],
    options: [{ schedule_id: 3 }],
    schedules: [{ schedule_id: 3, service: [{ last_miles: 0 }] }],
  }
  const stores = {
    autoStore: { error: null, loadAuto: async () => records.autos },
    mileageStore: { error: null, loadMileage: async () => records.mileage },
    serviceStore: { error: null, loadScheduleOptions: async () => records.options },
    scheduleStore: { error: null, loadSchedules: async () => records.schedules },
  }
  return { profile, records, stores }
}

test('login routes to setup only when an applicable checklist step is incomplete', async () => {
  const { profile, records, stores } = fixture()
  const paths = []
  const router = { push: async (path) => paths.push(path) }
  const check = () => redirectToSetupIfNeeded(profile, stores, router, () => true)

  await check()
  assert.deepEqual(paths, [])

  records.autos = []
  await check()
  assert.deepEqual(paths.splice(0), ['/setup'])
  records.autos = [{ auto_id: 2, purchase_mileage: 0 }]

  profile.tracking_preferences_confirmed = false
  await check()
  assert.deepEqual(paths.splice(0), ['/setup'])
  profile.tracking_preferences_confirmed = true

  records.mileage = []
  await check()
  assert.deepEqual(paths.splice(0), ['/setup'])
  records.mileage = [{ auto_id: 2 }]

  records.options = []
  await check()
  assert.deepEqual(paths.splice(0), ['/setup'])
  records.options = [{ schedule_id: 3 }]

  records.schedules[0].service.push({ last_miles: null, last_date: null })
  await check()
  assert.deepEqual(paths.splice(0), ['/setup'])

  profile.use_maintenance_tracking = false
  await check()
  assert.deepEqual(paths, [])
})

test('setup progress includes associated records and propagates load errors', async () => {
  const { profile, records, stores } = fixture()
  records.options.push({ schedule_id: 4 })
  records.schedules.push({ schedule_id: 99, service: [{ last_miles: null }] })
  const progress = await loadSetupProgress(profile, stores)
  assert.equal(getSetupSteps(progress).every((step) => step.complete), true)
  assert.equal(progress.services.length, 1)

  stores.mileageStore.error = 'connection lost'
  await assert.rejects(loadSetupProgress(profile, stores), /Unable to load mileage records/)
  const paths = []
  await assert.rejects(
    redirectToSetupIfNeeded(profile, stores, { push: (path) => paths.push(path) }, () => true),
    /Unable to load mileage records/,
  )
  assert.deepEqual(paths, [])
})

test('a late setup check does not redirect after the user navigates away or signs out', async () => {
  const { profile, stores } = fixture()
  profile.tracking_preferences_confirmed = false
  const paths = []
  await redirectToSetupIfNeeded(profile, stores, { push: (path) => paths.push(path) }, () => false)
  assert.deepEqual(paths, [])
})
