/**
 * Assign the 26-week APEX library program to Kai Tranchant and materialize
 * client calendar workouts from a start date.
 *
 * Usage:
 *   node --env-file=.env.local apps/next/scripts/assign-apex-program-to-kai.mjs
 *   node --env-file=.env.local apps/next/scripts/assign-apex-program-to-kai.mjs --start=2026-12-14
 */
import { createClient } from '@supabase/supabase-js'
import { loadEnvLocal } from './load-env-local.mjs'

loadEnvLocal(import.meta.url)

const PROGRAM_NAME = '26-week APEX + flag football macrocycle'
const CLIENT_NAME = 'Kai Tranchant'
const DEFAULT_START = '2026-12-14'

function argValue(flag) {
  const hit = process.argv.find((a) => a.startsWith(`${flag}=`))
  return hit ? hit.slice(flag.length + 1) : null
}

function requireEnv(name) {
  const value = process.env[name]
  if (!value) throw new Error(`Missing ${name}`)
  return value
}

function addDays(isoDate, offset) {
  const date = new Date(`${isoDate}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + offset)
  return date.toISOString().slice(0, 10)
}

async function main() {
  const startDate = argValue('--start') || DEFAULT_START
  const admin = createClient(
    requireEnv('NEXT_PUBLIC_SUPABASE_URL'),
    requireEnv('SUPABASE_SERVICE_ROLE_KEY'),
    { auth: { persistSession: false, autoRefreshToken: false } },
  )

  const { data: clients, error: clientError } = await admin
    .from('clients')
    .select('id, full_name, coach_id, is_coach_self')
    .ilike('full_name', `%${CLIENT_NAME}%`)
  if (clientError) throw clientError
  if (!clients?.length) throw new Error(`No client found for ${CLIENT_NAME}`)

  const client =
    clients.find((row) => row.is_coach_self) ??
    clients.find((row) => row.full_name === CLIENT_NAME) ??
    clients[0]

  const coachId = client.coach_id
  const clientId = client.id
  console.log(`Client ${client.full_name} (${clientId}), coach ${coachId}`)

  const { data: program, error: programError } = await admin
    .from('programs')
    .select('id, name')
    .eq('coach_id', coachId)
    .eq('name', PROGRAM_NAME)
    .maybeSingle()
  if (programError) throw programError
  if (!program) throw new Error(`Program not found: ${PROGRAM_NAME}`)
  console.log(`Program ${program.name} (${program.id})`)

  const { data: templateWorkouts, error: templateError } = await admin
    .from('program_scheduled_workouts')
    .select(
      `
      id,
      day_offset,
      name,
      notes,
      program_scheduled_workout_exercises (
        exercise_id,
        sort_order,
        sets,
        reps,
        prescription,
        rest_seconds,
        weight_percent,
        each_side,
        rpe_target,
        workout_notes,
        exercise_block,
        superset_group,
        rep_mode,
        tempo,
        tracking_options
      )
    `,
    )
    .eq('program_id', program.id)
    .order('day_offset', { ascending: true })
  if (templateError) throw templateError
  if (!templateWorkouts?.length) {
    throw new Error('Program has no scheduled workouts to assign')
  }

  const maxOffset = Math.max(...templateWorkouts.map((w) => w.day_offset))
  const endDate = addDays(startDate, maxOffset)

  const { data: previousAssignment } = await admin
    .from('program_assignments')
    .select('program_id, start_date')
    .eq('client_id', clientId)
    .eq('coach_id', coachId)
    .eq('status', 'active')
    .maybeSingle()

  if (previousAssignment?.program_id) {
    console.log(
      `Cancelling previous active assignment of ${previousAssignment.program_id} (start ${previousAssignment.start_date})`,
    )
  }

  const { error: cancelError } = await admin
    .from('program_assignments')
    .update({ status: 'cancelled' })
    .eq('client_id', clientId)
    .eq('coach_id', coachId)
    .eq('status', 'active')
  if (cancelError) throw cancelError

  // Clear previously materialized copies of this program in the target window
  const workoutNames = new Set(templateWorkouts.map((w) => w.name))
  const { data: existingClientWorkouts, error: existingError } = await admin
    .from('client_scheduled_workouts')
    .select('id, name, scheduled_date')
    .eq('client_id', clientId)
    .gte('scheduled_date', startDate)
    .lte('scheduled_date', endDate)
  if (existingError) throw existingError

  const idsToClear = (existingClientWorkouts || [])
    .filter((row) => workoutNames.has(row.name))
    .map((row) => row.id)

  if (idsToClear.length) {
    console.log(`Clearing ${idsToClear.length} existing matching calendar workouts…`)
    // Delete in chunks; exercises first in case cascade is not configured
    for (let i = 0; i < idsToClear.length; i += 100) {
      const chunk = idsToClear.slice(i, i + 100)
      const { error: delEx } = await admin
        .from('scheduled_workout_exercises')
        .delete()
        .in('scheduled_workout_id', chunk)
      if (delEx) throw delEx
      const { error: delW } = await admin
        .from('client_scheduled_workouts')
        .delete()
        .in('id', chunk)
      if (delW) throw delW
    }
  }

  const { error: assignError } = await admin.from('program_assignments').insert({
    coach_id: coachId,
    client_id: clientId,
    program_id: program.id,
    status: 'active',
    start_date: startDate,
  })
  if (assignError) throw assignError

  let scheduledCount = 0
  let exerciseCount = 0

  for (const workout of templateWorkouts) {
    const scheduledDate = addDays(startDate, workout.day_offset)
    const { data: clientWorkout, error: insertError } = await admin
      .from('client_scheduled_workouts')
      .insert({
        coach_id: coachId,
        client_id: clientId,
        scheduled_date: scheduledDate,
        name: workout.name,
        notes: workout.notes,
      })
      .select('id')
      .single()
    if (insertError) throw insertError

    const templateExercises = (
      workout.program_scheduled_workout_exercises || []
    ).slice()
    templateExercises.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))

    const rows = templateExercises.map((exercise, sortOrder) => ({
      scheduled_workout_id: clientWorkout.id,
      exercise_id: exercise.exercise_id,
      sort_order: exercise.sort_order ?? sortOrder,
      sets: exercise.sets,
      reps: exercise.reps,
      prescription: exercise.prescription,
      rest_seconds: exercise.rest_seconds,
      weight_percent: exercise.weight_percent,
      each_side: exercise.each_side ?? false,
      rpe_target: exercise.rpe_target,
      workout_notes: exercise.workout_notes,
      exercise_block: exercise.exercise_block,
      superset_group: exercise.superset_group,
      rep_mode: exercise.rep_mode || 'reps',
      tempo: exercise.tempo,
      tracking_options: exercise.tracking_options,
    }))

    if (rows.length) {
      const { error: exerciseError } = await admin
        .from('scheduled_workout_exercises')
        .insert(rows)
      if (exerciseError) throw exerciseError
      exerciseCount += rows.length
    }

    scheduledCount += 1
  }

  console.log(
    JSON.stringify(
      {
        client: client.full_name,
        program: program.name,
        startDate,
        endDate,
        workouts: scheduledCount,
        exercises: exerciseCount,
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
