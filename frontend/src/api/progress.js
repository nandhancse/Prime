import api from './axios.js'


export async function getMeasurements(params = {}, signal) {
  const response = await api.get('progress/measurements/', { params, signal })
  return response.data
}

export async function getBodyProgress(signal) {
  const response = await api.get('progress/body/', { signal })
  return response.data
}

export async function getTrainingProgress(params, signal) {
  const response = await api.get('progress/training/', { params, signal })
  return response.data
}

export async function getLeaderboard(period, signal) {
  const response = await api.get('leaderboard/', { params: { period }, signal })
  return response.data
}

export async function createMeasurement(data) {
  const response = await api.post('progress/measurements/', data)
  return response.data
}

export async function updateMeasurement(id, data) {
  const response = await api.patch(`progress/measurements/${id}/`, data)
  return response.data
}

export async function deleteMeasurement(id) {
  await api.delete(`progress/measurements/${id}/`)
}
