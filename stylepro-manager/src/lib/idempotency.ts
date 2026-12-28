export function operationFingerprint(value: unknown): string {
  const input = JSON.stringify(value)
  let hash = 2166136261
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export function getStableIdempotencyKey(scope: string, payload: unknown): string {
  const storageKey = `stylepro:idempotency:${scope}:${operationFingerprint(payload)}`
  const existing = localStorage.getItem(storageKey)
  if (existing) return existing
  const key = crypto.randomUUID()
  localStorage.setItem(storageKey, key)
  return key
}
