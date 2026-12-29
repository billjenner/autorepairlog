<template>
  <div class="row justify-between items-center q-mx-auto" style="width: 90%">
    <q-badge
      v-for="bucket in buckets"
      :key="bucket.key"
      :color="bucket.color"
      :text-color="bucket.textColor"
      class="q-pa-sm q-mx-md q-mt-sm q-mb-md"
      :class="{ 'cursor-pointer': bucket.count }"
      :tabindex="bucket.count ? 0 : undefined"
      :role="bucket.count ? 'button' : undefined"
      :label="`${bucket.label} (${bucket.count})`"
      @click="openBucket(bucket)"
      @keydown.enter.prevent="openBucket(bucket)"
      @keydown.space.prevent="openBucket(bucket)"
    />
    <AutoServiceDueDialog
      v-model="dialogOpen"
      :auto-id="autoId"
      :label="activeBucket?.label || ''"
      :services="activeBucket?.services || []"
    />
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import AutoServiceDueDialog from '@/components/AutoServiceDueDialog.vue'
import { predictFutureServices } from '@/utils/rules'

const props = defineProps({
  profileId: { type: [Number, String], default: null },
  autoId: { type: [Number, String], required: true },
})

const emptyGroups = () => ({ overdue: [], d30: [], d90: [], year: [] })
const groups = ref(emptyGroups())
const dialogOpen = ref(false)
const activeKey = ref('overdue')
let requestId = 0

const buckets = computed(() =>
  [
    { key: 'overdue', label: 'Overdue', color: 'negative' },
    { key: 'd30', label: '30 days', color: 'warning' },
    { key: 'd90', label: '90 days', color: 'positive' },
    { key: 'year', label: '1 year', color: 'positive' },
  ].map((bucket) => ({
    ...bucket,
    services: groups.value[bucket.key],
    count: groups.value[bucket.key].length,
  })),
)
const activeBucket = computed(() => buckets.value.find((b) => b.key === activeKey.value))

function openBucket(bucket) {
  if (!bucket.count) return
  activeKey.value = bucket.key
  dialogOpen.value = true
}

function daysUntil(date) {
  const now = new Date()
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((Date.parse(`${String(date).slice(0, 10)}T00:00:00Z`) - today) / 86400000)
}

async function load() {
  const currentRequest = ++requestId
  const next = emptyGroups()
  try {
    const autos = props.profileId
      ? await predictFutureServices(props.profileId, Date.now(), true)
      : []
    const auto = autos.find((item) => String(item.auto_id) === String(props.autoId))
    for (const service of auto?.services || []) {
      if (service.is_deferred || !service.next_date) continue
      const days = daysUntil(service.next_date)
      if (Number.isNaN(days)) continue
      if (days < 0) next.overdue.push(service)
      else if (days <= 30) next.d30.push(service)
      else if (days <= 90) next.d90.push(service)
      else if (days <= 365) next.year.push(service)
    }
  } catch {
    // Leave groups empty when predictions are unavailable.
  }
  if (currentRequest === requestId) groups.value = next
}

watch(
  () => [props.profileId, props.autoId],
  () => {
    dialogOpen.value = false
    groups.value = emptyGroups()
    load()
  },
  { immediate: true },
)
</script>
