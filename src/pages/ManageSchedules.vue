<template>
  <q-page class="q-pa-lg">
    <template v-if="canManage">
      <q-card flat bordered class="q-pa-md">
        <div class="row items-center justify-between q-mb-md">
          <div class="text-h5">Manage Schedules</div>
          <div class="row q-gutter-sm">
            <q-btn flat color="primary" label="Back to Schedules" to="/schedule" />
            <q-btn color="primary" icon="add" label="Add Schedule" @click="addSchedule" />
          </div>
        </div>

        <q-banner v-if="scheduleStore.error" class="bg-negative text-white q-mb-md" rounded>
          {{ scheduleStore.error }}
        </q-banner>

        <q-table
          :rows="sortedSchedules"
          :columns="columns"
          :loading="scheduleStore.loading"
          :pagination="{ rowsPerPage: 25 }"
          :rows-per-page-options="[10, 25, 50, 0]"
          row-key="schedule_id"
          flat
          bordered
          dense
          table-header-class="bg-accent text-white"
          no-data-label="No schedule records."
        >
          <template #body-cell-auto="props">
            <q-td :props="props">{{ autoLabel(props.row.auto) }}</q-td>
          </template>
          <template #body-cell-notes="props">
            <q-td :props="props">{{ props.row.notes || '—' }}</q-td>
          </template>
          <template #body-cell-actions="props">
            <q-td :props="props">
              <q-btn flat dense color="primary" label="Edit" @click="editSchedule(props.row)" />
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

      <q-dialog v-model="editOpen" :persistent="scheduleStore.loading">
        <q-card style="width: 650px; max-width: 95vw">
          <q-form @submit.prevent="saveSchedule">
            <q-card-section class="text-h6">
              {{ editingScheduleId ? `Edit Schedule #${editingScheduleId}` : 'Add Schedule' }}
            </q-card-section>
            <q-card-section class="q-gutter-md">
              <q-select
                v-model="form.auto_id"
                :options="autoOptions"
                label="Auto"
                emit-value
                map-options
                filled
                dense
                :rules="[(value) => Boolean(value) || 'An auto is required.']"
              />
              <notes-editor v-model="form.notes" />
              <q-toggle v-model="form.is_active" label="Active" />
            </q-card-section>
            <q-card-actions align="right">
              <q-btn
                flat
                label="Cancel"
                :disable="scheduleStore.loading"
                @click="editOpen = false"
              />
              <q-btn type="submit" color="primary" label="Save" :loading="scheduleStore.loading" />
            </q-card-actions>
          </q-form>
        </q-card>
      </q-dialog>

      <q-dialog
        :model-value="Boolean(pendingDelete)"
        :persistent="scheduleStore.loading"
        @update:model-value="closeDelete"
      >
        <q-card style="max-width: 500px">
          <q-card-section class="text-h6">Permanently delete schedule?</q-card-section>
          <q-card-section>
            Delete schedule #{{ pendingDelete?.schedule_id }} and all of its services? This cannot
            be undone.
          </q-card-section>
          <q-card-actions align="right">
            <q-btn
              flat
              label="Cancel"
              :disable="scheduleStore.loading"
              @click="pendingDelete = null"
            />
            <q-btn
              color="negative"
              label="Permanently delete"
              :loading="scheduleStore.loading"
              @click="deleteSchedule"
            />
          </q-card-actions>
        </q-card>
      </q-dialog>
    </template>

    <q-banner v-else class="bg-warning text-dark" rounded>
      Administrator access is required to manage schedules.
    </q-banner>
  </q-page>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { useQuasar } from 'quasar'
import NotesEditor from '@/components/NotesEditor.vue'
import { templateAutoLabel, useScheduleStore } from '@/stores/schedule'
import { useProfileStore } from '@/stores/profile'
import { useUsersStore } from '@/stores/users'
import { notifySuccess } from '@/utils/notify'

const $q = useQuasar()
const scheduleStore = useScheduleStore()
const profileStore = useProfileStore()
const usersStore = useUsersStore()
const editingScheduleId = ref(null)
const editOpen = ref(false)
const pendingDelete = ref(null)
const form = reactive({ auto_id: null, notes: '', is_active: true })
const canManage = computed(
  () =>
    Boolean(usersStore.currentUser?.user_id) &&
    profileStore.currentProfile?.user_id === usersStore.currentUser.user_id &&
    Number(profileStore.currentProfile?.admin_level) > 0,
)
const autoOptions = computed(() =>
  scheduleStore.managedScheduleAutos.map((auto) => ({
    label: `${autoLabel(auto)} #${auto.auto_id}${auto.is_active ? '' : ' (inactive)'}`,
    value: auto.auto_id,
  })),
)
const sortedSchedules = computed(() =>
  [...scheduleStore.managedSchedules].sort(
    (a, b) =>
      Number(b.is_active) - Number(a.is_active) ||
      Number(b.auto?.isTemplate) - Number(a.auto?.isTemplate) ||
      autoLabel(a.auto).localeCompare(autoLabel(b.auto), undefined, { sensitivity: 'base' }) ||
      a.schedule_id - b.schedule_id,
  ),
)

const columns = [
  { name: 'schedule_id', label: 'ID', field: 'schedule_id', align: 'left' },
  { name: 'auto', label: 'Auto', field: 'auto', align: 'left' },
  {
    name: 'template',
    label: 'Template',
    field: (row) => (row.auto?.isTemplate ? 'Yes' : 'No'),
    align: 'left',
  },
  {
    name: 'active',
    label: 'Active',
    field: (row) => (row.is_active ? 'Yes' : 'No'),
    align: 'left',
  },
  { name: 'service-count', label: 'Services', field: (row) => row.service?.length || 0 },
  { name: 'notes', label: 'Notes', field: 'notes', align: 'left' },
  {
    name: 'created_date',
    label: 'Created',
    field: 'created_date',
    format: (value) => (value ? new Date(value).toLocaleDateString() : '—'),
    align: 'left',
  },
  { name: 'actions', label: '', field: 'schedule_id', align: 'right' },
]

function autoLabel(auto) {
  return templateAutoLabel(auto) || (auto?.auto_id ? `Auto #${auto.auto_id}` : '—')
}

function addSchedule() {
  editingScheduleId.value = null
  Object.assign(form, { auto_id: null, notes: '', is_active: true })
  editOpen.value = true
}

function editSchedule(schedule) {
  editingScheduleId.value = schedule.schedule_id
  Object.assign(form, {
    auto_id: schedule.auto_id,
    notes: schedule.notes || '',
    is_active: Boolean(schedule.is_active),
  })
  editOpen.value = true
}

async function saveSchedule() {
  const isEditing = Boolean(editingScheduleId.value)
  const saved = await scheduleStore.saveManagedSchedule(editingScheduleId.value, form)
  if (!saved) {
    $q.notify({ color: 'negative', message: scheduleStore.error })
    return
  }

  editOpen.value = false
  notifySuccess($q, `Schedule ${isEditing ? 'updated' : 'added'} successfully.`)
}

function closeDelete(open) {
  if (!open) pendingDelete.value = null
}

async function deleteSchedule() {
  const deleted = await scheduleStore.permanentlyDeleteSchedule(pendingDelete.value?.schedule_id)
  if (!deleted) {
    $q.notify({ color: 'negative', message: scheduleStore.error })
    return
  }

  pendingDelete.value = null
  notifySuccess($q, 'Schedule permanently deleted.')
}

watch(
  canManage,
  async (allowed) => {
    if (!allowed) {
      scheduleStore.managedSchedules = []
      scheduleStore.managedScheduleAutos = []
      editOpen.value = false
      pendingDelete.value = null
      return
    }

    await Promise.all([
      scheduleStore.loadManagedSchedules(),
      scheduleStore.loadManagedScheduleAutos(),
    ])
    if (!canManage.value) {
      scheduleStore.managedSchedules = []
      scheduleStore.managedScheduleAutos = []
    }
  },
  { immediate: true },
)
</script>
