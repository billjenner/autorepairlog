<template>
  <q-dialog
    :model-value="modelValue"
    :persistent="saving"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <q-card style="width: 600px; max-width: 90vw">
      <q-card-section class="text-h6">Manage auto access</q-card-section>
      <q-card-section class="q-pt-none">
        <p>
          Owners can manage access. Editors can change records; viewers can only view them. New
          accounts receive access after verifying their email and creating a profile. No invitation
          email is sent.
        </p>
        <q-banner v-if="error" class="bg-negative text-white q-mb-md" rounded>{{ error }}</q-banner>
        <q-select
          v-model="autoId"
          :options="autos"
          label="Auto"
          emit-value
          map-options
          filled
          :disable="loading || saving"
        />
        <div v-if="loading" class="q-mt-md">Loading...</div>
        <div v-else-if="!autos.length" class="q-mt-md">You do not have access to any autos.</div>
        <template v-if="autoId">
          <div v-if="selectedAuto && !canManageAccess" class="q-mt-md">
            Your access: {{ selectedAuto.accessLevel }}. Only owners can manage access.
          </div>
          <q-form
            v-if="canManageAccess"
            class="row q-col-gutter-sm q-mt-sm"
            @submit.prevent="save(email, level)"
          >
            <q-input
              v-model.trim="email"
              class="col"
              type="email"
              label="Account email"
              filled
              dense
              :rules="[
                (value) => /^[^\s@]+@[^\s@]+$/.test(value) || 'Enter a valid email address.',
              ]"
              :disable="saving"
            />
            <q-select
              v-model="level"
              class="col-3"
              :options="levels"
              label="Access"
              filled
              dense
              :disable="saving"
            />
            <div class="col-auto">
              <q-btn type="submit" color="primary" label="Add" :loading="saving" />
            </div>
          </q-form>
          <q-list v-if="canManageAccess" separator>
            <q-item v-for="item in items" :key="item.profile_id ?? item.email">
              <q-item-section>
                <q-item-label>{{ item.email }}</q-item-label>
                <q-item-label v-if="item.profile_id == null" caption>Pending</q-item-label>
              </q-item-section>
              <q-item-section side>
                <q-select
                  :model-value="item.access_level"
                  :options="levels"
                  dense
                  :disable="saving"
                  @update:model-value="save(item.email, $event)"
                />
              </q-item-section>
              <q-item-section side>
                <q-btn
                  flat
                  round
                  dense
                  icon="delete"
                  color="negative"
                  :disable="saving"
                  :aria-label="`Remove access for ${item.email}`"
                  @click="pendingDelete = item"
                />
              </q-item-section>
            </q-item>
          </q-list>
        </template>
      </q-card-section>
      <q-card-actions align="right"
        ><q-btn flat label="Close" :disable="saving" v-close-popup
      /></q-card-actions>
    </q-card>
    <q-dialog :model-value="!!pendingDelete" :persistent="saving" @hide="pendingDelete = null">
      <q-card>
        <q-card-section class="text-h6">Remove auto access?</q-card-section>
        <q-card-section>Remove access for {{ pendingDelete?.email }}?</q-card-section>
        <q-card-actions align="right">
          <q-btn flat label="Cancel" :disable="saving" v-close-popup />
          <q-btn color="negative" label="Remove" :loading="saving" @click="remove" />
        </q-card-actions>
      </q-card>
    </q-dialog>
  </q-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { supabase } from '@/lib/supabase'
import { fetchAccessibleAutoIds } from '@/lib/accessibleAutos'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  profileId: { type: [Number, String], default: null },
  ownEmail: { type: String, default: '' },
})
const emit = defineEmits(['update:modelValue'])
const levels = ['owner', 'editor', 'viewer']
const autos = ref([])
const autoId = ref(null)
const items = ref([])
const email = ref('')
const level = ref('viewer')
const pendingDelete = ref(null)
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const selectedAuto = computed(
  () => autos.value.find((auto) => String(auto.value) === String(autoId.value)) || null,
)
const canManageAccess = computed(() => selectedAuto.value?.accessLevel === 'owner')
let requestId = 0

async function loadAutos() {
  const request = ++requestId
  loading.value = true
  error.value = ''
  try {
    const ids = await fetchAccessibleAutoIds(supabase, props.profileId)
    if (!ids.length) {
      if (request === requestId) autos.value = []
      return
    }
    const [autoResult, accessResult] = await Promise.all([
      supabase.from('auto').select('auto_id, year, make, model').in('auto_id', ids).order('auto_id'),
      supabase
        .from('profile_auto')
        .select('auto_id, access_level')
        .eq('profile_id', props.profileId)
        .in('auto_id', ids),
    ])
    if (autoResult.error) throw autoResult.error
    if (accessResult.error) throw accessResult.error
    if (!Array.isArray(autoResult.data) || !Array.isArray(accessResult.data)) {
      throw new Error('Unable to load auto access.')
    }
    const accessByAuto = new Map(
      accessResult.data.map((access) => [String(access.auto_id), access.access_level]),
    )
    const options = autoResult.data.map((auto) => {
      const accessLevel = accessByAuto.get(String(auto.auto_id))
      if (!['owner', 'editor', 'viewer'].includes(accessLevel)) {
        throw new Error('Auto access changed. Please try again.')
      }
      const label =
        [auto.year, auto.make, auto.model].filter(Boolean).join(' ') || `Auto ${auto.auto_id}`
      return {
        value: auto.auto_id,
        label: accessLevel === 'owner' ? label : `${label} (shared - ${accessLevel})`,
        accessLevel,
      }
    })
    if (request === requestId) {
      autos.value = options
    }
  } catch (err) {
    if (request === requestId) {
      autos.value = []
      error.value = `Unable to load autos: ${err.message}`
    }
  } finally {
    if (request === requestId) loading.value = false
  }
}

async function loadAccess(id) {
  const request = ++requestId
  loading.value = true
  error.value = ''
  try {
    const { data, error: queryError } = await supabase.rpc('list_auto_access', {
      target_auto_id: id,
    })
    if (queryError) throw queryError
    if (request === requestId) items.value = data
  } catch (err) {
    if (request === requestId) {
      items.value = []
      error.value = `Unable to load access: ${err.message}`
    }
  } finally {
    if (request === requestId) loading.value = false
  }
}

async function save(targetEmail, targetLevel) {
  if (!autoId.value || saving.value || !canManageAccess.value) return
  saving.value = true
  error.value = ''
  try {
    const { error: saveError } = await supabase.rpc('set_auto_access', {
      target_auto_id: autoId.value,
      target_email: targetEmail,
      target_level: targetLevel,
    })
    if (saveError) throw saveError
    email.value = ''
    pendingDelete.value = null
    if (
      targetLevel !== 'owner' &&
      targetEmail.trim().toLowerCase() === props.ownEmail.trim().toLowerCase()
    ) {
      autoId.value = null
      await loadAutos()
    } else {
      await loadAccess(autoId.value)
    }
  } catch (err) {
    error.value = `Unable to change access: ${err.message}`
  } finally {
    saving.value = false
  }
}

function remove() {
  if (pendingDelete.value) save(pendingDelete.value.email, null)
}

watch(
  () => [props.modelValue, props.profileId],
  ([open]) => {
    requestId++
    autos.value = []
    autoId.value = null
    items.value = []
    error.value = ''
    email.value = ''
    pendingDelete.value = null
    if (open) loadAutos()
  },
)
watch(
  autoId,
  (id) => {
    requestId++
    items.value = []
    error.value = ''
    loading.value = false
    if (id && canManageAccess.value) loadAccess(id)
  },
  { flush: 'sync' },
)
</script>
