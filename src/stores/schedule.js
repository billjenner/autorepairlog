import { defineStore, acceptHMRUpdate } from 'pinia'
import { supabase } from '../lib/supabase'
import { fetchAccessibleAutoIds } from '../lib/accessibleAutos'

const SCHEDULE_SELECT =
  '*, auto:auto!inner(isTemplate, is_active, year, make, model, color), ' +
  'service(service_id, name, interval_miles, interval_months, last_date, last_miles, allow_notifications, is_deferred)'

export function templateAutoLabel(auto) {
  if (!auto) {
    return ''
  }

  const yearMake = [auto.year, auto.make].filter((part) => part !== null && part !== '').join('-')
  return [yearMake, auto.model, auto.color].filter(Boolean).join('_')
}

export const useScheduleStore = defineStore('Schedule', {
  state: () => ({
    schedules: [],
    templateSchedules: [],
    templateAutos: [],
    managedSchedules: [],
    managedScheduleAutos: [],
    error: null,
    loading: false,
  }),

  actions: {
    async loadTemplateAutos({ isAdmin = false, profileId = null } = {}) {
      this.error = null
      this.templateAutos = []

      if (!supabase) {
        this.error = 'Supabase client is not configured.'
        return []
      }

      if (!isAdmin && !profileId) {
        return []
      }

      let query = supabase
        .from('auto')
        .select('auto_id, year, make, model, color')
        .eq('is_active', true)
        .eq('isTemplate', false)

      if (!isAdmin) {
        try {
          const ids = await fetchAccessibleAutoIds(supabase, profileId)
          if (!ids.length) return []
          query = query.in('auto_id', ids)
        } catch (error) {
          this.error = error.message
          return []
        }
      }

      const { data, error } = await query
        .order('make', { ascending: true })
        .order('model', { ascending: true })

      if (error) {
        this.error = error.message
        return []
      }

      this.templateAutos = data || []
      return this.templateAutos
    },

    // Non-template schedules for accessible autos, or all autos for admins.
    async loadSchedules({ isAdmin = false, profileId = null } = {}) {
      this.error = null
      this.loading = true

      try {
        if (!supabase) {
          this.error = 'Supabase client is not configured.'
          return []
        }

        if (!isAdmin && !profileId) {
          this.schedules = []
          return []
        }

        let query = supabase
          .from('schedule')
          .select(SCHEDULE_SELECT)
          .eq('is_active', true)
          .eq('service.is_active', true)
          .eq('auto.isTemplate', false)

        if (!isAdmin) {
          try {
            const ids = await fetchAccessibleAutoIds(supabase, profileId)
            if (!ids.length) {
              this.schedules = []
              return []
            }
            query = query.in('auto_id', ids)
          } catch (error) {
            this.schedules = []
            this.error = error.message
            return []
          }
        }

        const { data, error } = await query.order('created_date', { ascending: false })

        if (error) {
          this.error = error.message
          return []
        }

        this.schedules = data || []
        return this.schedules
      } finally {
        this.loading = false
      }
    },

    // Admins see every active schedule (template or not); others only template schedules.
    async loadTemplateSchedules({ isAdmin = false } = {}) {
      if (!supabase) {
        this.error = 'Supabase client is not configured.'
        return []
      }

      let query = supabase
        .from('schedule')
        .select(SCHEDULE_SELECT)
        .eq('is_active', true)
        .eq('service.is_active', true)

      if (!isAdmin) {
        query = query.eq('auto.isTemplate', true)
      }

      const { data, error } = await query.order('created_date', { ascending: false })

      if (error) {
        this.error = error.message
        return []
      }

      this.templateSchedules = data || []
      return this.templateSchedules
    },

    async loadManagedSchedules() {
      this.error = null
      this.loading = true

      try {
        if (!supabase) {
          this.error = 'Supabase client is not configured.'
          return null
        }

        const schedules = []
        let count
        do {
          const {
            data,
            error,
            count: total,
          } = await supabase
            .from('schedule')
            .select(SCHEDULE_SELECT, { count: 'exact' })
            .order('schedule_id', { ascending: true })
            .range(schedules.length, schedules.length + 999)

          if (error) {
            this.error = error.message
            return null
          }
          if (total == null || !Array.isArray(data) || (!data.length && schedules.length < total)) {
            this.error = 'Unable to load the complete schedule list.'
            return null
          }

          count = total
          schedules.push(...data)
        } while (schedules.length < count)

        this.managedSchedules = schedules
        return this.managedSchedules
      } finally {
        this.loading = false
      }
    },

    async loadManagedScheduleAutos() {
      this.error = null

      if (!supabase) {
        this.error = 'Supabase client is not configured.'
        return []
      }

      const { data, error } = await supabase
        .from('auto')
        .select('auto_id, isTemplate, is_active, year, make, model, color')
        .order('is_active', { ascending: false })
        .order('make', { ascending: true })
        .order('model', { ascending: true })

      if (error) {
        this.error = error.message
        return []
      }

      this.managedScheduleAutos = data || []
      return this.managedScheduleAutos
    },

    async createSchedule(schedule = {}) {
      this.error = null
      this.loading = true

      try {
        if (!supabase) {
          this.error = 'Supabase client is not configured.'
          return null
        }

        const { data, error } = await supabase
          .from('schedule')
          .insert({ auto_id: schedule.auto_id || null, notes: schedule.notes?.trim() || null })
          .select()
          .single()

        if (error) {
          this.error = error.message
          return null
        }

        if (schedule.template_schedule_id) {
          const copied = await this.copyServices(schedule.template_schedule_id, data.schedule_id)
          if (!copied) {
            await supabase.from('schedule').delete().eq('schedule_id', data.schedule_id)
            return null
          }
        }

        this.schedules = [data, ...this.schedules]
        return data
      } finally {
        this.loading = false
      }
    },

    // Copies the active services of a template schedule onto another schedule.
    async copyServices(sourceScheduleId, targetScheduleId) {
      const { data: source, error: selectError } = await supabase
        .from('service')
        .select(
          'name, notes, service_type, interval_miles, interval_months, allow_notifications, is_deferred',
        )
        .eq('schedule_id', sourceScheduleId)
        .eq('is_active', true)

      if (selectError) {
        this.error = selectError.message
        return false
      }

      if (!source?.length) {
        return true
      }

      const { error: insertError } = await supabase
        .from('service')
        .insert(source.map((service) => ({ ...service, schedule_id: targetScheduleId })))

      if (insertError) {
        this.error = insertError.message
        return false
      }
      return true
    },

    async loadServices(scheduleId) {
      this.error = null
      if (!supabase) {
        this.error = 'Supabase client is not configured.'
        return []
      }

      const { data, error } = await supabase
        .from('service')
        .select(
          'service_id, name, interval_miles, interval_months, last_date, last_miles, allow_notifications, is_deferred',
        )
        .eq('schedule_id', scheduleId)
        .eq('is_active', true)

      if (error) {
        this.error = error.message
        return []
      }

      const services = data || []
      const serviceIds = services.map((service) => service.service_id).filter(Boolean)
      if (!serviceIds.length) return services

      const { data: logs, error: logError } = await supabase
        .from('service_log')
        .select('service_id, service_date, service_miles, service_order!inner(is_active)')
        .in('service_id', serviceIds)
        .eq('service_order.is_active', true)

      if (logError) {
        this.error = logError.message
        return []
      }

      const logsByServiceId = new Map()
      for (const log of logs || []) {
        const serviceLogs = logsByServiceId.get(log.service_id) || []
        serviceLogs.push(log)
        logsByServiceId.set(log.service_id, serviceLogs)
      }

      return services.map((service) => {
        const serviceLogs = logsByServiceId.get(service.service_id) || []
        const loggedMiles = serviceLogs
          .filter(
            (log) =>
              log.service_miles !== null &&
              log.service_miles !== undefined &&
              log.service_miles !== '',
          )
          .map((log) => Number(log.service_miles))
          .filter(Number.isFinite)
        const loggedDates = serviceLogs
          .map((log) => (log.service_date ? String(log.service_date).slice(0, 10) : null))
          .filter(Boolean)
          .sort()
        const storedMiles =
          service.last_miles !== null &&
          service.last_miles !== undefined &&
          service.last_miles !== '' &&
          Number.isFinite(Number(service.last_miles))
            ? Number(service.last_miles)
            : null
        const loggedLastDate = loggedDates.at(-1) || null
        const storedLastDate = service.last_date ? String(service.last_date).slice(0, 10) : null

        return {
          ...service,
          last_miles:
            loggedMiles.length &&
            (storedMiles === null || Math.max(...loggedMiles) > storedMiles)
              ? Math.max(...loggedMiles)
              : service.last_miles,
          last_date:
            loggedLastDate && (!storedLastDate || loggedLastDate > storedLastDate)
              ? loggedLastDate
              : service.last_date,
        }
      })
    },

    async deleteService(serviceId) {
      this.error = null
      if (!supabase) {
        this.error = 'Supabase client is not configured.'
        return false
      }

      const { data, error } = await supabase
        .from('service')
        .update({ is_active: false })
        .eq('service_id', serviceId)
        .select('service_id')
        .maybeSingle()

      if (error) {
        this.error = error.message
        return false
      }
      if (!data) {
        this.error = 'The service could not be deleted or is no longer accessible.'
        return false
      }
      return true
    },

    async updateServiceLastValues(updates = []) {
      this.error = null
      this.loading = true

      try {
        if (!supabase) {
          this.error = 'Supabase client is not configured.'
          return false
        }

        for (const {
          service_id,
          last_miles,
          last_date,
          allow_notifications,
          is_deferred,
        } of updates) {
          const { data, error } = await supabase
            .from('service')
            .update({ last_miles, last_date, allow_notifications, is_deferred })
            .eq('service_id', service_id)
            .select('service_id')
            .maybeSingle()

          if (error) {
            this.error = error.message
            return false
          }
          if (!data) {
            this.error = 'The service could not be updated or is no longer accessible.'
            return false
          }
        }
        return true
      } finally {
        this.loading = false
      }
    },

    async updateSchedule(scheduleId, schedule = {}) {
      this.error = null
      this.loading = true

      try {
        if (!supabase) {
          this.error = 'Supabase client is not configured.'
          return null
        }

        if (!scheduleId) {
          this.error = 'A schedule is required to update.'
          return null
        }

        const { data, error } = await supabase
          .from('schedule')
          .update({ auto_id: schedule.auto_id || null, notes: schedule.notes?.trim() || null })
          .eq('schedule_id', scheduleId)
          .select()
          .single()

        if (error) {
          this.error = error.message
          return null
        }

        this.schedules = this.schedules.map((item) =>
          item.schedule_id === scheduleId ? data : item,
        )
        return data
      } finally {
        this.loading = false
      }
    },

    async saveManagedSchedule(scheduleId, schedule = {}) {
      this.error = null
      this.loading = true

      try {
        if (!supabase) {
          this.error = 'Supabase client is not configured.'
          return null
        }
        if (!schedule.auto_id) {
          this.error = 'An auto is required for the schedule.'
          return null
        }

        const payload = {
          auto_id: schedule.auto_id,
          notes: schedule.notes?.trim() || null,
          is_active: Boolean(schedule.is_active),
        }
        const query = scheduleId
          ? supabase.from('schedule').update(payload).eq('schedule_id', scheduleId)
          : supabase.from('schedule').insert(payload)
        const { data, error } = await query.select(SCHEDULE_SELECT).single()

        if (error) {
          this.error = error.message
          return null
        }

        if (scheduleId) {
          this.managedSchedules = this.managedSchedules.map((item) =>
            item.schedule_id === scheduleId ? data : item,
          )
        } else {
          this.managedSchedules = [data, ...this.managedSchedules]
        }
        return data
      } finally {
        this.loading = false
      }
    },

    async permanentlyDeleteSchedule(scheduleId) {
      this.error = null
      this.loading = true

      try {
        if (!supabase) {
          this.error = 'Supabase client is not configured.'
          return false
        }
        if (!scheduleId) {
          this.error = 'A schedule is required to delete.'
          return false
        }

        const { data, error } = await supabase
          .from('schedule')
          .delete()
          .eq('schedule_id', scheduleId)
          .select('schedule_id')
          .maybeSingle()

        if (error) {
          this.error = error.message
          return false
        }
        if (!data) {
          this.error = 'The schedule could not be deleted or no longer exists.'
          return false
        }

        this.managedSchedules = this.managedSchedules.filter(
          (item) => item.schedule_id !== scheduleId,
        )
        this.schedules = this.schedules.filter((item) => item.schedule_id !== scheduleId)
        this.templateSchedules = this.templateSchedules.filter(
          (item) => item.schedule_id !== scheduleId,
        )
        return true
      } finally {
        this.loading = false
      }
    },

    async deleteSchedule(scheduleId) {
      this.error = null
      this.loading = true

      try {
        if (!supabase) {
          this.error = 'Supabase client is not configured.'
          return false
        }

        if (!scheduleId) {
          this.error = 'A schedule is required to delete.'
          return false
        }

        const { data, error } = await supabase
          .from('schedule')
          .update({ is_active: false })
          .eq('schedule_id', scheduleId)
          .select('schedule_id')
          .maybeSingle()

        if (error) {
          this.error = error.message
          return false
        }
        if (!data) {
          this.error = 'The schedule could not be deleted or is no longer accessible.'
          return false
        }

        this.schedules = this.schedules.filter((item) => item.schedule_id !== scheduleId)
        return true
      } finally {
        this.loading = false
      }
    },
  },
})

if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(useScheduleStore, import.meta.hot))
}
