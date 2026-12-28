<template>
  <q-page class="column items-center q-px-md q-py-lg">
    <img
      src="/AutoRepairLog.png"
      alt="Auto Repair Log"
      style="
        border-radius: 12px;
        max-width: 100%;
        width: 40%;
        margin-top: 32px;
        margin-bottom: 12px;
      "
    />

    <h5
      style="
        max-width: 720px;
        width: 75%;
        margin: 32px auto 32px;
        text-align: justify;
        font-size: 1.2rem;
        line-height: 1.6;
      "
    >
      <strong>Auto Repair Log</strong> - makes it easy to manage your vehicle's maintenance,
      repairs, fuel expenses, mileage, and service history. Keep your automotive records organized
      in one convenient place, track upcoming maintenance, and stay informed about your vehicle's
      service needs.
    </h5>

    <div class="q-pa-md text-center" style="max-width: 720px; width: 100%">
      <q-btn
        color="secondary"
        label="Let's Go!"
        :loading="routing"
        style="margin-top: 8px"
        @click="handleLetsGo"
      />
    </div>
  </q-page>
</template>

<script setup>
import { ref } from 'vue'
import { useQuasar } from 'quasar'
import { useRouter } from 'vue-router'
import { useProfileStore } from '@/stores/profile'
import { useServiceStore } from '@/stores/service'
import { useUsersStore } from '@/stores/users'
import { deriveNavVisibility } from '@/utils/navAvailability'

const $q = useQuasar()
const router = useRouter()
const usersStore = useUsersStore()
const profileStore = useProfileStore()
const serviceStore = useServiceStore()
const routing = ref(false)

async function handleLetsGo() {
  routing.value = true
  try {
    const userId = usersStore.currentUser?.user_id
    if (userId) {
      const profile =
        profileStore.currentProfile?.user_id === userId
          ? profileStore.currentProfile
          : await profileStore.loadCurrentProfile(userId)

      if (!profile && profileStore.error) {
        console.error('[Home] profile check failed:', profileStore.error)
        $q.notify({ type: 'negative', message: 'Unable to load your profile.' })
        return
      }

      if (profile) {
        const options = { isAdmin: Number(profile.admin_level) > 0, profileId: profile.profile_id }
        const schedules = await serviceStore.loadDashboardScheduleOptions(options)
        if (schedules === null) {
          console.error('[Home] dashboard availability check failed:', serviceStore.error)
          $q.notify({ type: 'negative', message: 'Unable to check dashboard availability.' })
          return
        }

        if (schedules.length) {
          const reminders =
            profile.use_maintenance_tracking !== false &&
            schedules.some((schedule) => schedule.schedule_id != null)
          await router.push({
            path: '/dashboard',
            query: { section: reminders ? 'reminders' : 'costs' },
          })
          return
        }

        const availability = await serviceStore.loadNavAvailability(options)
        if (!availability) {
          console.error('[Home] menu availability check failed:', serviceStore.error)
          $q.notify({ type: 'negative', message: 'Unable to check menu availability.' })
          return
        }
        if (
          deriveNavVisibility(availability, true, profile.use_fuel_tracking !== false)['/fuel-log']
        ) {
          await router.push('/fuel-log')
          return
        }
      }
    }

    await router.push('/auto')
  } finally {
    routing.value = false
  }
}
</script>
