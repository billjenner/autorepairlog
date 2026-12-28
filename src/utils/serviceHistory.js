import { supabase } from '@/lib/supabase'

export async function fetchServiceHistory(autoId, serviceNames) {
  if (!supabase) throw new Error('Supabase client is not configured.')
  const names = [...new Set(serviceNames.filter((name) => typeof name === 'string' && name))]
  if (!names.length) return []

  const rows = []
  const pageSize = 1000
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from('service_log')
      .select(
        '*, service_order!inner(service_order_id, auto_id, is_active, shop_name, mechanic_name, invoice_number, service_date, mileage_at_service, is_complete, invoice_url, notes)',
      )
      .eq('service_order.auto_id', autoId)
      .eq('service_order.is_active', true)
      .in('name', names)
      .order('service_date', { ascending: false })
      .order('service_log_id', { ascending: false })
      .range(offset, offset + pageSize - 1)
    if (error) throw error
    rows.push(...(data || []))
    if (!data || data.length < pageSize) return rows
  }
}
