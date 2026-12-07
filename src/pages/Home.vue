<template>
  <q-page class="column items-center q-px-md q-py-lg">
    <img
      src="/AutoRepairLog.png"
      alt="Auto Repair Log"
      style="
        border-radius: 12px;
        max-width: 100%;
        width: 40%;
        margin-top: 32px;
        margin-bottom: 12px;
      "
    />

    <h5
      style="
        max-width: 720px;
        width: 60%;
        margin: 32px auto 32px;
        text-align: justify;
        font-size: 1.2rem;
        line-height: 1.6;
      "
    >
      <strong>Auto Repair Log</strong> - makes it easy to manage your vehicle's maintenance,
      repairs, fuel expenses, mileage, and service history. Keep your automotive records organized
      in one convenient place, track upcoming maintenance, and stay informed about your vehicle's
      service needs.
    </h5>

    <div class="q-pa-md text-center" style="max-width: 720px; width: 100%">
      <q-btn
        color="secondary"
        label="Let's Go!"
        :loading="routing"
        style="margin-top: 8px"
        @click="handleLetsGo"
      />
    </div>
  </q-page>
</template>

<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'

const router = useRouter()
const routing = ref(false)

async function handleLetsGo() {
  routing.value = true
  try {
    await router.push('/auto')
  } finally {
    routing.value = false
  }
}
</script>
