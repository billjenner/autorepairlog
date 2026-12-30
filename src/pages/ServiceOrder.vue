<template>
  <q-page>
    <div class="row justify-center">
      <div class="col-12">
        <q-select
          ref="autoSelectRef"
          v-model="selectedAutoId"
          :options="autoOptions"
          label="Auto"
          emit-value
          map-options
          bg-color="warning"
          :class="{ 'selected-auto-schedule': selectedAutoId != null }"
          clearable
          filled
          dense
          lazy-rules
          :disable="showForm"
          :rules="[(value) => !showForm || !!value || 'Select an auto.']"
          class="col-12 col-sm-6"
        />

        <q-card flat bordered>
          <div class="row items-center justify-between q-mx-md q-my-md q-col-gutter-sm">
            <div class="col row items-center">
              <div class="text-h5">Service Orders</div>
            </div>
            <q-input
              v-model="searchText"
              dense
              outlined
              clearable
              debounce="200"
              placeholder="Search service orders"
              class="col-12 col-md-4 service-list-search"
              style="width: 100%; max-width: 400px"
            >
              <template #prepend><q-icon name="search" /></template>
            </q-input>
            <div class="col-auto service-list-action">
              <q-btn
                color="primary"
                :label="showForm ? 'Cancel' : 'Add Service Order'"
                :disable="!usersStore.currentUser || saving"
                @click="toggleForm"
              />
            </div>
          </div>

          <q-banner v-if="storeError || accessError" class="bg-negative text-white q-mb-md" rounded>
            {{ storeError || accessError }}
          </q-banner>

          <q-banner
            v-else-if="!usersStore.currentUser"
            class="bg-warning text-dark q-mb-md"
            rounded
          >
            Sign in to manage service orders.
          </q-banner>
          <q-banner v-if="namesError" class="bg-negative text-white q-mb-md" rounded>
            {{ namesError }}
            <template #action>
              <q-btn flat label="Retry" @click="loadNames" />
            </template>
          </q-banner>

          <q-form v-if="showForm" @submit.prevent="saveServiceOrder" class="q-mt-md q-gutter-md">
            <q-card flat bordered class="q-pa-md bg-grey-1">
              <div class="text-subtitle1 q-mb-md">
                {{ editingOrderId ? 'Edit service order' : 'Service order details' }}
              </div>
              <div class="row q-col-gutter-md"></div>
              <div class="row q-col-gutter-md">
                <div class="col-12 col-sm-5">
                  <q-select
                    :model-value="form.shop_name"
                    :options="shopOptions"
                    label="Shop name"
                    use-input
                    hide-selected
                    fill-input
                    clearable
                    filled
                    dense
                    lazy-rules
                    input-debounce="0"
                    new-value-mode="add"
                    :rules="[(value) => !!value?.trim() || 'Enter a shop name.']"
                    @filter="filterShops"
                    @input-value="(value) => (form.shop_name = value || '')"
                    @update:model-value="(value) => (form.shop_name = value || '')"
                  >
                    <template #option="scope">
                      <q-item v-bind="scope.itemProps">
                        <q-item-section>
                          <q-item-label>
                            <template
                              v-for="(part, index) in serviceNameParts(scope.opt, {
                                search: form.shop_name,
                              })"
                              :key="index"
                            >
                              <span v-if="part.match" class="text-weight-bold bg-yellow-4">{{
                                part.text
                              }}</span>
                              <template v-else>{{ part.text }}</template>
                            </template>
                          </q-item-label>
                        </q-item-section>
                      </q-item>
                    </template>
                    <template #no-option>
                      <q-item
                        ><q-item-section class="text-grey">
                          No matches. Press Enter to add a new shop.
                        </q-item-section></q-item
                      >
                    </template>
                  </q-select>
                </div>
                <div class="col-12 col-sm-3">
                  <q-select
                    :model-value="form.mechanic_name"
                    :options="mechanicOptions"
                    label="Mechanic"
                    use-input
                    hide-selected
                    fill-input
                    clearable
                    filled
                    dense
                    input-debounce="0"
                    new-value-mode="add"
                    @filter="filterMechanics"
                    @input-value="(value) => (form.mechanic_name = value || '')"
                    @update:model-value="(value) => (form.mechanic_name = value || '')"
                  >
                    <template #option="scope">
                      <q-item v-bind="scope.itemProps">
                        <q-item-section>
                          <q-item-label>
                            <template
                              v-for="(part, index) in serviceNameParts(scope.opt, {
                                search: form.mechanic_name,
                              })"
                              :key="index"
                            >
                              <span v-if="part.match" class="text-weight-bold bg-yellow-4">{{
                                part.text
                              }}</span>
                              <template v-else>{{ part.text }}</template>
                            </template>
                          </q-item-label>
                        </q-item-section>
                      </q-item>
                    </template>
                    <template #no-option>
                      <q-item
                        ><q-item-section class="text-grey">
                          No matches. Press Enter to add a new mechanic.
                        </q-item-section></q-item
                      >
                    </template>
                  </q-select>
                </div>
                <div class="col-4">
                  <q-input
                    :model-value="selectedAutoLabel"
                    label="Auto"
                    readonly
                    filled
                    dense
                    hint="Change the auto using the selector above."
                  />
                </div>
              </div>
              <div class="row q-col-gutter-md">
                <div class="col-12 col-sm-2">
                  <q-input
                    v-model="form.service_date"
                    type="date"
                    label="Service date"
                    filled
                    dense
                  />
                </div>
                <div class="col-12 col-sm-2">
                  <q-input
                    v-model="form.mileage_at_service"
                    type="number"
                    label="Mileage at service"
                    min="0"
                    step="1"
                    filled
                    dense
                    lazy-rules
                    :rules="[
                      (value) =>
                        (value !== '' &&
                          value !== null &&
                          value !== undefined &&
                          Number.isFinite(Number(value)) &&
                          Number(value) >= 0) ||
                        'Mileage at service is required.',
                    ]"
                  />
                </div>
                <div class="col-12 col-sm-2">
                  <q-input v-model.trim="form.invoice_number" label="Invoice number" filled dense />
                </div>
                <div class="col-12 col-sm-4 offset-sm-2 flex items-center">
                  <q-toggle v-model="form.is_complete" label="Work is Complete" />
                </div>
              </div>
              <div
                v-for="log in existingLogs"
                :key="log.service_log_id"
                class="row q-col-gutter-md q-my-md"
              >
                <div class="col-12 col-sm-6">
                  <div class="row no-wrap q-col-gutter-sm">
                    <q-input
                      class="col"
                      :model-value="log.name"
                      label="Service"
                      readonly
                      filled
                      dense
                    >
                      <template #append>
                        <q-btn
                          flat
                          round
                          dense
                          icon="delete"
                          color="negative"
                          aria-label="Remove service"
                          @click="requestRemoveLog(log)"
                        />
                      </template>
                    </q-input>
                    <q-select
                      v-model="log.service_type"
                      class="col-auto"
                      style="width: 90px"
                      :options="['I', 'R', 'S']"
                      label="Type"
                      filled
                      dense
                      @update:model-value="onExistingLogChange(log, false)"
                    />
                  </div>
                  <q-toggle v-model="log.showNotes" dense label="Service notes" />
                </div>
                <div class="col-12 col-sm-2">
                  <q-input
                    v-model="log.parts"
                    type="number"
                    label="Parts"
                    prefix="$"
                    min="0"
                    step="0.01"
                    filled
                    dense
                    @update:model-value="onExistingLogChange(log, true)"
                  />
                </div>
                <div class="col-12 col-sm-2">
                  <q-input
                    v-model="log.labor"
                    type="number"
                    label="Labor"
                    prefix="$"
                    min="0"
                    step="0.01"
                    filled
                    dense
                    @update:model-value="onExistingLogChange(log, true)"
                  />
                </div>
                <div class="col-12 col-sm-2">
                  <q-input
                    v-model="log.total_cost"
                    type="number"
                    label="Total cost"
                    prefix="$"
                    min="0"
                    step="0.01"
                    filled
                    dense
                    @update:model-value="onExistingLogChange(log, false)"
                  />
                </div>
                <div v-if="log.showNotes" class="col-12">
                  <notes-editor
                    v-model="log.notes"
                    @update:model-value="onExistingLogChange(log, false)"
                  />
                </div>
              </div>
              <div
                v-for="entry in serviceEntries"
                :key="entry.key"
                class="row q-col-gutter-md q-my-md"
              >
                <div class="col-12 col-sm-6">
                  <div class="row no-wrap q-col-gutter-sm">
                    <q-select
                      :model-value="entry.service_id"
                      class="col"
                      :options="filteredServices(entry)"
                      label="Select a service"
                      :class="{ 'service-select-highlight': entry.service_id === null }"
                      option-label="name"
                      option-value="service_id"
                      emit-value
                      map-options
                      use-input
                      :filter-options="false"
                      clearable
                      filled
                      dense
                      @new-value="(value, done) => addCustomService(entry, value, done)"
                      @filter="(value, update) => filterServices(entry, value, update)"
                      @update:model-value="(serviceId) => selectService(entry, serviceId)"
                    >
                      <template #append>
                        <q-btn
                          v-if="entry.service_id !== null"
                          flat
                          round
                          dense
                          icon="delete"
                          color="negative"
                          aria-label="Remove service"
                          @click.stop="requestRemoveEntry(entry)"
                        />
                      </template>
                      <template #option="scope">
                        <q-item v-bind="scope.itemProps">
                          <q-item-section>
                            <q-item-label>
                              <template
                                v-for="(part, index) in serviceNameParts(scope.opt.name, entry)"
                                :key="index"
                              >
                                <span :class="{ 'bg-yellow-3': part.match }">{{ part.text }}</span>
                              </template>
                            </q-item-label>
                          </q-item-section>
                        </q-item>
                      </template>
                      <template #no-option>
                        <q-item clickable @click="addCustomService(entry, entry.search)">
                          <q-item-section>
                            <q-item-label>Add "{{ entry.search }}"</q-item-label>
                          </q-item-section>
                        </q-item>
                      </template>
                    </q-select>
                    <q-select
                      v-model="entry.service_type"
                      class="col-auto"
                      style="width: 90px"
                      :options="['I', 'R', 'S']"
                      label="Type"
                      filled
                      dense
                    />
                  </div>
                  <q-toggle v-model="entry.showNotes" dense label="Service notes" />
                </div>
                <div class="col-12 col-sm-2">
                  <q-input
                    v-model="entry.parts"
                    type="number"
                    label="Parts"
                    prefix="$"
                    min="0"
                    step="0.01"
                    filled
                    dense
                    @update:model-value="recalcEntryTotal(entry)"
                  />
                </div>
                <div class="col-12 col-sm-2">
                  <q-input
                    v-model="entry.labor"
                    type="number"
                    label="Labor"
                    prefix="$"
                    min="0"
                    step="0.01"
                    filled
                    dense
                    @update:model-value="recalcEntryTotal(entry)"
                  />
                </div>
                <div class="col-12 col-sm-2">
                  <q-input
                    v-model="entry.total"
                    type="number"
                    label="Total cost"
                    prefix="$"
                    min="0"
                    step="0.01"
                    filled
                    dense
                  />
                </div>
                <div v-if="entry.showNotes" class="col-12">
                  <notes-editor v-model="entry.notes" />
                </div>
              </div>
              <hr />
              <div class="row q-col-gutter-md">
                <div class="col-12 col-sm-10 flex items-center">
                  <q-toggle v-model="showNotes" dense label="Service order notes" />
                </div>
                <div class="col-12 col-sm-2">
                  <q-input
                    v-model="form.total_cost"
                    type="number"
                    label="Total cost"
                    prefix="$"
                    min="0"
                    step="0.01"
                    filled
                    dense
                  />
                </div>
              </div>
              <div v-if="showNotes" class="row q-col-gutter-md q-mt-sm">
                <div class="col-12">
                  <notes-editor v-model="form.notes" />
                </div>
              </div>

              <div class="row q-col-gutter-md q-mt-sm items-center">
                <div class="col-12 col-sm-3 flex items-center">
                  <q-toggle v-model="attachInvoice" dense label="Attach Invoice" />
                </div>
                <template v-if="attachInvoice">
                  <div class="col-12 col-sm-5">
                    <q-file
                      v-model="invoiceFile"
                      label="Invoice (PDF or image)"
                      accept="application/pdf,image/*"
                      max-file-size="10485760"
                      filled
                      dense
                      clearable
                      @rejected="onInvoiceRejected"
                    >
                      <template #prepend>
                        <q-icon name="attach_file" />
                      </template>
                    </q-file>
                  </div>
                  <div class="col-12 col-sm-4">
                    <template v-if="currentInvoiceUrl">
                      <q-btn
                        flat
                        round
                        dense
                        icon="delete"
                        color="negative"
                        aria-label="Delete invoice"
                        @click="confirmDeleteInvoiceOpen = true"
                      />
                      Current invoice:
                      <a :href="currentInvoiceUrl" target="_blank" rel="noopener noreferrer"
                        >View invoice</a
                      >
                      <span v-if="invoiceFile" class="text-grey-7">
                        (replaced when the order is saved)</span
                      >
                    </template>
                  </div>
                </template>
              </div>
            </q-card>

            <div class="row justify-end q-gutter-sm">
              <div v-if="!hasAtLeastOneService" class="col-12 text-negative text-right">
                Select at least one service before saving.
              </div>
              <q-btn
                v-if="editingOrderId"
                flat
                color="negative"
                label="DELETE SERVICE ORDER"
                class="q-mr-auto"
                :disable="saving"
                @click="requestDeleteEditedOrder"
              />
              <q-btn flat label="Cancel" :disable="saving" @click="resetForm" />
              <q-btn
                type="submit"
                color="primary"
                class="q-mr-md"
                :label="editingOrderId ? 'Update service order' : 'Save service order'"
                :loading="saving || serviceOrderStore.loading"
                :disable="!hasRequiredFields || !hasAtLeastOneService"
              />
            </div>
          </q-form>

          <q-table
            class="q-mt-md"
            :rows="visibleOrders"
            :columns="columns"
            :loading="serviceOrderStore.loading"
            :pagination="{ sortBy: 'service_date', descending: true, rowsPerPage: 25 }"
            :rows-per-page-options="[10, 25, 50, 0]"
            row-key="service_order_id"
            flat
            bordered
            dense
            table-header-class="bg-accent text-white"
            no-data-label="No service orders yet."
          >
            <template #body-cell-service_logs="props">
              <q-td :props="props" class="text-center">
                <q-btn
                  flat
                  dense
                  color="primary"
                  :label="`{${serviceLogCounts[props.row.service_order_id] ?? 0}}`"
                  @click="serviceLogsOrderId = props.row.service_order_id"
                />
              </q-td>
            </template>
            <template #body-cell-actions="props">
              <q-td :props="props" class="text-right">
                <q-btn flat dense color="accent" label="Details" @click="openDetails(props.row)" />
                <q-btn
                  flat
                  dense
                  color="primary"
                  label="Edit"
                  :disable="saving || !canEditOrder(props.row)"
                  @click="editOrder(props.row)"
                />
              </q-td>
            </template>
          </q-table>

          <ServiceOrderLogsDialog v-model:service-order-id="serviceLogsOrderId" />

          <ServiceOrderDetailsDialog
            v-model="detailsOpen"
            :order="detailsOrder"
            :logs="detailsLogs"
            :loading="detailsLogsLoading"
            :error="detailsLogsError"
            @view-service-order="searchText = $event"
          />

          <q-dialog v-model="confirmDeleteOpen">
            <q-card style="min-width: 320px">
              <q-card-section class="text-h6">Delete service order?</q-card-section>
              <q-card-section>
                This removes
                {{
                  pendingDeleteOrder?.invoice_number ||
                  pendingDeleteOrder?.shop_name ||
                  'this service order'
                }}
                from your list.
              </q-card-section>
              <q-card-actions align="right">
                <q-btn flat label="Cancel" color="primary" @click="pendingDeleteOrder = null" />
                <q-btn
                  label="Delete"
                  color="negative"
                  :loading="serviceOrderStore.loading"
                  @click="deleteServiceOrder"
                />
              </q-card-actions>
            </q-card>
          </q-dialog>

          <q-dialog v-model="confirmDeleteInvoiceOpen">
            <q-card style="min-width: 320px">
              <q-card-section class="text-h6">Delete invoice?</q-card-section>
              <q-card-section>Delete the attached invoice from this service order?</q-card-section>
              <q-card-actions align="right">
                <q-btn flat label="No" color="primary" @click="confirmDeleteInvoiceOpen = false" />
                <q-btn
                  label="Yes"
                  color="negative"
                  :loading="serviceOrderStore.loading"
                  @click="deleteInvoice"
                />
              </q-card-actions>
            </q-card>
          </q-dialog>

          <q-dialog v-model="confirmRemoveOpen">
            <q-card style="min-width: 320px">
              <q-card-section class="text-h6">Remove service?</q-card-section>
              <q-card-section>
                Remove {{ pendingRemoval?.name || 'this service' }} from this service order?
              </q-card-section>
              <q-card-actions align="right">
                <q-btn flat label="No" color="primary" @click="pendingRemoval = null" />
                <q-btn
                  label="Yes"
                  color="negative"
                  :loading="serviceLogStore.loading"
                  @click="confirmRemoval"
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
import ServiceOrderDetailsDialog from '@/components/ServiceOrderDetailsDialog.vue'
import ServiceOrderLogsDialog from '@/components/ServiceOrderLogsDialog.vue'
import { useServiceOrderStore } from '@/stores/serviceOrder'
import { useServiceStore } from '@/stores/service'
import { useServiceLogStore } from '@/stores/serviceLog'
import { useMileageStore } from '@/stores/mileage'
import { templateAutoLabel } from '@/stores/schedule'
import { useUsersStore } from '@/stores/users'
import { useProfileStore } from '@/stores/profile'
import { notifySuccess } from '../utils/notify'
import { buildServiceLogEntry, setServiceEntrySelection } from '../utils/serviceOrderEntries'
import { recordServiceOrderMileage } from '../utils/serviceOrderMileage'
import { distinctServiceOrderNames, fetchServiceOrderNames } from '../utils/serviceOrderNames'
import { supabase } from '@/lib/supabase'

const $q = useQuasar()
const route = useRoute()
const serviceOrderStore = useServiceOrderStore()
const serviceStore = useServiceStore()
const serviceLogStore = useServiceLogStore()
const mileageStore = useMileageStore()
const usersStore = useUsersStore()
const profileStore = useProfileStore()
const showForm = ref(false)
const saving = ref(false)
const showNotes = ref(false)
const attachInvoice = ref(false)
const invoiceFile = ref(null)
const editingOrderId = ref(null)
const selectedAutoId = ref(null)
let nextEntryKey = 0
const serviceEntries = ref([])
const existingLogs = ref([])
const autoSelectRef = ref(null)
const pendingDeleteOrder = ref(null)
const detailsOrder = ref(null)
const detailsLogs = ref([])
const detailsLogsLoading = ref(false)
const detailsLogsError = ref('')
const serviceLogsOrderId = ref(null)
const serviceLogCounts = ref({})
const serviceLogSearchValues = ref({})
const shopNames = ref([])
const mechanicNames = ref([])
const shopOptions = ref([])
const mechanicOptions = ref([])
const namesError = ref('')
let namesRequest = 0
let detailsRequest = 0
const detailsOpen = computed({
  get: () => Boolean(detailsOrder.value),
  set: (open) => {
    if (!open) {
      detailsRequest += 1
      detailsOrder.value = null
      detailsLogs.value = []
      detailsLogsLoading.value = false
      detailsLogsError.value = ''
    }
  },
})
const form = reactive(createEmptyForm())

const formatMoney = (value) => `$${Number(value || 0).toFixed(2)}`
let serviceLogCountsRequest = 0

async function refreshServiceLogCounts() {
  const request = ++serviceLogCountsRequest
  const orderIds = serviceOrderStore.serviceOrders.map((order) => order.service_order_id)
  const [counts, searchValues] = await Promise.all([
    serviceLogStore.fetchLogCountsForOrders(orderIds),
    serviceLogStore.fetchLogSearchValuesForOrders?.(orderIds) ?? Promise.resolve(null),
  ])
  if (request === serviceLogCountsRequest) {
    if (counts) serviceLogCounts.value = counts
    if (searchValues) serviceLogSearchValues.value = searchValues
  }
}

async function openDetails(order) {
  detailsOrder.value = order
  detailsLogs.value = []
  detailsLogsError.value = ''
  detailsLogsLoading.value = true
  const request = ++detailsRequest

  try {
    const logs = await serviceLogStore.fetchLogsForOrder(order.service_order_id)
    if (request === detailsRequest) {
      detailsLogs.value = logs
      detailsLogsError.value = serviceLogStore.error || ''
    }
  } finally {
    if (request === detailsRequest) {
      detailsLogsLoading.value = false
    }
  }
}

const columns = [
  { name: 'service_date', label: 'Date', field: 'service_date', align: 'left', sortable: true },
  {
    name: 'invoice_number',
    label: 'Invoice #',
    field: 'invoice_number',
    align: 'left',
    sortable: true,
  },
  { name: 'shop_name', label: 'Shop', field: 'shop_name', align: 'left', sortable: true },
  {
    name: 'mileage_at_service',
    label: 'Mileage',
    field: 'mileage_at_service',
    align: 'right',
    sortable: true,
  },
  {
    name: 'total_cost',
    label: 'Total',
    field: 'total_cost',
    align: 'right',
    sortable: true,
    format: (value) => formatMoney(value),
  },
  {
    name: 'service_logs',
    label: 'Services',
    field: (row) => serviceLogCounts.value[row.service_order_id] ?? 0,
    align: 'center',
    sortable: true,
  },
  { name: 'actions', label: '', field: 'service_order_id', align: 'right' },
]

const currentUserId = computed(() => usersStore.currentUser?.user_id || null)
const { canEditAuto, accessError } = useAutoEditAccess(
  computed(() => serviceOrderStore.autoOptions.map((auto) => auto.auto_id)),
)
function canEditOrder(order) {
  return canEditAuto(serviceOrderStore.autoOptions.find((auto) => auto.auto_id === order?.auto_id))
}
const currentProfileId = computed(() =>
  profileStore.currentProfile?.user_id === currentUserId.value
    ? profileStore.currentProfile?.profile_id
    : null,
)

async function loadNames() {
  const request = ++namesRequest
  const profileId = currentProfileId.value
  shopNames.value = []
  mechanicNames.value = []
  shopOptions.value = []
  mechanicOptions.value = []
  namesError.value = ''
  try {
    const names = await fetchServiceOrderNames(supabase, profileId)
    if (request !== namesRequest || currentProfileId.value !== profileId) return
    shopNames.value = names.shops
    mechanicNames.value = names.mechanics
  } catch (error) {
    if (request === namesRequest)
      namesError.value = `Unable to load shop and mechanic names: ${error.message}`
  }
}

function filterShops(value, update) {
  update(() => {
    const term = value.trim().toLowerCase()
    shopOptions.value = shopNames.value.filter((name) => name.toLowerCase().includes(term))
  })
}

function filterMechanics(value, update) {
  update(() => {
    const term = value.trim().toLowerCase()
    mechanicOptions.value = mechanicNames.value.filter((name) => name.toLowerCase().includes(term))
  })
}
const storeError = computed(
  () =>
    serviceOrderStore.error || serviceStore.error || serviceLogStore.error || mileageStore.error,
)
const hasRequiredFields = computed(
  () =>
    Boolean(selectedAutoId.value) &&
    Boolean(form.shop_name?.trim()) &&
    form.mileage_at_service !== '' &&
    form.mileage_at_service !== null &&
    form.mileage_at_service !== undefined &&
    Number.isFinite(Number(form.mileage_at_service)) &&
    Number(form.mileage_at_service) >= 0,
)
const autoOptions = computed(() =>
  serviceOrderStore.autoOptions.map((auto) => ({
    label: templateAutoLabel(auto),
    value: auto.auto_id,
  })),
)
const selectedAutoLabel = computed(
  () => autoOptions.value.find((option) => option.value === selectedAutoId.value)?.label || '—',
)
const servicesForAuto = computed(() => {
  const scheduleIds = new Set(
    serviceStore.scheduleOptions
      .filter((schedule) => schedule.auto_id === selectedAutoId.value)
      .map((schedule) => schedule.schedule_id),
  )

  return serviceStore.services
    .filter((service) => service.name && scheduleIds.has(service.schedule_id))
    .sort((left, right) => String(left.name || '').localeCompare(String(right.name || '')))
})
const hasAtLeastOneService = computed(
  () =>
    existingLogs.value.length > 0 || serviceEntries.value.some((entry) => selectedService(entry)),
)
const searchText = ref('')
const visibleOrders = computed(() => {
  if (!selectedAutoId.value) {
    return []
  }

  const term = searchText.value.trim().toLowerCase()
  return serviceOrderStore.serviceOrders.filter(
    (item) =>
      item.auto_id === selectedAutoId.value &&
      (!term ||
        Object.values(item).some(
          (value) =>
            value !== null &&
            typeof value !== 'object' &&
            String(value).toLowerCase().includes(term),
        ) ||
        (serviceLogSearchValues.value[item.service_order_id] || []).some((value) =>
          value.toLowerCase().includes(term),
        )),
  )
})
const currentInvoiceUrl = ref('')
const confirmDeleteOpen = computed({
  get: () => Boolean(pendingDeleteOrder.value),
  set: (open) => {
    if (!open) {
      pendingDeleteOrder.value = null
    }
  },
})

function createEmptyForm() {
  return {
    auto_id: null,
    shop_name: '',
    mechanic_name: '',
    invoice_number: '',
    service_date: new Date().toISOString().slice(0, 10),
    mileage_at_service: '',
    total_cost: 0,
    invoice_url: '',
    notes: '',
    is_complete: true,
  }
}

function resetForm() {
  Object.assign(form, createEmptyForm())
  resetServiceEntry()
  showNotes.value = false
  attachInvoice.value = false
  invoiceFile.value = null
  currentInvoiceUrl.value = ''
  existingLogs.value = []
  editingOrderId.value = null
  showForm.value = false
}

function createServiceEntry() {
  return {
    key: nextEntryKey++,
    service_id: null,
    custom_name: '',
    service_type: 'I',
    search: '',
    parts: 0,
    labor: 0,
    total: 0,
    notes: '',
    showNotes: false,
  }
}

function resetServiceEntry() {
  serviceEntries.value = [createServiceEntry()]
}

function findService(serviceId) {
  return servicesForAuto.value.find((item) => item.service_id === serviceId)
}

function selectedService(entry) {
  if (entry.service_id === 0) {
    const name = entry.custom_name?.trim()
    return name ? { service_id: 0, name } : null
  }
  return findService(entry.service_id)
}

function selectService(entry, serviceId) {
  const service = serviceId == null ? null : selectedService({ ...entry, service_id: serviceId })
  if (serviceId != null && !service) {
    $q.notify({ type: 'negative', message: 'The selected service is no longer available.' })
    return
  }
  setServiceEntrySelection(entry, service)
  ensureTrailingEntry()
}

function addCustomService(entry, value, done) {
  const name = String(value || '').trim()
  if (!name) return

  entry.custom_name = name
  entry.service_id = 0
  entry.search = ''
  done?.({ service_id: 0, name }, 'toggle')
  ensureTrailingEntry()
}

function entryTotal(entry) {
  return Number(entry.total) || 0
}

// Parts/labor changes refill the total, which the user can still overwrite.
function recalcEntryTotal(entry) {
  const cents =
    Math.round((Number(entry.parts) || 0) * 100) + Math.round((Number(entry.labor) || 0) * 100)
  entry.total = cents / 100
}

function filteredServices(entry) {
  const search = entry.search.trim().toLocaleLowerCase()
  const custom =
    entry.service_id === 0 && entry.custom_name?.trim()
      ? [{ service_id: 0, name: entry.custom_name.trim() }]
      : []
  const available = [...custom, ...servicesForAuto.value]
  if (!search) return available

  return available.filter((service) => service.name.toLocaleLowerCase().includes(search))
}

// Keeps one empty row at the end so more services can be added.
function ensureTrailingEntry() {
  const entries = serviceEntries.value
  if (entries[entries.length - 1]?.service_id !== null) {
    entries.push(createServiceEntry())
  }
}

const confirmDeleteInvoiceOpen = ref(false)

async function deleteInvoice() {
  const updated = await serviceOrderStore.deleteInvoice(editingOrderId.value)
  if (!updated) {
    return
  }

  confirmDeleteInvoiceOpen.value = false
  form.invoice_url = ''
  notifySuccess($q, 'Invoice deleted successfully.', { color: 'negative' })
}

const pendingRemoval = ref(null)
const confirmRemoveOpen = computed({
  get: () => Boolean(pendingRemoval.value),
  set: (open) => {
    if (!open) {
      pendingRemoval.value = null
    }
  },
})

function requestRemoveEntry(entry) {
  pendingRemoval.value = {
    kind: 'entry',
    target: entry,
    name: selectedService(entry)?.name,
  }
}

function requestRemoveLog(log) {
  pendingRemoval.value = { kind: 'log', target: log, name: log.name }
}

async function confirmRemoval() {
  const removal = pendingRemoval.value
  if (!removal) {
    return
  }

  if (removal.kind === 'entry') {
    removeEntry(removal.target)
  } else if (!(await removeExistingLog(removal.target))) {
    return
  }
  pendingRemoval.value = null
}

function removeEntry(entry) {
  serviceEntries.value = serviceEntries.value.filter((item) => item !== entry)
  if (!serviceEntries.value.length || serviceEntries.value.at(-1).service_id !== null) {
    serviceEntries.value.push(createServiceEntry())
  }
}

function toggleForm() {
  if (showForm.value) {
    resetForm()
    return
  }

  if (!selectedAutoId.value && autoOptions.value.length === 1) {
    selectedAutoId.value = autoOptions.value[0].value
  }
  if (!autoOptions.value.some((option) => option.value === selectedAutoId.value)) {
    $q.notify({ type: 'negative', message: 'Select an active auto before adding a service order.' })
    autoSelectRef.value?.validate()
    return
  }
  Object.assign(form, { ...createEmptyForm(), auto_id: selectedAutoId.value })
  resetServiceEntry()
  showForm.value = true
  prefillMileage()
}

// Fills a blank mileage field for a new order from the auto's latest mileage record.
async function prefillMileage() {
  const autoId = selectedAutoId.value
  if (!autoId || editingOrderId.value) {
    return
  }

  const miles = await mileageStore.fetchLatestMiles(autoId)
  if (
    miles !== null &&
    showForm.value &&
    !editingOrderId.value &&
    selectedAutoId.value === autoId &&
    form.mileage_at_service === ''
  ) {
    form.mileage_at_service = miles
  }
}

function filterServices(entry, value, update) {
  update(() => {
    entry.search = String(value || '')
  })
}

function serviceNameParts(name, entry) {
  const text = String(name || '')
  const search = entry.search.trim()
  if (!search) {
    return [{ text, match: false }]
  }

  const lowerText = text.toLocaleLowerCase()
  const lowerSearch = search.toLocaleLowerCase()
  const parts = []
  let start = 0
  let matchIndex = lowerText.indexOf(lowerSearch, start)

  while (matchIndex !== -1) {
    if (matchIndex > start) {
      parts.push({ text: text.slice(start, matchIndex), match: false })
    }
    parts.push({ text: text.slice(matchIndex, matchIndex + search.length), match: true })
    start = matchIndex + search.length
    matchIndex = lowerText.indexOf(lowerSearch, start)
  }

  if (start < text.length) {
    parts.push({ text: text.slice(start), match: false })
  }
  return parts
}

function editOrder(order) {
  if (!canEditOrder(order)) {
    $q.notify({ type: 'negative', message: 'You do not have permission to edit this auto.' })
    return
  }
  Object.assign(form, {
    auto_id: order.auto_id,
    shop_name: order.shop_name || '',
    mechanic_name: order.mechanic_name || '',
    invoice_number: order.invoice_number || '',
    service_date: order.service_date || '',
    mileage_at_service: order.mileage_at_service ?? '',
    total_cost: order.total_cost ?? 0,
    invoice_url: order.invoice_url || '',
    notes: order.notes || '',
    is_complete: Boolean(order.is_complete),
  })
  selectedAutoId.value = order.auto_id
  resetServiceEntry()
  showNotes.value = Boolean(order.notes)
  attachInvoice.value = Boolean(order.invoice_url)
  invoiceFile.value = null
  existingLogs.value = []
  editingOrderId.value = order.service_order_id
  showForm.value = true
  loadExistingLogs(order.service_order_id)
}

function requestDeleteEditedOrder() {
  if (!editingOrderId.value) {
    return
  }

  pendingDeleteOrder.value = {
    service_order_id: editingOrderId.value,
    invoice_number: form.invoice_number,
    shop_name: form.shop_name,
  }
}

async function loadExistingLogs(serviceOrderId) {
  const logs = await serviceLogStore.fetchLogsForOrder(serviceOrderId)
  if (editingOrderId.value === serviceOrderId) {
    dirtyLogIds.clear()
    existingLogs.value = logs.map((log) => ({ ...log, showNotes: Boolean(log.notes) }))
  }
}

const dirtyLogIds = new Set()

function onExistingLogChange(log, recalc) {
  if (recalc) {
    const cents =
      Math.round((Number(log.parts) || 0) * 100) + Math.round((Number(log.labor) || 0) * 100)
    log.total_cost = cents / 100
  }
  dirtyLogIds.add(log.service_log_id)
}

async function removeExistingLog(log) {
  if (await serviceLogStore.deleteServiceLog(log.service_log_id)) {
    existingLogs.value = existingLogs.value.filter(
      (item) => item.service_log_id !== log.service_log_id,
    )
    recalcServiceOrderTotal()
    await refreshServiceLogCounts()
    return true
  }
  return false
}

function onInvoiceRejected() {
  $q.notify({
    color: 'negative',
    message: 'Choose a PDF or image file that is 10 MB or smaller.',
  })
}

async function load() {
  namesRequest++
  shopNames.value = []
  mechanicNames.value = []
  shopOptions.value = []
  mechanicOptions.value = []
  namesError.value = ''
  if (!currentUserId.value) {
    serviceOrderStore.serviceOrders = []
    serviceOrderStore.autoOptions = []
    serviceStore.services = []
    serviceStore.scheduleOptions = []
    serviceLogCounts.value = {}
    serviceLogSearchValues.value = {}
    return
  }

  const userId = currentUserId.value
  const profile = await profileStore.loadCurrentProfile(userId)
  if (currentUserId.value !== userId) return
  if (profile?.profile_id) {
    await loadNames()
  } else {
    namesError.value = `Unable to load shop and mechanic names: ${profileStore.error || 'A current profile is required.'}`
  }
  const isAdmin = Number(profile?.admin_level) > 0
  await Promise.all([
    serviceOrderStore.loadAutoOptions({
      isAdmin,
      profileId: profile?.profile_id,
    }),
    serviceOrderStore.loadServiceOrders(),
    serviceStore.loadScheduleOptions({
      isAdmin,
      profileId: profile?.profile_id,
    }),
    serviceStore.loadServices(),
  ])
  if (currentUserId.value !== userId) return
  const requestedAutoId = Number(route.query.autoId)
  if (serviceOrderStore.autoOptions.some((auto) => auto.auto_id === requestedAutoId)) {
    selectedAutoId.value = requestedAutoId
  } else if (
    !selectedAutoId.value &&
    profile?.default_auto_id != null &&
    serviceOrderStore.autoOptions.some((auto) => auto.auto_id === profile.default_auto_id)
  ) {
    selectedAutoId.value = profile.default_auto_id
  }
  if (route.query.search) {
    searchText.value = String(route.query.search)
  }
  await refreshServiceLogCounts()
}

async function saveServiceOrder() {
  if (saving.value) return
  saving.value = true
  try {
    await saveServiceOrderChanges()
  } finally {
    saving.value = false
  }
}

async function saveServiceOrderChanges() {
  if (
    editingOrderId.value &&
    (!canEditOrder(
      serviceOrderStore.serviceOrders.find(
        (item) => item.service_order_id === editingOrderId.value,
      ),
    ) ||
      !canEditOrder({ auto_id: form.auto_id }))
  ) {
    $q.notify({ type: 'negative', message: 'You do not have permission to edit this auto.' })
    return
  }
  if (!hasAtLeastOneService.value) {
    $q.notify({ type: 'negative', message: 'Select at least one service before saving.' })
    return
  }
  if (!(await autoSelectRef.value?.validate()) || !hasRequiredFields.value) {
    return
  }

  const isEditing = Boolean(editingOrderId.value)
  if (!isEditing && form.service_date) {
    const highestPreviousMiles = await mileageStore.fetchHighestMilesBeforeDate(
      selectedAutoId.value,
      form.service_date,
    )

    if (mileageStore.error) {
      $q.notify({
        color: 'negative',
        message: `Could not validate mileage: ${mileageStore.error}`,
      })
      return
    }

    const mileageAtService = Number(form.mileage_at_service)
    if (
      highestPreviousMiles !== null &&
      (form.mileage_at_service === '' ||
        form.mileage_at_service === null ||
        !Number.isFinite(mileageAtService) ||
        mileageAtService <= Number(highestPreviousMiles))
    ) {
      $q.notify({
        color: 'negative',
        message: `Mileage at service must be greater than ${Number(highestPreviousMiles).toLocaleString()} miles recorded before this service date.`,
      })
      return
    }
  }

  const saved = isEditing
    ? await serviceOrderStore.updateServiceOrder(editingOrderId.value, form)
    : await serviceOrderStore.createServiceOrder(form)

  if (!saved) {
    return
  }

  const savedAuto = serviceOrderStore.autoOptions.find((auto) => auto.auto_id === saved.auto_id)
  if (savedAuto) {
    shopNames.value = distinctServiceOrderNames(
      [...shopNames.value.map((shop_name) => ({ shop_name })), saved],
      'shop_name',
    )
    mechanicNames.value = distinctServiceOrderNames(
      [...mechanicNames.value.map((mechanic_name) => ({ mechanic_name })), saved],
      'mechanic_name',
    )
  }

  // Keep the saved order in edit mode so a retry after a later failure updates it.
  editingOrderId.value = saved.service_order_id

  try {
    await recordServiceOrderMileage(mileageStore, saved)
  } catch (error) {
    $q.notify({
      color: 'negative',
      message: `Service order saved, but mileage history was not updated: ${error.message}. Retry saving.`,
    })
    return
  }

  if (invoiceFile.value) {
    const withInvoice = await serviceOrderStore.uploadInvoice(
      currentProfileId.value,
      saved.auto_id,
      saved.service_order_id,
      invoiceFile.value,
    )
    if (!withInvoice) {
      return
    }
    form.invoice_url = withInvoice.invoice_url || ''
    invoiceFile.value = null
  }
  for (const log of existingLogs.value.filter((item) => dirtyLogIds.has(item.service_log_id))) {
    const updated = await serviceLogStore.updateServiceLog(log.service_log_id, {
      ...log,
      use_total_cost: true,
    })
    if (!updated) {
      return
    }
    dirtyLogIds.delete(log.service_log_id)
  }
  // Each selected service is recorded as a service log entry on the saved order.
  const selectedEntries = serviceEntries.value.filter((entry) => selectedService(entry))
  for (const entry of selectedEntries) {
    const service = selectedService(entry)
    const log = await serviceLogStore.createServiceLog(
      buildServiceLogEntry(saved, form, service, entry),
    )
    if (!log) {
      // Drop rows already saved so a retry does not duplicate them.
      serviceEntries.value = serviceEntries.value.filter(
        (item) => selectedEntries.indexOf(item) >= selectedEntries.indexOf(entry),
      )
      ensureTrailingEntry()
      return
    }
  }

  if (!(await serviceLogStore.syncServiceLogsWithOrder(saved))) {
    $q.notify({
      color: 'negative',
      message: `Service order saved, but its service log dates and mileage were not updated: ${serviceLogStore.error}. Retry saving.`,
    })
    return
  }

  notifySuccess($q, `Service order ${isEditing ? 'updated' : 'saved'} successfully.`, {
    color: 'positive',
  })
  await refreshServiceLogCounts()
  resetForm()
}

async function deleteServiceOrder() {
  const order = pendingDeleteOrder.value
  if (!order) {
    return
  }

  if (await serviceOrderStore.deleteServiceOrder(order.service_order_id)) {
    pendingDeleteOrder.value = null
    if (editingOrderId.value === order.service_order_id) {
      resetForm()
    }
    await refreshServiceLogCounts()
    notifySuccess($q, 'Service order deleted successfully.', { color: 'negative' })
  }
}

watch(
  [serviceEntries, existingLogs],
  ([entries, logs]) => {
    const selected = entries.filter((entry) => selectedService(entry))
    if (editingOrderId.value && !dirtyLogIds.size && !selected.length) return
    recalcServiceOrderTotal(selected, logs)
  },
  { deep: true },
)

function recalcServiceOrderTotal(
  selected = serviceEntries.value.filter((entry) => selectedService(entry)),
  logs = existingLogs.value,
) {
  const entryCents = selected.reduce((sum, entry) => sum + Math.round(entryTotal(entry) * 100), 0)
  const logCents = logs.reduce((sum, log) => sum + Math.round(Number(log.total_cost || 0) * 100), 0)
  form.total_cost = (entryCents + logCents) / 100
}
let invoiceUrlRequestId = 0
watch(
  () => form.invoice_url,
  async (path) => {
    const requestId = ++invoiceUrlRequestId
    const url = path ? await serviceOrderStore.getInvoiceUrl(path) : ''
    if (requestId === invoiceUrlRequestId) {
      currentInvoiceUrl.value = url || ''
    }
  },
)
watch(selectedAutoId, (autoId) => {
  resetServiceEntry()
  if (showForm.value) {
    form.auto_id = autoId
    if (!editingOrderId.value) {
      form.mileage_at_service = ''
      prefillMileage()
    }
  }
})
watch(
  autoOptions,
  (options) => {
    if (selectedAutoId.value && !options.some((o) => o.value === selectedAutoId.value)) {
      selectedAutoId.value = null
    }
    if (!selectedAutoId.value && options.length === 1) {
      selectedAutoId.value = options[0].value
    }
  },
  { immediate: true },
)
watch(currentUserId, load)
onMounted(load)
</script>

<style scoped>
.service-select-highlight :deep(.q-field__label),
.service-select-highlight :deep(.q-field__input) {
  color: var(--q-warning);
}

.service-select-highlight :deep(.q-field__control) {
  outline: 2px solid var(--q-warning);
  outline-offset: -1px;
}
</style>
