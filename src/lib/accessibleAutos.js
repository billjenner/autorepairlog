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

  const levels = new Map()
  for (let offset = 0; offset < autoIds.length; offset += 500) {
    const { data, error } = await client
      .from('profile_auto')
      .select('auto_id, access_level')
      .eq('profile_id', profileId)
      .in('auto_id', autoIds.slice(offset, offset + 500))
    if (error) throw error
    if (!Array.isArray(data)) throw new Error('Unable to load auto access.')
    for (const access of data) levels.set(String(access.auto_id), access.access_level)
  }
  return levels
}

export function hasAutoEditAccess(auto, accessLevel, isAdmin, allowUnassociatedAdmin = false) {
  if (!auto) return false
  const canEdit =
    ['owner', 'editor'].includes(accessLevel) ||
    (allowUnassociatedAdmin && isAdmin && accessLevel === undefined)
  return canEdit && (isAdmin || !auto.isTemplate)
}
