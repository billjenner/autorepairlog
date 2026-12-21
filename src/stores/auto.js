import { defineStore, acceptHMRUpdate } from 'pinia'
import { supabase } from '../lib/supabase'
import { fetchAccessibleAutoIds } from '../lib/accessibleAutos'

const AUTO_PHOTO_BUCKET = 'auto-photos'
const AUTO_PHOTO_MAX_BYTES = 10 * 1024 * 1024

export const useAutoStore = defineStore('Auto', {
  state: () => ({
    auto: [],
    managedAutos: [],
    error: null,
    loading: false,
  }),

  actions: {
    toNullableNonNegativeInteger(value) {
      if (value === null || value === undefined || value === '') {
        return null
      }

      const numericValue = Number(value)
      if (!Number.isFinite(numericValue) || numericValue < 0) {
        return null
      }

      return Math.trunc(numericValue)
    },

    buildAutoPayload(auto = {}) {
      return {
        isTemplate: Boolean(auto.isTemplate),
        year: this.toNullableNonNegativeInteger(auto.year),
        make: auto.make?.trim() || null,
        model: auto.model?.trim() || null,
        color: auto.color?.trim() || null,
        vin: auto.vin?.trim() || null,
        purchase_date: auto.purchase_date || null,
        purchase_amount: this.toNullableNonNegativeInteger(auto.purchase_amount),
        purchase_mileage: this.toNullableNonNegativeInteger(auto.purchase_mileage),
      }
    },

    async loadAuto(profileId) {
      this.error = null
      this.loading = true

      try {
        if (!supabase) {
          this.error = 'Supabase client is not configured.'
          return []
        }

        if (!profileId) {
          this.auto = []
          this.error = 'Create a profile before managing auto.'
          return []
        }

        let autoIds
        try {
          autoIds = await fetchAccessibleAutoIds(supabase, profileId)
        } catch (error) {
          this.auto = []
          this.error = error.message
          return []
        }
        if (!autoIds.length) {
          this.auto = []
          return []
        }

        const { data, error } = await supabase
          .from('auto')
          .select('*, schedule(schedule_id, service(count))')
          .in('auto_id', autoIds)
          .eq('is_active', true)
          .order('created_date', { ascending: false })

        if (error) {
          this.error = error.message
          return []
        }

        this.auto = data || []
        return this.auto
      } finally {
        this.loading = false
      }
    },

    async createAuto(profileId, auto = {}) {
      this.error = null
      this.loading = true

      try {
        if (!supabase) {
          this.error = 'Supabase client is not configured.'
          return null
        }

        if (!profileId) {
          this.error = 'Create a profile before adding a auto.'
          return null
        }

        const { data, error } = await supabase
          .rpc('create_owned_auto', {
            auto_data: { ...this.buildAutoPayload(auto), profile_id: profileId },
          })
          .single()

        if (error) {
          this.error = error.message
          return null
        }

        this.auto = [data, ...this.auto]
        return data
      } finally {
        this.loading = false
      }
    },

    async loadManagedAutos() {
      this.error = null
      this.loading = true
      try {
        if (!supabase) {
          this.error = 'Supabase client is not configured.'
          return null
        }
        const autos = []
        let count
        do {
          const {
            data,
            error,
            count: total,
          } = await supabase
            .from('auto')
            .select('*, schedule(schedule_id, is_active, service(count))', { count: 'exact' })
            .order('auto_id', { ascending: true })
            .range(autos.length, autos.length + 999)
          if (error) {
            this.error = error.message
            return null
          }
          if (total == null || !Array.isArray(data) || (!data.length && autos.length < total)) {
            this.error = 'Unable to load the complete auto list.'
            return null
          }
          count = total
          autos.push(...data)
        } while (autos.length < count)
        this.managedAutos = autos
        return this.managedAutos
      } finally {
        this.loading = false
      }
    },

    async updateManagedAuto(autoId, auto) {
      this.error = null
      this.loading = true
      try {
        if (!supabase) {
          this.error = 'Supabase client is not configured.'
          return null
        }
        if (!autoId) {
          this.error = 'An auto is required to update an auto.'
          return null
        }
        const payload = this.buildAutoPayload(auto)
        payload.is_active = Boolean(auto.is_active)
        const { data, error } = await supabase
          .from('auto')
          .update(payload)
          .eq('auto_id', autoId)
          .select()
          .single()
        if (error) {
          this.error = error.message
          return null
        }
        this.managedAutos = this.managedAutos.map((item) =>
          item.auto_id === autoId ? { ...item, ...data } : item,
        )
        this.auto = this.auto.map((item) => (item.auto_id === autoId ? { ...item, ...data } : item))
        return data
      } finally {
        this.loading = false
      }
    },

    async permanentlyDeleteAuto(autoId) {
      this.error = null
      this.loading = true
      try {
        if (!supabase) {
          this.error = 'Supabase client is not configured.'
          return false
        }
        if (!autoId) {
          this.error = 'An auto is required for permanent deletion.'
          return false
        }
        const { data, error } = await supabase.rpc('admin_delete_auto', { target_auto_id: autoId })
        if (error) {
          this.error = error.message
          return false
        }
        if (data !== true) {
          this.error = 'The auto could not be deleted or no longer exists.'
          return false
        }
        this.managedAutos = this.managedAutos.filter((item) => item.auto_id !== autoId)
        this.auto = this.auto.filter((item) => item.auto_id !== autoId)
        return true
      } finally {
        this.loading = false
      }
    },

    async updateAuto(autoId, auto = {}) {
      this.error = null
      this.loading = true

      try {
        if (!supabase) {
          this.error = 'Supabase client is not configured.'
          return null
        }

        if (!autoId) {
          this.error = 'An auto is required to update an auto.'
          return null
        }

        const payload = this.buildAutoPayload(auto)

        const { data, error } = await supabase
          .from('auto')
          .update(payload)
          .eq('auto_id', autoId)
          .select()
          .single()

        if (error) {
          this.error = error.message
          return null
        }

        this.auto = this.auto.map((item) => (item.auto_id === autoId ? { ...item, ...data } : item))
        return data
      } finally {
        this.loading = false
      }
    },

    async getAutoPhotoUrl(photoPath) {
      this.error = null

      if (!supabase) {
        this.error = 'Supabase client is not configured.'
        return null
      }

      if (!photoPath) {
        return null
      }

      const { data, error } = await supabase.storage
        .from(AUTO_PHOTO_BUCKET)
        .createSignedUrl(photoPath, 3600)

      if (error) {
        this.error = error.message
        return null
      }

      return data.signedUrl
    },

    async uploadAutoPhoto(profileId, autoId, file, previousPhotoPath = undefined) {
      this.error = null
      this.loading = true

      try {
        if (!supabase) {
          this.error = 'Supabase client is not configured.'
          return null
        }

        if (!profileId || !autoId || !file) {
          this.error = 'A profile, auto, and photo are required to upload an auto photo.'
          return null
        }

        if (!file.type.startsWith('image/')) {
          this.error = 'Choose an image file to upload.'
          return null
        }

        if (file.size > AUTO_PHOTO_MAX_BYTES) {
          this.error = 'Auto photo must be 10 MB or smaller.'
          return null
        }

        const extension = file.name
          .split('.')
          .pop()
          ?.toLowerCase()
          .replace(/[^a-z0-9]/g, '')
        const photoPath = `${profileId}/${autoId}/${crypto.randomUUID()}${extension ? `.${extension}` : ''}`
        const { error: uploadError } = await supabase.storage
          .from(AUTO_PHOTO_BUCKET)
          .upload(photoPath, file, { contentType: file.type, upsert: false })

        if (uploadError) {
          this.error = uploadError.message
          return null
        }

        const existingPhotoPath =
          previousPhotoPath === undefined
            ? this.auto.find((item) => item.auto_id === autoId)?.photo_url
            : previousPhotoPath
        const { data, error } = await supabase
          .from('auto')
          .update({ photo_url: photoPath })
          .eq('auto_id', autoId)
          .select()
          .single()

        if (error) {
          const { error: cleanupError } = await supabase.storage
            .from(AUTO_PHOTO_BUCKET)
            .remove([photoPath])
          this.error = cleanupError
            ? `${error.message} The uploaded photo could not be cleaned up: ${cleanupError.message}`
            : error.message
          return null
        }

        this.auto = this.auto.map((item) => (item.auto_id === autoId ? { ...item, ...data } : item))
        this.managedAutos = this.managedAutos.map((item) =>
          item.auto_id === autoId ? { ...item, ...data } : item,
        )

        if (existingPhotoPath && existingPhotoPath !== photoPath) {
          const { error: cleanupError } = await supabase.storage
            .from(AUTO_PHOTO_BUCKET)
            .remove([existingPhotoPath])

          if (cleanupError) {
            this.error = `Photo updated, but the previous photo could not be removed: ${cleanupError.message}`
          }
        }

        return data
      } finally {
        this.loading = false
      }
    },

    async removeAutoPhoto(autoId, previousPhotoPath = undefined) {
      this.error = null
      this.loading = true

      try {
        if (!supabase) {
          this.error = 'Supabase client is not configured.'
          return null
        }

        if (!autoId) {
          this.error = 'An auto is required to remove an auto photo.'
          return null
        }

        const existingPhotoPath =
          previousPhotoPath === undefined
            ? this.auto.find((item) => item.auto_id === autoId)?.photo_url
            : previousPhotoPath
        if (!existingPhotoPath) {
          this.error = 'The auto does not have a photo to remove.'
          return null
        }

        const { data, error } = await supabase
          .from('auto')
          .update({ photo_url: null })
          .eq('auto_id', autoId)
          .select()
          .single()

        if (error) {
          this.error = error.message
          return null
        }

        this.auto = this.auto.map((item) => (item.auto_id === autoId ? { ...item, ...data } : item))
        this.managedAutos = this.managedAutos.map((item) =>
          item.auto_id === autoId ? { ...item, ...data } : item,
        )

        const { error: removeError } = await supabase.storage
          .from(AUTO_PHOTO_BUCKET)
          .remove([existingPhotoPath])

        if (removeError) {
          this.error = `Photo removed from the auto, but the stored file could not be deleted: ${removeError.message}`
        }

        return data
      } finally {
        this.loading = false
      }
    },

    async deleteAuto(autoId) {
      this.error = null
      this.loading = true

      try {
        if (!supabase) {
          this.error = 'Supabase client is not configured.'
          return false
        }

        if (!autoId) {
          this.error = 'An auto is required to delete an auto.'
          return false
        }

        const { data, error } = await supabase.rpc('deactivate_auto', {
          target_auto_id: autoId,
        })

        if (error) {
          this.error = error.message
          return false
        }
        if (data !== true) {
          this.error = 'The auto could not be deleted or is no longer accessible.'
          return false
        }

        this.auto = this.auto.filter((item) => item.auto_id !== autoId)
        return true
      } finally {
        this.loading = false
      }
    },
  },
})

if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(useAutoStore, import.meta.hot))
}
