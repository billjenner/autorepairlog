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

        <q-stepper v-model="currentStep" vertical color="primary" animated>
          <q-step
            v-for="step in steps"
            :key="step.id"
            :name="step.id"
            :title="step.title"
            :done="step.complete"
            :active-icon="step.id === 7 ? 'check_circle' : undefined"
            :done-icon="step.id === 7 ? 'check_circle' : undefined"
            :active-color="step.id === 7 ? 'positive' : undefined"
            :done-color="step.id === 7 ? 'positive' : undefined"
            :class="{ 'setup-complete-step': step.id === 7 }"
          >
            <p class="q-mb-sm">{{ step.description }}</p>
            <div v-if="step.id !== 7" class="row items-center q-gutter-sm">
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
            <q-btn
              v-if="step.to"
              class="q-mt-md"
              color="primary"
              :label="step.action"
              :to="step.to"
            />
          </q-step>
        </q-stepper>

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
                :disable="savingPreferences"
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
import { useAutoStore } from '@/stores/auto'
import { useMileageStore } from '@/stores/mileage'
import { useProfileStore } from '@/stores/profile'
import { useScheduleStore } from '@/stores/schedule'
import { useServiceStore } from '@/stores/service'
import { useUsersStore } from '@/stores/users'
import { getSetupSteps, loadSetupProgress } from '@/utils/gettingStarted'

const emit = defineEmits(['setup-progress'])

const autoStore = useAutoStore()
const mileageStore = useMileageStore()
const profileStore = useProfileStore()
const scheduleStore = useScheduleStore()
const serviceStore = useServiceStore()
const usersStore = useUsersStore()

const loading = ref(false)
const loadError = ref('')
const setupLoaded = ref(false)
const progress = ref({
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
const currentStep = ref(1)

const trackingOptions = [
  { label: 'Fuel Consumption', value: 'fuel' },
  { label: 'Inspections and Repairs', value: 'maintenance' },
  { label: 'Both', value: 'both' },
]

const steps = computed(() => {
  const setupSteps = getSetupSteps(progress.value)
  if (setupLoaded.value && setupSteps.every((step) => step.complete)) {
    setupSteps.push({
      id: 7,
      title: 'Complete',
      description: 'Your setup is complete.',
      complete: true,
    })
  }

  return setupSteps
})

async function loadSetup() {
  setupLoaded.value = false
  profileReady.value = false
  const userId = usersStore.currentUser?.user_id
  if (!userId) {
    loadError.value = 'Sign in to check your setup.'
    return
  }

  loading.value = true
  loadError.value = ''
  try {
    const profile =
      profileStore.currentProfile?.user_id === userId
        ? profileStore.currentProfile
        : await profileStore.loadCurrentProfile(userId)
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
    profileReady.value = true
    progress.value = await loadSetupProgress(profile, {
      autoStore,
      mileageStore,
      serviceStore,
      scheduleStore,
    })

    setupLoaded.value = true
    emit('setup-progress', {
      userId,
      incomplete: getSetupSteps(progress.value).some((step) => !step.complete),
    })
    const firstIncomplete = steps.value.find((step) => !step.complete)
    currentStep.value = firstIncomplete?.id ?? steps.value[steps.value.length - 1].id
  } catch (error) {
    loadError.value = error?.message || 'Unable to load your setup.'
  } finally {
    loading.value = false
  }
}

function openPreferencesConfirmation() {
  preferenceError.value = ''
  confirmPreferencesOpen.value = true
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
