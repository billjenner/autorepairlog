import { notesText } from './notesText.js'

const cents = (value) => Math.round(Number(value || 0) * 100)

export function serviceOrderNoteRows(orders, searchTerm) {
  const term = String(searchTerm || '').trim().toLowerCase()
  if (!term) return []

  return orders.flatMap((order) => {
    if (!notesText(order.notes).toLowerCase().includes(term)) return []
    return [
      {
        key: `service-order-note-${order.service_order_id}`,
        name: `Service order #${order.service_order_id}`,
        service_order_id: order.service_order_id,
        service_date: order.service_date,
        service_miles: order.mileage_at_service,
        total_cost: order.total_cost,
        notes: order.notes,
      },
    ]
  })
}

export function uncategorizedServiceOrders(orders, logs) {
  const totals = new Map()
  for (const log of logs) {
    const id = log.service_order?.service_order_id
    totals.set(id, (totals.get(id) || 0) + cents(log.total_cost))
  }

  return orders.flatMap((order) => {
    if (order.total_cost === null || order.total_cost === undefined) return []
    const difference = cents(order.total_cost) - (totals.get(order.service_order_id) || 0)
    if (!difference) return []
    return [
      {
        key: `uncategorized-${order.service_order_id}`,
        name: `Uncategorized (Order #${order.service_order_id})`,
        service_order_id: order.service_order_id,
        service_date: order.service_date,
        service_miles: order.mileage_at_service,
        parts: null,
        labor: null,
        total_cost: difference / 100,
        invoiceUrl: order.invoiceUrl,
        notes: order.notes,
        uncategorized: true,
      },
    ]
  })
}

export function uncategorizedServiceLogRows(logs, categorizedServiceIds = []) {
  const ids = new Set(categorizedServiceIds)
  return logs
    .filter((log) => {
      const serviceId = log.service_id
      return (
        serviceId === null ||
        serviceId === undefined ||
        Number(serviceId) === 0 ||
        !ids.has(Number(serviceId))
      )
    })
    .map((log) => ({
      key: `uncategorized-log-${log.service_log_id}`,
      name: log.name || 'Uncategorized service',
      service_date: log.service_date,
      service_miles: log.service_miles,
      total_cost: log.total_cost,
      notes: log.notes,
      uncategorizedLog: true,
    }))
}
