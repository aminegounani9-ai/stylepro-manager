export const UPDATE_NEEDED = 'Cette fonction sera disponible après la mise à jour de la base de données « december_features ».'

/** True when the database does not know a table or function yet: the matching migration has not been applied. */
export function isMissingFeature(error: unknown) {
  const { code, message } = (error ?? {}) as { code?: string; message?: string }
  return ['PGRST202', 'PGRST205', '42P01', '42883'].includes(code ?? '') || /schema cache/i.test(message ?? '')
}

export function featureError(error: unknown, fallback: string) {
  if (isMissingFeature(error)) return UPDATE_NEEDED
  const message = (error as { message?: unknown } | null)?.message
  return typeof message === 'string' && message ? message : fallback
}
