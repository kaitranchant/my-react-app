# Build a training tracker from program.json

Read `program.json` (same folder) and build a workout-tracking feature in this app that loads the 26-week program, shows each day's workout, lets the athlete log what he actually did, and computes loads from his tracked 1RMs. Use the app's existing stack, auth and UI conventions. Don't invent a new framework.

## 1. What is in program.json

- `athlete`, `weekly_template`, `load_rules`, `aerobic_zones`: reference data and rules.
- `tests[]`: the 1RM, field and body tests. Each has an `id` that other records point to.
- `blocks[]`: the training blocks (0 = testing, 1–5 = blocks, 6 = taper and peak).
- `weeks[]`: 26 weeks. Each has `week`, `monday` (ISO date), `block`, `type`
  (`test | loaded | unload | unload_retest | overreach | taper | peak`) and 7 `sessions[]`.
- `sessions[]`: `day` (Mon–Sun), `name`, and `segments[]` (a Sunday "Off" session has none).
- `segments[]`: `kind` (`strength | speed | aerobic | circuit | mobility | test`), `title`,
  `location` (`gym` or `off-site`), optional `notes`, and `items[]`.
- `items[]`: `order`, `exercise`, optional `slot` (such as `1a`, `6b`), `category`
  (`strength | power | speed | aerobic | mobility`), optional `rest`, optional `test_id`, and
  `prescription` for lifting and drill items.
- `prescription`: `raw` (the exact text to display) and `parts[]`. Each part has `text` and, where it parses,
  `sets`, `reps` (a string such as `"10–12"` or `"AMRAP"`), `unit` (`yd`, `s`, `min`, `m`),
  `per` (`side`, `leg`), `load_pct`, and `rir`. `load_basis` names the tracked 1RM the percentage refers to.

Always show `prescription.raw`. Use the parsed fields to pre-fill set rows and compute loads. If a field is missing or a part doesn't parse, fall back to `raw` and let the athlete log free text.

## 2. Data model (adapt to the existing database)

- `program` (id, name, start_date, end_date)
- `program_week` (week, monday, block, type)
- `program_session` (week, day, name)
- `program_segment` (session, kind, title, location, notes)
- `program_item` (segment, order, slot, exercise, category, rest, test_id, prescription JSON)
- `one_rm` (lift key, value_lb, source `test | estimated | 2for2`, date). Lift keys are the `load_basis` values:
  `bench_press_1rm`, `tall_kneeling_ohp_1rm`, `weighted_pullup_1rm_system_mass`, `hang_power_clean_1rm`,
  `trap_bar_deadlift_1rm`, `front_squat_1rm`, `belt_squat_1rm`, `landmine_push_press_1rm`.
- `workout_log` (date, session, status `done | partial | skipped`, notes, body_weight)
- `set_log` (workout_log, item, set_number, reps, load_lb, rir, completed, notes)
- `test_result` (test_id, date, value, secondary values such as splits or peak HR)
- `body_metric` (date, weight_lb, smm_lb, body_fat_pct, resting_hr)
- `settings` (division `elite | open`, hr_max, resting_hr, bodyweight_lb)

Import `program.json` once into the program tables. Keep it re-runnable (upsert by week, day and item order).

## 3. Screens

1. **Today**: find the session for today's date (week = floor((today − start_date)/7) + 1) and show its segments in order. Each strength item shows the prescribed sets × reps, the computed load, rest time, and one set row per prescribed set with inputs for reps, load (pre-filled), RIR and a done checkbox. Show a rest timer that starts when a set is checked, using the item's `rest`.
2. **Week view**: Mon–Sun cards with status, block name, and a badge for `unload`, `unload_retest`, `overreach`, `taper`, `peak`.
3. **Program overview**: the 26 weeks grouped by block, with the unload, retest (week 11), dress rehearsal (week 23) and peak (week 26) markers.
4. **Tests**: enter the week 1 test results from `tests[]`, with the estimate formulas below. Show a history chart per lift.
5. **Progress**: per-lift estimated 1RM over time, weekly total sets per muscle group (optional), aerobic fixed-pace HR trend, InBody trend.
6. **Settings**: division (Elite uses Pull 405 lb and Push 225 lb; Open uses 315 and 185), HRmax, resting HR, bodyweight.

## 4. Load computation

- `load_lb = load_pct / 100 × one_rm[load_basis]`, rounded to the nearest 5 lb (2.5 lb for dumbbells).
- Weighted pull-up: `added_lb = load_pct/100 × (bodyweight + one_rm_added) − bodyweight`, where the stored 1RM is the added-load 1RM.
- Items with no `load_pct` (RIR-based accessories, plyos, drills) show no computed load. The athlete types the load he used.
- Trap bar jumps at "20–30% of the trap bar 1RM" and hex bar jump shrugs at "about 30%": compute from `trap_bar_deadlift_1rm` and show as a suggested range.
- Lifts with no stored 1RM yet (week 1): show the percentage and prompt the athlete to enter or test the 1RM.

## 5. 1RM estimates and progression rules

- 3RM → 1RM: load × 1.08. 5RM → 1RM: load × 1.15 (belt squat is a 5RM test).
- Weighted pull-up 3RM: apply the 1.08 factor to bodyweight + added load, then subtract bodyweight.
- Week 11 retest: save the new 1RMs. They drive all loads from week 12 on. If a lift tests lower than week 1, keep the higher value and apply a −2.5% adjustment to that lift's loads in week 12.
- **2-for-2 rule**: if the athlete beats the target reps by 2 or more on the last set in two consecutive sessions for the same lift, suggest raising that lift's working 1RM by 2.5% (upper body) or 5% (lower body) and ask him to confirm. Never change a 1RM silently.
- Mile pace: `pace_per_400 = mile_time × 0.249`. VO2max intervals run about 6–8% slower than mile pace, threshold about 15–20% slower. Show these on the aerobic items after a mile test exists.
- Karvonen zones: target HR = (HRmax − resting HR) × zone% + resting HR. Show the HR range next to Zone 2, Zone 4 and VO2max items once HRmax and resting HR are set.

## 6. Behaviour notes

- Week 11 `unload_retest` has Mon–Wed unload sessions, then test sessions Thu–Sat. Week 23's Saturday and week 26's Saturday are full APEX simulations: show the segment's ordered event list with a field to record each result.
- Test items have a `test_id`. Link them to the `tests[]` entry so results save to `test_result` and, for 1RMs, to `one_rm`.
- Off-site speed segments (`location: "off-site"`) are solo cone and sprint work. Give them simple log inputs (times, reps completed, notes).
- Circuit segments list exercises once; `notes` gives the rounds (for example "3 rounds"). Log rounds completed.
- Dates: week n's Monday is `monday`; each session date is `monday + index of day`.
- Don't hard-code exercises, loads or dates. Everything comes from `program.json` so the program can be edited and re-imported.

## 7. Acceptance checks

- Importing creates 26 weeks, each with 7 sessions (Sunday sessions have no segments).
- Week 9 Monday shows bench press 5×3 @ 85% with a computed load once `bench_press_1rm` is set.
- Week 1 shows test sessions; week 11 shows the retest; week 26 Saturday shows the APEX simulation order.
- Logging a set stores reps, load and RIR against the correct item and week.
- Entering a 3RM or 5RM test result stores the estimated 1RM and updates the computed loads.

## 8. Test protocols

Each entry in `tests[]` has a `protocol`. Test items in weeks 1, 11, 23, 25 and 26 point to it with `protocol_ref` (or `protocol_refs` for the combined Week 25 items).

- `type: "1rm_ramp"`: show a guided ramp. Compute each warm-up load from the athlete's estimated max (`load_pct_of_estimated_max`), then let him log up to 3-5 single attempts, each increasing by `increase_between_attempts`. Save the heaviest successful single as the 1RM.
- `type: "rm_test"`: the athlete works up to a `target_reps` max, and the app saves the estimated 1RM using the formula in `note`.
- `type: "field"`: log each attempt and save the best (or fastest for timed tests).
