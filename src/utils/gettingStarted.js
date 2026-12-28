function hasValue(service) {
  return (
    hasMileageValue(service.last_miles) ||
    hasMileageValue(service.last_log_miles) ||
    Boolean(service.last_date || service.last_log_date)
  )
}

function hasMileageValue(value) {
  return value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value))
}

export function isServiceComplete(service) {
  return Boolean(service.is_deferred) || hasValue(service)
}

export async function loadSetupProgress(
  profile,
  { autoStore, mileageStore, serviceStore, scheduleStore, serviceLogStore },
) {
  const autos = await autoStore.loadAuto(profile.profile_id)
  if (autoStore.error) throw new Error(`Unable to load associated autos: ${autoStore.error}`)

  const mileageRecords = await mileageStore.loadMileage(autos.map((auto) => auto.auto_id))
  if (mileageStore.error) {
    throw new Error(`Unable to load mileage records: ${mileageStore.error}`)
  }

  const progress = {
    disclaimerAcknowledged: profile.disclaimer_acknowledged === true,
    hasAuto: autos.length > 0,
    hasMileage: autos.some((auto) => {
      const autoRecords = mileageRecords.filter((record) => record.auto_id === auto.auto_id)
      const hasInitial = hasMileageValue(auto.purchase_mileage) || autoRecords.length > 0
      return hasInitial && autoRecords.length > 0
    }),
    preferencesComplete: profile.tracking_preferences_confirmed === true,
    maintenanceEnabled: profile.use_maintenance_tracking !== false,
    hasSchedule: false,
    services: [],
  }

  if (progress.maintenanceEnabled) {
    const [scheduleOptions, schedules, serviceLogs] = await Promise.all([
      serviceStore.loadScheduleOptions({ profileId: profile.profile_id }),
      scheduleStore.loadSchedules({ profileId: profile.profile_id }),
      serviceLogStore.loadServiceLogs(),
    ])
    if (serviceStore.error) throw new Error(`Unable to load schedules: ${serviceStore.error}`)
    if (scheduleStore.error) {
      throw new Error(`Unable to load scheduled services: ${scheduleStore.error}`)
    }
    if (serviceLogStore.error) {
      throw new Error(`Unable to load service history: ${serviceLogStore.error}`)
    }

    progress.hasSchedule = scheduleOptions.length > 0
    const scheduleIds = new Set(scheduleOptions.map((schedule) => String(schedule.schedule_id)))
    const logsByServiceId = new Map()
    for (const log of serviceLogs || []) {
      const id = String(log.service_id)
      const logs = logsByServiceId.get(id) || []
      logs.push(log)
      logsByServiceId.set(id, logs)
    }
    progress.services = schedules
      .filter((schedule) => scheduleIds.has(String(schedule.schedule_id)))
      .flatMap((schedule) =>
        (schedule.service || []).map((service) => ({
          ...service,
          schedule_id: schedule.schedule_id,
          auto_id: schedule.auto_id,
          auto: schedule.auto,
        })),
      )
      .map((service) => {
        const logs = logsByServiceId.get(String(service.service_id)) || []
        const loggedMiles = logs
          .map((log) => log.service_miles)
          .filter(hasMileageValue)
          .map(Number)
        const loggedDates = logs
          .map((log) => log.service_date)
          .filter(Boolean)
          .sort()
        return {
          ...service,
          last_log_miles: loggedMiles.length ? Math.max(...loggedMiles) : null,
          last_log_date: loggedDates.at(-1) || null,
        }
      })
  }

  return progress
}

export function getSetupSteps(progress) {
  const steps = [
    {
      id: 0,
      title: 'Disclaimer',
      description:
        "<strong>Disclaimer:</strong> Always follow the manufacturer's recommendations and safety guidelines for all repairs and maintenance. This tool is intended for tracking and informational purposes only. The provider assumes no responsibility or liability for any decisions, repairs, or actions taken based on information recorded or provided through this logger.",
      complete: progress.disclaimerAcknowledged === true,
      isDisclaimer: true,
    },
    {
      id: 1,
      title: 'Set up an auto',
      description:
        'Add an auto to your profile, or make sure an auto shared with you is available here.',
      complete: progress.hasAuto,
      to: '/auto',
      action: 'Go to Autos',
    },
    {
      id: 2,
      title: 'Record initial and latest mileage',
      description:
        'At least one associated auto needs an initial mileage and an active latest mileage record.',
      complete: progress.hasMileage,
      to: '/auto',
      action: 'Add mileage in Autos',
    },
    {
      id: 3,
      title: 'Choose your tracking preferences',
      description: 'Choose which activities you want to track. You can change these in Profile.',
      complete: progress.preferencesComplete,
    },
  ]

  if (progress.maintenanceEnabled) {
    steps.push(
      {
        id: 4,
        title: 'Create a schedule',
        description: 'Create at least one schedule for an auto associated with your profile.',
        complete: progress.hasSchedule,
        to: '/schedule',
        action: 'Go to Schedules',
      },
      {
        id: 5,
        title: 'Record a last service',
        description: 'Enter the last mileage or date for at least one scheduled service.',
        complete: progress.services.some(isServiceComplete),
        to: '/schedule',
        action: 'Update Last Service',
      },
      {
        id: 6,
        title: 'Complete service history',
        description: 'Enter a last mileage or date for every active scheduled service or defer.',
        complete: progress.services.length > 0 && progress.services.every(isServiceComplete),
        action: 'Review Services',
      },
    )
  }

  return steps
}
