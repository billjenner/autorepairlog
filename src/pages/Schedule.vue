<template>
  <q-page>
    <div class="row justify-center">
      <div class="col-12">
        <q-select
          v-model="form.auto_id"
          :options="autoOptions"
          label="Auto template"
          emit-value
          map-options
          bg-color="warning"
          :class="{ 'selected-auto-schedule': form.auto_id != null }"
          clearable
          filled
          dense
          class="q-mb-md"
        />
        <q-card flat bordered>
          <q-expansion-item
            v-model="scheduleExpanded"
            expand-icon="keyboard_arrow_down"
            expanded-icon="keyboard_arrow_up"
            transition-show="jump-down"
            transition-hide="jump-up"
          >
            <template #header>
              <q-item-section>
                <div class="text-h5">Schedules</div>
              </q-item-section>
            </template>

            <q-banner
              v-if="scheduleStore.error || accessError"
              class="bg-negative text-white q-mb-md"
              rounded
            >
              {{ scheduleStore.error || accessError }}
            </q-banner>

            <q-banner
              v-else-if="!usersStore.currentUser"
              class="bg-warning text-dark q-mb-md"
              rounded
            >
              Sign in to manage schedules.
            </q-banner>

            <div v-if="!hideTemplateTools" class="text-subtitle1 text-center q-mt-md">
              Service List Options
            </div>
            <q-table
              v-if="!hideTemplateTools"
              ref="templateTableRef"
              class="q-mt-sm"
              :rows="scheduleStore.templateSchedules"
              :columns="templateColumns"
              v-model:pagination="templatePagination"
              :table-row-class-fn="templateRowClass"
              :rows-per-page-options="[0]"
              row-key="schedule_id"
              flat
              bordered
              dense
              no-data-label="No template schedules."
              @row-click="(_, row) => (selectedTemplateScheduleId = row.schedule_id)"
            >
              <template #body-cell-select="props">
                <q-td :props="props" auto-width>
                  <q-btn
                    dense
                    :flat="selectedTemplateScheduleId !== props.row.schedule_id"
                    color="accent"
                    :label="
                      selectedTemplateScheduleId === props.row.schedule_id ? 'Selected' : 'Select'
                    "
                    @click="selectedTemplateScheduleId = props.row.schedule_id"
                  />
                </q-td>
              </template>
              <template #body-cell-auto="props">
                <q-td :props="props">
                  {{ autoDescription(props.row) }}
                </q-td>
              </template>
              <template #body-cell-count="props">
                <q-td :props="props">
                  <q-btn
                    v-if="props.value > 0"
                    flat
                    dense
                    color="primary"
                    :label="`{${props.value}}`"
                    @click="openServices(props.row)"
                  />
                  <span v-else>{{ props.value }}</span>
                </q-td>
              </template>
              <template #body-cell-notes="props">
                <q-td :props="props">
                  <q-btn
                    v-if="props.row.notes"
                    flat
                    dense
                    color="primary"
                    label="View notes"
                    @click="openNotes(props.row.notes)"
                  />
                </q-td>
              </template>
              <template #body-cell-created_date="props">
                <q-td :props="props">{{ formatDate(props.row.created_date) }}</q-td>
              </template>
            </q-table>

            <div class="row items-center justify-between q-ml-md q-mt-md">
              <q-btn
                v-if="!hideTemplateTools && !showForm"
                color="primary"
                class="q-mb-md"
                label="Add Service List"
                :disable="!usersStore.currentUser || !canCreateSchedule"
                @click="toggleForm"
              >
                <q-tooltip v-if="!canCreateSchedule">{{ createScheduleMessage }}</q-tooltip>
              </q-btn>
            </div>

            <div v-if="!hideTemplateTools && !canCreateSchedule" class="text-caption text-negative">
              {{ createScheduleMessage }}
            </div>
            <q-form v-if="showForm" @submit.prevent="saveSchedule" class="q-mt-md q-gutter-md">
              <q-card flat bordered class="q-pa-md bg-grey-1">
                <div class="text-subtitle1 q-mb-sm">
                  {{ editingScheduleId ? 'Edit schedule' : 'Schedule details' }}
                </div>

                <div class="q-mt-md">
                  <q-toggle v-model="showNotes" dense label="Notes" />
                </div>
                <div v-if="showNotes" class="q-mt-sm">
                  <notes-editor v-model="form.notes" />
                </div>
              </q-card>

              <div class="row justify-end q-gutter-sm">
                <q-btn
                  v-if="editingScheduleId"
                  flat
                  color="negative"
                  label="Delete schedule"
                  class="q-mr-auto"
                  @click="requestDeleteEditedSchedule"
                />
                <q-btn flat label="Cancel" @click="resetForm" />
                <q-btn
                  type="submit"
                  color="primary"
                  class="q-mr-md q-mb-md"
                  :label="editingScheduleId ? 'Update schedule' : 'Save service list schedule'"
                  :loading="scheduleStore.loading"
                  :disable="!editingScheduleId && !canCreateSchedule"
                />
              </div>
            </q-form>

            <q-table
              v-if="hasScheduleForSelectedAuto"
              class="q-mt-sm"
              :rows="visibleSchedules"
              :columns="columns"
              :loading="scheduleStore.loading"
              :pagination="{ rowsPerPage: 0 }"
              :rows-per-page-options="[0]"
              hide-pagination
              row-key="schedule_id"
              flat
              bordered
              dense
              table-header-class="bg-accent text-white"
              no-data-label="No schedule records yet."
            >
              <template #body-cell-auto="props">
                <q-td :props="props">
                  {{ autoDescription(props.row) }}
                </q-td>
              </template>
              <template #body-cell-count="props">
                <q-td :props="props">
                  <q-btn
                    v-if="props.value > 0"
                    flat
                    dense
                    color="primary"
                    :label="`{${props.value}}`"
                    @click="openServices(props.row)"
                  />
                  <span v-else>{{ props.value }}</span>
                </q-td>
              </template>
              <template #body-cell-notes="props">
                <q-td :props="props">
                  <q-btn
                    flat
                    dense
                    color="primary"
                    label="View notes"
                    @click="openNotes(props.row.notes, props.row)"
                  />
                </q-td>
              </template>
              <template #body-cell-created_date="props">
                <q-td :props="props">{{ formatDate(props.row.created_date) }}</q-td>
              </template>
              <template #body-cell-actions="props">
                <q-td :props="props" class="text-right">
                  <q-btn
                    flat
                    dense
                    color="accent"
                    :label="`Last service Dates - completed (${lastServiceCompletion(scheduleStore.schedules, props.row.auto_id)}%)`"
                    :disable="!canEditSchedule(props.row)"
                    @click="editLastService(props.row)"
                  />
                </q-td>
              </template>
            </q-table>

            <schedule-services-dialog
              v-if="hasScheduleForSelectedAuto"
              v-model="servicesDialogOpen"
              :services="servicesForDialog"
            />
            <schedule-last-service-dialog
              v-model="lastServiceDialogOpen"
              :services="newScheduleServices"
              :loading="scheduleStore.loading"
              @save="saveLastServiceValues"
              @delete="deleteNewService"
            />
            <schedule-notes-dialog
              v-model="notesDialogOpen"
              :notes="selectedNotes"
              :editable="Boolean(selectedNotesSchedule)"
              @edit="editSelectedNotes"
            />
            <q-dialog v-model="confirmDeleteOpen">
              <q-card style="min-width: 320px">
                <q-card-section class="text-h6">Delete schedule?</q-card-section>
                <q-card-section>This removes the schedule from your list.</q-card-section>
                <q-card-actions align="right">
                  <q-btn
                    flat
                    label="Cancel"
                    color="primary"
                    @click="pendingDeleteSchedule = null"
                  />
                  <q-btn
                    label="Delete"
                    color="negative"
                    :loading="scheduleStore.loading"
                    @click="deleteSchedule"
                  />
                </q-card-actions>
              </q-card>
            </q-dialog>
          </q-expansion-item>
        </q-card>
        <schedule-timeline
          v-if="hasScheduleForSelectedAuto"
          class="q-mt-lg"
          :profile-id="profileStore.currentProfile?.profile_id || null"
          :refresh-key="scheduleStore.schedules"
          :auto-id="form.auto_id"
        />
      </div>
    </div>
  </q-page>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useQuasar } from 'quasar'
import { useRoute } from 'vue-router'
import { useAutoEditAccess } from '@/composables/useAutoEditAccess'
import NotesEditor from '@/components/NotesEditor.vue'
import ScheduleServicesDialog from '@/components/schedule/ScheduleServicesDialog.vue'
import ScheduleLastServiceDialog from '@/components/schedule/ScheduleLastServiceDialog.vue'
import ScheduleNotesDialog from '@/components/schedule/ScheduleNotesDialog.vue'
import ScheduleTimeline from '@/components/schedule/ScheduleTimeline.vue'
import { templateAutoLabel, useScheduleStore } from '@/stores/schedule'
import { useUsersStore } from '@/stores/users'
import { useProfileStore } from '@/stores/profile'
import { notifySuccess } from '../utils/notify'
import { lastServiceCompletion } from '@/utils/lastServiceCompletion'

const $q = useQuasar()
const route = useRoute()
const scheduleStore = useScheduleStore()
const usersStore = useUsersStore()
const profileStore = useProfileStore()
const showForm = ref(false)
const showNotes = ref(false)
const editingScheduleId = ref(null)
const pendingDeleteSchedule = ref(null)
const selectedTemplateScheduleId = ref(null)
const hasSelectedTemplate = computed(() => Boolean(selectedTemplateScheduleId.value))
const selectTemplateMessage = 'You must select a service list to start with.'
const isAdminUser = ref(false)
const scheduleExpandedOverride = ref(null)
const scheduleDataLoaded = ref(false)
const form = reactive({ auto_id: null, notes: '' })
const hasSelectedAuto = computed(() => Boolean(form.auto_id))
const canCreateSchedule = computed(
  () => hasSelectedAuto.value && (isAdminUser.value || hasSelectedTemplate.value),
)
const createScheduleMessage = computed(() =>
  hasSelectedAuto.value ? selectTemplateMessage : 'You must select an auto first.',
)
// Level 0 users can't use templates for an auto that already has a schedule.
// An auto without a schedule still shows the template list.
const hideTemplateTools = computed(() => {
  if (isAdminUser.value || !scheduleStore.schedules.length) {
    return false
  }
  if (editingScheduleId.value || !form.auto_id) {
    return true
  }
  return scheduleStore.schedules.some((schedule) => schedule.auto_id === form.auto_id)
})
const selectedAutoSchedule = computed(() =>
  form.auto_id
    ? scheduleStore.schedules.find((schedule) => schedule.auto_id === form.auto_id) || null
    : null,
)
const hasScheduleForSelectedAuto = computed(() => Boolean(selectedAutoSchedule.value))
const visibleSchedules = computed(() =>
  selectedAutoSchedule.value ? [selectedAutoSchedule.value] : [],
)
const hasActiveAutoListed = computed(() => scheduleStore.templateAutos.length > 0)
const scheduleExpanded = computed({
  get: () =>
    scheduleExpandedOverride.value ??
    (scheduleDataLoaded.value ? !hasActiveAutoListed.value : false),
  set: (expanded) => {
    scheduleExpandedOverride.value = expanded
  },
})

const columns = [
  { name: 'auto', label: 'Description', field: 'auto_id', align: 'left' },
  {
    name: 'count',
    label: 'Services',
    field: (row) => row.service?.length ?? 0,
    align: 'left',
    sortable: true,
  },
  { name: 'notes', label: 'Notes', field: 'notes', align: 'left' },
  { name: 'created_date', label: 'Created', field: 'created_date', align: 'left', sortable: true },
  { name: 'actions', label: '', field: 'schedule_id', align: 'right' },
]

const templateColumns = computed(() => [
  { name: 'select', label: '', field: 'schedule_id', align: 'left' },
  ...(isAdminUser.value
    ? [
        {
          name: 'is_template',
          label: 'Is Template',
          field: (row) => Boolean(row.auto?.isTemplate),
          format: (value) => String(value),
          align: 'left',
          sortable: true,
        },
        {
          name: 'schedule_id',
          label: 'Schedule ID',
          field: 'schedule_id',
          align: 'left',
          sortable: true,
        },
        {
          name: 'auto_id',
          label: 'Auto ID',
          field: 'auto_id',
          align: 'left',
          sortable: true,
        },
      ]
    : []),
  ...columns.filter((col) => col.name !== 'actions'),
])
const templatePagination = ref({ sortBy: 'is_template', descending: true, rowsPerPage: 0 })
const templateTableRef = ref(null)

// Marks the row after which the Is Template value changes, in the table's displayed order.
function templateRowClass(row) {
  if (!isAdminUser.value) {
    return ''
  }

  const rows = templateTableRef.value?.computedRows
  const index = rows ? rows.findIndex((item) => item.schedule_id === row.schedule_id) : -1
  const next = index >= 0 ? rows[index + 1] : null
  return next && Boolean(next.auto?.isTemplate) !== Boolean(row.auto?.isTemplate)
    ? 'template-boundary'
    : ''
}

const currentUserId = computed(() => usersStore.currentUser?.user_id || null)
const { canEditAuto, accessError } = useAutoEditAccess(
  computed(() => scheduleStore.schedules.map((schedule) => schedule.auto_id)),
)
function canEditSchedule(schedule) {
  return Boolean(schedule?.auto) && canEditAuto({ ...schedule.auto, auto_id: schedule.auto_id })
}
const autoOptions = computed(() =>
  scheduleStore.templateAutos.map((auto) => ({
    label: templateAutoLabel(auto),
    value: auto.auto_id,
  })),
)
const confirmDeleteOpen = computed({
  get: () => Boolean(pendingDeleteSchedule.value),
  set: (open) => {
    if (!open) {
      pendingDeleteSchedule.value = null
    }
  },
})

const servicesDialogOpen = ref(false)
const lastServiceDialogOpen = ref(false)
const notesDialogOpen = ref(false)
const selectedNotes = ref('')
const selectedNotesSchedule = ref(null)
const newScheduleServices = ref([])
const newScheduleAutoId = ref(null)
const servicesForDialog = ref([])

function openServices(schedule) {
  if (
    !hasScheduleForSelectedAuto.value ||
    !schedule ||
    schedule.schedule_id !== selectedAutoSchedule.value.schedule_id
  ) {
    servicesDialogOpen.value = false
    servicesForDialog.value = []
    return
  }
  servicesForDialog.value = schedule.service || []
  servicesDialogOpen.value = true
}

function openNotes(notes, schedule = null) {
  selectedNotes.value = notes || ''
  selectedNotesSchedule.value = schedule
  notesDialogOpen.value = true
}

function editSelectedNotes() {
  notesDialogOpen.value = false
  editSchedule(selectedNotesSchedule.value)
}

function autoDescription(schedule) {
  const auto =
    schedule.auto || scheduleStore.templateAutos.find((item) => item.auto_id === schedule.auto_id)
  return [auto?.make, auto?.model].filter(Boolean).join(' ') || '—'
}

function formatDate(value) {
  return value ? new Date(value).toLocaleDateString() : '—'
}

function resetForm() {
  form.auto_id = null
  form.notes = ''
  editingScheduleId.value = null
  showNotes.value = false
  showForm.value = false
}

function toggleForm() {
  if (showForm.value) {
    resetForm()
  } else {
    showForm.value = true
  }
}

function editSchedule(schedule) {
  form.auto_id = schedule.auto_id
  form.notes = schedule.notes || ''
  editingScheduleId.value = schedule.schedule_id
  showNotes.value = true
  showForm.value = true
}

function requestDeleteEditedSchedule() {
  if (!editingScheduleId.value) {
    return
  }

  pendingDeleteSchedule.value = {
    schedule_id: editingScheduleId.value,
  }
}

async function load() {
  scheduleDataLoaded.value = false

  if (!currentUserId.value) {
    scheduleStore.schedules = []
    scheduleStore.templateSchedules = []
    scheduleStore.templateAutos = []
    isAdminUser.value = false
    scheduleDataLoaded.value = true
    return
  }

  const profile = await profileStore.loadCurrentProfile(currentUserId.value)
  const isAdmin = Number(profile?.admin_level) > 0
  await scheduleStore.loadTemplateAutos({
    isAdmin,
    profileId: profile?.profile_id,
  })
  await Promise.all([
    scheduleStore.loadSchedules({
      isAdmin,
      profileId: profile?.profile_id,
    }),
    scheduleStore.loadTemplateSchedules({ isAdmin }),
  ])
  isAdminUser.value = isAdmin
  scheduleDataLoaded.value = true

  const requestedAutoId = Number(route.query.autoId)
  const defaultAuto = autoOptions.value.find((auto) => auto.value === profile?.default_auto_id)
  if (autoOptions.value.some((auto) => auto.value === requestedAutoId)) {
    form.auto_id = requestedAutoId
  } else if (!form.auto_id && defaultAuto) {
    form.auto_id = defaultAuto.value
  } else if (!form.auto_id && autoOptions.value.length === 1) {
    form.auto_id = autoOptions.value[0].value
  }
}

async function editLastService(schedule) {
  if (!canEditSchedule(schedule)) {
    $q.notify({ type: 'negative', message: 'You do not have permission to edit this auto.' })
    return
  }
  const services = await scheduleStore.loadServices(schedule.schedule_id)
  if (!canEditSchedule(schedule)) {
    $q.notify({ type: 'negative', message: 'You do not have permission to edit this auto.' })
    return
  }
  if (scheduleStore.error) {
    $q.notify({
      type: 'negative',
      message: `Unable to load services: ${scheduleStore.error}`,
    })
    return
  }
  if (!services.length) {
    $q.notify({ type: 'warning', message: 'This schedule has no active services to update.' })
    return
  }

  newScheduleServices.value = services
  newScheduleAutoId.value = schedule.auto_id
  lastServiceDialogOpen.value = true
}

async function saveSchedule() {
  const isEditing = Boolean(editingScheduleId.value)
  const saved = isEditing
    ? await scheduleStore.updateSchedule(editingScheduleId.value, form)
    : await scheduleStore.createSchedule({
        ...form,
        template_schedule_id: selectedTemplateScheduleId.value,
      })

  if (!saved) {
    return
  }

  notifySuccess($q, `Schedule ${isEditing ? 'updated' : 'saved'} successfully.`, {
    color: 'positive',
  })
  const templateId = selectedTemplateScheduleId.value
  resetForm()
  await load()

  if (!isEditing && templateId) {
    const services = await scheduleStore.loadServices(saved.schedule_id)
    if (services.length) {
      newScheduleServices.value = services
      newScheduleAutoId.value = saved.auto_id
      lastServiceDialogOpen.value = true
    }
  }
}

async function deleteNewService(serviceId, removeRow) {
  const schedule = scheduleStore.schedules.find((item) => item.auto_id === newScheduleAutoId.value)
  if (!canEditSchedule(schedule)) {
    $q.notify({ type: 'negative', message: 'You do not have permission to edit this auto.' })
    return
  }
  if (await scheduleStore.deleteService(serviceId)) {
    removeRow()
    await load()
  }
}

async function saveLastServiceValues(updates) {
  const schedule = scheduleStore.schedules.find((item) => item.auto_id === newScheduleAutoId.value)
  if (!canEditSchedule(schedule)) {
    $q.notify({ type: 'negative', message: 'You do not have permission to edit this auto.' })
    return
  }
  if (await scheduleStore.updateServiceLastValues(updates)) {
    lastServiceDialogOpen.value = false
    notifySuccess($q, 'Services updated successfully.', { color: 'positive' })
    await load()
  }
}

async function deleteSchedule() {
  const schedule = pendingDeleteSchedule.value
  if (!schedule) {
    return
  }

  if (await scheduleStore.deleteSchedule(schedule.schedule_id)) {
    pendingDeleteSchedule.value = null
    if (editingScheduleId.value === schedule.schedule_id) {
      resetForm()
    }
    notifySuccess($q, 'Schedule deleted successfully.', { color: 'negative' })
  }
}

watch([() => form.auto_id, scheduleDataLoaded], ([autoId, loaded]) => {
  if (
    loaded &&
    autoId != null &&
    !scheduleStore.error &&
    !scheduleStore.schedules.some((schedule) => schedule.auto_id === autoId)
  ) {
    scheduleExpandedOverride.value = true
  }
})
watch(hasScheduleForSelectedAuto, (hasSchedule) => {
  if (!hasSchedule) {
    servicesDialogOpen.value = false
    servicesForDialog.value = []
  }
})
watch(currentUserId, load)
onMounted(load)
</script>

<style scoped>
:deep(.template-boundary td) {
  border-bottom: 3px solid var(--q-primary);
}
</style>
