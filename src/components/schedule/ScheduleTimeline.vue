<template>
  <div>
    <q-banner v-if="error" class="bg-negative text-white q-mb-sm" rounded>{{ error }}</q-banner>

    <q-markup-table flat bordered dense>
      <thead>
        <tr class="bg-accent text-white">
          <th class="text-left cursor-pointer service-date" @click="descending = !descending">
            Service Date
            <q-icon :name="descending ? 'arrow_downward' : 'arrow_upward'" size="16px" />
          </th>
          <th class="text-right service-miles">Service Miles</th>
          <th class="text-left">Name</th>
          <th class="text-left compact-column">Service type</th>
          <th class="text-right compact-column">Interval miles</th>
          <th class="text-right compact-column">Interval months</th>
          <th class="text-right compact-column">Cost</th>
          <th class="text-right compact-column">Reminder</th>
        </tr>
      </thead>
      <tbody>
        <tr v-if="loading">
          <td colspan="8" class="text-center text-grey-7">Loading...</td>
        </tr>
        <tr v-else-if="!logRows.length && !upcomingRows.length">
          <td colspan="8" class="text-center text-grey-7">
            No service history or predictions yet.
          </td>
        </tr>
        <template v-else>
          <tr
            v-for="row in firstRows"
            :key="row.key"
            :class="{
              'text-italic': descending,
              'timeline-estimated-row': row.key.startsWith('service-'),
              'bg-grey-5': row.service?.is_deferred,
              'bg-grey-3': row.uncategorized,
            }"
            class="cursor-pointer"
            @click="openService(row)"
          >
            <td class="text-left service-date">{{ row.date || '—' }}</td>
            <td class="text-right service-miles">{{ formatNumber(row.miles) }}</td>
            <td class="text-left">
              <button type="button" class="timeline-service-button" @click.stop="openService(row)">
                {{ row.name }}
              </button>
            </td>
            <td class="text-left compact-column">{{ row.service_type || '—' }}</td>
            <td class="text-right compact-column">{{ formatNumber(row.interval_miles) }}</td>
            <td class="text-right compact-column">{{ formatNumber(row.interval_months) }}</td>
            <td class="text-right compact-column">{{ descending ? '—' : formatCost(row.cost) }}</td>
            <td class="text-right compact-column" :class="reminderClass(row)">
              {{ reminderText(row) }}
            </td>
          </tr>
          <tr class="timeline-divider">
            <td colspan="8" class="bg-secondary text-center text-white">
              {{
                descending ? 'Predicted future services above' : 'Predicted future services below'
              }}
            </td>
          </tr>
          <tr
            v-for="row in secondRows"
            :key="row.key"
            :class="{
              'text-italic': !descending,
              'timeline-estimated-row': row.key.startsWith('service-'),
              'bg-grey-5': row.service?.is_deferred,
              'bg-grey-3': row.uncategorized,
            }"
            class="cursor-pointer"
            @click="openService(row)"
          >
            <td class="text-left service-date">{{ row.date || '—' }}</td>
            <td class="text-right service-miles">{{ formatNumber(row.miles) }}</td>
            <td class="text-left">
              <button type="button" class="timeline-service-button" @click.stop="openService(row)">
                {{ row.name }}
              </button>
            </td>
            <td class="text-left compact-column">{{ row.service_type || '—' }}</td>
            <td class="text-right compact-column">{{ formatNumber(row.interval_miles) }}</td>
            <td class="text-right compact-column">{{ formatNumber(row.interval_months) }}</td>
            <td class="text-right compact-column">{{ descending ? formatCost(row.cost) : '—' }}</td>
            <td class="text-right compact-column" :class="reminderClass(row)">
              {{ reminderText(row) }}
            </td>
          </tr>
        </template>
      </tbody>
    </q-markup-table>
    <AutoServiceDueDialog
      v-if="selectedService"
      :model-value="true"
      :auto-id="selectedService.autoId"
      label="Service details"
      :services="selectedService.services"
      @update:model-value="!$event && (selectedService = null)"
    />
    <ServiceOrderDetailsDialog
      v-if="selectedOrder"
      :model-value="true"
      :order="selectedOrder.order"
      :logs="selectedOrder.orderLogs"
      @update:model-value="!$event && (selectedOrder = null)"
    />
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import AutoServiceDueDialog from '@/components/AutoServiceDueDialog.vue'
import ServiceOrderDetailsDialog from '@/components/ServiceOrderDetailsDialog.vue'
import { supabase } from '@/lib/supabase'
import { fetchAllPages } from '@/utils/fetchAllPages'
import { predictFutureServices } from '@/utils/rules'
import { uncategorizedServiceOrders } from '@/utils/uncategorizedServiceOrders'

const props = defineProps({
  profileId: { type: [Number, String], default: null },
  refreshKey: { type: null, default: null },
  autoId: { type: [Number, String], default: null },
})

const logRows = ref([])
const upcomingRows = ref([])
const loading = ref(false)
const descending = ref(true)
const selectedService = ref(null)
const selectedOrder = ref(null)

// Rows with no date always sort last; a descending sort also puts predictions above history.
function sortRows(rows) {
  const sorted = [...rows].sort(byDate)
  if (!descending.value) return sorted
  const dated = sorted.filter((row) => row.date).reverse()
  return [...dated, ...sorted.filter((row) => !row.date)]
}

const sortedLogRows = computed(() => sortRows(logRows.value))
const sortedUpcomingRows = computed(() => sortRows(upcomingRows.value))
const firstRows = computed(() =>
  descending.value ? sortedUpcomingRows.value : sortedLogRows.value,
)
const secondRows = computed(() =>
  descending.value ? sortedLogRows.value : sortedUpcomingRows.value,
)
const error = ref('')
let requestId = 0

function byDate(a, b) {
  if (a.date === b.date) return 0
  if (!a.date) return 1
  if (!b.date) return -1
  return a.date.localeCompare(b.date)
}

// Days from today to the predicted date (negative when overdue); service log rows have no reminder.
function reminderDays(row) {
  if (row.key.startsWith('log-') || !row.date) return null
  const now = new Date()
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((Date.parse(`${row.date}T00:00:00Z`) - today) / 86400000)
}

function reminderText(row) {
  const days = reminderDays(row)
  return days === null ? '' : `${days} day${Math.abs(days) === 1 ? '' : 's'}`
}

function reminderClass(row) {
  const days = reminderDays(row)
  if (days === null) return ''
  return days < 0 ? 'text-negative text-bold' : days <= 30 ? 'text-warning text-bold' : ''
}

function formatNumber(value) {
  return value === null || value === undefined ? '—' : Number(value).toLocaleString()
}

function formatCost(value) {
  return value === null || value === undefined
    ? '—'
    : Number(value).toLocaleString(undefined, { style: 'currency', currency: 'USD' })
}

function openService(row) {
  if (row.order) {
    selectedOrder.value = row
    return
  }
  selectedService.value = { autoId: row.autoId, services: [row.service] }
}

async function load() {
  const currentRequest = ++requestId
  error.value = ''
  selectedService.value = null
  selectedOrder.value = null

  if (!props.profileId) {
    logRows.value = []
    upcomingRows.value = []
    return
  }

  loading.value = true
  try {
    const allAutos = await predictFutureServices(props.profileId, Date.now(), true)
    const autos = props.autoId
      ? allAutos.filter((auto) => String(auto.auto_id) === String(props.autoId))
      : allAutos
    const autoIds = autos.map((auto) => auto.auto_id)
    const intervalsByService = new Map()
    const upcoming = []

    for (const auto of autos) {
      for (const service of auto.services) {
        intervalsByService.set(`${auto.auto_id}:${service.service_id}`, service)
        upcoming.push({
          key: `service-${auto.auto_id}-${service.service_id}`,
          autoId: auto.auto_id,
          service,
          date: service.next_date,
          auto: auto.label,
          name: service.name,
          service_type: service.service_type,
          miles: service.next_miles,
          interval_miles: service.interval_miles,
          interval_months: service.interval_months,
        })
      }
    }

    let logs = []
    let orders = []
    if (autoIds.length) {
      ;[logs, orders] = await Promise.all([
        fetchAllPages(
          () =>
            supabase
              .from('service_log')
              .select(
                'service_log_id, service_id, service_date, service_miles, name, service_type, total_cost, service_order!inner(service_order_id, auto_id, is_active)',
              )
              .in('service_order.auto_id', autoIds)
              .eq('service_order.is_active', true),
          'service_log_id',
        ),
        fetchAllPages(
          () =>
            supabase
              .from('service_order')
              .select(
                'service_order_id, auto_id, shop_name, mechanic_name, invoice_number, service_date, mileage_at_service, total_cost, is_complete, invoice_url, notes',
              )
              .in('auto_id', autoIds)
              .eq('is_active', true),
          'service_order_id',
        ),
      ])
    }

    const autoLabels = new Map(autos.map((auto) => [auto.auto_id, auto.label]))
    const history = logs.map((log) => {
      const autoId = log.service_order?.auto_id
      const service = intervalsByService.get(`${autoId}:${log.service_id}`)
      return {
        key: `log-${log.service_log_id}`,
        autoId,
        service: service || { service_id: log.service_id, name: log.name },
        uncategorized: !service,
        date: log.service_date ? String(log.service_date).slice(0, 10) : null,
        auto: autoLabels.get(autoId) || '',
        name: `${log.name || service?.name || ''}${service ? '' : ' (uncategorized)'}`.trim(),
        service_type: log.service_type ?? service?.service_type,
        miles: log.service_miles,
        interval_miles: service?.interval_miles ?? null,
        interval_months: service?.interval_months ?? null,
        cost: log.total_cost,
      }
    })

    const ordersById = new Map(orders.map((order) => [order.service_order_id, order]))
    for (const row of uncategorizedServiceOrders(orders, logs)) {
      const order = ordersById.get(row.service_order_id)
      history.push({
        key: `log-${row.key}`,
        autoId: order.auto_id,
        order,
        uncategorized: true,
        orderLogs: logs.filter(
          (log) => log.service_order?.service_order_id === row.service_order_id,
        ),
        date: row.service_date ? String(row.service_date).slice(0, 10) : null,
        auto: autoLabels.get(order.auto_id) || '',
        name: row.name,
        miles: row.service_miles,
        interval_miles: null,
        interval_months: null,
        cost: row.total_cost,
      })
    }

    if (currentRequest !== requestId) return
    logRows.value = history.sort(byDate)
    upcomingRows.value = upcoming.sort(byDate)
  } catch (err) {
    if (currentRequest !== requestId) return
    error.value = err.message || 'Unable to load service history.'
    logRows.value = []
    upcomingRows.value = []
  } finally {
    if (currentRequest === requestId) loading.value = false
  }
}

watch(() => [props.profileId, props.refreshKey, props.autoId], load, { immediate: true })
</script>

<style scoped>
.service-date,
.service-miles,
.compact-column {
  width: 1%;
  white-space: nowrap;
}

.timeline-estimated-row:not(.bg-grey-5) > td {
  background-color: #fdfbf2;
}

.timeline-divider td {
  border-top: 2px solid #e0e8eb;
  padding: 1px 1px;
  line-height: 1;
}

.timeline-service-button {
  border: 0;
  padding: 0;
  background: none;
  color: inherit;
  cursor: pointer;
  font: inherit;
  text-align: left;
}

.timeline-service-button:hover,
.timeline-service-button:focus-visible {
  text-decoration: underline;
}
</style>
