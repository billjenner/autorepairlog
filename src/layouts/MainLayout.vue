<template>
  <q-layout view="lHh Lpr lFf">
    <q-header elevated color="primary">
      <q-toolbar>
        <q-btn
          v-if="
            $q.screen.lt.md || navVisible['/manage-autos'] || navVisible['/manage-schedules']
          "
          flat
          dense
          round
          icon="menu"
          aria-label="Toggle navigation menu"
          @click="leftDrawerOpen = !leftDrawerOpen"
        />
        <q-toolbar-title>
          <router-link to="/" class="brand-link row items-center no-wrap">
            <q-img
              src="/icons/favicon-48x48.png"
              alt="Auto Repair Log"
              class="q-mr-sm"
              style="width: 32px; height: 32px; border-radius: 4px"
            />
            <span>Auto Repair Log</span>
          </router-link>
        </q-toolbar-title>

        <template v-if="!$q.screen.lt.md">
          <q-btn
            v-if="isLoggedIn && route.path !== '/login' && setupIncomplete === true"
            flat
            icon="checklist"
            label="Getting Started"
            to="/setup"
            class="q-mx-xs"
            style="min-width: 117px; font-size: 0.6rem"
            :style="buttonStyle('/setup')"
            @mouseover="hoveredPath = '/setup'"
            @mouseleave="hoveredPath = null"
          />
          <q-btn
            v-if="navVisible['/dashboard']"
            flat
            icon="dashboard"
            label="Dashboard"
            to="/dashboard"
            class="q-mx-xs"
            :class="{
              'navigation-hovered': hoveredPath === '/dashboard' && route.path !== '/dashboard',
            }"
            style="min-width: 117px; font-size: 0.6rem"
            :style="buttonStyle('/dashboard')"
            @mouseover="hoveredPath = '/dashboard'"
            @mouseleave="hoveredPath = null"
          />
          <q-btn
            v-if="navVisible['/auto']"
            flat
            icon="directions_car"
            label="Auto"
            to="/auto"
            class="q-mx-xs"
            :class="{ 'navigation-hovered': hoveredPath === '/auto' && route.path !== '/auto' }"
            style="min-width: 117px; font-size: 0.6rem"
            :style="buttonStyle('/auto')"
            @mouseover="hoveredPath = '/auto'"
            @mouseleave="hoveredPath = null"
          />
          <q-btn
            v-if="navVisible['/schedule']"
            flat
            icon="event_available"
            label="Schedule"
            to="/schedule"
            class="q-mx-xs"
            :class="{
              'navigation-hovered': hoveredPath === '/schedule' && route.path !== '/schedule',
            }"
            style="min-width: 117px; font-size: 0.6rem"
            :style="buttonStyle('/schedule')"
            @mouseover="hoveredPath = '/schedule'"
            @mouseleave="hoveredPath = null"
          />
          <q-btn
            v-if="navVisible['/service']"
            flat
            icon="build"
            label="Service"
            to="/service"
            class="q-mx-xs"
            :class="{
              'navigation-hovered': hoveredPath === '/service' && route.path !== '/service',
            }"
            style="min-width: 117px; font-size: 0.6rem"
            :style="buttonStyle('/service')"
            @mouseover="hoveredPath = '/service'"
            @mouseleave="hoveredPath = null"
          />
          <q-btn
            v-if="navVisible['/service-order']"
            flat
            icon="receipt_long"
            label="S. Order"
            to="/service-order"
            class="q-mx-xs"
            :class="{
              'navigation-hovered':
                hoveredPath === '/service-order' && route.path !== '/service-order',
            }"
            style="min-width: 117px; font-size: 0.6rem"
            :style="buttonStyle('/service-order')"
            @mouseover="hoveredPath = '/service-order'"
            @mouseleave="hoveredPath = null"
          />
          <q-btn
            v-if="navVisible['/service-log']"
            flat
            icon="history"
            label="S. log"
            to="/service-log"
            class="q-mx-xs"
            :class="{
              'navigation-hovered': hoveredPath === '/service-log' && route.path !== '/service-log',
            }"
            style="min-width: 117px; font-size: 0.6rem"
            :style="buttonStyle('/service-log')"
            @mouseover="hoveredPath = '/service-log'"
            @mouseleave="hoveredPath = null"
          />
          <q-btn
            v-if="navVisible['/fuel-log']"
            flat
            icon="local_gas_station"
            label="Fuel Log"
            to="/fuel-log"
            class="q-mx-xs"
            :class="{
              'navigation-hovered': hoveredPath === '/fuel-log' && route.path !== '/fuel-log',
            }"
            style="min-width: 117px; font-size: 0.6rem"
            :style="buttonStyle('/fuel-log')"
            @mouseover="hoveredPath = '/fuel-log'"
            @mouseleave="hoveredPath = null"
          />
          <q-btn
            v-if="!isLoggedIn && route.path !== '/help'"
            flat
            icon="help_outline"
            label="Help"
            to="/help"
            class="q-mx-xs"
            style="min-width: 110px; font-size: 0.8rem"
            :style="buttonStyle('/help')"
          />
          <q-btn
            v-if="!isLoggedIn && route.path !== '/login'"
            flat
            label="LOGIN"
            to="/login"
            class="q-mx-xs"
            style="min-width: 110px; font-size: 0.8rem"
            :style="buttonStyle('/login')"
            @mouseover="hoveredPath = '/login'"
            @mouseleave="hoveredPath = null"
          />
          <q-btn
            v-if="isLoggedIn && route.path !== '/login'"
            flat
            round
            :label="userInitials"
            aria-label="User menu"
            class="q-mx-sm user-initials-button"
          >
            <q-menu auto-close>
              <q-list class="navigation-list" style="min-width: 140px">
                <q-item clickable v-close-popup @click="signOut()">
                  <q-item-section>Sign out</q-item-section>
                </q-item>
                <q-separator />
                <q-item
                  clickable
                  v-close-popup
                  :active="route.path === '/profile'"
                  @click="router.push('/profile')"
                >
                  <q-item-section>Profile</q-item-section>
                </q-item>
                <q-item
                  clickable
                  v-close-popup
                  :active="route.path === '/setup'"
                  @click="router.push('/setup')"
                >
                  <q-item-section>Getting Started</q-item-section>
                </q-item>
                <q-item
                  clickable
                  v-close-popup
                  :active="route.path === '/help'"
                  @click="router.push('/help')"
                >
                  <q-item-section>Help</q-item-section>
                </q-item>
              </q-list>
            </q-menu>
          </q-btn>
        </template>
      </q-toolbar>
    </q-header>

    <q-drawer v-model="leftDrawerOpen" side="left" bordered overlay :width="176">
      <q-list padding class="navigation-list">
        <q-item
          v-if="!isLoggedIn"
          clickable
          v-ripple
          :active="route.path === '/login'"
          @click="navigateAndClose('/login')"
        >
          <q-item-section>Login</q-item-section>
        </q-item>
        <q-item v-else clickable v-ripple @click="signOut()">
          <q-item-section>Sign out</q-item-section>
        </q-item>
        <q-item clickable v-ripple :active="route.path === '/'" @click="navigateAndClose('/')">
          <q-item-section>Home</q-item-section>
        </q-item>
        <q-item
          v-if="!isLoggedIn"
          clickable
          v-ripple
          :active="route.path === '/help'"
          @click="navigateAndClose('/help')"
        >
          <q-item-section avatar>
            <q-icon name="help_outline" color="accent" />
          </q-item-section>
          <q-item-section>Help</q-item-section>
        </q-item>
        <template v-if="isLoggedIn">
          <q-item
            clickable
            v-ripple
            :active="route.path === '/setup'"
            @click="navigateAndClose('/setup')"
          >
            <q-item-section avatar>
              <q-icon name="checklist" color="accent" />
            </q-item-section>
            <q-item-section>Getting Started</q-item-section>
          </q-item>
          <q-item
            v-if="navVisible['/dashboard']"
            clickable
            v-ripple
            :active="route.path === '/dashboard'"
            @click="navigateAndClose('/dashboard')"
          >
            <q-item-section avatar>
              <q-icon name="dashboard" color="accent" />
            </q-item-section>
            <q-item-section>Dashboard</q-item-section>
          </q-item>
          <q-item
            v-if="navVisible['/auto']"
            clickable
            v-ripple
            :active="route.path === '/auto'"
            @click="navigateAndClose('/auto')"
          >
            <q-item-section avatar>
              <q-icon name="directions_car" color="accent" />
            </q-item-section>
            <q-item-section>Auto</q-item-section>
          </q-item>
          <q-item
            v-if="navVisible['/manage-autos']"
            clickable
            v-ripple
            :active="route.path === '/manage-autos'"
            @click="navigateAndClose('/manage-autos')"
          >
            <q-item-section avatar>
              <q-icon name="manage_accounts" color="accent" />
            </q-item-section>
            <q-item-section>Manage Autos</q-item-section>
          </q-item>
          <q-item
            v-if="navVisible['/schedule']"
            clickable
            v-ripple
            :active="route.path === '/schedule'"
            @click="navigateAndClose('/schedule')"
          >
            <q-item-section avatar>
              <q-icon name="event_available" color="accent" />
            </q-item-section>
            <q-item-section>Schedule</q-item-section>
          </q-item>
          <q-item
            v-if="navVisible['/manage-schedules']"
            clickable
            v-ripple
            :active="route.path === '/manage-schedules'"
            @click="navigateAndClose('/manage-schedules')"
          >
            <q-item-section avatar>
              <q-icon name="manage_history" color="accent" />
            </q-item-section>
            <q-item-section>Manage Schedules</q-item-section>
          </q-item>
          <q-item
            v-if="navVisible['/service']"
            clickable
            v-ripple
            :active="route.path === '/service'"
            @click="navigateAndClose('/service')"
          >
            <q-item-section avatar>
              <q-icon name="build" color="accent" />
            </q-item-section>
            <q-item-section>Service</q-item-section>
          </q-item>
          <q-item
            v-if="navVisible['/service-order']"
            clickable
            v-ripple
            :active="route.path === '/service-order'"
            @click="navigateAndClose('/service-order')"
          >
            <q-item-section avatar>
              <q-icon name="receipt_long" color="accent" />
            </q-item-section>
            <q-item-section>Service Order</q-item-section>
          </q-item>
          <q-item
            v-if="navVisible['/service-log']"
            clickable
            v-ripple
            :active="route.path === '/service-log'"
            @click="navigateAndClose('/service-log')"
          >
            <q-item-section avatar>
              <q-icon name="history" color="accent" />
            </q-item-section>
            <q-item-section>Service Log</q-item-section>
          </q-item>
          <q-item
            v-if="navVisible['/fuel-log']"
            clickable
            v-ripple
            :active="route.path === '/fuel-log'"
            @click="navigateAndClose('/fuel-log')"
          >
            <q-item-section avatar>
              <q-icon name="local_gas_station" color="accent" />
            </q-item-section>
            <q-item-section>Fuel Log</q-item-section>
          </q-item>
          <q-item
            clickable
            v-ripple
            :active="route.path === '/profile'"
            @click="navigateAndClose('/profile')"
          >
            <q-item-section avatar>
              <q-icon name="person" color="accent" />
            </q-item-section>
            <q-item-section>Profile</q-item-section>
          </q-item>
          <q-item
            clickable
            v-ripple
            :active="route.path === '/change-password'"
            @click="navigateAndClose('/change-password')"
          >
            <q-item-section avatar>
              <q-icon name="lock" color="accent" />
            </q-item-section>
            <q-item-section>Change Password</q-item-section>
          </q-item>
          <q-item
            clickable
            v-ripple
            :active="route.path === '/help'"
            @click="navigateAndClose('/help')"
          >
            <q-item-section avatar>
              <q-icon name="help_outline" color="accent" />
            </q-item-section>
            <q-item-section>Help</q-item-section>
          </q-item>
          <q-item
            v-if="isAdmin"
            clickable
            v-ripple
            :active="route.path === '/users'"
            @click="navigateAndClose('/users')"
          >
            <q-item-section avatar>
              <q-icon name="group" />
            </q-item-section>
            <q-item-section>Users</q-item-section>
          </q-item>
          <q-item
            v-if="isAdmin"
            clickable
            v-ripple
            :active="route.path === '/feedback'"
            @click="navigateAndClose('/feedback')"
          >
            <q-item-section avatar>
              <q-icon name="feedback" />
            </q-item-section>
            <q-item-section>Feedback</q-item-section>
          </q-item>
        </template>
      </q-list>
    </q-drawer>

    <q-page-container>
      <router-view v-slot="{ Component, route: currentRoute }">
        <transition name="screen-fade" mode="out-in">
          <component
            :is="Component"
            :key="currentRoute.path"
            @setup-progress="handleSetupProgress"
          />
        </transition>
      </router-view>
    </q-page-container>
    <q-footer class="bg-primary text-white q-pa-sm">
      <div class="row items-center justify-between">
        <div class="text-caption">V: {{ appVersion }}-{{ appCommit }}</div>
        <div v-if="usersStore.currentUser && usersStore.currentUser.email">
          {{ profileStore.currentProfile?.fname }}
          {{ profileStore.currentProfile?.lname }}
        </div>
        <div v-else class="text-caption">Not logged in</div>
      </div>
    </q-footer>

    <q-dialog v-model="showInstallDialog" persistent>
      <q-card style="min-width: 320px; max-width: 420px">
        <q-card-section>
          <div class="text-h6">Install Auto Repair Log App?</div>
        </q-card-section>

        <q-card-section>
          Install this app on your device for a faster, full-screen experience.
        </q-card-section>

        <q-card-actions align="right">
          <q-btn flat color="negative" label="Not now" @click="dismissInstallDialog" />
          <q-btn color="secondary" label="Install" @click="promptInstall" />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <q-dialog v-model="showSignOutDialog">
      <q-card style="min-width: 320px; max-width: 420px">
        <q-card-section>
          <div class="text-h6">Sign out?</div>
        </q-card-section>

        <q-card-section>Are you sure you want to sign out?</q-card-section>

        <q-card-actions align="right">
          <q-btn flat label="Cancel" @click="showSignOutDialog = false" />
          <q-btn color="negative" label="Sign out" @click="confirmSignOut" />
        </q-card-actions>
      </q-card>
    </q-dialog>

    <OfflineConnectionCard v-model="showOfflineDialog" />
  </q-layout>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { createPinia } from 'pinia'
import { useQuasar } from 'quasar'
import { useRoute, useRouter } from 'vue-router'
import { useUsersStore } from '@/stores/users'
import { useProfileStore } from '@/stores/profile'
import { useAutoStore } from '@/stores/auto'
import { useMileageStore } from '@/stores/mileage'
import { useScheduleStore } from '@/stores/schedule'
import { useServiceStore } from '@/stores/service'
import { useServiceLogStore } from '@/stores/serviceLog'
import OfflineConnectionCard from '@/components/OfflineConnectionCard.vue'
import { checkLoginBusinessRules } from '@/utils/rules'
import { getSetupSteps, loadSetupProgress } from '@/utils/gettingStarted'
import { checkServiceNotifications } from '@/utils/notifications'
import {
  EMPTY_AVAILABILITY,
  deriveNavVisibility,
  readCachedNavAvailability,
  writeCachedLoginStatus,
  writeCachedNavAvailability,
} from '@/utils/navAvailability'

const $q = useQuasar()
const route = useRoute()
const hoveredPath = ref(null)
const usersStore = useUsersStore()
const profileStore = useProfileStore()
const serviceStore = useServiceStore()
const router = useRouter()
const leftDrawerOpen = ref(false)
const deferredInstallPrompt = ref(null)
const showInstallDialog = ref(false)
const showSignOutDialog = ref(false)
const showOfflineDialog = ref(false)
const setupIncomplete = ref(null)
const setupRevision = ref(0)
const navAvailability = ref({ ...EMPTY_AVAILABILITY })
let navCheckId = 0
let navUserId = null
let setupCheckId = 0

for (const [store, actions] of [
  [useAutoStore(), ['createAuto', 'updateAuto', 'deleteAuto']],
  [useMileageStore(), ['createMileage', 'updateMileage', 'deleteMileage']],
  [
    useScheduleStore(),
    [
      'createSchedule',
      'updateSchedule',
      'deleteSchedule',
      'saveManagedSchedule',
      'permanentlyDeleteSchedule',
      'deleteService',
      'updateServiceLastValues',
    ],
  ],
  [serviceStore, ['createService', 'updateService', 'deleteService']],
  [profileStore, ['saveProfile', 'saveTrackingPreferences', 'acknowledgeDisclaimer']],
]) {
  store.$onAction(({ name, after }) => {
    if (actions.includes(name)) {
      after((result) => {
        if (result) setupRevision.value++
      })
    }
  })
}

const isLoggedIn = computed(() => Boolean(usersStore.currentUser && usersStore.currentUser.email))
const navVisible = computed(() =>
  deriveNavVisibility(
    navAvailability.value,
    isLoggedIn.value,
    profileStore.currentProfile?.user_id === usersStore.currentUser?.user_id &&
      profileStore.currentProfile?.use_fuel_tracking !== false,
    profileStore.currentProfile?.user_id === usersStore.currentUser?.user_id &&
      profileStore.currentProfile?.use_maintenance_tracking !== false,
    profileStore.currentProfile?.user_id === usersStore.currentUser?.user_id &&
      Number(profileStore.currentProfile?.admin_level) > 0,
  ),
)

watch(isLoggedIn, (loggedIn) => writeCachedLoginStatus(loggedIn), { immediate: true })

const appVersion = import.meta.env.APP_VERSION
const appCommit = import.meta.env.APP_COMMIT

const userInitials = computed(() => {
  const firstInitial = String(profileStore.currentProfile?.fname || '')
    .trim()
    .charAt(0)
  const lastInitial = String(profileStore.currentProfile?.lname || '')
    .trim()
    .charAt(0)

  return `${firstInitial}${lastInitial}`.toUpperCase() || 'U'
})

const isAdmin = computed(() => {
  return Number(profileStore.currentProfile?.admin_level) > 4
})

async function navigate(path) {
  router.push(path)
}

async function signOut() {
  showSignOutDialog.value = true
}

async function confirmSignOut() {
  showSignOutDialog.value = false
  await usersStore.logoutUser()
  router.push('/login')
}

async function navigateAndClose(path) {
  leftDrawerOpen.value = false
  if (path === '/login') {
    router.push(path)
    return
  }

  await navigate(path)
}

function buttonStyle(path) {
  if (route.path === path) {
    return { backgroundColor: 'var(--q-accent)' }
  }

  if (hoveredPath.value === path) {
    return { backgroundColor: 'var(--q-warning)' }
  }

  return { backgroundColor: 'var(--q-secondary)' }
}

function handleSetupProgress({ userId, incomplete }) {
  if (usersStore.currentUser?.user_id === userId && route.path === '/setup') {
    setupCheckId++
    setupIncomplete.value = incomplete
  }
}

async function refreshNavAvailability() {
  const checkId = ++navCheckId
  const userId = usersStore.currentUser?.user_id
  const isStale = () => checkId !== navCheckId || usersStore.currentUser?.user_id !== userId

  if (!userId) {
    navAvailability.value = { ...EMPTY_AVAILABILITY }
    navUserId = null
    return
  }

  // Cache first (only when the user changes): show the last known state, then confirm via network.
  if (navUserId !== userId) {
    const cached = await readCachedNavAvailability(userId)
    if (isStale()) {
      return
    }
    navAvailability.value = cached || { ...EMPTY_AVAILABILITY }
    navUserId = userId
  }

  const profile =
    profileStore.currentProfile?.user_id === userId
      ? profileStore.currentProfile
      : await profileStore.loadCurrentProfile(userId)

  if (isStale()) {
    return
  }

  const fresh = await serviceStore.loadNavAvailability({
    isAdmin: Number(profile?.admin_level) > 0,
    profileId: profile?.profile_id,
  })

  if (isStale()) {
    return
  }

  if (fresh) {
    navAvailability.value = fresh
    writeCachedNavAvailability(userId, fresh)
  } else {
    console.error('[MainLayout] nav availability check failed:', serviceStore.error)
    $q.notify({
      type: 'negative',
      message: 'Unable to check menu availability.',
      timeout: 7000,
    })
  }

  await checkServiceNotifications($q, profile, Date.now(), () => {
    const currentProfile = profileStore.currentProfile
    return (
      usersStore.currentUser?.user_id === userId &&
      currentProfile?.user_id === userId &&
      currentProfile?.profile_id === profile?.profile_id &&
      currentProfile?.use_maintenance_tracking !== false &&
      Boolean(currentProfile?.allow_in_app_notifications)
    )
  })
}

function dismissInstallDialog() {
  showInstallDialog.value = false
}

async function promptInstall() {
  if (!deferredInstallPrompt.value) {
    showInstallDialog.value = false
    return
  }

  deferredInstallPrompt.value.prompt()
  await deferredInstallPrompt.value.userChoice
  deferredInstallPrompt.value = null
  showInstallDialog.value = false
}

function handleBeforeInstallPrompt(event) {
  event.preventDefault()
  deferredInstallPrompt.value = event
  showInstallDialog.value = true
}

function handleAppInstalled() {
  deferredInstallPrompt.value = null
  showInstallDialog.value = false
}

// A user who appears logged in but has no loaded profile (initials fall back to 'U')
// has a stale local login; confirm with Supabase and sign out if the session is gone.
async function verifyLoggedInState() {
  const userId = usersStore.currentUser?.user_id
  if (!userId) {
    return
  }

  const profile = await profileStore.loadCurrentProfile(userId)
  if (profile || profileStore.isOffline || usersStore.currentUser?.user_id !== userId) {
    return
  }

  if (!(await usersStore.hasValidSession())) {
    await usersStore.clearCurrentUser()
    profileStore.currentProfile = null
    if (route.matched.some((record) => record.meta?.requiresAuth)) {
      router.push('/login')
    }
  }
}

function handleVisibilityChange() {
  if (document.visibilityState === 'visible' && userInitials.value === 'U') {
    verifyLoggedInState()
  }
}

onMounted(() => {
  window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
  window.addEventListener('appinstalled', handleAppInstalled)
  document.addEventListener('visibilitychange', handleVisibilityChange)

  if (usersStore.currentUser?.user_id) {
    verifyLoggedInState()
  }
})

watch(
  () => [
    usersStore.currentUser?.user_id,
    profileStore.currentProfile?.profile_id,
    profileStore.currentProfile?.admin_level,
    profileStore.currentProfile?.use_maintenance_tracking,
    profileStore.currentProfile?.allow_in_app_notifications,
    route.path,
  ],
  refreshNavAvailability,
  { immediate: true },
)

watch(
  () => usersStore.currentUser?.user_id,
  (userId) => {
    if (userId) {
      verifyLoggedInState()
    } else {
      profileStore.currentProfile = null
    }
  },
)

watch(
  () => [route.path, usersStore.currentUser?.user_id, setupRevision.value],
  async ([path, userId], previous = []) => {
    const checkId = ++setupCheckId
    if (userId !== previous[1]) {
      setupIncomplete.value = null
    }
    if (!userId || path === '/login') {
      return
    }

    const pending = usersStore.loginChecksPending
    if (pending) usersStore.loginChecksPending = false
    const isCurrent = () =>
      checkId === setupCheckId && usersStore.currentUser?.user_id === userId && route.path === path
    try {
      const profile = await profileStore.loadCurrentProfile(userId)
      if (!isCurrent()) return

      if (pending) {
        await checkLoginBusinessRules(
          $q,
          profile?.profile_id,
          profileStore.error,
          router,
          profile?.use_maintenance_tracking !== false,
          () => {
            const currentProfile = profileStore.currentProfile
            return (
              isCurrent() &&
              currentProfile?.user_id === userId &&
              currentProfile?.profile_id === profile?.profile_id &&
              Boolean(currentProfile?.allow_in_app_notifications)
            )
          },
        )
      }
      if (!isCurrent()) return
      if (!profile) {
        if (profileStore.error) throw new Error(profileStore.error)
        setupIncomplete.value = true
        return
      }

      // Checklist reads must not replace the data displayed by the active page.
      const setupPinia = createPinia()
      const progress = await loadSetupProgress(profile, {
        autoStore: useAutoStore(setupPinia),
        mileageStore: useMileageStore(setupPinia),
        serviceStore: useServiceStore(setupPinia),
        scheduleStore: useScheduleStore(setupPinia),
        serviceLogStore: useServiceLogStore(setupPinia),
      })
      if (!isCurrent()) return

      setupIncomplete.value = getSetupSteps(progress).some((step) => !step.complete)
      if (pending && setupIncomplete.value && path !== '/setup') {
        await router.push('/setup')
      }
    } catch (error) {
      if (!isCurrent()) return
      console.error('[MainLayout] setup check failed:', error)
      $q.notify({
        type: 'negative',
        message: 'Unable to check your setup. Please try again later.',
        timeout: 7000,
      })
    }
  },
  { immediate: true },
)

watch(
  () => usersStore.offlineAttempts,
  (attempts, previous) => {
    if (attempts > previous) {
      showOfflineDialog.value = true
    }
  },
)

watch(
  () => usersStore.isOffline || profileStore.isOffline,
  (isOffline) => {
    if (isOffline) {
      showOfflineDialog.value = true
    }
  },
)

onBeforeUnmount(() => {
  window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
  window.removeEventListener('appinstalled', handleAppInstalled)
  document.removeEventListener('visibilitychange', handleVisibilityChange)
})
</script>

<style scoped>
.screen-fade-enter-active,
.screen-fade-leave-active {
  transition:
    opacity 200ms ease,
    transform 200ms ease,
    filter 200ms ease;
}

.screen-fade-enter-from,
.screen-fade-leave-to {
  opacity: 0;
  transform: translateY(18px);
  filter: blur(4px);
}

.screen-fade-enter-to,
.screen-fade-leave-from {
  opacity: 1;
  transform: translateY(0);
  filter: blur(0);
}

.brand-link {
  color: inherit;
  text-decoration: none;
}

.user-initials-button {
  background-color: var(--q-accent);
  min-width: 40px;
  min-height: 40px;
}

.navigation-hovered :deep(.q-icon) {
  color: var(--q-accent);
}

.navigation-list :deep(.q-item--active) {
  background-color: var(--q-accent);
  color: white;
}

.navigation-list :deep(.q-item--active .q-icon) {
  color: white !important;
}

.navigation-list :deep(.q-item:hover) {
  background-color: var(--q-warning);
  color: white;
}
</style>
