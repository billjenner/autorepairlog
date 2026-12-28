<template>
  <q-page class="q-pa-md">
    <div class="row justify-center">
      <div class="col-12 col-md-10 col-lg-8">
        <div class="text-h4 q-mb-sm">Getting started</div>
        <p class="text-body1">
          Complete these steps to get your Auto Repair Log set up. You can revisit them at any time.
        </p>

        <q-banner v-if="loadError" class="bg-negative text-white q-mb-md" rounded>
          {{ loadError }}
          <template #action>
            <q-btn flat color="white" label="Try again" :disable="loading" @click="loadSetup" />
          </template>
        </q-banner>

        <div v-if="!setupLoaded && !loadError" role="status" class="q-mb-md">
          Loading checklist...
        </div>
        <q-stepper v-if="setupLoaded" v-model="currentStep" vertical color="primary" animated>
          <q-step
            v-for="step in steps"
            :key="step.id"
            :name="step.id"
            :title="step.title"
            :done="step.complete"
            :active-icon="step.id === 8 ? 'check_circle' : undefined"
            :done-icon="step.id === 8 ? 'check_circle' : undefined"
            :active-color="step.id === 8 ? 'positive' : undefined"
            :done-color="step.id === 8 ? 'positive' : undefined"
            :class="{ 'setup-complete-step': step.id === 8 }"
          >
            <div v-if="step.isDisclaimer" class="q-mb-md">
              <div class="text-body1" v-html="step.description"></div>
            </div>
            <p v-else class="q-mb-sm">{{ step.description }}</p>
            <div v-if="step.id !== 8 && !step.isDisclaimer" class="row items-center q-gutter-sm">
              <q-icon
                :name="step.complete ? 'check_circle' : 'radio_button_unchecked'"
                :color="step.complete ? 'positive' : 'warning'"
                size="sm"
              />
              <span>{{ step.complete ? 'Complete' : 'Needs attention' }}</span>
            </div>
            <div v-if="step.id === 3" class="q-mt-md">
              <div>Do you wish to track Fuel Consumption, Inspections and Repairs, or both?</div>
              <q-option-group
                v-model="trackingPreference"
                :options="trackingOptions"
                type="radio"
                :disable="loading || savingPreferences || !profileReady"
              />
              <q-btn
                class="q-mt-sm"
                color="primary"
                label="Save tracking preferences"
                :loading="savingPreferences"
                :disable="loading || !profileReady"
                @click="openPreferencesConfirmation"
              />
            </div>
            <q-banner
              v-if="step.isDisclaimer && disclaimerError"
              class="bg-negative text-white q-mt-md"
              rounded
            >
              {{ disclaimerError }}
            </q-banner>
            <q-btn
              v-if="step.isDisclaimer"
              class="q-mt-md"
              color="primary"
              label="I acknowledge this disclaimer"
              :loading="savingDisclaimer"
              :disable="loading || savingPreferences || !profileReady || step.complete"
              @click="acknowledgeDisclaimer"
            />
            <q-btn
              v-else-if="step.id === 6"
              class="q-mt-md"
              color="primary"
              :label="step.action"
              @click="openServiceAttention"
            />
            <q-btn
              v-else-if="step.to"
              class="q-mt-md"
              color="primary"
              :label="step.action"
              :to="step.to"
            />
          </q-step>
        </q-stepper>

        <q-dialog v-model="serviceAttentionOpen" :persistent="lastServiceLoading">
          <q-card style="width: 100%; max-width: 600px">
            <q-card-section class="text-h6">Services needing attention</q-card-section>
            <q-card-section class="q-pt-none">
              <div v-if="!incompleteServices.length" class="text-grey-7">
                {{
                  progress.services.length
                    ? 'All active scheduled services are complete or deferred.'
                    : 'No active scheduled services found. Add a service to a schedule.'
                }}
              </div>
              <q-list v-else separator>
                <q-item v-for="service in incompleteServices" :key="service.service_id">
                  <q-item-section>
                    <q-item-label class="text-weight-medium">{{ service.name }}</q-item-label>
                    <q-item-label caption>{{ autoLabel(service) }}</q-item-label>
                    <q-item-label caption>
                      Interval: {{ formatMileage(service.interval_miles) }} mi ·
                      {{ service.interval_months ?? '—' }} months
                    </q-item-label>
                    <q-item-label caption>Last service mileage and date are missing.</q-item-label>
                  </q-item-section>
                </q-item>
              </q-list>
              <q-select
                v-if="scheduleOptions.length > 1"
                v-model="selectedScheduleId"
                :options="scheduleOptions"
                label="Choose a vehicle"
                emit-value
                map-options
                :disable="lastServiceLoading"
                class="q-mt-md"
              />
              <q-banner
                v-if="serviceAttentionError || accessError"
                class="bg-negative text-white q-mt-md"
                rounded
              >
                {{ serviceAttentionError || accessError }}
              </q-banner>
            </q-card-section>
            <q-card-actions align="right">
              <q-btn
                flat
                label="Close"
                color="primary"
                :disable="lastServiceLoading"
                v-close-popup
              />
              <q-btn
                label="Enter last service details"
                color="primary"
                :disable="selectedScheduleId == null"
                :loading="lastServiceLoading"
                @click="openLastService"
              />
            </q-card-actions>
          </q-card>
        </q-dialog>

        <ScheduleLastServiceDialog
          :model-value="lastServiceOpen"
          :services="lastServiceRows"
          :loading="lastServiceLoading"
          :error="lastServiceError"
          @update:model-value="onLastServiceOpenChange"
          @save="saveLastServiceValues"
          @delete="deleteLastService"
        />

        <q-dialog v-model="confirmPreferencesOpen" :persistent="savingPreferences">
          <q-card style="max-width: 450px">
            <q-card-section class="text-h6">Confirm Preferences</q-card-section>
            <q-card-section>
              You can change your tracking preferences in the <strong>Preferences</strong> section
              of your <strong>Profile</strong> page.
            </q-card-section>
            <q-card-section v-if="preferenceError">
              <q-banner class="bg-negative text-white" rounded>{{ preferenceError }}</q-banner>
            </q-card-section>
            <q-card-actions align="right">
              <q-btn
                flat
                label="Cancel"
                color="primary"
                :disable="savingPreferences || savingDisclaimer"
                @click="confirmPreferencesOpen = false"
              />
              <q-btn
                label="Save current tracking preferences"
                color="primary"
                :loading="savingPreferences"
                @click="saveTrackingPreferences"
              />
            </q-card-actions>
          </q-card>
        </q-dialog>

        <div class="row justify-end q-mt-md">
          <q-btn
            flat
            color="secondary"
            label="Refresh checklist"
            :loading="loading"
            :disable="savingPreferences"
            @click="loadSetup"
          />
        </div>
      </div>
    </div>
  </q-page>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useAutoEditAccess } from '@/composables/useAutoEditAccess'
import ScheduleLastServiceDialog from '@/components/schedule/ScheduleLastServiceDialog.vue'
import { useAutoStore } from '@/stores/auto'
import { useMileageStore } from '@/stores/mileage'
import { useProfileStore } from '@/stores/profile'
import { useScheduleStore } from '@/stores/schedule'
import { useServiceStore } from '@/stores/service'
import { useServiceLogStore } from '@/stores/serviceLog'
import { useUsersStore } from '@/stores/users'
import { getSetupSteps, isServiceComplete, loadSetupProgress } from '@/utils/gettingStarted'

const emit = defineEmits(['setup-progress'])

const autoStore = useAutoStore()
const mileageStore = useMileageStore()
const profileStore = useProfileStore()
const scheduleStore = useScheduleStore()
const serviceStore = useServiceStore()
const serviceLogStore = useServiceLogStore()
const usersStore = useUsersStore()

const loading = ref(false)
const loadError = ref('')
const setupLoaded = ref(false)
const progress = ref({
  disclaimerAcknowledged: false,
  hasAuto: false,
  hasMileage: false,
  hasSchedule: false,
  services: [],
  maintenanceEnabled: true,
  preferencesComplete: false,
})
const trackingPreference = ref('both')
const savingPreferences = ref(false)
const confirmPreferencesOpen = ref(false)
const preferenceError = ref('')
const profileReady = ref(false)
const currentStep = ref(0)
const savingDisclaimer = ref(false)
const disclaimerError = ref('')
const serviceAttentionOpen = ref(false)
const serviceAttentionError = ref('')
const selectedScheduleId = ref(null)
const lastServiceOpen = ref(false)
const lastServiceRows = ref([])
const lastServiceError = ref('')
const lastServiceLoading = ref(false)
const incompleteServices = computed(() =>
  progress.value.services.filter((service) => !isServiceComplete(service)),
)
const { canEditAuto, accessError } = useAutoEditAccess(
  computed(() => scheduleStore.schedules.map((schedule) => schedule.auto_id)),
)
const scheduleOptions = computed(() => {
  const services = incompleteServices.value.length
    ? incompleteServices.value
    : progress.value.services
  const options = new Map()
  for (const service of services) {
    if (service.schedule_id == null || service.auto_id == null) continue
    options.set(String(service.schedule_id), {
      label: autoLabel(service),
      value: service.schedule_id,
      autoId: String(service.auto_id),
    })
  }
  const choices = [...options.values()]
  return choices.map((option) => ({
    ...option,
    label: choices.some((other) => other !== option && other.autoId === option.autoId)
      ? `${option.label} (schedule ${option.value})`
      : option.label,
  }))
})

const trackingOptions = [
  { label: 'Fuel Consumption', value: 'fuel' },
  { label: 'Inspections and Repairs', value: 'maintenance' },
  { label: 'Both', value: 'both' },
]

const steps = computed(() => {
  const setupSteps = getSetupSteps(progress.value)
  const allSteps = [...setupSteps]

  if (setupLoaded.value && setupSteps.every((step) => step.complete)) {
    allSteps.push({
      id: 8,
      title: 'Complete',
      description: 'Your setup is complete.',
      complete: true,
    })
  }

  return allSteps
})

async function loadSetup() {
  serviceAttentionOpen.value = false
  setupLoaded.value = false
  profileReady.value = false
  const userId = usersStore.currentUser?.user_id
  if (!userId) {
    loadError.value = 'Sign in to check your setup.'
    return
  }

  loading.value = true
  loadError.value = ''
  disclaimerError.value = ''
  try {
    const profile = await profileStore.loadCurrentProfile(userId)
    if (!profile) {
      loadError.value = profileStore.error || 'Unable to load your profile.'
      return
    }

    if (profile.tracking_preferences_confirmed === true) {
      trackingPreference.value =
        profile.use_fuel_tracking && profile.use_maintenance_tracking
          ? 'both'
          : profile.use_fuel_tracking
            ? 'fuel'
            : profile.use_maintenance_tracking
              ? 'maintenance'
              : null
    } else {
      trackingPreference.value = 'both'
    }
    progress.value = await loadSetupProgress(profile, {
      autoStore,
      mileageStore,
      serviceStore,
      scheduleStore,
      serviceLogStore,
    })

    setupLoaded.value = true
    profileReady.value = true
    emit('setup-progress', {
      userId,
      incomplete: getSetupSteps(progress.value).some((step) => !step.complete),
    })
    const setupSteps = getSetupSteps(progress.value)
    const firstIncompleteSetup = setupSteps.find((step) => !step.complete)
    currentStep.value = firstIncompleteSetup?.id ?? steps.value[steps.value.length - 1].id
  } catch (error) {
    loadError.value = error?.message || 'Unable to load your setup.'
  } finally {
    loading.value = false
  }
}

function autoLabel(service) {
  return (
    [service.auto?.year, service.auto?.make, service.auto?.model, service.auto?.color]
      .filter(Boolean)
      .join(' ') || (service.auto_id != null ? `Auto ${service.auto_id}` : 'Auto unavailable')
  )
}

function formatMileage(value) {
  return value == null || value === '' ? '—' : Number(value).toLocaleString()
}

function selectedSchedule() {
  return scheduleStore.schedules.find(
    (schedule) => String(schedule.schedule_id) === String(selectedScheduleId.value),
  )
}

function canEditSchedule(schedule) {
  return Boolean(schedule?.auto) && canEditAuto({ ...schedule.auto, auto_id: schedule.auto_id })
}

function openServiceAttention() {
  serviceAttentionError.value = ''
  selectedScheduleId.value =
    scheduleOptions.value.length === 1 ? scheduleOptions.value[0].value : null
  serviceAttentionOpen.value = true
}

async function openLastService() {
  serviceAttentionError.value = ''
  const schedule = selectedSchedule()
  if (!canEditSchedule(schedule)) {
    serviceAttentionError.value = 'You do not have permission to edit this auto.'
    return
  }
  lastServiceLoading.value = true
  try {
    const services = await scheduleStore.loadServices(schedule.schedule_id)
    const currentSchedule = selectedSchedule()
    if (
      !currentSchedule ||
      String(currentSchedule.schedule_id) !== String(schedule.schedule_id) ||
      !canEditSchedule(currentSchedule)
    ) {
      serviceAttentionError.value = 'You do not have permission to edit this auto.'
    } else if (scheduleStore.error) {
      serviceAttentionError.value = `Unable to load services: ${scheduleStore.error}`
    } else if (!services.length) {
      serviceAttentionError.value = 'This schedule has no active services to update.'
    } else {
      lastServiceRows.value = services
      lastServiceError.value = ''
      serviceAttentionOpen.value = false
      lastServiceOpen.value = true
    }
  } catch (error) {
    serviceAttentionError.value = error?.message || 'Unable to load services.'
  } finally {
    lastServiceLoading.value = false
  }
}

async function onLastServiceOpenChange(open) {
  lastServiceOpen.value = open
  if (!open) await loadSetup()
}

async function saveLastServiceValues(updates) {
  lastServiceError.value = ''
  if (!canEditSchedule(selectedSchedule())) {
    lastServiceError.value = 'You do not have permission to edit this auto.'
    return
  }
  lastServiceLoading.value = true
  try {
    if (await scheduleStore.updateServiceLastValues(updates)) {
      await onLastServiceOpenChange(false)
    } else {
      lastServiceError.value = scheduleStore.error || 'Unable to update services.'
    }
  } catch (error) {
    lastServiceError.value = error?.message || 'Unable to update services.'
  } finally {
    lastServiceLoading.value = false
  }
}

async function deleteLastService(serviceId, removeRow) {
  lastServiceError.value = ''
  if (!canEditSchedule(selectedSchedule())) {
    lastServiceError.value = 'You do not have permission to edit this auto.'
    return
  }
  lastServiceLoading.value = true
  try {
    if (await scheduleStore.deleteService(serviceId)) {
      removeRow()
    } else {
      lastServiceError.value = scheduleStore.error || 'Unable to remove service.'
    }
  } catch (error) {
    lastServiceError.value = error?.message || 'Unable to remove service.'
  } finally {
    lastServiceLoading.value = false
  }
}

function openPreferencesConfirmation() {
  preferenceError.value = ''
  confirmPreferencesOpen.value = true
}

async function acknowledgeDisclaimer() {
  disclaimerError.value = ''
  savingDisclaimer.value = true
  try {
    const userId = usersStore.currentUser?.user_id
    const saved = await profileStore.acknowledgeDisclaimer(userId)
    if (!saved) {
      disclaimerError.value = profileStore.error || 'Unable to save disclaimer acknowledgment.'
      return
    }
    if (usersStore.currentUser?.user_id !== userId) return

    progress.value.disclaimerAcknowledged = saved.disclaimer_acknowledged === true
    const setupSteps = getSetupSteps(progress.value)
    emit('setup-progress', {
      userId,
      incomplete: setupSteps.some((step) => !step.complete),
    })
    const firstIncompleteSetup = setupSteps.find((step) => !step.complete)
    currentStep.value = firstIncompleteSetup?.id ?? steps.value[steps.value.length - 1].id
  } finally {
    savingDisclaimer.value = false
  }
}

async function saveTrackingPreferences() {
  preferenceError.value = ''
  savingPreferences.value = true
  try {
    const saved = await profileStore.saveTrackingPreferences(
      usersStore.currentUser?.user_id,
      trackingPreference.value,
    )
    if (!saved) {
      preferenceError.value = profileStore.error || 'Unable to save tracking preferences.'
      return
    }
    confirmPreferencesOpen.value = false
    await loadSetup()
  } finally {
    savingPreferences.value = false
  }
}

onMounted(loadSetup)
</script>

<style scoped>
.setup-complete-step :deep(.q-stepper__dot) {
  background: transparent;
}

.setup-complete-step :deep(.q-stepper__dot span) {
  color: var(--q-positive);
  font-size: 24px;
}
</style>
