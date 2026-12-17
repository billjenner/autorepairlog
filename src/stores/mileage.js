import { defineStore, acceptHMRUpdate } from 'pinia'
import { supabase } from '../lib/supabase'

export const useMileageStore = defineStore('Mileage', {
  state: () => ({
    mileage: [],
    error: null,
    loading: false,
  }),

  actions: {
    async hasMileageRecord(autoId, date, miles) {
      if (!supabase) throw new Error('Supabase client is not configured.')
      const { data, error } = await supabase
        .from('mileage')
        .select('mileage_id')
        .eq('auto_id', autoId)
        .eq('date', date)
        .eq('miles', miles)
        .eq('is_active', true)
        .limit(1)
        .maybeSingle()
      if (error) throw error
      return Boolean(data)
    },

    async fetchLatestMilesChecked(autoId, throughDate = null) {
      if (!supabase) throw new Error('Supabase client is not configured.')
      let query = supabase
        .from('mileage')
        .select('miles')
        .eq('auto_id', autoId)
        .eq('is_active', true)
      if (throughDate) query = query.lte('date', throughDate)
      const { data, error } = await query
        .order('date', { ascending: false, nullsFirst: false })
        .order('created_date', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (error) throw error
      return data?.miles ?? null
    },

    buildPayload(record = {}) {
      return {
        auto_id: record.auto_id,
        miles: Math.trunc(Number(record.miles)),
        date: record.date || null,
      }
    },

    validate(record = {}) {
      if (!record.auto_id) {
        return 'Select an auto.'
      }

      const miles = Number(record.miles)
      if (record.miles === null || record.miles === '' || !Number.isFinite(miles) || miles < 0) {
        return 'Miles must be zero or greater.'
      }

      if (!record.date) {
        return 'Date is required.'
      }

      return null
    },

    async loadMileage(autoIds) {
      this.error = null
      this.loading = true

      try {
        if (!supabase) {
          this.error = 'Supabase client is not configured.'
          return []
        }

        if (!autoIds?.length) {
          this.mileage = []
          return []
        }

        const { data, error } = await supabase
          .from('mileage')
          .select('*')
          .in('auto_id', autoIds)
          .eq('is_active', true)
          .order('date', { ascending: false, nullsFirst: false })
          .order('created_date', { ascending: false })

        if (error) {
          this.error = error.message
          return []
        }

        this.mileage = data || []
        return this.mileage
      } finally {
        this.loading = false
      }
    },

    // Returns the miles of the latest active record for an auto, or null.
    async fetchLatestMiles(autoId) {
      if (!supabase || !autoId) {
        return null
      }

      const { data, error } = await supabase
        .from('mileage')
        .select('miles')
        .eq('auto_id', autoId)
        .eq('is_active', true)
        .order('date', { ascending: false, nullsFirst: false })
        .order('created_date', { ascending: false })
        .limit(1)

      if (error) {
        return null
      }

      return data?.[0]?.miles ?? null
    },

    // Returns the latest active mileage record for an auto, or null.
    async fetchLatestRecord(autoId) {
      if (!supabase || !autoId) {
        return null
      }

      const { data, error } = await supabase
        .from('mileage')
        .select('miles, date')
        .eq('auto_id', autoId)
        .eq('is_active', true)
        .order('date', { ascending: false, nullsFirst: false })
        .order('created_date', { ascending: false })
        .limit(1)

      if (error) {
        return null
      }

      return data?.[0] ?? null
    },

    async fetchHighestMilesBeforeDate(autoId, date) {
      this.error = null

      if (!supabase) {
        this.error = 'Supabase client is not configured.'
        return null
      }

      if (!autoId || !date) {
        this.error = 'An auto and service date are required to validate mileage.'
        return null
      }

      const { data, error } = await supabase
        .from('mileage')
        .select('miles')
        .eq('auto_id', autoId)
        .eq('is_active', true)
        .lt('date', date)
        .order('miles', { ascending: false })
        .limit(1)
        .maybeSingle()

      if (error) {
        this.error = error.message
        return null
      }

      return data?.miles ?? null
    },

    async createMileage(record = {}) {
      this.error = null

      const validationError = this.validate(record)
      if (validationError) {
        this.error = validationError
        return null
      }

      this.loading = true

      try {
        if (!supabase) {
          this.error = 'Supabase client is not configured.'
          return null
        }

        const { data, error } = await supabase
          .from('mileage')
          .insert(this.buildPayload(record))
          .select()
          .single()

        if (error) {
          this.error = error.message
          return null
        }

        this.mileage = [data, ...this.mileage]
        return data
      } finally {
        this.loading = false
      }
    },

    async updateMileage(mileageId, record = {}) {
      this.error = null

      const validationError = this.validate(record)
      if (validationError) {
        this.error = validationError
        return null
      }

      this.loading = true

      try {
        if (!supabase) {
          this.error = 'Supabase client is not configured.'
          return null
        }

        if (!mileageId) {
          this.error = 'A mileage record is required to update.'
          return null
        }

        const { data, error } = await supabase
          .from('mileage')
          .update(this.buildPayload(record))
          .eq('mileage_id', mileageId)
          .select()
          .single()

        if (error) {
          this.error = error.message
          return null
        }

        this.mileage = this.mileage.map((item) => (item.mileage_id === mileageId ? data : item))
        return data
      } finally {
        this.loading = false
      }
    },

    async deleteMileage(mileageId) {
      this.error = null
      this.loading = true

      try {
        if (!supabase) {
          this.error = 'Supabase client is not configured.'
          return false
        }

        if (!mileageId) {
          this.error = 'A mileage record is required to delete.'
          return false
        }

        const { data, error } = await supabase
          .from('mileage')
          .delete()
          .eq('mileage_id', mileageId)
          .select('mileage_id')
          .maybeSingle()

        if (error) {
          this.error = error.message
          return false
        }
        if (!data) {
          this.error = 'The mileage record could not be deleted or is no longer accessible.'
          return false
        }

        this.mileage = this.mileage.filter((item) => item.mileage_id !== mileageId)
        return true
      } finally {
        this.loading = false
      }
    },
  },
})

if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(useMileageStore, import.meta.hot))
}
