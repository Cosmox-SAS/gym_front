<template>
  <div class="page-layout">
    <div class="max-w-6xl mx-auto">
      <BaseCard
        title="Recordatorios por WhatsApp"
        subtitle="A quién se le enviaron los avisos de vencimiento y cómo terminó cada envío"
        class="space-y-4"
      >
        <template #actions>
          <router-link :to="{ name: 'Menu' }" class="btn btn-secondary inline-flex items-center justify-center gap-2">
            <ArrowLeft class="w-4 h-4" aria-hidden="true" />
            <span>Volver</span>
          </router-link>
        </template>

        <!-- Resumen por estado: clic para filtrar -->
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            v-for="card in summaryCards"
            :key="card.value"
            type="button"
            class="flex items-center justify-between rounded-xl border px-4 py-3 text-left transition-all"
            :class="filterStatus === card.value ? card.activeClass : 'border-default-soft bg-[var(--color-surface-soft)] hover:border-default'"
            :aria-pressed="filterStatus === card.value"
            @click="toggleStatus(card.value)"
          >
            <div>
              <p class="text-xs font-bold uppercase tracking-wider text-subtle">{{ card.label }}</p>
              <p class="text-2xl font-bold text-default">{{ summary[card.value] }}</p>
            </div>
            <component :is="card.icon" class="w-6 h-6" :class="card.iconClass" aria-hidden="true" />
          </button>
        </div>

        <div class="flex flex-col lg:flex-row gap-3">
          <div class="relative flex-1">
            <Search class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted pointer-events-none z-10" aria-hidden="true" />
            <BaseInput
              v-model="search"
              type="text"
              placeholder="Buscar por nombre, identificación o teléfono..."
              class="pl-10"
            />
          </div>
          <BaseSelect v-model="filterType" :options="typeOptions" />
          <BaseSelect v-model="filterStatus" :options="statusOptions" />
          <BaseInput v-model="from" type="date" aria-label="Desde" title="Desde" />
          <BaseInput v-model="to" type="date" aria-label="Hasta" title="Hasta" />
        </div>

        <p v-if="loadError" class="text-sm text-danger-600">{{ loadError }}</p>

        <div class="table-wrap">
          <table class="min-w-full text-sm">
            <thead class="table-head">
              <tr>
                <th>Cliente</th>
                <th>Teléfono</th>
                <th>Aviso</th>
                <th>Vence</th>
                <th>Estado</th>
                <th>Fecha y hora</th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="loading">
                <td colspan="6" class="text-center py-10 text-subtle">Cargando...</td>
              </tr>
              <tr v-else-if="notifications.length === 0">
                <td colspan="6" class="text-center py-10 text-subtle">No hay recordatorios con estos filtros.</td>
              </tr>
              <tr v-for="n in loading ? [] : notifications" :key="n.id" class="table-row">
                <td>
                  <router-link
                    v-if="n.member"
                    :to="{ name: 'MemberDetail', params: { id: n.member.id } }"
                    class="font-medium text-default hover:underline"
                  >
                    {{ n.member.name }}
                  </router-link>
                  <span v-else class="text-subtle">Cliente eliminado</span>
                  <p v-if="n.member?.identification" class="text-xs text-subtle">C.C {{ n.member.identification }}</p>
                </td>
                <td class="text-muted whitespace-nowrap">{{ n.member?.phone || '—' }}</td>
                <td class="text-muted">{{ typeLabel(n.type) }}</td>
                <td class="text-muted whitespace-nowrap">{{ formatAppDate(n.membership?.end_date) }}</td>
                <td>
                  <BaseBadge :color="statusColor(n.status)" dot>{{ statusLabel(n.status) }}</BaseBadge>
                  <p v-if="n.status === 'failed' && n.error_message" class="text-xs text-danger-600 mt-1 max-w-xs break-words">
                    {{ n.error_message }}
                  </p>
                </td>
                <td class="text-muted whitespace-nowrap">{{ formatAppDateTime(n.sent_at || n.created_at) }}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div v-if="meta && meta.last_page > 1" class="flex items-center justify-between text-sm text-muted">
          <p class="text-xs text-subtle">Mostrando {{ meta.from }}–{{ meta.to }} de {{ meta.total }} envíos</p>
          <div class="flex gap-2">
            <BaseButton variant="secondary" size="sm" :disabled="meta.current_page === 1" @click="fetchNotifications(meta.current_page - 1)">
              <ChevronLeft class="w-4 h-4" aria-hidden="true" />
              Anterior
            </BaseButton>
            <BaseButton
              variant="secondary"
              size="sm"
              :disabled="meta.current_page === meta.last_page"
              @click="fetchNotifications(meta.current_page + 1)"
            >
              Siguiente
              <ChevronRight class="w-4 h-4" aria-hidden="true" />
            </BaseButton>
          </div>
        </div>
      </BaseCard>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch, onMounted } from 'vue'
import dayjs from 'dayjs'
import api from '@/axios'
import { BaseSelect, BaseInput, BaseButton, BaseCard, BaseBadge } from '@/components/ui'
import { formatAppDate, formatAppDateTime } from '@/lib/dates'
import { ArrowLeft, Search, ChevronLeft, ChevronRight, CheckCircle2, XCircle, Clock } from 'lucide-vue-next'

type Status = 'sent' | 'failed' | 'pending'

const TYPE_LABELS: Record<string, string> = {
  membership_expiring_soon: 'Aviso 3 días antes',
  membership_expires_today: 'Aviso día del vencimiento',
}
const STATUS_LABELS: Record<string, string> = { sent: 'Enviado', failed: 'Falló', pending: 'Pendiente' }
const STATUS_COLORS: Record<string, 'green' | 'red' | 'yellow'> = { sent: 'green', failed: 'red', pending: 'yellow' }

const typeOptions = [
  { value: '', label: 'Todos los avisos' },
  ...Object.entries(TYPE_LABELS).map(([value, label]) => ({ value, label })),
]
const statusOptions = [
  { value: '', label: 'Todos los estados' },
  ...Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label })),
]

const summaryCards: { value: Status; label: string; icon: unknown; iconClass: string; activeClass: string }[] = [
  { value: 'sent', label: 'Enviados', icon: CheckCircle2, iconClass: 'text-emerald-500', activeClass: 'border-emerald-400 bg-emerald-50 dark:bg-emerald-500/10' },
  { value: 'failed', label: 'Fallidos', icon: XCircle, iconClass: 'text-red-500', activeClass: 'border-red-400 bg-red-50 dark:bg-red-500/10' },
  { value: 'pending', label: 'Pendientes', icon: Clock, iconClass: 'text-amber-500', activeClass: 'border-amber-400 bg-amber-50 dark:bg-amber-500/10' },
]

const notifications = ref<any[]>([])
const meta = ref<any>(null)
const summary = ref<Record<Status, number>>({ sent: 0, failed: 0, pending: 0 })
const loading = ref(true)
const loadError = ref('')

const search = ref('')
const filterType = ref('')
const filterStatus = ref('')
// Por defecto, el último mes.
const from = ref(dayjs().subtract(30, 'day').format('YYYY-MM-DD'))
const to = ref(dayjs().format('YYYY-MM-DD'))

const typeLabel = (type: string) => TYPE_LABELS[type] || type
const statusLabel = (status: string) => STATUS_LABELS[status] || status
const statusColor = (status: string) => STATUS_COLORS[status] ?? 'gray'

function toggleStatus(status: Status) {
  filterStatus.value = filterStatus.value === status ? '' : status
}

let requestId = 0
async function fetchNotifications(page = 1) {
  const current = ++requestId
  loading.value = true
  loadError.value = ''
  try {
    const params: Record<string, string | number> = { page }
    if (search.value.trim()) params.search = search.value.trim()
    if (filterType.value) params.type = filterType.value
    if (filterStatus.value) params.status = filterStatus.value
    if (from.value) params.from = from.value
    if (to.value) params.to = to.value

    const { data } = await api.get('/whatsapp-notifications', { params })
    if (current !== requestId) return // llegó una respuesta más nueva
    notifications.value = data.data
    summary.value = data.summary
    meta.value = data
  } catch (e: any) {
    if (current !== requestId) return
    console.error(e)
    // Sin datos válidos: los contadores y la paginación no deben mostrar la búsqueda anterior.
    notifications.value = []
    summary.value = { sent: 0, failed: 0, pending: 0 }
    meta.value = null
    loadError.value = e?.response?.status === 422
      ? 'Revisa las fechas: "Hasta" no puede ser anterior a "Desde".'
      : 'No se pudo cargar el historial de recordatorios.'
  } finally {
    if (current === requestId) loading.value = false
  }
}

watch([filterType, filterStatus, from, to], () => fetchNotifications())

let searchTimer: ReturnType<typeof setTimeout> | undefined
watch(search, () => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => fetchNotifications(), 350)
})

onMounted(() => fetchNotifications())
</script>
