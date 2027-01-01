<template>
  <q-page>
    <div class="row justify-center">
      <div class="col-12">
        <q-select
          ref="scheduleSelectRef"
          v-model="selectedScheduleId"
          :options="scheduleOptions"
          label="Auto"
          emit-value
          map-options
          bg-color="warning"
          :class="{ 'selected-auto-schedule': selectedScheduleId != null }"
          clearable
          filled
          dense
          lazy-rules
          :rules="[(value) => !showForm || !!value || 'Select an auto.']"
          class="col-12 col-sm-6"
        />

        <q-card flat bordered>
          <div class="row items-center justify-between q-mx-md q-my-md q-col-gutter-sm">
            <div class="col row items-center">
              <div class="text-h5">Services</div>
            </div>
            <q-input
              v-model="searchText"
              dense
              outlined
              clearable
              debounce="200"
              placeholder="Search services"
              class="col-12 col-md-4 service-list-search"
              style="width: 100%; max-width: 400px"
            >
              <template #prepend><q-icon name="search" /></template>
            </q-input>
            <div class="col-auto service-list-action">
              <q-btn
                color="primary"
                :label="showForm ? 'Cancel' : 'Add Service'"
                :disable="!usersStore.currentUser"
                @click="toggleForm"
              />
            </div>
          </div>

          <q-banner
            v-if="serviceStore.error || accessError"
            class="bg-negative text-white q-mb-md"
            rounded
          >
            {{ serviceStore.error || accessError }}
          </q-banner>

          <q-banner
            v-else-if="!usersStore.currentUser"
            class="bg-warning text-dark q-mb-md"
            rounded
          >
            Sign in to manage services.
          </q-banner>

          <q-form v-if="showForm" @submit.prevent="saveService" class="q-mt-md q-gutter-md">
            <q-card flat bordered class="q-pa-md bg-grey-1">
              <div class="text-subtitle1 q-mb-sm">
                {{ editingServiceId ? 'Edit service' : 'Service details' }}
              </div>
              <div class="row q-col-gutter-md">
                <div class="col-12">
                  <q-input
                    :model-value="selectedScheduleLabel"
                    label="Auto"
                    readonly
                    filled
                    dense
                    hint="Change the auto using the selector above."
                  />
                </div>
                <div class="col-12 col-sm-6">
                  <q-input v-model.trim="form.name" label="Name" filled dense />
                </div>
                <div class="col-12 col-sm-3">
                  <q-input
                    v-model="form.last_miles"
                    type="number"
                    label="Last service miles"
                    min="0"
                    step="1"
                    clearable
                    filled
                    dense
                  />
                </div>
                <div class="col-12 col-sm-3">
                  <q-input
                    v-model="form.last_date"
                    type="date"
                    label="Last service date"
                    clearable
                    filled
                    dense
                  />
                </div>
                <div class="col-12 col-sm-2">
                  <q-select
                    v-model="form.service_type"
                    :options="serviceTypeOptions"
                    option-label="label"
                    option-value="value"
                    emit-value
                    map-options
                    label="Type"
                    clearable
                    filled
                    dense
                  />
                </div>
                <div class="col-12 col-sm-3 offset-sm-4">
                  <q-input
                    v-model="form.interval_miles"
                    type="number"
                    label="Interval (miles)"
                    min="0"
                    step="1"
                    filled
                    dense
                  />
                </div>
                <div class="col-12 col-sm-3">
                  <q-input
                    v-model="form.interval_months"
                    type="number"
                    label="Interval (months)"
                    min="0"
                    step="1"
                    filled
                    dense
                  />
                </div>
                <div class="col-12">
                  <q-toggle v-model="form.allow_notifications" dense label="Allow notifications" />
                </div>
                <div class="col-12">
                  <q-toggle v-model="form.is_deferred" dense label="Is deferred" />
                </div>
                <div class="col-12">
                  <q-toggle v-model="showNotes" dense label="Notes" />
                </div>
                <div v-if="showNotes" class="col-12">
                  <notes-editor v-model="form.notes" />
                </div>
              </div>
            </q-card>

            <div class="row justify-end q-gutter-sm">
              <div v-if="editingServiceId" class="row items-center q-gutter-sm q-mr-auto">
                <q-btn
                  flat
                  color="negative"
                  label="Delete service"
                  @click="requestDeleteEditedService"
                />
                <div v-if="!hasPositiveInterval" class="text-caption text-negative self-center">
                  Enter a value greater than 0 for at least one interval to update this service.
                </div>
              </div>
              <q-btn flat label="Cancel" @click="resetForm" />
              <q-btn
                type="submit"
                color="primary"
                class="q-mr-md"
                :label="editingServiceId ? 'Update service' : 'Save service'"
                :loading="serviceStore.loading"
                :disable="!hasRequiredFields || (Boolean(editingServiceId) && !hasPositiveInterval)"
              />
            </div>
          </q-form>

          <q-table
            class="q-mt-md"
            :rows="visibleServices"
            :columns="columns"
            :loading="serviceStore.loading"
            :table-row-class-fn="serviceRowClass"
            :pagination="{ sortBy: 'name', descending: false, rowsPerPage: 25 }"
            :rows-per-page-options="[10, 25, 50, 0]"
            row-key="service_id"
            flat
            bordered
            dense
            table-header-class="bg-accent text-white"
            no-data-label="No service records yet."
          >
            <template #body-cell-name="props">
              <q-td :props="props">
                <q-btn
                  flat
                  dense
                  no-caps
                  color="primary"
                  :label="props.value"
                  @click="openHistory(props.row)"
                />
              </q-td>
            </template>
            <template #body-cell-is_deferred="props">
              <q-td :props="props" :class="{ 'text-negative': props.row.is_deferred }">
                {{ props.value }}
              </q-td>
            </template>
            <template #body-cell-actions="props">
              <q-td :props="props" class="text-right">
                <q-btn
                  flat
                  dense
                  color="accent"
                  label="Notes"
                  :disable="!props.row.notes?.trim()"
                  @click="detailsService = props.row"
                />
                <q-btn
                  flat
                  dense
                  color="primary"
                  label="Edit"
                  :disable="!canEditService(props.row)"
                  @click="editService(props.row)"
                />
              </q-td>
            </template>
          </q-table>

          <q-card v-if="selectedScheduleId" flat bordered class="q-mt-md">
            <div class="text-h6 q-pa-md">Uncategorized services</div>
            <q-banner
              v-if="uncategorizedError"
              class="bg-negative text-white q-mx-md q-mb-md"
              rounded
            >
              {{ uncategorizedError }}
            </q-banner>
            <div v-else-if="uncategorizedLoading" class="text-grey-7 q-px-md q-pb-md">
              Loading uncategorized services...
            </div>
            <div
              v-else-if="!visibleUncategorizedServices.length"
              class="text-grey-7 q-px-md q-pb-md"
            >
              {{
                uncategorizedServices.length
                  ? 'No uncategorized services match your search.'
                  : 'No uncategorized services.'
              }}
            </div>
            <q-markup-table v-else flat bordered dense>
              <thead>
                <tr>
                  <th class="text-left">Service</th>
                  <th class="text-left">Date</th>
                  <th class="text-right">Miles</th>
                  <th class="text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in visibleUncategorizedServices" :key="row.key">
                  <td class="text-left">
                    <q-btn
                      v-if="row.uncategorizedLog"
                      flat
                      dense
                      no-caps
                      color="primary"
                      :label="row.name"
                      @click="openUncategorizedHistory(row)"
                    />
                    <template v-else>{{ row.name }}</template>
                  </td>
                  <td class="text-left">{{ formatDate(row.service_date) }}</td>
                  <td class="text-right">{{ formatMileage(row.service_miles) }}</td>
                  <td class="text-right">{{ formatMoney(row.total_cost) }}</td>
                </tr>
              </tbody>
            </q-markup-table>
          </q-card>

          <service-details-dialog v-model="detailsOpen" :service="detailsService" />

          <auto-service-due-dialog
            v-if="historySelection"
            :model-value="true"
            :auto-id="historySelection.autoId"
            label="Service details"
            :services="historySelection.services"
            @view-service="applyServiceNavigation"
            @update:model-value="!$event && (historySelection = null)"
          />

          <q-dialog v-model="confirmDeleteOpen">
            <q-card style="min-width: 320px">
              <q-card-section class="text-h6">Delete service?</q-card-section>
              <q-card-section>
                This removes {{ pendingDeleteService?.name || 'this service' }} from your list.
              </q-card-section>
              <q-card-actions align="right">
                <q-btn flat label="Cancel" color="primary" @click="pendingDeleteService = null" />
                <q-btn
                  label="Delete"
                  color="negative"
                  :loading="serviceStore.loading"
                  @click="deleteService"
                />
              </q-card-actions>
            </q-card>
          </q-dialog>
        </q-card>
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
import AutoServiceDueDialog from '@/components/AutoServiceDueDialog.vue'
import ServiceDetailsDialog from '@/components/ServiceDetailsDialog.vue'
import { useServiceStore } from '@/stores/service'
import { templateAutoLabel } from '@/stores/schedule'
import { predictFutureServices } from '@/utils/rules'
import { useUsersStore } from '@/stores/users'
import { useProfileStore } from '@/stores/profile'
import { supabase } from '@/lib/supabase'
import { fetchAllPages } from '@/utils/fetchAllPages'
import { notesText } from '@/utils/notesText'
import {
  serviceOrderNoteRows,
  uncategorizedServiceLogRows,
  uncategorizedServiceOrders,
} from '@/utils/uncategorizedServiceOrders'
import { notifySuccess } from '../utils/notify'

const $q = useQuasar()
const route = useRoute()
const serviceStore = useServiceStore()
const usersStore = useUsersStore()
const profileStore = useProfileStore()
const showForm = ref(false)
const showNotes = ref(false)
const editingServiceId = ref(null)
const selectedScheduleId = ref(null)
const scheduleSelectRef = ref(null)
const pendingDeleteService = ref(null)
const detailsService = ref(null)
const detailsOpen = computed({
  get: () => Boolean(detailsService.value),
  set: (open) => {
    if (!open) {
      detailsService.value = null
    }
  },
})
const form = reactive(createEmptyForm())

const serviceTypeOptions = [
  { label: 'Inspect', value: 'I' },
  { label: 'Replace', value: 'R' },
  { label: 'Service/Repair', value: 'S' },
]

const columns = [
  { name: 'name', label: 'Name', field: 'name', align: 'left', sortable: true },
  {
    name: 'service_type',
    label: 'Action',
    field: 'service_type',
    format: (value) =>
      serviceTypeOptions.find((option) => option.value === value)?.label || value || '—',
    align: 'left',
    sortable: true,
  },
  {
    name: 'interval_miles',
    label: 'Miles',
    field: 'interval_miles',
    align: 'right',
    sortable: true,
  },
  {
    name: 'interval_months',
    label: 'Months',
    field: 'interval_months',
    align: 'right',
    sortable: true,
  },
  {
    name: 'last_miles',
    label: 'Last Service Miles',
    field: (row) =>
      row.last_miles ??
      predictionFor(row)?.last_miles ??
      predictionFor(row)?.estimated_last_miles ??
      null,
    format: (value, row) =>
      value === null || value === undefined
        ? '—'
        : `${isEstimatedLastMiles(row) ? '(est) ' : ''}${Number(value).toLocaleString()}`,
    align: 'right',
    sortable: true,
  },
  {
    name: 'next_miles',
    label: 'Next Service Miles',
    field: (row) =>
      predictionFor(row)?.next_miles ?? predictionFor(row)?.estimated_next_miles ?? null,
    format: (value, row) =>
      value === null
        ? '—'
        : `${isEstimatedLastMiles(row) ? '(est) ' : ''}${Number(value).toLocaleString()}`,
    align: 'right',
    sortable: true,
  },
  {
    name: 'last_date',
    label: 'Last Service Date',
    field: (row) =>
      row.last_date
        ? String(row.last_date).slice(0, 10)
        : predictionFor(row)?.last_date || predictionFor(row)?.estimated_last_date,
    format: (value, row) =>
      value
        ? `${isEstimatedLastDate(row) ? '(est) ' : ''}${value}`
        : '—',
    align: 'right',
    sortable: true,
  },
  {
    name: 'next_date',
    label: 'Next Service Date',
    field: (row) => predictionFor(row)?.next_date ?? null,
    format: (value, row) => (value ? `${isEstimatedLastDate(row) ? '(est) ' : ''}${value}` : '—'),
    align: 'right',
    sortable: true,
  },
  {
    name: 'allow_notifications',
    label: 'Allow Notifications',
    field: 'allow_notifications',
    format: (value) => (value ? 'On' : 'Off'),
    align: 'right',
    sortable: true,
  },
  {
    name: 'is_deferred',
    label: 'Is Deferred',
    field: 'is_deferred',
    format: (value) => (value ? 'Yes' : 'No'),
    align: 'right',
    sortable: true,
  },
  { name: 'actions', label: '', field: 'service_id', align: 'right' },
]

function serviceRowClass(row) {
  return row.is_deferred ? 'bg-grey-5' : ''
}

const predictions = ref(new Map())

function predictionFor(service) {
  return predictions.value.get(service.service_id)
}

const historySelection = ref(null)

function openHistory(service) {
  const schedule = serviceStore.scheduleOptions.find(
    (item) => item.schedule_id === service.schedule_id,
  )
  if (!schedule) return

  const prediction = predictionFor(service)
  historySelection.value = {
    autoId: schedule.auto_id,
    services: [
      {
        ...service,
        last_date: service.last_date || prediction?.last_date,
        last_miles: service.last_miles ?? prediction?.last_miles,
        next_date: prediction?.next_date,
        next_miles: prediction?.next_miles,
      },
    ],
  }
}

function isEstimatedLastMiles(service) {
  return service.last_miles == null && predictionFor(service)?.last_miles == null
}

function isEstimatedLastDate(service) {
  return !service.last_date && !predictionFor(service)?.last_date
}

async function loadPredictions(profileId) {
  try {
    const autos = await predictFutureServices(profileId, Date.now(), true)
    predictions.value = new Map(
      autos.flatMap((auto) => auto.services.map((service) => [service.service_id, service])),
    )
  } catch (error) {
    console.error('[service predictions] failed:', error.message)
    predictions.value = new Map()
  }
}

const currentUserId = computed(() => usersStore.currentUser?.user_id || null)
const { canEditAuto, accessError } = useAutoEditAccess(
  computed(() => serviceStore.scheduleOptions.map((schedule) => schedule.auto_id)),
)
function canEditService(service) {
  const schedule = serviceStore.scheduleOptions.find(
    (item) => item.schedule_id === service?.schedule_id,
  )
  return Boolean(schedule?.auto) && canEditAuto({ ...schedule.auto, auto_id: schedule.auto_id })
}
const hasRequiredFields = computed(
  () => Boolean(selectedScheduleId.value) && Boolean(form.name?.trim()),
)
const hasPositiveInterval = computed(() =>
  [form.interval_miles, form.interval_months].some((interval) => Number(interval) > 0),
)
const scheduleOptions = computed(() =>
  serviceStore.scheduleOptions.map((schedule) => ({
    label: templateAutoLabel(schedule.auto),
    value: schedule.schedule_id,
    auto_id: schedule.auto_id,
  })),
)
const selectedScheduleLabel = computed(() => scheduleLabel(selectedScheduleId.value))
const searchText = ref('')
const uncategorizedLogs = ref([])
const serviceLogNotesByService = computed(() => {
  const notesByService = new Map()
  for (const log of uncategorizedLogs.value) {
    if (log.service_id == null) continue
    const note = notesText(log.notes).toLowerCase()
    if (!note) continue
    const serviceId = String(log.service_id)
    notesByService.set(serviceId, `${notesByService.get(serviceId) || ''} ${note}`.trim())
  }
  return notesByService
})
const visibleServices = computed(() => {
  if (!selectedScheduleId.value) {
    return []
  }

  const term = searchText.value.trim().toLowerCase()
  return serviceStore.services.filter((item) => {
    const matchesSearch =
      !term ||
      Object.values({ ...item, notes: notesText(item.notes) }).some(
        (value) =>
          value !== null &&
          typeof value !== 'object' &&
          String(value).toLowerCase().includes(term),
      ) ||
      (serviceLogNotesByService.value.get(String(item.service_id)) || '').includes(term)
    return item.schedule_id === selectedScheduleId.value && matchesSearch
  })
})
const uncategorizedOrders = ref([])
const uncategorizedLoading = ref(false)
const uncategorizedError = ref('')
const uncategorizedServices = computed(() => {
  // Not visibleServices: searching must not turn categorized logs into uncategorized ones.
  const categorizedIds = serviceStore.services
    .filter((service) => service.schedule_id === selectedScheduleId.value)
    .map((service) => Number(service.service_id))
  return [
    ...uncategorizedServiceLogRows(uncategorizedLogs.value, categorizedIds),
    ...uncategorizedServiceOrders(uncategorizedOrders.value, uncategorizedLogs.value),
  ].sort((left, right) =>
    String(right.service_date || '').localeCompare(String(left.service_date || '')),
  )
})
let uncategorizedRequestId = 0
const visibleUncategorizedServices = computed(() => {
  const term = (searchText.value || '').trim().toLowerCase()
  const rows = uncategorizedServices.value.filter((row) =>
    [
      row.name,
      formatDate(row.service_date),
      row.service_miles,
      formatMileage(row.service_miles),
      formatMoney(row.total_cost),
      notesText(row.notes),
    ].some((value) =>
      String(value ?? '')
        .toLowerCase()
        .includes(term),
    ),
  )
  if (!term) return rows

  const orderIds = new Set(rows.map((row) => row.service_order_id).filter((id) => id != null))
  const matchingOrderNotes = serviceOrderNoteRows(uncategorizedOrders.value, term).filter(
    (row) => !orderIds.has(row.service_order_id),
  )

  return [...rows, ...matchingOrderNotes].sort((left, right) =>
    String(right.service_date || '').localeCompare(String(left.service_date || '')),
  )
})

function openUncategorizedHistory(row) {
  const autoId = scheduleOptions.value.find(
    (option) => option.value === selectedScheduleId.value,
  )?.auto_id
  if (!autoId) return

  // Rows are sorted newest first, so this is the latest record with this name.
  const latest = uncategorizedServices.value.find(
    (item) => item.uncategorizedLog && item.name === row.name,
  )
  historySelection.value = {
    autoId,
    services: [
      {
        service_id: 0,
        name: row.name,
        last_date: latest.service_date,
        last_miles: latest.service_miles,
      },
    ],
  }
}

const formatDate = (value) => (value ? String(value).slice(0, 10) : '—')
const formatMileage = (value) =>
  value === null || value === undefined || value === '' ? '—' : Number(value).toLocaleString()
const formatMoney = (value) => `$${Number(value || 0).toFixed(2)}`

async function loadUncategorizedServices(scheduleId) {
  const requestId = ++uncategorizedRequestId
  uncategorizedLogs.value = []
  uncategorizedOrders.value = []
  uncategorizedError.value = ''
  uncategorizedLoading.value = false

  if (!scheduleId) return
  const schedule = scheduleOptions.value.find((option) => option.value === scheduleId)
  const autoId = schedule?.auto_id
  if (!autoId) return
  if (!supabase) {
    uncategorizedError.value = 'Supabase client is not configured.'
    return
  }

  uncategorizedLoading.value = true
  try {
    const [logs, orders] = await Promise.all([
      fetchAllPages(
        () =>
          supabase
            .from('service_log')
            .select(
              'service_log_id, service_id, service_date, service_miles, name, notes, total_cost, service_order!inner(service_order_id, auto_id, is_active)',
            )
            .eq('service_order.auto_id', autoId)
            .eq('service_order.is_active', true),
        'service_log_id',
      ),
      fetchAllPages(
        () =>
          supabase
            .from('service_order')
            .select('service_order_id, service_date, mileage_at_service, total_cost, notes')
            .eq('auto_id', autoId)
            .eq('is_active', true),
        'service_order_id',
      ),
    ])
    if (requestId !== uncategorizedRequestId) return
    uncategorizedLogs.value = logs
    uncategorizedOrders.value = orders
  } catch (error) {
    if (requestId !== uncategorizedRequestId) return
    uncategorizedError.value = error.message || 'Unable to load uncategorized services.'
  } finally {
    if (requestId === uncategorizedRequestId) uncategorizedLoading.value = false
  }
}

const confirmDeleteOpen = computed({
  get: () => Boolean(pendingDeleteService.value),
  set: (open) => {
    if (!open) {
      pendingDeleteService.value = null
    }
  },
})

function createEmptyForm() {
  return {
    schedule_id: null,
    name: '',
    notes: '',
    service_type: null,
    interval_miles: 0,
    interval_months: 0,
    last_date: null,
    last_miles: null,
    allow_notifications: true,
    is_deferred: false,
  }
}

function scheduleLabel(scheduleId) {
  return scheduleOptions.value.find((option) => option.value === scheduleId)?.label || '—'
}

function createFormForSelection() {
  return { ...createEmptyForm(), schedule_id: selectedScheduleId.value }
}

function resetForm() {
  Object.assign(form, createEmptyForm())
  editingServiceId.value = null
  showNotes.value = false
  showForm.value = false
}

function toggleForm() {
  if (showForm.value) {
    resetForm()
    return
  }

  if (!selectedScheduleId.value && scheduleOptions.value.length === 1) {
    selectedScheduleId.value = scheduleOptions.value[0].value
  }
  Object.assign(form, createFormForSelection())
  showForm.value = true
}

function editService(service) {
  if (!canEditService(service)) {
    $q.notify({ type: 'negative', message: 'You do not have permission to edit this auto.' })
    return
  }
  Object.assign(form, {
    schedule_id: service.schedule_id,
    name: service.name || '',
    notes: service.notes || '',
    service_type: service.service_type ?? null,
    interval_miles: service.interval_miles ?? 0,
    interval_months: service.interval_months ?? 0,
    last_date: service.last_date ? String(service.last_date).slice(0, 10) : null,
    last_miles: service.last_miles ?? null,
    allow_notifications: Boolean(service.allow_notifications),
    is_deferred: Boolean(service.is_deferred),
  })
  selectedScheduleId.value = service.schedule_id
  editingServiceId.value = service.service_id
  showNotes.value = Boolean(service.notes)
  showForm.value = true
}

function requestDeleteEditedService() {
  if (!editingServiceId.value) {
    return
  }

  pendingDeleteService.value = {
    service_id: editingServiceId.value,
    name: form.name,
  }
}

async function load() {
  if (!currentUserId.value) {
    serviceStore.services = []
    serviceStore.scheduleOptions = []
    return
  }

  const profile = await profileStore.loadCurrentProfile(currentUserId.value)
  const isAdmin = Number(profile?.admin_level) > 0
  await serviceStore.loadScheduleOptions({
    isAdmin,
    profileId: profile?.profile_id,
  })
  await serviceStore.loadServices()
  await loadPredictions(profile?.profile_id)
  applyServiceNavigation(route.query)
  if (!selectedScheduleId.value && !route.query.autoId && profile?.default_auto_id != null) {
    const defaultSchedule = serviceStore.scheduleOptions.find(
      (schedule) => schedule.auto_id === profile.default_auto_id,
    )
    if (defaultSchedule) {
      selectedScheduleId.value = defaultSchedule.schedule_id
    }
  }
}

function applyServiceNavigation(query) {
  if (typeof query.search === 'string') {
    searchText.value = query.search
  }
  const routeId = Number(query.schedule_id)
  if (routeId && scheduleOptions.value.some((option) => option.value === routeId)) {
    selectedScheduleId.value = routeId
  } else if (query.autoId) {
    const options = scheduleOptions.value.filter(
      (option) => String(option.auto_id) === String(query.autoId),
    )
    const service = serviceStore.services.find(
      (item) => String(item.service_id) === String(query.serviceId),
    )
    selectedScheduleId.value =
      options.find((option) => option.value === service?.schedule_id)?.value ??
      options[0]?.value ??
      null
  }
}

async function saveService() {
  if (
    editingServiceId.value &&
    (!canEditService(
      serviceStore.services.find((item) => item.service_id === editingServiceId.value),
    ) ||
      !canEditService({ schedule_id: form.schedule_id }))
  ) {
    $q.notify({ type: 'negative', message: 'You do not have permission to edit this auto.' })
    return
  }
  if (!(await scheduleSelectRef.value?.validate()) || !hasRequiredFields.value) {
    return
  }

  const isEditing = Boolean(editingServiceId.value)
  if (isEditing && !hasPositiveInterval.value) {
    $q.notify({
      color: 'negative',
      message: 'Enter a value greater than 0 for at least one interval to update this service.',
    })
    return
  }

  const saved = isEditing
    ? await serviceStore.updateService(editingServiceId.value, form)
    : await serviceStore.createService(form)

  if (!saved) {
    return
  }

  notifySuccess($q, `Service ${isEditing ? 'updated' : 'saved'} successfully.`, {
    color: 'positive',
  })
  resetForm()
  await loadPredictions(profileStore.currentProfile?.profile_id)
}

async function deleteService() {
  const service = pendingDeleteService.value
  if (!service) {
    return
  }

  if (await serviceStore.deleteService(service.service_id)) {
    pendingDeleteService.value = null
    if (editingServiceId.value === service.service_id) {
      resetForm()
    }
    notifySuccess($q, 'Service deleted successfully.', { color: 'negative' })
  }
}

watch(selectedScheduleId, (scheduleId) => {
  if (showForm.value) {
    form.schedule_id = scheduleId
  }
  loadUncategorizedServices(scheduleId)
})
watch(
  scheduleOptions,
  (options) => {
    if (selectedScheduleId.value && !options.some((o) => o.value === selectedScheduleId.value)) {
      selectedScheduleId.value = null
    }
    if (!selectedScheduleId.value && options.length === 1) {
      selectedScheduleId.value = options[0].value
    }
  },
  { immediate: true },
)
watch(currentUserId, load)
watch(
  () => [route.query.schedule_id, route.query.autoId, route.query.serviceId, route.query.search],
  () => applyServiceNavigation(route.query),
)
onMounted(load)
</script>
