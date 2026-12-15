export class PriorMileageEstimateError extends Error {}

function requiredNumber(value, field) {
  if (value === null || value === undefined || value === '') {
    throw new PriorMileageEstimateError(`Cannot estimate prior mileage: ${field} is missing.`)
  }
  const number = Number(value)
  if (!Number.isFinite(number) || number < 0) {
    throw new PriorMileageEstimateError(`Cannot estimate prior mileage: ${field} is invalid.`)
  }
  return number
}

export async function fetchPriorFuelMileage(client, autoId, date) {
  if (!client) throw new Error('Supabase client is not configured.')
  if (!autoId || !date) throw new Error('An auto and date are required to load prior mileage.')

  const { data, error } = await client
    .from('fuel_log')
    .select('mileage')
    .eq('auto_id', autoId)
    .lte('date', date)
    .order('date', { ascending: false })
    .order('fuel_log_id', { ascending: false })
    .limit(1)
  if (error) throw error

  // Only the immediately preceding record counts; older records are never used to estimate.
  const mileage = data?.[0]?.mileage
  if (mileage === null || mileage === undefined || mileage === '') return null
  return requiredNumber(mileage, 'mileage')
}
