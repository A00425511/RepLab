import { apiRequest } from './api.js'
import { getCsrfToken } from './authService.js'

// Mutating helper: fetches a CSRF token, then sends the request.
async function send(path, method, body) {
  const csrfToken = await getCsrfToken()
  return apiRequest(path, { method, body, csrfToken })
}

const list = (data) => (Array.isArray(data) ? data : data?.results || [])

export function toQuery(params = {}) {
  const q = new URLSearchParams()
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') q.set(k, v)
  })
  const s = q.toString()
  return s ? `?${s}` : ''
}

// ---- athlete: today / logging / history ----
export const getToday = (date) => apiRequest(`/api/today/${toQuery({ date })}`)
export const startWorkout = (workout) => send('/api/today/start/', 'POST', { workout })
export const finishWorkout = (logId, notes) =>
  send(`/api/today/finish/${logId}/`, 'POST', notes ? { notes } : {})
export const saveLogSet = (set) =>
  set.id
    ? send(`/api/log-sets/${set.id}/`, 'PATCH', set)
    : send('/api/log-sets/', 'POST', set)
export const getHistory = (params) => apiRequest(`/api/history/${toQuery(params)}`)

// ---- coach: athletes & groups ----
export const getCoachContext = () => apiRequest('/api/coach/context/')
export const ensureOrganization = () => send('/api/coach/context/', 'POST', {})
export const getAthletes = () => apiRequest('/api/athletes/')
export const getAthlete = (id) => apiRequest(`/api/athletes/${id}/`)
export const addAthlete = (identifier, organization) =>
  send('/api/athletes/', 'POST', { identifier, organization })
export const getGroups = async () => list(await apiRequest('/api/athlete-groups/'))
export const createGroup = (g) => send('/api/athlete-groups/', 'POST', g)
export const updateGroup = (id, g) => send(`/api/athlete-groups/${id}/`, 'PATCH', g)
export const deleteGroup = (id) => send(`/api/athlete-groups/${id}/`, 'DELETE')
export const getMemberships = async () => list(await apiRequest('/api/memberships/'))
export const removeMembership = (id) => send(`/api/memberships/${id}/`, 'DELETE')

// ---- programs & assignments ----
export const getExercises = async () => list(await apiRequest('/api/exercises/'))
export const getPrograms = () => apiRequest('/api/programs/full/')
export const saveProgram = (program) =>
  program.id
    ? send(`/api/programs/${program.id}/full/`, 'PUT', program)
    : send('/api/programs/full/', 'POST', program)
export const deleteProgram = (id) => send(`/api/programs/${id}/full/`, 'DELETE')
export const getAssignments = () => apiRequest('/api/coach/assignments/')
export const assignToAthlete = (a) => send('/api/program-assignments/', 'POST', a)
export const assignToGroup = (a) => send('/api/program-assignments/assign-group/', 'POST', a)
export const updateAssignment = (id, a) => send(`/api/program-assignments/${id}/`, 'PATCH', a)
export const deleteAssignment = (id) => send(`/api/program-assignments/${id}/`, 'DELETE')

// ---- schedule ----
export const getSchedule = (params) => apiRequest(`/api/schedule/${toQuery(params)}`)

// Pull a readable message out of a DRF error.
export function errorMessage(err, fallback = 'Something went wrong.') {
  const d = err?.data
  if (d && typeof d === 'object') {
    const parts = Object.values(d).flat().filter((v) => typeof v === 'string')
    if (parts.length) return parts.join(' ')
  }
  return err?.message || fallback
}
