<template>
  <q-page>
    <div class="row justify-center">
      <div class="col-12">
        <q-select
          v-model="selectedOptionId"
          :options="scheduleOptions"
          label="Auto"
          emit-value
          map-options
          bg-color="warning"
          :class="{ 'selected-auto-schedule': selectedOptionId != null }"
          clearable
          filled
          dense
          class="col-12 col-sm-6"
        />

        <div class="row justify-center items-center q-my-md q-gutter-x-xl">
          <q-btn
            v-if="
              maintenanceTracking && (!selectedSchedule || selectedSchedule.schedule_id != null)
            "
            flat
            :color="activeSection === 'reminders' ? 'white' : 'accent'"
            label="Reminders"
            no-caps
            class="text-h6"
            :class="activeSection === 'reminders' ? 'bg-accent' : 'bg-white'"
            @click="activeSection = 'reminders'"
          />
          <q-btn
            flat
            :color="activeSection === 'costs' ? 'white' : 'accent'"
            label="Costs"
            no-caps
            class="text-h6"
            :class="activeSection === 'costs' ? 'bg-accent' : 'bg-white'"
            @click="activeSection = 'costs'"
          />
          <q-btn
            flat
            :color="activeSection === 'exports' ? 'white' : 'accent'"
            label="Exports"
            no-caps
            class="text-h6"
            :class="activeSection === 'exports' ? 'bg-accent' : 'bg-white'"
            @click="activeSection = 'exports'"
          />
        </div>

        <ExportsList
          v-if="activeSection === 'exports' && selectedSchedule"
          class="q-pa-md"
          :auto-id="selectedSchedule.auto_id"
        />

        <CostsSummary
          v-if="activeSection === 'costs' && selectedSchedule"
          class="q-pa-md"
          :auto-id="selectedSchedule.auto_id"
        />

        <RemindersCharts
          v-if="
            maintenanceTracking &&
            activeSection === 'reminders' &&
            selectedSchedule?.schedule_id != null
          "
          class="q-pa-md"
          :profile-id="profileStore.currentProfile?.profile_id"
          :auto-id="selectedSchedule.auto_id"
          :schedule-id="selectedSchedule.schedule_id"
        />
      </div>
    </div>
  </q-page>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import RemindersCharts from '@/components/dashboard/RemindersCharts.vue'
import CostsSummary from '@/components/dashboard/CostsSummary.vue'
import ExportsList from '@/components/dashboard/ExportsList.vue'
import { useServiceStore } from '@/stores/service'
import { templateAutoLabel } from '@/stores/schedule'
import { useUsersStore } from '@/stores/users'
import { useProfileStore } from '@/stores/profile'

const serviceStore = useServiceStore()
const route = useRoute()
const usersStore = useUsersStore()
const profileStore = useProfileStore()
const selectedOptionId = ref(null)
const activeSection = ref(route.query.section === 'costs' ? 'costs' : 'reminders')
const dashboardSchedules = ref([])
const optionId = (schedule) =>
  schedule.schedule_id != null ? `schedule:${schedule.schedule_id}` : `auto:${schedule.auto_id}`
const selectedSchedule = computed(() =>
  dashboardSchedules.value.find((schedule) => optionId(schedule) === selectedOptionId.value),
)

const currentUserId = computed(() => usersStore.currentUser?.user_id || null)
const maintenanceTracking = computed(
  () =>
    profileStore.currentProfile?.user_id === currentUserId.value &&
    profileStore.currentProfile?.use_maintenance_tracking !== false,
)
const scheduleOptions = computed(() =>
  dashboardSchedules.value.map((schedule) => ({
    label: templateAutoLabel(schedule.auto),
    value: optionId(schedule),
  })),
)

async function load() {
  if (!currentUserId.value) {
    dashboardSchedules.value = []
    return
  }
  const profile = await profileStore.loadCurrentProfile(currentUserId.value)
  dashboardSchedules.value =
    (await serviceStore.loadDashboardScheduleOptions({
      isAdmin: Number(profile?.admin_level) > 0,
      profileId: profile?.profile_id,
    })) || []

  if (route.query.section === 'reminders' && profile?.use_maintenance_tracking !== false) {
    const reminderSchedules = dashboardSchedules.value.filter(
      (schedule) => schedule.schedule_id != null,
    )
    const selected =
      reminderSchedules.find((schedule) => schedule.auto_id === profile?.default_auto_id) ||
      reminderSchedules[0]
    if (selected) {
      selectedOptionId.value = optionId(selected)
    }
  }

  if (!selectedOptionId.value && profile?.default_auto_id != null) {
    const defaultSchedule = dashboardSchedules.value.find(
      (schedule) => schedule.auto_id === profile.default_auto_id,
    )
    if (defaultSchedule) {
      selectedOptionId.value = optionId(defaultSchedule)
    }
  }
}

watch(
  () => [
    profileStore.currentProfile?.user_id,
    currentUserId.value,
    profileStore.currentProfile?.use_maintenance_tracking,
  ],
  ([profileUserId, userId, enabled]) => {
    if (
      userId &&
      profileUserId === userId &&
      enabled === false &&
      activeSection.value === 'reminders'
    ) {
      activeSection.value = 'costs'
    }
  },
  { immediate: true },
)

watch(selectedSchedule, (schedule) => {
  if (schedule && schedule.schedule_id == null && activeSection.value === 'reminders') {
    activeSection.value = 'costs'
  }
})

watch(
  scheduleOptions,
  (options) => {
    if (selectedOptionId.value && !options.some((o) => o.value === selectedOptionId.value)) {
      selectedOptionId.value = null
    }
    if (!selectedOptionId.value && options.length === 1) {
      selectedOptionId.value = options[0].value
    }
  },
  { immediate: true },
)

onMounted(load)
</script>
