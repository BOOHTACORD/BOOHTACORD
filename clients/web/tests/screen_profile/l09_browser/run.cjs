const assert = require('node:assert/strict')
const readline = require('node:readline')
const { setTimeout: sleep } = require('node:timers/promises')
const { createActors } = require('./actors.cjs')
const { readMedia, summarizeWindow } = require('./measure.cjs')

const input = readline.createInterface({ input: process.stdin })
const lines = input[Symbol.asyncIterator]()
const emit = row => console.log(JSON.stringify(row))
const now = () => performance.now()
const until = deadline => sleep(Math.max(0, deadline - now()))

async function transition(trial, state) {
  emit({ transition: { trial, state } })
  const ack = await lines.next()
  if (ack.done) throw new Error('Traffic controller closed before acknowledgement')
  const record = JSON.parse(ack.value)
  assert.equal(record.trial, trial)
  assert.equal(record.state, state)
  return record
}

async function measure(config, actors, seconds) {
  const start = now()
  const deadline = start + seconds * 1000
  const samples = []
  for (let next = start; next < deadline; next += 5000) {
    await until(next)
    if (now() >= deadline && samples.length) break
    samples.push(await readMedia(actors, config.sfu))
  }
  await until(deadline)
  samples.push(await readMedia(actors, config.sfu))
  const { sender, viewer, control } = config.schedule
  return { requestedSeconds: seconds, ...summarizeWindow(samples, actors, sender, viewer, control) }
}

function assertDelay(schedule, trial, baseline, impaired, recovery) {
  if (trial.axis !== 'delay') return
  const member = trial.direction === 'sender-uplink' ? schedule.sender : schedule.viewer
  const before = baseline.targets[member]
  const applied = impaired.targets[member]
  const control = impaired.targets[schedule.control]
  const recovered = recovery.targets[member]
  assert.ok([before, applied, control, recovered].every(Number.isFinite), 'missing actual RTT evidence')
  assert.ok(applied - before >= trial.rttMs * 0.5, 'selected path did not show the configured delay')
  assert.ok(applied - control >= trial.rttMs * 0.5, 'delay did not isolate the selected path')
  assert.ok(Math.abs(recovered - before) < 30, 'selected path did not return to baseline RTT')
}

async function run(config, actors) {
  const { schedule } = config
  await actors.connectAll()
  await actors.beginVoice(schedule.sender)
  const warmup = now()
  await until(warmup + schedule.phases.warmup * 1000)
  emit({ phase: 'warmup', actualSeconds: (now() - warmup) / 1000 })
  const ramp = now()
  const staggerMs = schedule.phases.ramp * 1000 / (actors.publishers.size + 2)
  for (const [index, publisher] of [...actors.publishers].entries()) {
    await until(ramp + index * staggerMs)
    await actors.publishScreen(publisher)
  }
  await actors.selectScreens()
  await until(ramp + schedule.phases.ramp * 1000)
  emit({ phase: 'ramp', actualSeconds: (now() - ramp) / 1000, publishers: actors.publishers.size })
  const steady = now()
  const baseline = await measure(config, actors, schedule.baselineSeconds)
  emit({ phase: 'baseline', measurement: baseline })
  for (const [trialIndex, trial] of schedule.trials.entries()) {
    await transition(trialIndex, 'apply')
    const impaired = await measure(config, actors, trial.appliedEndSeconds - trial.startSeconds)
    const network = await transition(trialIndex, 'remove')
    const recovery = await measure(config, actors, trial.recoveryEndSeconds - trial.appliedEndSeconds)
    emit({ phase: 'trial', trial: trialIndex, settings: trial, impaired, recovery, network })
    assertDelay(schedule, trial, baseline, impaired, recovery)
  }
  emit({ phase: 'steady', actualSeconds: (now() - steady) / 1000, trials: schedule.trials.length })
  const cooldown = await measure(config, actors, schedule.phases.cooldown)
  emit({ phase: 'cooldown', measurement: cooldown })
}

async function main() {
  const initial = await lines.next()
  if (initial.done) throw new Error('Missing isolated L09 configuration')
  const config = JSON.parse(initial.value)
  const actors = createActors({
    plan: config.plan, room: config.room, hosts: config.hosts, domains: config.schedule.domains,
  })
  try {
    await run(config, actors)
  } finally {
    await actors.close()
  }
  emit({ outcome: 'L09_BROWSER_PASS' })
}

main().catch(error => {
  console.error(error.message.replace(/wss?:\/\/[^\s]+/g, '[private signaling endpoint]'))
  process.exitCode = 1
}).finally(() => input.close())
