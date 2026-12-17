export async function fetchAccessibleAutoIds(client, profileId, { ownersOnly = false } = {}) {
  if (!client) throw new Error('Supabase client is not configured.')
  if (!profileId) throw new Error('A current profile is required.')

  const { data, error } = await client.rpc('accessible_auto_ids', {
    target_profile_id: profileId,
    owners_only: ownersOnly,
  })
  if (error) throw error
  if (!Array.isArray(data)) throw new Error('Unable to load accessible autos.')
  return data.map((row) => row.auto_id)
}

export async function fetchAutoAccessLevels(client, profileId, autoIds) {
  if (!client) throw new Error('Supabase client is not configured.')
  if (!profileId) throw new Error('A current profile is required.')
  if (!autoIds.length) return new Map()

  const { data, error } = await client
    .from('profile_auto')
    .select('auto_id, access_level')
    .eq('profile_id', profileId)
    .in('auto_id', autoIds)
  if (error) throw error
  if (!Array.isArray(data)) throw new Error('Unable to load auto access.')
  return new Map(data.map((access) => [String(access.auto_id), access.access_level]))
}
