const cents = (value) => Math.round(Number(value || 0) * 100)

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
        uncategorized: true,
      },
    ]
  })
}
