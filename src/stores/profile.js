import { defineStore, acceptHMRUpdate } from 'pinia'
import { supabase } from '../lib/supabase'

export const useProfileStore = defineStore('Profile', {
  state: () => ({
    profile: [],
    currentProfile: null,
    error: null,
    loading: false,
    isOffline: false,
  }),

  actions: {
    buildProfilePayload(userId, profile = {}) {
      const payload = {
        user_id: userId,
        fname: profile.fname?.trim() || '',
        lname: profile.lname?.trim() || '',
      }

      for (const field of [
        'allow_in_app_notifications',
        'allow_web_notifications',
        'use_fuel_tracking',
        'use_maintenance_tracking',
      ]) {
        if (typeof profile[field] === 'boolean') {
          payload[field] = profile[field]
        }
      }

      // Only send email when provided so profile edits don't overwrite it with ''.
      const email = profile.email?.trim().toLowerCase()
      if (email) {
        payload.email = email
      }

      return payload
    },

    async loadProfile() {
      this.error = null
      this.loading = true

      if (!supabase) {
        this.error = 'Supabase client is not configured.'
        this.isOffline = true
        this.loading = false
        return []
      }

      try {
        const { data, error } = await supabase.from('profile').select('*').order('created_at', {
          ascending: false,
        })

        if (error) {
          this.error = error.message
          this.isOffline = true
          this.loading = false
          return []
        }

        this.isOffline = false
        this.profile = data || []
        this.loading = false
        return this.profile
      } catch (error) {
        this.error = error?.message || 'Unable to connect to Supabase.'
        this.isOffline = true
        this.loading = false
        return []
      }
    },

    async loadCurrentProfile(userId) {
      this.error = null

      if (!supabase) {
        this.error = 'Supabase client is not configured.'
        this.isOffline = true
        return null
      }

      if (!userId) {
        this.error = 'No current user is available.'
        this.currentProfile = null
        return null
      }

      try {
        const { data, error } = await supabase
          .from('profile')
          .select('*')
          .eq('user_id', userId)
          .maybeSingle()

        if (error) {
          this.error = error.message
          this.isOffline = true
          return null
        }

        this.isOffline = false
        this.currentProfile = data || null
        return this.currentProfile
      } catch (error) {
        this.error = error?.message || 'Unable to connect to Supabase.'
        this.isOffline = true
        return null
      }
    },

    async acknowledgeDisclaimer(userId) {
      this.error = null
      if (!supabase) {
        this.error = 'Supabase client is not configured.'
        return null
      }
      if (!userId) {
        this.error = 'No current user is available.'
        return null
      }

      try {
        const { data, error } = await supabase
          .from('profile')
          .update({ disclaimer_acknowledged: true })
          .eq('user_id', userId)
          .select()
          .single()

        if (error) {
          this.error = error.message
          return null
        }
        if (data?.disclaimer_acknowledged !== true) {
          this.error = 'Disclaimer acknowledgment was not saved.'
          return null
        }

        this.currentProfile = data
        this.profile = this.profile.filter((item) => item.user_id !== userId)
        this.profile.unshift(data)
        return data
      } catch (error) {
        this.error = error?.message || 'Unable to save disclaimer acknowledgment.'
        return null
      }
    },

    async saveTrackingPreferences(userId, preference) {
      this.error = null
      if (!supabase) {
        this.error = 'Supabase client is not configured.'
        return null
      }
      if (!userId) {
        this.error = 'No current user is available.'
        return null
      }
      if (!['fuel', 'maintenance', 'both'].includes(preference)) {
        this.error = 'Choose a tracking preference.'
        return null
      }

      try {
        const { data, error } = await supabase
          .from('profile')
          .update({
            use_fuel_tracking: preference === 'fuel' || preference === 'both',
            use_maintenance_tracking: preference === 'maintenance' || preference === 'both',
            tracking_preferences_confirmed: true,
          })
          .eq('user_id', userId)
          .select()
          .single()

        if (error) {
          this.error = error.message
          return null
        }

        this.currentProfile = data
        this.profile = this.profile.filter((item) => item.user_id !== userId)
        this.profile.unshift(data)
        return data
      } catch (error) {
        this.error = error?.message || 'Unable to save tracking preferences.'
        return null
      }
    },

    async setDefaultAuto(userId, autoId) {
      this.error = null
      if (!supabase) {
        this.error = 'Supabase client is not configured.'
        return null
      }
      if (!userId || !autoId) {
        this.error = 'A user and auto are required to set the default auto.'
        return null
      }

      const { data, error } = await supabase
        .from('profile')
        .update({ default_auto_id: autoId })
        .eq('user_id', userId)
        .select()
        .single()

      if (error) {
        this.error = error.message
        return null
      }

      if (this.currentProfile?.user_id === userId) {
        this.currentProfile = data
      }
      this.profile = this.profile.map((item) => (item.user_id === userId ? data : item))
      return data
    },

    async setDefaultAutoIfMissing(profileId, autoId) {
      this.error = null
      if (!supabase) {
        this.error = 'Supabase client is not configured.'
        return null
      }
      if (!profileId || !autoId) {
        this.error = 'A profile and auto are required to set the default auto.'
        return null
      }

      const { data, error } = await supabase
        .from('profile')
        .update({ default_auto_id: autoId })
        .eq('profile_id', profileId)
        .is('default_auto_id', null)
        .select()
        .maybeSingle()

      if (error) {
        this.error = error.message
        return null
      }

      let profile = data
      if (!profile) {
        const result = await supabase
          .from('profile')
          .select('*')
          .eq('profile_id', profileId)
          .single()
        if (result.error) {
          this.error = result.error.message
          return null
        }
        profile = result.data
        if (profile.default_auto_id == null) {
          this.error = 'Unable to set the default auto.'
          return null
        }
      }

      if (this.currentProfile?.profile_id === profileId) {
        this.currentProfile = profile
      }
      this.profile = this.profile.map((item) => (item.profile_id === profileId ? profile : item))
      return profile
    },

    async saveProfile(userId, profile = {}, { client = supabase, updateCurrent = true } = {}) {
      this.error = null

      if (!client) {
        this.error = 'Supabase client is not configured.'
        return null
      }

      if (!userId) {
        this.error = 'No current user is available.'
        return null
      }

      const payload = this.buildProfilePayload(userId, profile)
      const { data, error } = await client
        .from('profile')
        .upsert(payload, { onConflict: 'user_id' })
        .select()
        .single()

      if (error) {
        this.error = error.message
        return null
      }

      if (updateCurrent) {
        this.currentProfile = data
        this.profile = this.profile.filter((item) => item.user_id !== userId)
        this.profile.unshift(data)
      }
      return data
    },
  },
})

if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(useProfileStore, import.meta.hot))
}
