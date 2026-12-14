<template>
  <q-page class="q-pa-lg">
    <template v-if="canManage">
      <q-card flat bordered class="q-pa-md">
        <div class="row items-center justify-between q-mb-md">
          <div class="text-h5">Manage Autos</div>
          <q-btn flat color="primary" label="Back to Autos" to="/auto" />
        </div>

        <q-banner v-if="autoStore.error" class="bg-negative text-white q-mb-md" rounded>
          {{ autoStore.error }}
        </q-banner>

        <q-table
          :rows="sortedAutos"
          :columns="columns"
          :loading="autoStore.loading"
          :pagination="{ rowsPerPage: 25 }"
          :rows-per-page-options="[10, 25, 50, 0]"
          row-key="auto_id"
          flat
          bordered
          dense
          table-header-class="bg-accent text-white"
          no-data-label="No auto records."
        >
          <template #body-cell-schedules="props">
            <q-td :props="props">
              <div v-for="schedule in props.row.schedule" :key="schedule.schedule_id">
                #{{ schedule.schedule_id }} ({{ schedule.is_active ? 'Active' : 'Inactive' }})
              </div>
              <span v-if="!props.row.schedule?.length">—</span>
            </q-td>
          </template>
          <template #body-cell-service-count="props">
            <q-td :props="props">
              <div v-for="schedule in props.row.schedule" :key="schedule.schedule_id">
                {{ schedule.service[0].count }}
              </div>
              <span v-if="!props.row.schedule?.length">—</span>
            </q-td>
          </template>
          <template #body-cell-actions="props">
            <q-td :props="props">
              <q-btn flat dense color="primary" label="Edit" @click="editAuto(props.row)" />
              <q-btn
                flat
                dense
                color="negative"
                label="Delete"
                @click="pendingDelete = props.row"
              />
            </q-td>
          </template>
        </q-table>
      </q-card>

      <q-dialog v-model="editOpen" :persistent="autoStore.loading">
        <q-card style="width: 700px; max-width: 95vw">
          <q-form @submit.prevent="saveAuto">
            <q-card-section class="text-h6">Edit Auto #{{ editingAuto?.auto_id }}</q-card-section>
            <q-card-section class="row q-col-gutter-md">
              <div class="col-12 col-sm-3">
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
              <div class="col-12 col-sm-3">
                <q-input v-model.trim="form.make" label="Make" filled dense :rules="required" />
              </div>
              <div class="col-12 col-sm-3">
                <q-input v-model.trim="form.model" label="Model" filled dense :rules="required" />
              </div>
              <div class="col-12 col-sm-3">
                <q-input v-model.trim="form.color" label="Color" filled dense />
              </div>
              <div class="col-12 col-sm-6">
                <q-input
                  v-model.trim="form.vin"
                  label="VIN"
                  maxlength="17"
                  filled
                  dense
                  :rules="[
                    (value) => !value || value.length === 17 || 'VIN must contain 17 characters.',
                  ]"
                />
              </div>
              <div class="col-12 col-sm-6">
                <q-input
                  v-model="form.purchase_date"
                  type="date"
                  label="Purchase date"
                  filled
                  dense
                />
              </div>
              <div class="col-12 col-sm-6">
                <q-input
                  v-model="form.purchase_amount"
                  type="number"
                  label="Purchase amount"
                  prefix="$"
                  min="0"
                  step="1"
                  filled
                  dense
                />
              </div>
              <div class="col-12 col-sm-6">
                <q-input
                  v-model="form.purchase_mileage"
                  type="number"
                  label="Purchase / starting mileage"
                  min="0"
                  step="1"
                  filled
                  dense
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
                  v-if="editingAuto?.photo_url"
                  flat
                  round
                  dense
                  color="negative"
                  icon="delete"
                  aria-label="Delete auto photo"
                  :disable="autoStore.loading"
                  @click="removePhoto"
                />
              </div>
              <div v-if="photoPreviewUrl" class="col-12">
                <q-img
                  :src="photoPreviewUrl"
                  alt="Current auto photo"
                  fit="contain"
                  style="max-width: 320px; max-height: 220px"
                />
              </div>
              <div class="col-12">
                <q-toggle v-model="form.isTemplate" label="Template" />
                <q-toggle v-model="form.is_active" label="Active" />
              </div>
            </q-card-section>
            <q-card-actions align="right">
              <q-btn flat label="Cancel" :disable="autoStore.loading" @click="editOpen = false" />
              <q-btn type="submit" color="primary" label="Save" :loading="autoStore.loading" />
            </q-card-actions>
          </q-form>
        </q-card>
      </q-dialog>

      <q-dialog
        :model-value="Boolean(pendingDelete)"
        :persistent="autoStore.loading"
        @update:model-value="closeDelete"
      >
        <q-card style="max-width: 500px">
          <q-card-section class="text-h6">Permanently delete auto?</q-card-section>
          <q-card-section>
            Delete auto #{{ pendingDelete?.auto_id }} and its schedules, services, mileage, fuel
            logs, service orders, service logs, and notifications? This cannot be undone. Stored
            photos and invoices are not deleted and require separate cleanup.
          </q-card-section>
          <q-card-actions align="right">
            <q-btn flat label="Cancel" :disable="autoStore.loading" @click="pendingDelete = null" />
            <q-btn
              color="negative"
              label="Permanently delete"
              :loading="autoStore.loading"
              @click="deleteAuto"
            />
          </q-card-actions>
        </q-card>
      </q-dialog>
    </template>
    <q-banner v-else class="bg-warning text-dark" rounded>
      Administrator access is required to manage autos.
    </q-banner>
  </q-page>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { useQuasar } from 'quasar'
import { useAutoStore } from '@/stores/auto'
import { useProfileStore } from '@/stores/profile'
import { useUsersStore } from '@/stores/users'
import { notifySuccess } from '@/utils/notify'
import { sortManagedAutos } from '@/utils/manageAutos'

const $q = useQuasar()
const autoStore = useAutoStore()
const profileStore = useProfileStore()
const usersStore = useUsersStore()
const editingAuto = ref(null)
const editOpen = ref(false)
const pendingDelete = ref(null)
const photoFile = ref(null)
const photoPreviewUrl = ref(null)
const form = reactive({})
const required = [(value) => !!value || 'This field is required.']
const canManage = computed(
  () =>
    Boolean(usersStore.currentUser?.user_id) &&
    profileStore.currentProfile?.user_id === usersStore.currentUser.user_id &&
    Number(profileStore.currentProfile?.admin_level) > 0,
)

const columns = [
  { name: 'auto_id', label: 'ID', field: 'auto_id', align: 'left' },
  { name: 'year', label: 'Year', field: 'year', align: 'left' },
  { name: 'make', label: 'Make', field: 'make', align: 'left' },
  { name: 'model', label: 'Model', field: 'model', align: 'left' },
  { name: 'color', label: 'Color', field: 'color', align: 'left' },
  {
    name: 'template',
    label: 'Template',
    field: (row) => (row.isTemplate ? 'Yes' : 'No'),
    align: 'left',
  },
  {
    name: 'active',
    label: 'Active',
    field: (row) => (row.is_active ? 'Yes' : 'No'),
    align: 'left',
  },
  { name: 'schedules', label: 'Schedules', field: 'schedule', align: 'left' },
  { name: 'service-count', label: 'Services', field: 'schedule', align: 'left' },
  { name: 'actions', label: '', field: 'auto_id', align: 'right' },
]

const sortedAutos = computed(() => sortManagedAutos(autoStore.managedAutos))

async function editAuto(auto) {
  editingAuto.value = auto
  Object.assign(form, {
    year: auto.year,
    make: auto.make || '',
    model: auto.model || '',
    color: auto.color || '',
    vin: auto.vin || '',
    purchase_date: auto.purchase_date,
    purchase_amount: auto.purchase_amount,
    purchase_mileage: auto.purchase_mileage,
    isTemplate: auto.isTemplate,
    is_active: auto.is_active,
  })
  photoFile.value = null
  photoPreviewUrl.value = null
  editOpen.value = true
  if (auto.photo_url) {
    const url = await autoStore.getAutoPhotoUrl(auto.photo_url)
    if (editingAuto.value?.auto_id === auto.auto_id && editOpen.value) {
      photoPreviewUrl.value = url
      if (!url && autoStore.error) $q.notify({ color: 'negative', message: autoStore.error })
    }
  }
}

function onPhotoRejected() {
  $q.notify({ color: 'negative', message: 'Auto photo must be 10 MB or smaller.' })
}

async function removePhoto() {
  const updated = await autoStore.removeAutoPhoto(
    editingAuto.value.profile_id,
    editingAuto.value.auto_id,
    editingAuto.value.photo_url,
  )
  if (!updated) {
    $q.notify({ color: 'negative', message: autoStore.error })
    return
  }
  editingAuto.value = { ...editingAuto.value, ...updated }
  photoPreviewUrl.value = null
  if (autoStore.error) $q.notify({ color: 'negative', message: autoStore.error })
}

async function saveAuto() {
  const auto = editingAuto.value
  if (!(await autoStore.updateManagedAuto(auto.profile_id, auto.auto_id, form))) {
    $q.notify({ color: 'negative', message: autoStore.error })
    return
  }
  if (photoFile.value) {
    const updated = await autoStore.uploadAutoPhoto(
      auto.profile_id,
      auto.auto_id,
      photoFile.value,
      auto.photo_url,
    )
    if (!updated) {
      $q.notify({
        color: 'negative',
        message: `Auto saved, but photo upload failed: ${autoStore.error}`,
      })
      return
    }
    if (autoStore.error) $q.notify({ color: 'negative', message: autoStore.error })
  }
  editOpen.value = false
  notifySuccess($q, 'Auto updated successfully.')
}

function closeDelete(open) {
  if (!open) pendingDelete.value = null
}

async function deleteAuto() {
  const autoId = pendingDelete.value.auto_id
  if (!(await autoStore.permanentlyDeleteAuto(autoId))) {
    $q.notify({ color: 'negative', message: autoStore.error })
    return
  }
  if (profileStore.currentProfile?.default_auto_id === autoId) {
    profileStore.currentProfile = { ...profileStore.currentProfile, default_auto_id: null }
  }
  profileStore.profile = profileStore.profile.map((profile) =>
    profile.default_auto_id === autoId ? { ...profile, default_auto_id: null } : profile,
  )
  pendingDelete.value = null
  notifySuccess($q, 'Auto permanently deleted.')
}

watch(
  canManage,
  async (allowed) => {
    if (!allowed) {
      autoStore.managedAutos = []
      editOpen.value = false
      pendingDelete.value = null
      return
    }
    await autoStore.loadManagedAutos()
    if (!canManage.value) autoStore.managedAutos = []
  },
  { immediate: true },
)
</script>
