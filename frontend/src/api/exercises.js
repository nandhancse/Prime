import api from './axios.js'


export async function getExercises(params = {}, signal) {
  const response = await api.get('exercises/', { params, signal })
  return response.data
}

export async function getMuscleGroups(signal) {
  const response = await api.get('exercises/muscle-groups/', { signal })
  return response.data
}

export async function getEquipment(signal) {
  const response = await api.get('exercises/equipment/', { signal })
  return response.data
}

export async function createExercise(data) {
  const response = await api.post('exercises/', data)
  return response.data
}

export async function updateExercise(id, data) {
  const response = await api.patch(`exercises/${id}/`, data)
  return response.data
}

export async function deleteExercise(id) {
  await api.delete(`exercises/${id}/`)
}
