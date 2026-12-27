export async function fetchAllPages(buildQuery, idColumn) {
  const rows = []
  const pageSize = 1000
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await buildQuery()
      .order(idColumn, { ascending: true })
      .range(offset, offset + pageSize - 1)
    if (error) throw error
    if (!Array.isArray(data)) throw new Error('Unable to load records: invalid query response.')
    rows.push(...data)
    if (data.length < pageSize) return rows
  }
}
