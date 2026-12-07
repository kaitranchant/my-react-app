/**
 * Create "Felicia Kmetz Fat Loss 6-Day November 2026" from the wrestling
 * fat-loss plan (3 meals/day, no snacks) and copy meals into the library.
 *
 * Run: node scripts/import-felicia-meal-plan-nov-2026.mjs
 */
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

import { createClient } from '@supabase/supabase-js'

import loadEnvLocal from './load-env-local.mjs'

loadEnvLocal()

const __dirname = dirname(fileURLToPath(import.meta.url))
const MEAL_PLAN_NAME = 'Felicia Kmetz Fat Loss 6-Day November 2026'
const CLIENT_NAME = 'Felicia Kmetz'
const MEAL_PLAN_DESCRIPTION =
  '6-day modest fat-loss plan for a 15-year-old wrestler (~1,850 kcal · ~130g P · ~195g C · ~62g F). Egg-free Dec 7 update, portions sized for her plate. Three meals, no snacks. Batch-cook Sunday, reheat for school. No mushrooms, cottage cheese, spinach, raw onion, beans, beets, Brussels sprouts, cabbage, olives, blue cheese, jalapeños, heavy spice, or egg. Onion is cooked only.'

const NUTRITION_TARGETS = {
  calories_kcal: 1850,
  protein_g: 130,
  carbs_g: 195,
  fat_g: 62,
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '')
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!url || !serviceKey) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.')
  process.exit(1)
}

const catalog = JSON.parse(
  readFileSync(resolve(__dirname, '../data/foods.json'), 'utf8')
)

function roundMacro(value) {
  return Math.round(value * 10) / 10
}

function scaleFoodMacros(per100g, quantityG) {
  const factor = quantityG / 100
  return {
    caloriesKcal: roundMacro(per100g.caloriesKcal * factor),
    proteinG: roundMacro(per100g.proteinG * factor),
    carbsG: roundMacro(per100g.carbsG * factor),
    fatG: roundMacro(per100g.fatG * factor),
  }
}

function usdaFood(id, quantityG) {
  const food = catalog.find((entry) => entry.id === id)
  if (!food) {
    throw new Error(`USDA food not found: ${id}`)
  }
  const scaled = scaleFoodMacros(food.per100g, quantityG)
  return {
    source: 'usda',
    external_id: food.id,
    food_name: food.name,
    quantity_g: quantityG,
    calories_kcal: scaled.caloriesKcal,
    protein_g: scaled.proteinG,
    carbs_g: scaled.carbsG,
    fat_g: scaled.fatG,
  }
}

function customFood(name, quantityG, macros) {
  return {
    source: 'custom',
    external_id: null,
    food_name: name,
    quantity_g: quantityG,
    calories_kcal: macros.caloriesKcal,
    protein_g: macros.proteinG,
    carbs_g: macros.carbsG,
    fat_g: macros.fatG,
  }
}

function sumFoodMacros(foods) {
  return foods.reduce(
    (acc, food) => ({
      calories_kcal: roundMacro(acc.calories_kcal + food.calories_kcal),
      protein_g: roundMacro(acc.protein_g + food.protein_g),
      carbs_g: roundMacro(acc.carbs_g + food.carbs_g),
      fat_g: roundMacro(acc.fat_g + food.fat_g),
    }),
    { calories_kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }
  )
}

function roundQty(n) {
  return Math.round(Number(n) * 100) / 100
}

function foodFingerprint(foods) {
  return [...foods]
    .map((f) =>
      [
        f.source ?? 'custom',
        f.external_id ?? '',
        String(f.food_name ?? '')
          .trim()
          .toLowerCase(),
        roundQty(f.quantity_g ?? 0),
      ].join('|')
    )
    .sort()
    .join('||')
}

function mealFingerprint(meal, foods) {
  return [
    meal.meal_type ?? 'other',
    Math.round(Number(meal.calories_kcal ?? 0)),
    Math.round(Number(meal.protein_g ?? 0)),
    Math.round(Number(meal.carbs_g ?? 0)),
    Math.round(Number(meal.fat_g ?? 0)),
    foodFingerprint(foods),
  ].join('::')
}

const mixedBerries = [
  usdaFood('171711', 40), // blueberries, raw
  usdaFood('167762', 40), // strawberries, raw
  usdaFood('167755', 40), // raspberries, raw
]

const wheyScoop = customFood('Whey protein powder, vanilla', 30, {
  caloriesKcal: 120,
  proteinG: 24,
  carbsG: 3,
  fatG: 1.5,
})

const soyGingerSauce = customFood('Soy-ginger sauce', 15, {
  caloriesKcal: 22,
  proteinG: 1.1,
  carbsG: 3,
  fatG: 0.6,
})

const soyGarlicSauce = customFood('Soy-garlic sauce', 15, {
  caloriesKcal: 19,
  proteinG: 1.2,
  carbsG: 2.2,
  fatG: 0.4,
})

const mealPlanDays = [
  {
    label: 'Day 1 — Teriyaki Chicken',
    notes: null,
    meals: [
      {
        meal_type: 'breakfast',
        name: 'Yogurt, Granola & Berries',
        sort_order: 0,
        foods: [
          usdaFood('330137', 240),
          usdaFood('173892', 40),
          ...mixedBerries,
          usdaFood('169640', 12),
          usdaFood('174266', 12),
        ],
      },
      {
        meal_type: 'lunch',
        name: 'Teriyaki Chicken Rice Bowl',
        sort_order: 1,
        foods: [
          usdaFood('171534', 160),
          usdaFood('168878', 220),
          usdaFood('170394', 40),
          usdaFood('170420', 40),
          usdaFood('169999', 40),
          usdaFood('172890', 25), // reduced-sodium teriyaki
          usdaFood('171016', 6),
        ],
      },
      {
        meal_type: 'dinner',
        name: 'Chicken Thigh, Sweet Potato & Broccoli',
        sort_order: 2,
        foods: [
          usdaFood('172388', 140),
          usdaFood('168483', 210),
          usdaFood('169967', 120),
          usdaFood('171413', 8),
        ],
      },
    ],
  },
  {
    label: 'Day 2 — Soup',
    notes: null,
    meals: [
      {
        meal_type: 'breakfast',
        name: 'Overnight Oats',
        sort_order: 0,
        foods: [
          usdaFood('2346396', 55),
          usdaFood('171267', 120),
          usdaFood('330137', 120),
          usdaFood('170554', 8),
          usdaFood('173944', 100),
          usdaFood('169640', 8),
        ],
      },
      {
        meal_type: 'lunch',
        name: 'Chicken & Vegetable Soup',
        sort_order: 1,
        foods: [
          usdaFood('171534', 120),
          usdaFood('170394', 80),
          usdaFood('169291', 80),
          usdaFood('170440', 120),
          usdaFood('169988', 40),
          usdaFood('171413', 8),
          usdaFood('328637', 15),
          usdaFood('172794', 50),
        ],
      },
      {
        meal_type: 'dinner',
        name: 'Sirloin, Rice & Broccoli',
        sort_order: 2,
        foods: [
          usdaFood('173061', 145),
          usdaFood('168878', 220),
          usdaFood('169967', 120),
          usdaFood('171705', 40),
          soyGingerSauce,
          usdaFood('171016', 4),
        ],
      },
    ],
  },
  {
    label: 'Day 3 — Pasta',
    notes: null,
    meals: [
      {
        meal_type: 'breakfast',
        name: 'Turkey Sausage & Veggie Wrap',
        sort_order: 0,
        foods: [
          usdaFood('172851', 80),
          usdaFood('2258590', 40),
          usdaFood('169291', 40),
          usdaFood('328637', 15),
          usdaFood('174081', 55),
          usdaFood('173944', 100),
        ],
      },
      {
        meal_type: 'lunch',
        name: 'Chicken Pasta Salad',
        sort_order: 1,
        foods: [
          usdaFood('171534', 130),
          usdaFood('168910', 195),
          usdaFood('170457', 80),
          usdaFood('168409', 80),
          usdaFood('173431', 15),
          usdaFood('171413', 8),
          usdaFood('172241', 5),
        ],
      },
      {
        meal_type: 'dinner',
        name: 'Salmon, Rice & Asparagus',
        sort_order: 2,
        foods: [
          usdaFood('175168', 140),
          usdaFood('168878', 200),
          usdaFood('168390', 120),
          usdaFood('171413', 6),
          usdaFood('167746', 10),
        ],
      },
    ],
  },
  {
    label: 'Day 4 — Burrito Bowl',
    notes: null,
    meals: [
      {
        meal_type: 'breakfast',
        name: 'Yogurt, Granola & Strawberries',
        sort_order: 0,
        foods: [
          usdaFood('330137', 240),
          usdaFood('173892', 32),
          usdaFood('167762', 120),
          usdaFood('169640', 12),
          usdaFood('170554', 8),
        ],
      },
      {
        meal_type: 'lunch',
        name: 'Ground Turkey Burrito Bowl',
        sort_order: 1,
        foods: [
          usdaFood('172851', 145),
          usdaFood('168878', 180),
          usdaFood('169999', 80),
          usdaFood('170110', 50),
          usdaFood('170001', 30),
          usdaFood('328637', 15),
          usdaFood('174524', 25),
          usdaFood('171705', 40),
        ],
      },
      {
        meal_type: 'dinner',
        name: 'Chicken Stir-Fry',
        sort_order: 2,
        foods: [
          usdaFood('171534', 130),
          usdaFood('168878', 200),
          usdaFood('169967', 65),
          usdaFood('170394', 50),
          usdaFood('170011', 50),
          soyGarlicSauce,
          usdaFood('171016', 6),
        ],
      },
    ],
  },
  {
    label: 'Day 5 — Comfort Food',
    notes: null,
    meals: [
      {
        meal_type: 'breakfast',
        name: 'Protein Oats',
        sort_order: 0,
        foods: [
          usdaFood('2346396', 55),
          wheyScoop,
          usdaFood('171267', 160),
          usdaFood('173944', 100),
          usdaFood('174266', 12),
        ],
      },
      {
        meal_type: 'lunch',
        name: 'Chicken & Rice Casserole',
        sort_order: 1,
        foods: [
          usdaFood('171534', 130),
          usdaFood('168878', 180),
          usdaFood('170394', 80),
          usdaFood('169988', 40),
          usdaFood('171267', 80),
          usdaFood('173430', 8),
          usdaFood('328637', 15),
          usdaFood('172794', 50),
        ],
      },
      {
        meal_type: 'dinner',
        name: 'Beef & Sweet Potato Skillet',
        sort_order: 2,
        foods: [
          usdaFood('174755', 145),
          usdaFood('168483', 180),
          usdaFood('170110', 60),
          usdaFood('169291', 60),
          usdaFood('171413', 8),
          usdaFood('328637', 12),
        ],
      },
    ],
  },
  {
    label: 'Day 6 — Sheet-Pan Fajitas',
    notes: null,
    meals: [
      {
        meal_type: 'breakfast',
        name: 'PB & Banana Bagel with Yogurt',
        sort_order: 0,
        foods: [
          usdaFood('167533', 80), // wheat bagel
          usdaFood('174266', 24),
          usdaFood('173944', 100),
          usdaFood('330137', 160),
        ],
      },
      {
        meal_type: 'lunch',
        name: 'Turkey Meatballs & Pasta',
        sort_order: 1,
        description:
          'Bind meatballs with milk-soaked breadcrumbs or Greek yogurt instead of egg.',
        foods: [
          usdaFood('172851', 145),
          usdaFood('168910', 180),
          usdaFood('171192', 100),
          usdaFood('173431', 12),
        ],
      },
      {
        meal_type: 'dinner',
        name: 'Sheet-Pan Chicken Fajitas',
        sort_order: 2,
        foods: [
          usdaFood('171534', 145),
          usdaFood('170110', 80),
          usdaFood('170428', 80),
          usdaFood('170001', 65),
          usdaFood('174081', 65),
          usdaFood('328637', 15),
          usdaFood('172243', 4),
          usdaFood('168155', 10),
        ],
      },
    ],
  },
]

const supabase = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})

const { data: client, error: clientError } = await supabase
  .from('clients')
  .select('id, coach_id, full_name')
  .ilike('full_name', `%${CLIENT_NAME}%`)
  .maybeSingle()

if (clientError || !client?.coach_id) {
  console.error('Could not find client:', clientError?.message ?? 'no row')
  process.exit(1)
}

const coachId = client.coach_id
console.log('Client', client.full_name, client.id)
console.log('Coach', coachId)

let mealPlanId
const { data: activeAssignment } = await supabase
  .from('meal_plan_assignments')
  .select('meal_plan_id')
  .eq('client_id', client.id)
  .eq('status', 'active')
  .order('updated_at', { ascending: false })
  .limit(1)
  .maybeSingle()

const { data: namedPlans } = await supabase
  .from('meal_plans')
  .select('id, name')
  .eq('coach_id', coachId)
  .ilike('name', '%Felicia Kmetz%6-Day%November 2026%')

const existingPlan =
  namedPlans?.find((plan) => plan.id === activeAssignment?.meal_plan_id) ??
  namedPlans?.find((plan) => plan.name === MEAL_PLAN_NAME) ??
  namedPlans?.[0] ??
  null

if (existingPlan) {
  mealPlanId = existingPlan.id
  console.log(`Updating existing meal plan ${mealPlanId}`)
  await supabase
    .from('meal_plans')
    .update({
      status: 'active',
      name: MEAL_PLAN_NAME,
      description: MEAL_PLAN_DESCRIPTION,
      client_id: null,
    })
    .eq('id', mealPlanId)
} else {
  const { data: inserted, error } = await supabase
    .from('meal_plans')
    .insert({
      coach_id: coachId,
      client_id: null,
      name: MEAL_PLAN_NAME,
      description: MEAL_PLAN_DESCRIPTION,
      status: 'active',
    })
    .select('id')
    .single()

  if (error) throw error
  mealPlanId = inserted.id
  console.log(`Created meal plan ${mealPlanId}`)
}

const { data: existingDays } = await supabase
  .from('meal_plan_days')
  .select('id')
  .eq('meal_plan_id', mealPlanId)

for (const day of existingDays ?? []) {
  const { data: meals } = await supabase
    .from('meal_plan_meals')
    .select('id')
    .eq('meal_plan_day_id', day.id)

  for (const meal of meals ?? []) {
    await supabase
      .from('meal_plan_meal_foods')
      .delete()
      .eq('meal_plan_meal_id', meal.id)
  }

  await supabase.from('meal_plan_meals').delete().eq('meal_plan_day_id', day.id)
  await supabase.from('meal_plan_days').delete().eq('id', day.id)
}

const insertedPlanMeals = []

for (const [dayIndex, day] of mealPlanDays.entries()) {
  const { data: insertedDay, error: dayError } = await supabase
    .from('meal_plan_days')
    .insert({
      meal_plan_id: mealPlanId,
      day_offset: dayIndex,
      label: day.label,
      notes: day.notes,
    })
    .select('id')
    .single()

  if (dayError) throw dayError

  for (const meal of day.meals) {
    const totals = sumFoodMacros(meal.foods)
    const { data: insertedMeal, error: mealError } = await supabase
      .from('meal_plan_meals')
      .insert({
        meal_plan_day_id: insertedDay.id,
        meal_type: meal.meal_type,
        name: meal.name,
        description: meal.description ?? null,
        sort_order: meal.sort_order,
        calories_kcal: totals.calories_kcal,
        protein_g: totals.protein_g,
        carbs_g: totals.carbs_g,
        fat_g: totals.fat_g,
      })
      .select('id')
      .single()

    if (mealError) throw mealError

    const foodRows = meal.foods.map((food, index) => ({
      meal_plan_meal_id: insertedMeal.id,
      sort_order: index,
      food_name: food.food_name,
      source: food.source,
      external_id: food.external_id,
      quantity_g: food.quantity_g,
      calories_kcal: food.calories_kcal,
      protein_g: food.protein_g,
      carbs_g: food.carbs_g,
      fat_g: food.fat_g,
    }))

    const { error: foodsError } = await supabase
      .from('meal_plan_meal_foods')
      .insert(foodRows)

    if (foodsError) throw foodsError

    insertedPlanMeals.push({
      name: meal.name,
      meal_type: meal.meal_type,
      description: meal.description ?? null,
      calories_kcal: totals.calories_kcal,
      protein_g: totals.protein_g,
      carbs_g: totals.carbs_g,
      fat_g: totals.fat_g,
      foods: foodRows,
    })
  }

  const dayTotals = sumFoodMacros(day.meals.flatMap((meal) => meal.foods))
  console.log(
    `${day.label}: ${dayTotals.calories_kcal} kcal · ${dayTotals.protein_g} P · ${dayTotals.fat_g} F · ${dayTotals.carbs_g} C`
  )
}

const { data: libraryMeals, error: libError } = await supabase
  .from('library_meals')
  .select(
    `
    id,
    name,
    meal_type,
    calories_kcal,
    protein_g,
    carbs_g,
    fat_g,
    foods:library_meal_foods(
      sort_order,
      food_name,
      source,
      external_id,
      quantity_g
    )
  `
  )
  .eq('coach_id', coachId)
  .neq('status', 'archived')

if (libError) throw libError

const existingFingerprints = new Set()
const existingByName = new Map()
for (const meal of libraryMeals ?? []) {
  existingFingerprints.add(mealFingerprint(meal, meal.foods ?? []))
  const key = String(meal.name ?? '')
    .trim()
    .toLowerCase()
  if (!existingByName.has(key)) existingByName.set(key, [])
  existingByName.get(key).push(meal)
}

const seenInPlan = new Set()
let skippedDupLibrary = 0
let skippedDupPlan = 0
let created = 0
const createdNames = []

for (const meal of insertedPlanMeals) {
  const foods = meal.foods ?? []
  const fp = mealFingerprint(meal, foods)

  if (seenInPlan.has(fp)) {
    skippedDupPlan++
    continue
  }
  seenInPlan.add(fp)

  if (existingFingerprints.has(fp)) {
    skippedDupLibrary++
    continue
  }

  const nameKey = String(meal.name ?? '')
    .trim()
    .toLowerCase()
  const nameMatches = existingByName.get(nameKey) ?? []
  const nameFoodMatch = nameMatches.some(
    (m) => foodFingerprint(m.foods ?? []) === foodFingerprint(foods)
  )
  if (nameFoodMatch) {
    skippedDupLibrary++
    continue
  }

  const { data: libraryMeal, error: insertError } = await supabase
    .from('library_meals')
    .insert({
      coach_id: coachId,
      name: meal.name,
      description: meal.description,
      meal_type: meal.meal_type,
      status: 'active',
      calories_kcal: meal.calories_kcal,
      protein_g: meal.protein_g,
      carbs_g: meal.carbs_g,
      fat_g: meal.fat_g,
    })
    .select('id')
    .single()

  if (insertError || !libraryMeal) {
    console.error('Failed to insert library meal', meal.name, insertError)
    process.exit(1)
  }

  if (foods.length > 0) {
    const { error: foodsError } = await supabase.from('library_meal_foods').insert(
      foods.map((food) => ({
        library_meal_id: libraryMeal.id,
        sort_order: food.sort_order,
        food_name: food.food_name,
        source: food.source,
        external_id: food.external_id,
        quantity_g: food.quantity_g,
        calories_kcal: food.calories_kcal,
        protein_g: food.protein_g,
        carbs_g: food.carbs_g,
        fat_g: food.fat_g,
      }))
    )
    if (foodsError) {
      await supabase.from('library_meals').delete().eq('id', libraryMeal.id)
      console.error('Failed foods for', meal.name, foodsError)
      process.exit(1)
    }
  }

  existingFingerprints.add(fp)
  created++
  createdNames.push(meal.name)
}

console.log(
  JSON.stringify(
    {
      plan: MEAL_PLAN_NAME,
      mealPlanId,
      planMeals: insertedPlanMeals.length,
      uniqueInPlan: seenInPlan.size,
      createdLibraryMeals: created,
      skippedAlreadyInLibrary: skippedDupLibrary,
      skippedDuplicateWithinPlan: skippedDupPlan,
      createdNames,
    },
    null,
    2
  )
)

const { data: existingProfile } = await supabase
  .from('client_nutrition_profiles')
  .select('client_id')
  .eq('client_id', client.id)
  .maybeSingle()

const profileExtras = {
  food_dislikes:
    'eggs, mushrooms, cottage cheese, spinach, raw onions, beans, beets, Brussels sprouts, cabbage, coleslaw, olives, blue cheese, jalapeños, very spicy food',
  favorite_foods: 'chicken, Greek yogurt, cooked and raw vegetables, soup, reheat-friendly meals',
  meal_frequency: '3 meals/day, no snacks',
  notes:
    '15-year-old wrestler. Egg-free plan. Modest deficit for fat loss while fueling practice and growth — not a rapid weight cut. Check energy, sleep, and mood weekly; add calories back if those dip. Bind turkey meatballs without egg.',
}

if (existingProfile) {
  const { error: targetError } = await supabase
    .from('client_nutrition_profiles')
    .update({
      ...NUTRITION_TARGETS,
      ...profileExtras,
    })
    .eq('client_id', client.id)
  if (targetError) throw targetError
} else {
  const { error: targetError } = await supabase
    .from('client_nutrition_profiles')
    .insert({
      client_id: client.id,
      coach_id: coachId,
      ...NUTRITION_TARGETS,
      ...profileExtras,
    })
  if (targetError) throw targetError
}

const { data: existingAssignment } = await supabase
  .from('meal_plan_assignments')
  .select('id')
  .eq('client_id', client.id)
  .eq('status', 'active')
  .maybeSingle()

if (existingAssignment) {
  const { error: assignError } = await supabase
    .from('meal_plan_assignments')
    .update({ meal_plan_id: mealPlanId })
    .eq('id', existingAssignment.id)
  if (assignError) throw assignError
  console.log('Updated her active meal plan assignment.')
} else {
  const { error: assignError } = await supabase
    .from('meal_plan_assignments')
    .insert({
      coach_id: coachId,
      client_id: client.id,
      meal_plan_id: mealPlanId,
      status: 'active',
    })
  if (assignError) throw assignError
  console.log('Assigned the plan to Felicia.')
}

console.log(
  `Set nutrition targets: ${NUTRITION_TARGETS.calories_kcal} kcal · ${NUTRITION_TARGETS.protein_g}g P · ${NUTRITION_TARGETS.fat_g}g F · ${NUTRITION_TARGETS.carbs_g}g C`
)
console.log(`\nDone. Meal plan: /library/meal-plans/${mealPlanId}`)
