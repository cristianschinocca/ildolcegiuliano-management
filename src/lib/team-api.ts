export type TeamRole = 'owner' | 'employee'
export type TeamMember = { id: string; name: string; email: string; role: TeamRole }
async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api/admin/team${path}`, { credentials: 'same-origin', ...options })
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: string } | null
    throw new Error(body?.error ?? 'No se pudo conectar. Intentá nuevamente.')
  }
  return response.status === 204 ? undefined as T : await response.json() as T
}
function send<T>(path: string, method: string, body?: object) {
  return request<T>(path, { method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) })
}
export const teamApi = {
  me: (signal?: AbortSignal) => request<{ role: TeamRole }>('/me', { signal }),
  list: (signal?: AbortSignal) => request<TeamMember[]>('', { signal }),
  create: (body: { name: string; email: string; password: string; role: TeamRole }) => send<TeamMember>('', 'POST', body),
  update: (id: string, values: Partial<Pick<TeamMember, 'name' | 'email' | 'role'>> & { password?: string }) => send<TeamMember>(`/${encodeURIComponent(id)}`, 'PATCH', values),
  revokeSessions: (id: string) => send<{ count: number }>(`/${encodeURIComponent(id)}/revoke-sessions`, 'POST', {}),
  remove: (id: string) => send<void>(`/${encodeURIComponent(id)}`, 'DELETE'),
}
