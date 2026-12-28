<template>
  <q-dialog
    :model-value="modelValue"
    persistent
    @update:model-value="emit('update:modelValue', $event)"
  >
    <q-card
      class="service-dialog-card"
      style="width: 96vw; max-width: 96vw; container-type: inline-size"
    >
      <q-card-section class="service-dialog-header">
        <div class="text-h6">Enter last service details</div>
        <div class="text-caption">Percent completed: {{ completion }}%</div>
        <q-linear-progress :value="completion / 100" color="positive" class="q-mt-sm" />
        <q-banner v-if="error" class="bg-negative text-white q-mt-sm" rounded>{{ error }}</q-banner>
      </q-card-section>
      <q-card-section class="q-pt-none service-dialog-content">
        <div v-if="missingCount" class="text-h5 text-bold text-center q-ma-xl">
          Enter either Last Miles or Last Date for every service ({{ missingCount }} remaining).
        </div>
        <q-markup-table flat dense>
          <thead>
            <tr class="bg-accent text-white">
              <th class="text-left">Name</th>
              <th class="text-right">Miles</th>
              <th class="text-right">Months</th>
              <th class="text-center">Allow notifications</th>
              <th class="text-center">Is Deferred</th>
              <th class="text-left">Last Service Mileage</th>
              <th class="text-left">Last Service Date</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.service_id" :class="{ 'bg-grey-5': row.is_deferred }">
              <td class="text-left">
                <div class="service-name">{{ row.name }}</div>
              </td>
              <td class="text-right">{{ row.interval_miles ?? '' }}</td>
              <td class="text-right">{{ row.interval_months ?? '' }}</td>
              <td class="text-center">
                <q-checkbox
                  v-model="row.allow_notifications"
                  dense
                  :aria-label="`Allow notifications for ${row.name}`"
                  @update:model-value="onNotificationsChange(row, $event)"
                />
              </td>
              <td class="text-center">
                <q-checkbox
                  v-model="row.is_deferred"
                  dense
                  :aria-label="`Defer ${row.name}`"
                  @update:model-value="onDeferredChange(row, $event)"
                />
              </td>
              <td>
                <q-input
                  v-model.number="row.last_miles"
                  type="number"
                  min="0"
                  dense
                  outlined
                  :disable="row.is_deferred"
                  :error="!hasValue(row)"
                  no-error-icon
                  hide-bottom-space
                  style="min-width: 110px"
                >
                  <template #append>
                    <q-icon
                      name="error"
                      color="negative"
                      :style="{ visibility: hasValue(row) ? 'hidden' : 'visible' }"
                    />
                  </template>
                </q-input>
              </td>
              <td>
                <q-input
                  v-model="row.last_date"
                  type="date"
                  dense
                  outlined
                  :disable="row.is_deferred"
                  :error="!hasValue(row)"
                  no-error-icon
                  hide-bottom-space
                  style="min-width: 150px"
                >
                  <template #append>
                    <q-icon
                      name="error"
                      color="negative"
                      :style="{ visibility: hasValue(row) ? 'hidden' : 'visible' }"
                    />
                  </template>
                </q-input>
              </td>
              <td class="text-right">
                <q-btn
                  flat
                  round
                  dense
                  color="negative"
                  icon="delete"
                  :disable="loading"
                  @click="removeRow(row)"
                />
              </td>
            </tr>
          </tbody>
        </q-markup-table>
      </q-card-section>
      <q-card-actions class="service-dialog-actions" align="right">
        <q-btn flat label="Skip for now" :disable="loading" v-close-popup />
        <q-btn
          label="Save updates"
          color="primary"
          :disable="!canSave"
          :loading="loading"
          @click="save"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { serviceCompletion } from '@/utils/lastServiceCompletion'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  services: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  error: { type: String, default: '' },
})
const emit = defineEmits(['update:modelValue', 'save', 'delete'])

const rows = ref([])
const initialMissingCount = ref(0)
const completion = computed(() => serviceCompletion(rows.value))

function removeRow(row) {
  emit('delete', row.service_id, () => {
    rows.value = rows.value.filter((item) => item.service_id !== row.service_id)
  })
}

watch(
  () => [props.modelValue, props.services],
  ([open]) => {
    if (!open) return
    rows.value = [...props.services]
      .sort((a, b) => (a.name || '').localeCompare(b.name || ''))
      .map((service) => ({
        ...service,
        last_miles: service.last_miles ?? null,
        last_date: service.last_date ? String(service.last_date).slice(0, 10) : null,
        is_deferred: Boolean(service.is_deferred),
      }))
    initialMissingCount.value = rows.value.filter((row) => !hasValue(row)).length
  },
  { immediate: true },
)

function hasValue(row) {
  if (row.is_deferred) return true
  const miles = row.last_miles
  return (miles !== null && miles !== '' && !Number.isNaN(Number(miles))) || Boolean(row.last_date)
}

function onDeferredChange(row, deferred) {
  if (deferred) {
    row.allow_notifications = false
  }
}

function onNotificationsChange(row, enabled) {
  if (enabled) {
    row.is_deferred = false
  }
}

const missingCount = computed(() => rows.value.filter((row) => !hasValue(row)).length)

// Enabled only once the user has reduced the count of missing entries from what it was on load
const canSave = computed(
  () =>
    missingCount.value === 0 ||
    (initialMissingCount.value > 0 && missingCount.value < initialMissingCount.value),
)

function save() {
  emit(
    'save',
    rows.value.map((row) => ({
      service_id: row.service_id,
      interval_miles: row.interval_miles,
      interval_months: row.interval_months,
      allow_notifications: Boolean(row.allow_notifications),
      is_deferred: Boolean(row.is_deferred),
      last_miles: row.last_miles === '' ? null : (row.last_miles ?? null),
      last_date: row.last_date || null,
    })),
  )
}
</script>

<style scoped>
.service-dialog-card {
  display: flex;
  flex-direction: column;
}

.service-dialog-header,
.service-dialog-actions {
  flex: none;
}

.service-dialog-content {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
}

.service-name {
  max-width: 40cqw;
  white-space: normal;
  overflow-wrap: anywhere;
}
</style>
