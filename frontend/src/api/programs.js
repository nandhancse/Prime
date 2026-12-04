import api from './axios.js'
import { notifyScheduleChanged } from '../utils/reminderSettings.js'


export async function getPrograms(signal) {
  const response = await api.get('programs/', { signal })
  return response.data
}

export async function getProgram(id, signal) {
  const response = await api.get(`programs/${id}/`, { signal })
  return response.data
}

export async function createProgram(data) {
  const response = await api.post('programs/', data)
  notifyScheduleChanged()
  return response.data
}

export async function updateProgram(id, data) {
  const response = await api.put(`programs/${id}/`, data)
  notifyScheduleChanged()
  return response.data
}

export async function deleteProgram(id) {
  await api.delete(`programs/${id}/`)
  notifyScheduleChanged()
}

export async function activateProgram(id) {
  const response = await api.post(`programs/${id}/activate/`)
  notifyScheduleChanged()
  return response.data
}

export async function getProgramShare(id, signal) {
  return (await api.get(`programs/${id}/share/`, { signal })).data
}

export async function createProgramShare(id) {
  return (await api.post(`programs/${id}/share/`)).data
}

export function revokeProgramShare(id) {
  return api.delete(`programs/${id}/share/`)
}

export async function previewSharedProgram(code) {
  return (await api.post('programs/shared/preview/', { code })).data
}

export async function importSharedProgram(code) {
  return (await api.post('programs/shared/import/', { code })).data
}
