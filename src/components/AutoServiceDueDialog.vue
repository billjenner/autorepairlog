<template>
  <q-dialog :model-value="modelValue" @update:model-value="emit('update:modelValue', $event)">
    <q-card style="width: 100%; max-width: 700px">
      <q-card-section class="text-h6">{{ label }} ({{ services.length }})</q-card-section>
      <q-card-section class="q-pt-none">
        <div v-if="loading" class="q-mb-md">Loading service history...</div>
        <q-banner v-else-if="error" class="bg-negative text-white q-mb-md" rounded>
          {{ error }}
        </q-banner>
        <q-list separator>
          <q-item v-for="service in services" :key="service.service_id" class="q-py-md">
            <q-item-section>
              <q-item-label>
                <q-btn
                  flat
                  dense
                  no-caps
                  color="primary"
                  class="text-weight-medium"
                  :label="service.name"
                  :to="{
                    path: '/service',
                    query: { autoId, serviceId: service.service_id, search: service.name },
                  }"
                  @click="viewService(service)"
                />
              </q-item-label>
              <q-item-label caption>
                Due: {{ formatDate(service.next_date) }} · Mileage:
                {{ formatMileage(service.next_miles) }}
              </q-item-label>
              <q-item-label caption>
                Interval: {{ formatMileage(service.interval_miles) }} mi ·
                {{ service.interval_months ?? '—' }} months
              </q-item-label>
              <q-item-label caption>
                Last service: {{ formatDate(service.last_date) }} ·
                {{ formatMileage(service.last_miles) }} mi
              </q-item-label>
              <q-item-label caption>
                Service type: {{ formatServiceType(service.service_type) }}
              </q-item-label>
              <div class="text-subtitle2 q-mt-sm">Service history</div>
              <template v-if="!loading && !error">
                <div v-if="!historyFor(service.name).length" class="text-caption text-grey-7">
                  No matching service history.
                </div>
                <q-list v-else dense bordered separator>
                  <q-item
                    v-for="log in historyFor(service.name)"
                    :key="log.service_log_id"
                    clickable
                    @click="detailsLog = log"
                  >
                    <q-item-section>
                      <q-item-label>{{ formatDate(log.service_date) }}</q-item-label>
                      <q-item-label caption>
                        Mileage: {{ formatMileage(log.service_miles) }} · Total:
                        {{ formatMoney(log.total_cost) }}
                      </q-item-label>
                      <q-item-label caption>
                        Service type: {{ formatServiceType(log.service_type) }}
                      </q-item-label>
                    </q-item-section>
                    <q-item-section side>Details</q-item-section>
                  </q-item>
                </q-list>
              </template>
            </q-item-section>
          </q-item>
        </q-list>
      </q-card-section>
      <q-card-actions align="right">
        <q-btn flat label="Close" color="primary" v-close-popup />
      </q-card-actions>
    </q-card>
  </q-dialog>
  <ServiceLogDetailsDialog v-model:log="detailsLog" />
</template>

<script setup>
import { ref, watch } from 'vue'
import ServiceLogDetailsDialog from '@/components/ServiceLogDetailsDialog.vue'
import { fetchServiceHistory } from '@/utils/serviceHistory'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  autoId: { type: [Number, String], required: true },
  label: { type: String, default: 'Services' },
  services: { type: Array, default: () => [] },
})
const emit = defineEmits(['update:modelValue', 'view-service'])
const logs = ref([])
const loading = ref(false)
const error = ref('')
const detailsLog = ref(null)
let requestId = 0

const formatDate = (value) => (value ? String(value).slice(0, 10) : '—')
const formatMileage = (value) =>
  value === null || value === undefined || value === '' ? '—' : Number(value).toLocaleString()
const formatMoney = (value) => `$${Number(value || 0).toFixed(2)}`
const formatServiceType = (value) =>
  ({ I: 'Inspect', R: 'Replace', S: 'Service' })[value] || '—'
const historyFor = (name) =>
  logs.value
    .filter((log) => log.name === name)
    .sort((left, right) =>
      String(right.service_date || '').localeCompare(String(left.service_date || '')),
    )

function viewService(service) {
  emit('view-service', {
    autoId: props.autoId,
    serviceId: service.service_id,
    search: service.name,
  })
  emit('update:modelValue', false)
}

watch(
  () => [props.modelValue, props.autoId, props.services],
  async ([open, autoId, services]) => {
    const request = ++requestId
    logs.value = []
    detailsLog.value = null
    error.value = ''
    loading.value = false
    if (!open || !services.length) return

    loading.value = true
    try {
      const records = await fetchServiceHistory(
        autoId,
        services.map((service) => service.name),
      )
      if (request === requestId) logs.value = records
    } catch (loadError) {
      if (request === requestId) {
        error.value = loadError?.message || 'Unable to load service history.'
      }
    } finally {
      if (request === requestId) loading.value = false
    }
  },
  { immediate: true },
)
</script>
