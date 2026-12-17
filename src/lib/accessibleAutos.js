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
