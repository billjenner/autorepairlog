<template>
  <component :is="embedded ? 'div' : 'q-page'" :class="!embedded ? 'q-pa-lg' : ''">
    <div :class="!embedded ? 'row justify-center' : ''">
      <div :class="!embedded ? 'col-12' : ''">
        <component
          :is="embedded ? 'div' : 'q-card'"
          :flat="!embedded"
          :bordered="!embedded"
          :class="!embedded ? 'q-pa-md' : ''"
        >
          <div class="row items-center justify-between q-mx-md q-mb-md">
            <div class="text-h5">Autos</div>
            <q-input
              v-if="canSearchAutos"
              v-model="searchText"
              dense
              outlined
              clearable
              debounce="200"
              placeholder="Search autos"
              class="col-grow q-mx-md"
              style="max-width: 400px"
            >
              <template #prepend><q-icon name="search" /></template>
            </q-input>
            <q-btn
              color="primary"
              :label="showForm ? 'Cancel' : 'Add Auto'"
              :disable="!profileId"
              @click="toggleForm"
            />
          </div>

          <q-banner v-if="autoStore.error" class="bg-negative text-white q-mb-md" rounded>
            {{ autoStore.error }}
          </q-banner>

          <q-banner
            v-else-if="!usersStore.currentUser"
            class="bg-warning text-dark q-mb-md"
            rounded
          >
            Sign in to manage autos.
          </q-banner>

          <q-banner v-else-if="!profileId" class="bg-warning text-dark q-mb-md" rounded>
            Create your profile before adding a auto.
            <q-btn flat dense label="Go to Profile" to="/profile" class="q-ml-sm" />
          </q-banner>

          <q-form
            v-if="showForm && profileId"
            @submit.prevent="saveAuto"
            class="q-gutter-md"
            style="margin-top: 0"
          >
            <q-card flat bordered class="q-pa-md bg-grey-1">
              <div class="text-subtitle1 q-mb-sm">
                {{ editingAutoId ? 'Edit auto' : 'Auto details' }}
              </div>
              <div class="row q-col-gutter-md">
                <div class="col-12 col-sm-2">
                  <q-input
                    v-model="form.year"
                    type="number"
                    label="Year"
                    filled
                    dense
                    min="1886"
                    step="1"
                    :rules="[
                      (value) =>
                        !value ||
                        (Number(value) >= 1886 && Number(value) <= new Date().getFullYear() + 1) ||
                        'Enter a valid auto year.',
                    ]"
                  />
                </div>
                <div class="col-12 col-sm-4">
                  <q-input
                    v-model.trim="form.make"
                    label="Make"
                    filled
                    dense
                    :rules="[(value) => !!value || 'Make is required.']"
                  />
                </div>
                <div class="col-12 col-sm-4">
                  <q-input
                    v-model.trim="form.model"
                    label="Model"
                    filled
                    dense
                    :rules="[(value) => !!value || 'Model is required.']"
                  />
                </div>

                <div class="col-12 col-sm-2">
                  <q-input v-model.trim="form.color" label="Color" filled dense />
                </div>
                <div class="col-12 col-sm-3">
                  <q-input
                    v-model.trim="form.vin"
                    label="VIN"
                    filled
                    dense
                    maxlength="17"
                    :rules="[
                      (value) => !value || value.length === 17 || 'VIN must contain 17 characters.',
                    ]"
                  />
                </div>
                <div class="col-12 col-sm-3">
                  <q-input
                    v-model="form.purchase_amount"
                    type="number"
                    label="Purchase amount"
                    prefix="$"
                    filled
                    dense
                    min="0"
                    step="1"
                  />
                </div>
                <div class="col-12 col-sm-3">
                  <q-input
                    v-model="form.purchase_date"
                    type="date"
                    label="Purchase date"
                    filled
                    dense
                  />
                </div>

                <div class="col-12 col-sm-3">
                  <q-input
                    v-model="form.purchase_mileage"
                    type="number"
                    label="Purchase / starting mileage"
                    filled
                    dense
                    min="0"
                    step="1"
                    :rules="[
                      (value) =>
                        !!editingAutoId ||
                        isValidStartingMileage(value) ||
                        'Enter starting mileage of zero or more.',
                    ]"
                  />
                </div>
                <div class="col-12 col-sm-3 offset-sm-6">
                  <q-input
                    v-model="form.latest_mileage_date"
                    type="date"
                    label="Latest mileage date"
                    filled
                    dense
                    :rules="[
                      (value) =>
                        (!!editingAutoId && !hasMileageValue(form.latest_mileage)) ||
                        !!value ||
                        'Latest mileage date is required.',
                    ]"
                  />
                </div>
                <div class="col-12 col-sm-3">
                  <q-input
                    v-model="form.latest_mileage"
                    type="number"
                    label="Latest mileage"
                    filled
                    dense
                    min="0"
                    step="1"
                    :rules="[
                      (value) =>
                        !!editingAutoId ||
                        isValidStartingMileage(value) ||
                        'Enter latest mileage of zero or more.',
                    ]"
                  />
                </div>

                <div class="col-12 row items-center no-wrap q-gutter-sm">
                  <q-file
                    v-model="photoFile"
                    label="Auto photo"
                    accept="image/*"
                    max-file-size="10485760"
                    filled
                    dense
                    clearable
                    class="col"
                    @rejected="onPhotoRejected"
                  />
                  <q-btn
                    v-if="attachedPhotoPath"
                    flat
                    round
                    dense
                    color="negative"
                    icon="delete"
                    aria-label="Delete auto photo"
                    :disable="autoStore.loading"
                    @click="removeAutoPhoto"
                  >
                    <q-tooltip>Delete auto photo</q-tooltip>
                  </q-btn>
                </div>
                <div v-if="photoPreviewUrl" class="col-12">
                  <q-img
                    :src="photoPreviewUrl"
                    alt="Current auto photo"
                    fit="contain"
                    style="max-width: 320px; max-height: 220px"
                  />
                </div>
                <div v-if="canUseAutoTemplates" class="col-12">
                  <q-toggle v-model="form.isTemplate" label="Use as a auto template" />
                </div>
              </div>
            </q-card>

            <div class="row justify-end q-gutter-sm">
              <q-btn
                v-if="editingAutoId"
                flat
                color="negative"
                label="Delete Auto"
                class="q-mr-auto"
                @click="requestDeleteEditedAuto"
              />
              <q-btn flat label="Cancel" @click="resetForm" />
              <q-btn
                type="submit"
                color="primary"
                :label="editingAutoId ? 'Update auto' : 'Save auto'"
                class="q-mr-md"
                :loading="autoStore.loading"
              />
            </div>
          </q-form>

          <q-table
            class="q-mt-md"
            :rows="activeAutos"
            :columns="columns"
            :loading="autoStore.loading"
            :pagination="{ sortBy: 'year', descending: true, rowsPerPage: 25 }"
            :rows-per-page-options="[10, 25, 50, 0]"
            :sort-method="sortAutos"
            row-key="auto_id"
            flat
            bordered
            dense
            table-header-class="bg-accent text-white"
            no-data-label="No auto records yet."
          >
            <template #body="props">
              <q-tr
                :props="props"
                no-hover
                class="cursor-pointer"
                :class="{ 'bg-secondary text-white': selectedAutoId === props.row.auto_id }"
                @click="toggleAutoSelection(props.row)"
              >
                <q-td v-for="col in props.cols" :key="col.name" :props="props" class="no-border">
                  <template v-if="col.name === 'photo'">
                    <q-btn
                      v-if="autoPhotoUrls[props.row.auto_id]"
                      flat
                      dense
                      no-caps
                      padding="0"
                      :aria-label="`${autoLabel(props.row)} details`"
                      @click.stop="openDetails(props.row)"
                    >
                      <q-img
                        :src="autoPhotoUrls[props.row.auto_id]"
                        :alt="`${autoLabel(props.row)} photo`"
                        width="72px"
                        height="72px"
                        fit="cover"
                        class="rounded-borders"
                      />
                    </q-btn>
                  </template>
                  <template v-else-if="col.name === 'default'">
                    <q-radio
                      :model-value="currentDefaultAutoId"
                      :val="props.row.auto_id"
                      :aria-label="`Set ${autoLabel(props.row)} as default auto`"
                      :disable="!profileId || savingDefaultAuto"
                      dense
                      @click.stop
                      @update:model-value="setDefaultAuto"
                    />
                  </template>
                  <template v-else-if="col.name === 'actions'">
                    <q-btn
                      flat
                      dense
                      color="accent"
                      label="Details"
                      @click.stop="openDetails(props.row)"
                    />
                    <q-btn
                      flat
                      dense
                      color="primary"
                      label="Edit"
                      :disable="!canEditAuto(props.row)"
                      @click.stop="editAuto(props.row)"
                    />
                  </template>
                  <template v-else>{{ col.value || '—' }}</template>
                </q-td>
              </q-tr>
              <q-tr
                v-if="props.row.schedule?.some((schedule) => schedule.service?.[0]?.count > 0)"
                :props="props"
                no-hover
                class="cursor-pointer"
                :class="{ 'bg-secondary text-white': selectedAutoId === props.row.auto_id }"
                @click="selectedAutoId = props.row.auto_id"
              >
                <q-td :colspan="props.cols.length">
                  <AutoServiceDueBadges :profile-id="profileId" :auto-id="props.row.auto_id" />
                </q-td>
              </q-tr>
            </template>
          </q-table>

          <MileageContent
            v-if="selectedActiveAuto"
            :key="selectedActiveAuto.auto_id"
            class="q-mt-md"
            v-model:selected-auto-id="selectedAutoId"
            v-model:show-form="showMileageForm"
            :auto-options="autoOptions"
          />

          <AutoDetailsDialog
            v-model="detailsOpen"
            :auto="detailsAuto"
            :photo-url="detailsAuto ? autoPhotoUrls[detailsAuto.auto_id] : ''"
            :can-view-metadata="canViewAutoMetadata"
          />

          <q-dialog v-model="confirmDeleteOpen">
            <q-card style="min-width: 320px">
              <q-card-section class="text-h6">Delete auto?</q-card-section>
              <q-card-section>
                This removes {{ autoLabel(pendingDeleteAuto) }} from your autos.
              </q-card-section>
              <q-card-actions align="right">
                <q-btn flat label="Cancel" color="primary" @click="pendingDeleteAuto = null" />
                <q-btn
                  label="Delete"
                  color="negative"
                  :loading="autoStore.loading"
                  @click="deleteAuto"
                />
              </q-card-actions>
            </q-card>
          </q-dialog>
        </component>
      </div>
    </div>
  </component>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useQuasar } from 'quasar'
import AutoDetailsDialog from '@/components/AutoDetailsDialog.vue'
import AutoServiceDueBadges from '@/components/AutoServiceDueBadges.vue'
import MileageContent from '@/components/MileageContent.vue'
import { supabase } from '@/lib/supabase'
import { fetchAutoAccessLevels, hasAutoEditAccess } from '@/lib/accessibleAutos'
import { useAutoStore } from '@/stores/auto'
import { useMileageStore } from '@/stores/mileage'
import { useProfileStore } from '@/stores/profile'
import { useUsersStore } from '@/stores/users'
import { notifySuccess } from '../utils/notify'
import { hasMileageValue, isValidStartingMileage } from '../utils/autoMileage'

defineProps({
  embedded: {
    type: Boolean,
    default: false,
  },
})

const $q = useQuasar()
const autoStore = useAutoStore()
const mileageStore = useMileageStore()
const profileStore = useProfileStore()
const usersStore = useUsersStore()
const showForm = ref(false)
const editingAutoId = ref(null)
const selectedAutos = ref([])
const showMileageForm = ref(false)
const pendingDeleteAuto = ref(null)
const detailsAuto = ref(null)
const detailsOpen = ref(false)
const photoFile = ref(null)
const photoPreviewUrl = ref(null)
const attachedPhotoPath = ref(null)
const autoPhotoUrls = ref({})
const savingDefaultAuto = ref(false)
const autoAccessLevels = ref(new Map())
const accessProfileId = ref(null)
let autoLoadRequestId = 0
let photoUrlRequestId = 0
let loadedLatest = null
const form = reactive(createEmptyForm())

const columns = [
  { name: 'photo', label: 'Photo', field: 'photo_url', align: 'left' },
  { name: 'year', label: 'Year', field: 'year', align: 'left', sortable: true },
  { name: 'make', label: 'Make', field: 'make', align: 'left', sortable: true },
  { name: 'model', label: 'Model', field: 'model', align: 'left', sortable: true },
  { name: 'color', label: 'Color', field: 'color', align: 'left', sortable: true },
  { name: 'default', label: 'Default', field: 'auto_id', align: 'center' },
  { name: 'actions', label: '', field: 'auto_id', align: 'right' },
]

const sortPriority = ['year', 'make', 'model', 'color']
function sortAutos(rows, sortBy, descending) {
  const fields = [sortBy, ...sortPriority.filter((field) => field !== sortBy)]

  return [...rows].sort((left, right) => {
    for (const field of fields) {
      const leftValue = left[field]
      const rightValue = right[field]
      let comparison = 0

      if (leftValue == null || rightValue == null) {
        comparison = leftValue == null ? (rightValue == null ? 0 : 1) : -1
      } else if (field === 'year') {
        comparison = Number(leftValue) - Number(rightValue)
      } else {
        comparison = String(leftValue).localeCompare(String(rightValue))
      }

      if (comparison !== 0) {
        return field === sortBy && descending ? -comparison : comparison
      }
    }

    return 0
  })
}

const currentUserId = computed(() => usersStore.currentUser?.user_id || null)
const searchText = ref('')
const canSearchAutos = computed(() => Number(profileStore.currentProfile?.admin_level) > 0)
const canViewAutoMetadata = computed(() => Number(profileStore.currentProfile?.admin_level) > 0)
const activeAutos = computed(() => {
  const active = autoStore.auto.filter((auto) => auto.is_active)
  const term = canSearchAutos.value ? searchText.value?.trim().toLowerCase() : ''
  if (!term) {
    return active
  }

  return active.filter((auto) =>
    Object.values(auto).some(
      (value) =>
        value !== null && typeof value !== 'object' && String(value).toLowerCase().includes(term),
    ),
  )
})
const selectedAutoId = computed({
  get: () => selectedAutos.value[0]?.auto_id ?? null,
  set: (autoId) => {
    const auto = activeAutos.value.find((item) => item.auto_id === autoId)
    selectedAutos.value = auto ? [auto] : []
  },
})
const selectedActiveAuto = computed(
  () => activeAutos.value.find((auto) => auto.auto_id === selectedAutoId.value) || null,
)
const autoOptions = computed(() =>
  activeAutos.value.map((auto) => ({
    label: autoLabel(auto),
    value: auto.auto_id,
  })),
)
const profileId = computed(() =>
  profileStore.currentProfile?.user_id === currentUserId.value
    ? profileStore.currentProfile?.profile_id || null
    : null,
)
const currentDefaultAutoId = computed(() =>
  profileId.value ? (profileStore.currentProfile?.default_auto_id ?? null) : null,
)
const canUseAutoTemplates = computed(() => Number(profileStore.currentProfile?.admin_level) >= 5)
const confirmDeleteOpen = computed({
  get: () => Boolean(pendingDeleteAuto.value),
  set: (open) => {
    if (!open) {
      pendingDeleteAuto.value = null
    }
  },
})

function createEmptyForm() {
  return {
    year: null,
    make: '',
    model: '',
    color: '',
    vin: '',
    purchase_date: null,
    purchase_amount: null,
    purchase_mileage: null,
    latest_mileage_date: todayString(),
    latest_mileage: null,
    isTemplate: true,
  }
}

function todayString() {
  const today = new Date()
  return [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, '0'),
    String(today.getDate()).padStart(2, '0'),
  ].join('-')
}

function resetForm() {
  Object.assign(form, createEmptyForm())
  loadedLatest = null
  editingAutoId.value = null
  photoFile.value = null
  photoPreviewUrl.value = null
  attachedPhotoPath.value = null
  showForm.value = false
}

function toggleForm() {
  if (showForm.value) {
    resetForm()
  } else {
    showForm.value = true
  }
}

function autoLabel(auto) {
  if (!auto) {
    return ''
  }

  return [auto.year, auto.make, auto.model].filter(Boolean).join(' ') || 'Unnamed auto'
}

function toggleAutoSelection(auto) {
  selectedAutos.value = selectedAutoId.value === auto.auto_id ? [] : [auto]
}

function openDetails(auto) {
  detailsAuto.value = auto
  detailsOpen.value = true
}

function canEditAuto(auto) {
  if (!auto || !profileId.value || accessProfileId.value !== profileId.value) return false
  const isAdmin = Number(profileStore.currentProfile?.admin_level) > 0
  const accessLevel = autoAccessLevels.value.get(String(auto.auto_id))
  return hasAutoEditAccess(auto, accessLevel, isAdmin)
}

function onPhotoRejected() {
  $q.notify({
    color: 'negative',
    message: 'Auto photo must be 10 MB or smaller.',
  })
}

async function editAuto(auto) {
  if (!canEditAuto(auto)) {
    autoStore.error = 'You do not have permission to edit this auto.'
    return
  }
  selectedAutos.value = [auto]
  Object.assign(form, {
    year: auto.year,
    make: auto.make || '',
    model: auto.model || '',
    color: auto.color || '',
    vin: auto.vin || '',
    purchase_date: auto.purchase_date || null,
    purchase_amount: auto.purchase_amount,
    purchase_mileage: auto.purchase_mileage,
    latest_mileage_date: todayString(),
    latest_mileage: null,
    isTemplate: auto.isTemplate,
  })
  editingAutoId.value = auto.auto_id
  const latest = await mileageStore.fetchLatestRecord(auto.auto_id)
  if (latest) {
    form.latest_mileage = latest.miles
    form.latest_mileage_date = latest.date || todayString()
    loadedLatest = { miles: latest.miles, date: latest.date || todayString() }
  } else {
    loadedLatest = null
  }
  photoFile.value = null
  attachedPhotoPath.value = auto.photo_url || null
  photoPreviewUrl.value = auto.photo_url ? await autoStore.getAutoPhotoUrl(auto.photo_url) : null
  showForm.value = true
}

async function removeAutoPhoto() {
  if (!profileId.value || !editingAutoId.value || !attachedPhotoPath.value) {
    return
  }

  const updatedAuto = await autoStore.removeAutoPhoto(editingAutoId.value)
  if (!updatedAuto) {
    return
  }

  attachedPhotoPath.value = null
  photoPreviewUrl.value = null
  if (!autoStore.error) {
    notifySuccess($q, 'Auto photo removed successfully.', { color: 'positive' })
  }
}

function requestDeleteEditedAuto() {
  if (!editingAutoId.value) {
    return
  }

  pendingDeleteAuto.value = {
    auto_id: editingAutoId.value,
    year: form.year,
    make: form.make,
    model: form.model,
  }
}

async function loadAuto() {
  const requestId = ++autoLoadRequestId
  const userId = currentUserId.value
  autoAccessLevels.value = new Map()
  accessProfileId.value = null
  if (!userId) {
    autoStore.auto = []
    return
  }

  const profile = await profileStore.loadCurrentProfile(userId)
  if (requestId !== autoLoadRequestId || currentUserId.value !== userId) return
  if (profile?.profile_id) {
    const autos = await autoStore.loadAuto(profile.profile_id)
    if (requestId !== autoLoadRequestId || currentUserId.value !== userId) return
    const defaultAuto = autos.find(
      (auto) => auto.is_active && auto.auto_id === profile.default_auto_id,
    )
    if (defaultAuto) selectedAutos.value = [defaultAuto]
    try {
      const levels = await fetchAutoAccessLevels(
        supabase,
        profile.profile_id,
        autos.map((auto) => auto.auto_id),
      )
      if (requestId !== autoLoadRequestId || currentUserId.value !== userId) return
      if (
        autos.some(
          (auto) => !['owner', 'editor', 'viewer'].includes(levels.get(String(auto.auto_id))),
        )
      ) {
        throw new Error('Auto access changed. Please reload the page.')
      }
      autoAccessLevels.value = levels
      accessProfileId.value = profile.profile_id
    } catch (error) {
      if (requestId !== autoLoadRequestId || currentUserId.value !== userId) return
      autoStore.error = `Unable to load auto permissions: ${error.message}`
    }
    const activeAutos = autos.filter((auto) => auto.is_active)
    if (profile.default_auto_id == null && activeAutos.length === 1) {
      const updatedProfile = await profileStore.setDefaultAutoIfMissing(
        profile.profile_id,
        activeAutos[0].auto_id,
      )
      if (!updatedProfile) {
        const defaultError = `Autos loaded, but the default could not be set: ${profileStore.error}`
        autoStore.error = autoStore.error ? `${autoStore.error} ${defaultError}` : defaultError
      }
    }
  } else {
    autoStore.auto = []
    if (profileStore.error) {
      autoStore.error = profileStore.error
    }
  }
}

async function setDefaultAuto(autoId) {
  if (savingDefaultAuto.value || !profileId.value || autoId === currentDefaultAutoId.value) {
    return
  }

  savingDefaultAuto.value = true
  try {
    const profile = await profileStore.setDefaultAuto(currentUserId.value, autoId)
    if (!profile) {
      $q.notify({ color: 'negative', message: profileStore.error || 'Unable to set default auto.' })
    }
  } finally {
    savingDefaultAuto.value = false
  }
}

async function saveAuto() {
  const isEditing = Boolean(editingAutoId.value)
  const editingAuto = isEditing
    ? autoStore.auto.find((auto) => auto.auto_id === editingAutoId.value)
    : null
  if (isEditing && !canEditAuto(editingAuto)) {
    autoStore.error = 'You do not have permission to edit this auto.'
    return
  }
  const creatingProfileId = profileId.value
  const isAdmin = Number(profileStore.currentProfile?.admin_level) > 0
  const payload = { ...form, isTemplate: isAdmin ? form.isTemplate : false }
  let savedAuto = isEditing
    ? await autoStore.updateAuto(editingAutoId.value, payload)
    : await autoStore.createAuto(profileId.value, payload)

  if (!savedAuto) {
    return
  }

  if (!isEditing) {
    editingAutoId.value = savedAuto.auto_id
    if (
      creatingProfileId &&
      creatingProfileId === accessProfileId.value &&
      creatingProfileId === profileId.value
    ) {
      autoAccessLevels.value = new Map(autoAccessLevels.value).set(
        String(savedAuto.auto_id),
        'owner',
      )
    }
  }

  const profile = await profileStore.setDefaultAutoIfMissing(profileId.value, savedAuto.auto_id)
  if (!profile) {
    autoStore.error = `Auto saved, but its default could not be set: ${profileStore.error}`
    return
  }

  if (photoFile.value) {
    savedAuto = await autoStore.uploadAutoPhoto(profileId.value, savedAuto.auto_id, photoFile.value)
    if (!savedAuto) {
      return
    }
  }

  const hasLatestMileage = form.latest_mileage !== null && form.latest_mileage !== ''
  const unchangedLatest =
    loadedLatest &&
    Number(form.latest_mileage) === Number(loadedLatest.miles) &&
    form.latest_mileage_date === loadedLatest.date
  if (hasLatestMileage && form.latest_mileage_date && !unchangedLatest) {
    const mileage = await mileageStore.createMileage({
      auto_id: savedAuto.auto_id,
      miles: form.latest_mileage,
      date: form.latest_mileage_date,
    })
    if (!mileage) {
      $q.notify({ color: 'negative', message: mileageStore.error || 'Unable to save mileage.' })
      return
    }
  }

  notifySuccess($q, `Auto ${isEditing ? 'updated' : 'saved'} successfully.`, {
    color: 'positive',
  })
  resetForm()
}

async function deleteAuto() {
  const auto = pendingDeleteAuto.value
  if (!auto) {
    return
  }

  const deleted = await autoStore.deleteAuto(auto.auto_id)
  if (deleted) {
    pendingDeleteAuto.value = null
    if (editingAutoId.value === auto.auto_id) {
      resetForm()
    }
    notifySuccess($q, 'Auto deleted successfully.', { color: 'negative' })
  }
}

watch(currentUserId, loadAuto)
watch(
  activeAutos,
  (autos) => {
    const selectedAuto = autos.find((auto) => auto.auto_id === selectedAutoId.value)
    if (selectedAuto) {
      selectedAutos.value = [selectedAuto]
    } else {
      selectedAutos.value = autos.length ? [autos[0]] : []
    }
  },
  { immediate: true },
)
watch(
  () => autoStore.auto.map((auto) => `${auto.auto_id}:${auto.photo_url || ''}`).join('|'),
  async () => {
    const requestId = ++photoUrlRequestId
    const autosWithPhotos = autoStore.auto.filter((auto) => auto.photo_url)
    const urls = await Promise.all(
      autosWithPhotos.map(async (auto) => [
        auto.auto_id,
        await autoStore.getAutoPhotoUrl(auto.photo_url),
      ]),
    )

    if (requestId === photoUrlRequestId) {
      autoPhotoUrls.value = Object.fromEntries(urls.filter(([, url]) => url))
    }
  },
  { immediate: true },
)
onMounted(loadAuto)
</script>
