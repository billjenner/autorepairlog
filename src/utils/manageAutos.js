export function sortManagedAutos(autos) {
  return [...autos].sort(
    (a, b) =>
      Number(b.isTemplate) - Number(a.isTemplate) ||
      Number(b.is_active) - Number(a.is_active) ||
      String(a.make || '').localeCompare(String(b.make || ''), undefined, {
        sensitivity: 'base',
      }) ||
      String(a.model || '').localeCompare(String(b.model || ''), undefined, {
        sensitivity: 'base',
      }) ||
      (a.year || 0) - (b.year || 0) ||
      a.auto_id - b.auto_id,
  )
}
