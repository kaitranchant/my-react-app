/**
 * Import the 26-week APEX + flag football macrocycle into the coach library.
 *
 * Usage:
 *   node --env-file=.env.local apps/next/scripts/import-apex-26-week-program.mjs
 *   node --env-file=.env.local apps/next/scripts/import-apex-26-week-program.mjs --coach=kai@example.com
 *
 * Upsertable by program name. Library-only (no client assignment).
 */
import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadEnvLocal } from './load-env-local.mjs'

loadEnvLocal(import.meta.url)

const __dirname = dirname(fileURLToPath(import.meta.url))
const PROGRAM_JSON = join(__dirname, '../data/december-apex-program.json')

const DAY_INDEX = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 }

const EXERCISE_ALIASES = {
  'bench press': 'Barbell Bench Press',
  'bench press (speed)': 'Barbell Bench Press',
  'bench press (volume)': 'Barbell Bench Press',
  'bench press (volume and density)': 'Barbell Bench Press',
  'bench press 1rm': 'Barbell Bench Press',
  'bench 3×1 @ 90%': 'Barbell Bench Press',
  'speed bench 3×3 @ 60%': 'Barbell Bench Press',
  'trap bar deadlift': 'Trap Bar Deadlift',
  'trap bar deadlift 1rm': 'Trap Bar Deadlift',
  'trap bar 2×1 @ 90%': 'Trap Bar Deadlift',
  'front squat': 'Front Squat',
  'front squat 1rm': 'Front Squat',
  'hang power clean': 'Hang Power Clean',
  'hang power clean 1rm': 'Hang Power Clean',
  'hang power clean 2×1 @ 85%': 'Hang Power Clean',
  'hang power clean 3×1 @ 85%': 'Hang Power Clean',
  'tall-kneeling barbell ohp': 'Overhead Press',
  'tall-kneeling barbell ohp 1rm': 'Overhead Press',
  'incline db press': 'Incline Dumbbell Press',
  'incline db press, 30°': 'Incline Dumbbell Press',
  'chest-supported db row': 'Chest Supported Row',
  'db rdl': 'Dumbbell Romanian Deadlift',
  'db rear-foot-elevated split squat': 'Bulgarian Split Squat',
  'db lateral raise': 'Dumbbell Lateral Raise',
  'db hammer curl': 'Hammer Curl',
  'ez-bar curl': 'EZ Bar Curl',
  'ez-bar skull crusher': 'Skull Crusher',
  'face pull (band or cable)': 'Face Pull',
  'triceps pushdown (band or cable)': 'Tricep Pushdown',
  'nordic hamstring curl': 'Nordic Curl',
  'stability-ball leg curl': 'Stability Ball Hamstring Curl',
  'copenhagen side plank': 'Copenhagen Plank',
  'tibialis raise': 'Tibialis Raise',
  'single-leg db calf raise': 'Single Leg Calf Raise',
  'single-leg db calf raise, 2 s pause': 'Single Leg Calf Raise',
  'single-leg db calf raise, 2 s pause at the bottom': 'Single Leg Calf Raise',
  'kettlebell swing, heavy and fast': 'Kettlebell Swing',
  'landmine squat': 'Landmine Squat',
  'landmine squat (sleeve held at the chest)': 'Landmine Squat',
  'landmine push press': 'Landmine Press',
  'landmine single-leg rdl': 'Landmine Single Leg RDL',
  'single-arm landmine (meadows) row': 'Meadows Row',
  'weighted pull-up (% system mass)': 'Weighted Pull Up',
  'belt squat': 'Belt Squat',
  'box jump, 20–24 in, step down': 'Box Jump',
  'box jump, 24 in, step down': 'Box Jump',
  'depth jump (drop from 12–16 in, jump up at once)': 'Depth Jump',
  'depth jump, 12–16 in': 'Depth Jump',
  'plyo push-up': 'Plyometric Push Up',
  'pogo hops': 'Pogo Jump',
}

const KIND_TO_BLOCK = {
  strength: 'main_lift',
  speed: 'conditioning',
  aerobic: 'conditioning',
  circuit: 'finisher',
  mobility: 'mobility',
  test: 'main_lift',
}

function argValue(flag) {
  const hit = process.argv.find((a) => a.startsWith(`${flag}=`))
  return hit ? hit.slice(flag.length + 1) : null
}

function requireEnv(name) {
  const value = process.env[name]
  if (!value) throw new Error(`Missing ${name}`)
  return value
}

function dayOffset(weekNumber, day) {
  const idx = DAY_INDEX[day]
  if (idx == null) throw new Error(`Unknown day: ${day}`)
  return (weekNumber - 1) * 7 + idx
}

function parseRestSeconds(rest) {
  if (!rest || typeof rest !== 'string') return null
  const s = rest.trim().toLowerCase()
  const sec = s.match(/^(\d+)\s*s/)
  if (sec) return String(Number(sec[1]))
  const rangeMin = s.match(/^(\d+)\s*[–-]\s*(\d+)\s*min/)
  if (rangeMin) {
    const a = Number(rangeMin[1])
    const b = Number(rangeMin[2])
    return String(Math.round(((a + b) / 2) * 60))
  }
  const min = s.match(/^(\d+)\s*min/)
  if (min) return String(Number(min[1]) * 60)
  return null
}

function firstPart(item) {
  const parts = item?.prescription?.parts
  return Array.isArray(parts) && parts.length ? parts[0] : null
}

function formatSets(part) {
  if (!part || part.sets == null) return null
  return String(part.sets)
}

function formatReps(part) {
  if (!part) return null
  if (part.reps != null) {
    if (part.per === 'side') return `${part.reps}/side`
    if (part.per === 'leg') return `${part.reps}/leg`
    return String(part.reps)
  }
  if (part.duration_s != null) return `${part.duration_s}s`
  if (part.distance_yd != null) return `${part.distance_yd} yd`
  if (part.distance_m != null) return `${part.distance_m} m`
  return null
}

function formatWeightPercent(part) {
  if (!part || part.load_pct == null) return null
  return String(part.load_pct)
}

function eachSide(part) {
  return part?.per === 'side' || part?.per === 'leg'
}

function rpeFromRir(part) {
  if (part?.rir == null) return null
  // Rough RIR → RPE: RPE ≈ 10 − RIR
  const rpe = 10 - Number(part.rir)
  if (!Number.isFinite(rpe)) return null
  return String(rpe)
}

function parseAttemptCount(value, fallback = 1) {
  if (value == null) return fallback
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.max(1, Math.round(value))
  }
  const text = String(value)
  const range = text.match(/(\d+)\s*[–-]\s*(\d+)/)
  if (range) return Math.max(1, Number(range[2]))
  const single = text.match(/(\d+)/)
  if (single) return Math.max(1, Number(single[1]))
  return fallback
}

function makePrescription(sets, reps, extra = '') {
  const raw = `${sets}×${reps}${extra ? ` ${extra}` : ''}`.trim()
  return {
    raw,
    parts: [{ text: raw, sets, reps: String(reps) }],
  }
}

function buildTestRowsFromProtocol(item, test) {
  const protocol = test?.protocol
  const exerciseBase = test?.name || item.exercise
  const rows = []

  if (!protocol) {
    // Body metrics / scan — still give a loggable set row
    rows.push({
      exercise: exerciseBase,
      slot: item.slot || null,
      rest: item.rest || null,
      notes: Array.isArray(test?.fields)
        ? `Record: ${test.fields.join(', ')}`
        : item.notes || null,
      prescription: makePrescription(1, 1, 'record'),
      exercise_block: 'main_lift',
      rep_mode: 'reps',
      trackTime: false,
    })
    return rows
  }

  if (protocol.type === '1rm_ramp') {
    const steps = protocol.steps || []
    steps.forEach((step, index) => {
      const sets = parseAttemptCount(step.attempts, 1)
      const reps = String(step.reps || '1')
      const loadBits = []
      if (step.load) loadBits.push(String(step.load))
      if (step.load_pct_of_estimated_max) {
        loadBits.push(`@ ${step.load_pct_of_estimated_max}% est. max`)
      }
      if (step.increase_between_attempts) {
        loadBits.push(String(step.increase_between_attempts))
      }
      const isLast = index === steps.length - 1
      rows.push({
        exercise: `${exerciseBase}: ${step.label || `Step ${step.step || index + 1}`}`,
        slot: item.slot || null,
        rest: step.rest || item.rest || null,
        notes: [protocol.note, test?.note].filter(Boolean).join(' · ') || null,
        prescription: makePrescription(
          sets,
          reps,
          loadBits.length ? `(${loadBits.join('; ')})` : '',
        ),
        exercise_block: isLast ? 'main_lift' : 'warmup',
        rep_mode: 'reps',
        trackTime: false,
        weight_percent:
          typeof step.load_pct_of_estimated_max === 'number'
            ? String(step.load_pct_of_estimated_max)
            : typeof step.load_pct_of_estimated_max === 'string' &&
                /^\d+(\.\d+)?$/.test(step.load_pct_of_estimated_max)
              ? step.load_pct_of_estimated_max
              : null,
      })
    })
    return rows
  }

  if (protocol.type === 'rm_test') {
    const sets = parseAttemptCount(protocol.attempts, 4)
    const reps = String(protocol.target_reps || 1)
    rows.push({
      exercise: exerciseBase,
      slot: item.slot || null,
      rest: item.rest || null,
      notes: [protocol.note, test?.note].filter(Boolean).join(' · ') || null,
      prescription: makePrescription(sets, reps),
      exercise_block: 'main_lift',
      rep_mode: 'reps',
      trackTime: false,
    })
    return rows
  }

  if (protocol.type === 'field') {
    let sets = 1
    let reps = '1'
    let extra = ''
    let repMode = 'reps'
    let trackTime = false

    if (protocol.practice != null || protocol.scored != null) {
      const practice = Number(protocol.practice) || 0
      const scored = Number(protocol.scored) || 0
      sets = Math.max(1, practice + scored)
      reps = '1'
      extra = `(${practice} practice + ${scored} scored)`
    } else if (protocol.submax != null || protocol.timed != null) {
      const submax = Number(protocol.submax) || 0
      const timed = Number(protocol.timed) || 0
      sets = Math.max(1, submax + timed)
      reps = '1'
      extra = `(${submax} submax + ${timed} timed)`
      trackTime = true
    } else if (protocol.attempts != null) {
      sets = parseAttemptCount(protocol.attempts, 3)
      reps = '1'
      extra = protocol.score ? `(${protocol.score})` : `(${sets} attempts)`
    } else if (protocol.duration_s != null) {
      sets = 1
      reps = String(protocol.duration_s)
      extra = 'AMRAP'
      repMode = 'time'
      trackTime = true
    } else if (/amrap|failure/i.test(String(protocol.note || item.exercise || ''))) {
      sets = 1
      reps = 'AMRAP'
      extra = ''
    } else {
      sets = 1
      reps = '1'
      extra = protocol.note ? `(${protocol.note})` : ''
      if (/time|mile|hr/i.test(String(item.exercise || test?.name || ''))) {
        trackTime = true
      }
    }

    rows.push({
      exercise: exerciseBase,
      slot: item.slot || null,
      rest: protocol.rest || item.rest || null,
      notes: [protocol.note, protocol.week23_26_apex_rules, test?.note]
        .filter(Boolean)
        .join(' · ') || null,
      prescription: makePrescription(sets, reps, extra),
      exercise_block: 'main_lift',
      rep_mode: repMode,
      trackTime,
    })
    return rows
  }

  rows.push({
    exercise: exerciseBase,
    slot: item.slot || null,
    rest: item.rest || null,
    notes: protocol.note || test?.note || null,
    prescription: makePrescription(1, 1),
    exercise_block: 'main_lift',
    rep_mode: 'reps',
    trackTime: false,
  })
  return rows
}

function expandSegmentItems(items, testsById) {
  const expanded = []
  for (const item of items || []) {
    const refs = Array.isArray(item.protocol_refs)
      ? item.protocol_refs
      : item.protocol_ref
        ? [item.protocol_ref]
        : item.test_id
          ? [item.test_id]
          : []

    const isTestLike =
      refs.length > 0 || (!item.prescription && /test|1rm|3rm|5rm|amrap|time trial/i.test(item.exercise || ''))

    if (!isTestLike || !refs.length) {
      // Non-protocol item: keep as-is, but ensure bare test-like strings still get a set row
      if (!item.prescription && /rest/i.test(item.exercise || '')) {
        expanded.push({
          exercise: item.exercise,
          slot: item.slot || null,
          rest: item.rest || null,
          notes: item.notes || null,
          prescription: makePrescription(1, 1, 'rest'),
          exercise_block: 'cooldown',
          rep_mode: 'time',
          trackTime: true,
        })
      } else {
        expanded.push(item)
      }
      continue
    }

    for (const ref of refs) {
      const test = testsById.get(ref)
      if (!test) {
        expanded.push({
          exercise: item.exercise,
          slot: item.slot || null,
          rest: item.rest || null,
          notes: `Missing protocol: ${ref}`,
          prescription: makePrescription(1, 1),
          exercise_block: 'main_lift',
          rep_mode: 'reps',
          trackTime: false,
        })
        continue
      }
      expanded.push(...buildTestRowsFromProtocol(item, test))
    }
  }
  return expanded
}

function baseExerciseName(raw) {
  const cleaned = String(raw || '')
    .replace(/^\d+[a-z]\.\s*/i, '')
    .trim()
  const key = cleaned.toLowerCase()
  if (EXERCISE_ALIASES[key]) return EXERCISE_ALIASES[key]
  // Strip trailing prescription-like suffixes for matching, keep display as cleaned
  return cleaned.slice(0, 120)
}

function workoutNameForSegment(session, segment, multi) {
  if (!multi) return session.name
  return segment.title || `${session.name} (${segment.kind})`
}

function segmentNotes(week, session, segment) {
  const bits = [
    `Week ${week.week}`,
    week.block ? `Block: ${week.block}` : null,
    week.phase ? `Phase: ${week.phase}` : null,
    segment.location ? `Location: ${segment.location}` : null,
    segment.kind ? `Kind: ${segment.kind}` : null,
    week.focus ? `Focus: ${week.focus}` : null,
  ].filter(Boolean)
  return bits.join(' · ')
}

function itemPrescription(item) {
  const raw = item?.prescription?.raw
  if (raw) return String(raw).slice(0, 500)
  return null
}

function itemNotes(item, part) {
  const bits = []
  if (item?.notes) bits.push(String(item.notes))
  if (part?.load_basis) bits.push(`Load basis: ${part.load_basis}`)
  if (part?.load_note) bits.push(String(part.load_note))
  if (part?.rir != null) bits.push(`RIR ${part.rir}`)
  return bits.length ? bits.join(' · ').slice(0, 1000) : null
}

function supersetGroupFromSlot(slot) {
  if (!slot || typeof slot !== 'string') return null
  const m = slot.match(/^(\d+)([a-z])$/i)
  if (!m) return null
  return m[2].toUpperCase()
}

function normalizeName(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

async function loadExerciseIndex(admin, coachId) {
  const { data, error } = await admin
    .from('exercises')
    .select('id, name, status')
    .eq('coach_id', coachId)
  if (error) throw error
  const byNormalized = new Map()
  for (const row of data || []) {
    byNormalized.set(normalizeName(row.name), row)
  }
  return byNormalized
}

async function resolveExercise(admin, coachId, index, cache, createdNames, rawName) {
  const name = baseExerciseName(rawName)
  const key = normalizeName(name)
  if (cache.has(key)) return cache.get(key)

  const hit = index.get(key)
  if (hit) {
    cache.set(key, hit.id)
    return hit.id
  }

  const { data: created, error: createError } = await admin
    .from('exercises')
    .insert({
      coach_id: coachId,
      name,
      source: 'custom',
      status: 'active',
      muscle_group: null,
      equipment: null,
    })
    .select('id')
    .single()

  if (createError) throw createError
  index.set(key, { id: created.id, name, status: 'active' })
  cache.set(key, created.id)
  createdNames.push(name)
  return created.id
}

async function main() {
  const url = requireEnv('NEXT_PUBLIC_SUPABASE_URL')
  const serviceKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY')
  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const program = JSON.parse(readFileSync(PROGRAM_JSON, 'utf8'))
  const programName =
    program?.meta?.program_name ||
    program?.name ||
    '26-week APEX + flag football macrocycle'
  const startDate = program?.meta?.start_date || program?.start_date
  const endDate = program?.meta?.end_date || program?.end_date
  const durationWeeks = program?.meta?.duration_weeks || program?.weeks?.length || 26
  const description = [
    program?.meta?.subtitle,
    `${durationWeeks}-week macrocycle.`,
    program?.athlete?.name ? `Built for ${program.athlete.name}.` : null,
    startDate && endDate ? `Calendar ${startDate} → ${endDate}.` : null,
    'Import from december-apex-program.json. Test protocols expand into set/rep rows. Re-run to refresh.',
  ]
    .filter(Boolean)
    .join(' ')

  const testsById = new Map((program.tests || []).map((t) => [t.id, t]))

  // Resolve coach from existing library program (same owner as Kai 8-week) or --coach-id=
  const coachIdArg = argValue('--coach-id')
  let coachId = coachIdArg
  let coachLabel = coachIdArg ? `coach-id ${coachIdArg}` : null

  if (!coachId) {
    const { data: seedProgram, error: seedError } = await admin
      .from('programs')
      .select('id, coach_id, name')
      .ilike('name', '%8-Week Training Calendar%')
      .limit(1)
      .maybeSingle()
    if (seedError) throw seedError
    if (seedProgram?.coach_id) {
      coachId = seedProgram.coach_id
      coachLabel = `owner of "${seedProgram.name}"`
    }
  }

  if (!coachId) {
    const { data: selfClient, error: selfError } = await admin
      .from('clients')
      .select('id, full_name, coach_id, is_coach_self')
      .eq('is_coach_self', true)
      .limit(1)
      .maybeSingle()
    if (selfError) throw selfError
    if (selfClient?.coach_id) {
      coachId = selfClient.coach_id
      coachLabel = `coach_self client ${selfClient.full_name}`
    }
  }

  if (!coachId) {
    const { data: kai, error: kaiError } = await admin
      .from('clients')
      .select('id, full_name, coach_id')
      .ilike('full_name', '%Kai%')
      .limit(1)
      .maybeSingle()
    if (kaiError) throw kaiError
    if (kai?.coach_id) {
      coachId = kai.coach_id
      coachLabel = `via client ${kai.full_name}`
    }
  }

  if (!coachId) throw new Error('Could not resolve coach_id (pass --coach-id=...)')

  const { data: profile } = await admin
    .from('profiles')
    .select('id, full_name, role')
    .eq('id', coachId)
    .maybeSingle()
  if (profile) {
    coachLabel = `${profile.full_name || profile.id} (${profile.role}) via ${coachLabel}`
  }

  console.log(`Coach: ${coachLabel} (${coachId})`)
  console.log(`Program: ${programName}`)

  const { data: existingProgram, error: findError } = await admin
    .from('programs')
    .select('id, name')
    .eq('coach_id', coachId)
    .eq('name', programName)
    .maybeSingle()
  if (findError) throw findError

  let programId = existingProgram?.id || null
  if (programId) {
    console.log(`Updating existing program ${programId}`)
    const { error } = await admin
      .from('programs')
      .update({
        description,
        status: 'active',
        updated_at: new Date().toISOString(),
      })
      .eq('id', programId)
    if (error) throw error

    const { data: oldWorkouts, error: oldError } = await admin
      .from('program_scheduled_workouts')
      .select('id')
      .eq('program_id', programId)
    if (oldError) throw oldError
    const oldIds = (oldWorkouts || []).map((w) => w.id)
    if (oldIds.length) {
      for (let i = 0; i < oldIds.length; i += 100) {
        const chunk = oldIds.slice(i, i + 100)
        const { error: delEx } = await admin
          .from('program_scheduled_workout_exercises')
          .delete()
          .in('program_scheduled_workout_id', chunk)
        if (delEx) throw delEx
      }
      const { error: delW } = await admin
        .from('program_scheduled_workouts')
        .delete()
        .eq('program_id', programId)
      if (delW) throw delW
    }
  } else {
    const { data: created, error } = await admin
      .from('programs')
      .insert({
        coach_id: coachId,
        name: programName,
        description,
        status: 'active',
      })
      .select('id')
      .single()
    if (error) throw error
    programId = created.id
    console.log(`Created program ${programId}`)
  }

  const exerciseIndex = await loadExerciseIndex(admin, coachId)
  const exerciseCache = new Map()
  const createdExerciseNames = []
  let workoutCount = 0
  let exerciseCount = 0
  let skippedOff = 0

  for (const week of program.weeks || []) {
    for (const session of week.sessions || []) {
      const segments = (session.segments || []).filter(
        (s) => Array.isArray(s.items) && s.items.length > 0,
      )
      if (!segments.length) {
        skippedOff += 1
        continue
      }

      const offset = dayOffset(week.week, session.day)
      const multi = segments.length > 1

      for (const segment of segments) {
        const name = workoutNameForSegment(session, segment, multi)
        const notes = segmentNotes(week, session, segment)

        const { data: workout, error: workoutError } = await admin
          .from('program_scheduled_workouts')
          .insert({
            coach_id: coachId,
            program_id: programId,
            day_offset: offset,
            name,
            notes,
          })
          .select('id')
          .single()
        if (workoutError) throw workoutError
        workoutCount += 1

        const rows = []
        let sort = 0
        const expandedItems = expandSegmentItems(segment.items || [], testsById)
        for (const item of expandedItems) {
          const part = firstPart(item)
          const exerciseId = await resolveExercise(
            admin,
            coachId,
            exerciseIndex,
            exerciseCache,
            createdExerciseNames,
            item.exercise,
          )
          const trackTime = Boolean(item.trackTime)
          rows.push({
            program_scheduled_workout_id: workout.id,
            exercise_id: exerciseId,
            sort_order: sort++,
            sets: formatSets(part),
            reps: formatReps(part),
            prescription: itemPrescription(item),
            rest_seconds: parseRestSeconds(item.rest),
            weight_percent: item.weight_percent || formatWeightPercent(part),
            each_side: eachSide(part),
            rpe_target: rpeFromRir(part),
            workout_notes: itemNotes(item, part),
            exercise_block:
              item.exercise_block || KIND_TO_BLOCK[segment.kind] || null,
            superset_group: supersetGroupFromSlot(item.slot),
            rep_mode: item.rep_mode || 'reps',
            tracking_options: {
              // Default logging: weight + reps (not completion-only)
              completionLift: false,
              bodyweight: false,
              coachCompletes: false,
              disablePrTracking: false,
              forcePrUpdate: false,
              trackBarSpeed: false,
              trackPeakPower: false,
              trackTime,
              trackReps: true,
              trackVolume: true,
              autoProgressLoad: false,
            },
          })
        }

        if (rows.length) {
          const { error: exError } = await admin
            .from('program_scheduled_workout_exercises')
            .insert(rows)
          if (exError) throw exError
          exerciseCount += rows.length
        }
      }
    }
  }

  console.log(
    JSON.stringify(
      {
        programId,
        programName,
        workouts: workoutCount,
        exercises: exerciseCount,
        uniqueExercisesResolved: exerciseCache.size,
        createdExercises: createdExerciseNames.length,
        skippedEmptySessions: skippedOff,
        durationWeeks,
        testsExpanded: testsById.size,
      },
      null,
      2,
    ),
  )
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
