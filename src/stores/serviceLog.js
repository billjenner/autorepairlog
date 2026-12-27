import { defineStore, acceptHMRUpdate } from 'pinia'
import { supabase } from '../lib/supabase'
import { fetchAccessibleAutoIds } from '../lib/accessibleAutos'

const LOG_SELECT =
  '*, service_order:service_order_id(service_order_id, auto_id, shop_name, mechanic_name, ' +
  'invoice_number, service_date, mileage_at_service, is_complete, invoice_url, notes)'

export const useServiceLogStore = defineStore('ServiceLog', {
  state: () => ({
    serviceLogs: [],
    orderOptions: [],
    error: null,
    loading: false,
  }),

  actions: {
    buildPayload(log = {}) {
      const parts = Number(log.parts)
      const labor = Number(log.labor)
      const normalizedParts =
        Number.isFinite(parts) && parts > 0 ? Math.round(parts * 100) / 100 : 0
      const normalizedLabor =
        Number.isFinite(labor) && labor > 0 ? Math.round(labor * 100) / 100 : 0

      const totalCost = Number(log.total_cost)
      const calculatedTotal = Math.round((normalizedParts + normalizedLabor) * 100) / 100

      return {
        service_order_id: log.service_order_id || null,
        ...(log.service_id !== null &&
        log.service_id !== undefined &&
        Number(log.service_id) >= 0
          ? { service_id: Number(log.service_id) }
          : {}),
        ...(log.service_type !== undefined ? { service_type: log.service_type || null } : {}),
        ...(log.service_date ? { service_date: log.service_date } : {}),
        ...(log.service_miles !== undefined && log.service_miles !== null
          ? { service_miles: Math.round(Number(log.service_miles)) || 0 }
          : {}),
        name: log.name?.trim() || null,
        notes: log.notes?.trim() || null,
        parts: normalizedParts,
        labor: normalizedLabor,
        // A caller-supplied total is only honored when explicitly flagged.
        total_cost:
          log.use_total_cost && Number.isFinite(totalCost) && totalCost >= 0
            ? Math.round(totalCost * 100) / 100
            : calculatedTotal,
      }
    },

    // Active service orders for all autos when admin, otherwise accessible autos.
    async loadOrderOptions({ isAdmin = false, profileId = null } = {}) {
      this.error = null
      this.orderOptions = []

      if (!supabase) {
        this.error = 'Supabase client is not configured.'
        return []
      }

      if (!isAdmin && !profileId) {
        return []
      }

      let query = supabase
        .from('service_order')
        .select(
          'service_order_id, invoice_number, service_date, auto_id, auto:auto_id!inner(year, make, model, color, isTemplate)',
        )
        .eq('is_active', true)
        .eq('auto.is_active', true)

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

      const { data, error } = await query.order('service_date', {
        ascending: false,
        nullsFirst: false,
      })

      if (error) {
        this.error = error.message
        return []
      }

      this.orderOptions = data || []
      return this.orderOptions
    },

    async loadServiceLogs() {
      this.error = null
      this.loading = true

      try {
        if (!supabase) {
          this.error = 'Supabase client is not configured.'
          return []
        }

        const { data, error } = await supabase
          .from('service_log')
          .select(LOG_SELECT)
          .order('created_date', { ascending: false })

        if (error) {
          this.error = error.message
          return []
        }

        this.serviceLogs = data || []
        return this.serviceLogs
      } finally {
        this.loading = false
      }
    },

    async fetchLogsForOrder(serviceOrderId) {
      this.error = null

      if (!supabase) {
        this.error = 'Supabase client is not configured.'
        return []
      }

      const { data, error } = await supabase
        .from('service_log')
        .select('*')
        .eq('service_order_id', serviceOrderId)
        .order('created_date', { ascending: true })

      if (error) {
        this.error = error.message
        return []
      }

      return data || []
    },

    async fetchLogCountsForOrders(serviceOrderIds) {
      this.error = null

      if (!supabase) {
        this.error = 'Supabase client is not configured.'
        return null
      }

      const orderIds = [...new Set(serviceOrderIds || [])]
      const counts = Object.fromEntries(orderIds.map((id) => [id, 0]))
      if (!orderIds.length) {
        return counts
      }

      const pageSize = 1000
      let offset = 0

      while (true) {
        const { data, error } = await supabase
          .from('service_log')
          .select('service_order_id')
          .in('service_order_id', orderIds)
          .range(offset, offset + pageSize - 1)

        if (error) {
          this.error = error.message
          return null
        }

        for (const log of data || []) {
          counts[log.service_order_id] += 1
        }

        if (!data || data.length < pageSize) {
          return counts
        }

        offset += pageSize
      }
    },

    async fetchLogSearchValuesForOrders(serviceOrderIds) {
      this.error = null

      if (!supabase) {
        this.error = 'Supabase client is not configured.'
        return null
      }

      const orderIds = [...new Set(serviceOrderIds || [])]
      const values = Object.fromEntries(orderIds.map((id) => [id, []]))
      if (!orderIds.length) return values

      const pageSize = 1000
      let offset = 0

      while (true) {
        const { data, error } = await supabase
          .from('service_log')
          .select(
            'service_order_id, name, description, notes, service_type, parts, labor, total_cost',
          )
          .in('service_order_id', orderIds)
          .range(offset, offset + pageSize - 1)

        if (error) {
          this.error = error.message
          return null
        }

        for (const log of data || []) {
          values[log.service_order_id].push(
            [log.name, log.description, log.notes, log.service_type, log.parts, log.labor, log.total_cost]
              .filter((value) => value !== null && value !== undefined)
              .join(' '),
          )
        }

        if (!data || data.length < pageSize) return values
        offset += pageSize
      }
    },

    async createServiceLog(log = {}) {
      this.error = null
      this.loading = true

      try {
        if (!supabase) {
          this.error = 'Supabase client is not configured.'
          return null
        }

        const { data, error } = await supabase
          .from('service_log')
          .insert(this.buildPayload(log))
          .select(LOG_SELECT)
          .single()

        if (error) {
          this.error = error.message
          return null
        }

        this.serviceLogs = [data, ...this.serviceLogs]
        return data
      } finally {
        this.loading = false
      }
    },

    async updateServiceLog(serviceLogId, log = {}) {
      this.error = null
      this.loading = true

      try {
        if (!supabase) {
          this.error = 'Supabase client is not configured.'
          return null
        }

        if (!serviceLogId) {
          this.error = 'A service log is required to update.'
          return null
        }

        const { data, error } = await supabase
          .from('service_log')
          .update(this.buildPayload(log))
          .eq('service_log_id', serviceLogId)
          .select(LOG_SELECT)
          .single()

        if (error) {
          this.error = error.message
          return null
        }

        this.serviceLogs = this.serviceLogs.map((item) =>
          item.service_log_id === serviceLogId ? data : item,
        )
        return data
      } finally {
        this.loading = false
      }
    },

    async syncServiceLogsWithOrder(order = {}) {
      this.error = null

      if (!supabase) {
        this.error = 'Supabase client is not configured.'
        return false
      }

      if (!order.service_order_id) {
        this.error = 'A service order is required to update its service logs.'
        return false
      }

      const mileage = Number(order.mileage_at_service)
      const payload = {
        service_miles:
          order.mileage_at_service !== '' &&
          order.mileage_at_service !== null &&
          order.mileage_at_service !== undefined &&
          Number.isFinite(mileage) &&
          mileage >= 0
            ? Math.trunc(mileage)
            : null,
        service_date: order.service_date || null,
      }
      const { error } = await supabase
        .from('service_log')
        .update(payload)
        .eq('service_order_id', order.service_order_id)

      if (error) {
        this.error = error.message
        return false
      }

      this.serviceLogs = this.serviceLogs.map((log) =>
        log.service_order_id === order.service_order_id ? { ...log, ...payload } : log,
      )
      return true
    },

    // service_log has no is_active column, so deletes are permanent.
    async deleteServiceLog(serviceLogId) {
      this.error = null
      this.loading = true

      try {
        if (!supabase) {
          this.error = 'Supabase client is not configured.'
          return false
        }

        if (!serviceLogId) {
          this.error = 'A service log is required to delete.'
          return false
        }

        const { data, error } = await supabase
          .from('service_log')
          .delete()
          .eq('service_log_id', serviceLogId)
          .select('service_log_id')
          .maybeSingle()

        if (error) {
          this.error = error.message
          return false
        }
        if (!data) {
          this.error = 'The service log could not be deleted or is no longer accessible.'
          return false
        }

        this.serviceLogs = this.serviceLogs.filter((item) => item.service_log_id !== serviceLogId)
        return true
      } finally {
        this.loading = false
      }
    },
  },
})

if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(useServiceLogStore, import.meta.hot))
}
