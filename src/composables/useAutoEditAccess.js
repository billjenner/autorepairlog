import { computed, ref, watch } from 'vue'
import { fetchAutoAccessLevels, hasAutoEditAccess } from '@/lib/accessibleAutos'
import { supabase } from '@/lib/supabase'
import { useProfileStore } from '@/stores/profile'
import { useUsersStore } from '@/stores/users'

export function useAutoEditAccess(autoIds) {
  const usersStore = useUsersStore()
  const profileStore = useProfileStore()
  const profile = computed(() => {
    const current = profileStore.currentProfile
    const userId = usersStore.currentUser?.user_id
    return userId && current?.user_id === userId ? current : null
  })
  const profileId = computed(() => profile.value?.profile_id || null)
  const ids = computed(() =>
    [...new Set(autoIds.value.filter((id) => id != null).map(String))].sort(),
  )
  const idKey = computed(() => JSON.stringify(ids.value))
  const accessLevels = ref(new Map())
  const loadedProfileId = ref(null)
  const loadedIdKey = ref(null)
  const accessError = ref('')
  let requestId = 0

  watch(
    [profileId, idKey],
    async ([id, key]) => {
      const request = ++requestId
      accessLevels.value = new Map()
      loadedProfileId.value = null
      loadedIdKey.value = null
      accessError.value = ''
      if (!id) return

      try {
        const levels = await fetchAutoAccessLevels(supabase, id, JSON.parse(key))
        if (request !== requestId) return
        accessLevels.value = levels
        loadedProfileId.value = id
        loadedIdKey.value = key
      } catch (error) {
        if (request === requestId)
          accessError.value = `Unable to load auto access: ${error.message}`
      }
    },
    { immediate: true, flush: 'sync' },
  )

  function canEditAuto(auto) {
    if (
      !auto ||
      auto.auto_id == null ||
      !profileId.value ||
      loadedProfileId.value !== profileId.value ||
      loadedIdKey.value !== idKey.value ||
      !ids.value.includes(String(auto.auto_id))
    ) {
      return false
    }
    return hasAutoEditAccess(
      auto,
      accessLevels.value.get(String(auto.auto_id)),
      Number(profile.value?.admin_level) > 0,
      true,
    )
  }

  return { canEditAuto, accessError }
}
