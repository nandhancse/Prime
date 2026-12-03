import { displayWeight, formatVolume, formatWeight } from './format.js'

export const trainingRanges = [
  ['4w', '4 weeks'], ['3m', '3 months'], ['6m', '6 months'], ['all', 'All time'],
]

export const progressSignals = {
  weight_increased: 'Working load increased',
  assistance_reduced: 'Less assistance used',
  reps_increased: 'More reps at the same load',
  sets_increased: 'More working sets',
  volume_increased: 'Training volume increased',
  estimated_strength_increased: 'Estimated strength increased',
  personal_record: 'New personal record',
  maintained: 'Performance maintained',
  reduced: 'Lower output this session',
  load_type_changed: 'Logging method changed between sessions',
}

const records = {
  heaviest_weight: 'Heaviest weight',
  weight_reps: 'Most repetitions at weight',
  estimated_1rm: 'Estimated one-rep max',
  set_volume: 'Highest set volume',
  exercise_volume: 'Highest exercise volume',
  bodyweight_reps: 'Most bodyweight reps',
  assisted_reps: 'Most reps at assistance',
  least_assistance: 'Least assistance',
}

export function recordTitle(record) {
  return record.record_type_display || records[record.record_type] || 'Personal record'
}

export function recordValue(record, unit) {
  if (record.record_type === 'weight_reps') return record.repetitions + ' reps at ' + formatWeight(record.weight, unit)
  if (record.record_type === 'bodyweight_reps') return record.repetitions + ' reps'
  if (record.record_type === 'assisted_reps') return record.repetitions + ' reps with ' + formatWeight(record.weight, unit) + ' assistance'
  if (record.record_type === 'least_assistance') return formatWeight(record.weight, unit) + ' assistance'
  if (record.record_type?.endsWith('_volume')) return formatVolume(record.record_value, unit) + ' × reps'
  return formatWeight(record.record_value, unit)
}

export function nextTrainingFilters(filters, name, value) {
  const next = { ...filters, [name]: value }
  if (name === 'program') next.day = ''
  if (name !== 'exercise') next.exercise = ''
  return next
}

export function shortProgressDate(date) {
  return new Date(date.length === 10 ? date + 'T12:00:00' : date)
    .toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function chartPoints(series, metric, unit, loadType) {
  return series.flatMap((item) => {
    if (loadType && metric !== 'total_reps' && item.load_type !== loadType) return []
    const raw = item[metric]
    if (raw == null || raw === '' || !Number.isFinite(Number(raw))) return []
    return [{
      date: shortProgressDate(item.date),
      value: Number((metric === 'total_reps' ? Number(raw) : displayWeight(raw, unit)).toFixed(2)),
    }]
  })
}

export function recommendText(recommendation) {
  if (!recommendation) return null
  const { kind, target_sets: sets, reps_min: low, reps_max: high } = recommendation
  const target = sets + ' working ' + (sets === 1 ? 'set' : 'sets') + ' of ' + (low === high ? high : low + '–' + high) + ' reps'
  const messages = {
    log_weight: { title: 'Log your working weight', detail: 'Record your actual weight and reps for ' + target + ' to establish a baseline.' },
    finish_working_sets: { title: 'Complete the planned sets', detail: 'Aim to complete ' + target + ' before changing the difficulty.' },
    compare_matching_sets: { title: 'Progress each set at its own load', detail: 'Keep each set’s load comparable next time and work toward ' + target + '.' },
    build_reps: { title: 'Build repetitions first', detail: 'Keep your current setup and work toward ' + high + ' reps on all planned sets.' },
    consider_more_weight: { title: 'Consider a small weight increase', detail: 'You hit the top of ' + target + '. If technique and effort allow, use the smallest available increment and start near ' + low + ' reps.' },
    consider_less_assistance: { title: 'Consider using less assistance', detail: 'You hit the top of ' + target + '. If you can keep your form, try the smallest available reduction in assistance.' },
    consider_harder_variation: { title: 'Consider a harder variation', detail: 'You hit the top of ' + target + '. If your technique is steady, try a slightly harder variation.' },
  }
  return messages[kind] || null
}
