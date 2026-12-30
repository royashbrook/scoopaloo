import QRCode from 'qrcode'
document.getElementById('game-files')?.addEventListener('click', event => {
  event.preventDefault()
  location.replace('/transfer.html')
})
import './style.css'
import {
  campaignCompleted,
  comboBonus,
  counterRunnerInterval,
  createGame,
  customerPatience,
  directSourceForItem,
  enterShop,
  endShift,
  goalMet,
  guidedIntro,
  helperInterval,
  introActive,
  leaveShop,
  nextDay,
  purchaseUpgrade,
  prepSeconds,
  retryShift,
  runFor,
  secondCounterBuilt,
  startShift,
  step,
  tipFor,
  upgradeOffer,
  upcomingOrders,
  type Customer,
  type GameState,
  type Point,
} from './engine'
import { Controls } from './input'
import { Renderer, visibleHelper } from './render'
import { loadSave, rescueUrl, storeSave } from './save'
import { ShiftUi, type UpgradeUiItem } from './shift-ui'
import type { GameSkin, SkinUpgrade } from './skin'
import skinData from './skins/ice-cream.json'
import { GameSound } from './sound'
import { backingSize, computeViewport, type Viewport } from './viewport'

declare global {
  interface Window {
    __scoopaloo: {
      snapshot: () => GameState
      movePlayer: (point: Point) => void
      stockCounter: (items: Record<string, number>) => void
      advance: (seconds: number, input?: Point) => void
      viewport: () => Viewport
      joystickOrigin: () => Point | null
      pause: (on: boolean) => void
      setTime: (seconds: number) => void
      atlasReady: () => boolean
      startShift: () => void
      retryShift: () => void
    }
  }
}

const found = document.querySelector<HTMLCanvasElement>('#game')
if (!found) throw new Error('game canvas missing')
const canvas: HTMLCanvasElement = found

const skin = skinData as GameSkin
const state = createGame(skin, loadSave(skin))
const FIRST_SHIFT_COACH = 'DRAG TO MOVE · WALK INTO DASHED RINGS TO PICK UP'
const coachOrigin = { x: state.player.x, y: state.player.y }
let coachStep: 'move' | 'ring' | null = state.rules.kind === 'campaign'
  && state.rules.level === 1
  && state.save.currentDay === 0
  && state.save.scoreChaseLevel === 0
  && state.save.lifetimeCash === 0
  && state.save.dayBestRevenue[0] === 0
  ? 'move' : null
let previousScoreChaseBest = state.save.scoreChaseBest
const sound = new GameSound()
canvas.addEventListener('pointerdown', () => sound.unlock(), { passive: true })
canvas.addEventListener('keydown', () => sound.unlock())

// The one current viewport (#13): rendering and input both read this object and
// nothing else, so a resize cannot leave the two disagreeing about the world.
function cssPixels(name: string): number {
  const value = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name))
  return Number.isFinite(value) ? Math.max(0, value) : 0
}

const PHONE_PLAY_RESERVE = 140
let safeBottomReserve = cssPixels('--safe-bottom')
const bottomReserve = (): number => safeBottomReserve
  + (innerWidth <= 599 && state.phase === 'playing' ? PHONE_PLAY_RESERVE : 0)
let viewportBottomReserve = bottomReserve()
let viewport = computeViewport(
  innerWidth,
  innerHeight,
  devicePixelRatio,
  viewportBottomReserve,
  state.player.x,
)
function fitViewport(): void {
  safeBottomReserve = cssPixels('--safe-bottom')
  viewportBottomReserve = bottomReserve()
  viewport = computeViewport(
    innerWidth,
    innerHeight,
    devicePixelRatio,
    viewportBottomReserve,
    state.player.x,
    viewport.originX,
  )
  const backing = backingSize(viewport)
  if (canvas.width !== backing.width) canvas.width = backing.width
  if (canvas.height !== backing.height) canvas.height = backing.height
}
fitViewport()
addEventListener('resize', fitViewport)
new ResizeObserver(fitViewport).observe(document.body)

const controls = new Controls(canvas, () => viewport)
const renderer = new Renderer(canvas, skin)
const shiftRoot = document.querySelector<HTMLElement>('#shift-ui')
if (!shiftRoot) throw new Error('shift UI missing')
const bottomNav = document.querySelector<HTMLElement>('#bottom-nav')
const playButton = document.querySelector<HTMLButtonElement>('#play-button')
const storeButton = document.querySelector<HTMLButtonElement>('#store-button')
const saveButton = document.querySelector<HTMLButtonElement>('#save-button')
const aboutButton = document.querySelector<HTMLButtonElement>('#about-button')
const soundButton = document.querySelector<HTMLButtonElement>('#sound-button')

// Player pause owns the visible dialog. Debug pause stays separate so evidence
// captures can stop simulation without changing the player-facing UI.
let debugPaused = false
let playerPaused = false
function setPlayerPaused(on: boolean): void {
  playerPaused = on && state.phase === 'playing'
  controls.reset()
}

// entering the shift waits for the world's sprites (#70): pressing play during a
// slow first load used to drop the kid into an empty room with no player, no
// machines, and no customer, which reads as broken. the renderer's ready promise
// settles on failure or after 15s, so this can delay play, never deny it.
let shiftPending = false
const beginShift = (): void => {
  if (shiftPending) return
  setPlayerPaused(false)
  sound.unlock()
  shiftPending = true
  shiftRoot.dataset.pending = '1'
  void renderer.ready.then(() => {
    shiftPending = false
    delete shiftRoot.dataset.pending
    if (state.phase !== 'ready') return
    previousScoreChaseBest = state.save.scoreChaseBest
    startShift(state)
    sound.play('start')
  })
}
const replayShift = (): void => {
  setPlayerPaused(false)
  sound.unlock()
  if (retryShift(state)) {
    previousScoreChaseBest = state.save.scoreChaseBest
    sound.play('start')
    storeSave(state.save)
  }
}
const openShop = (): void => { enterShop(state) }
const closeShop = (): void => { leaveShop(state) }

const shiftUi = new ShiftUi(shiftRoot, {
  start: beginShift,
  retry: replayShift,
  shop: openShop,
  back: closeShop,
  next: () => {
    sound.unlock()
    if (nextDay(state)) {
      previousScoreChaseBest = state.save.scoreChaseBest
      sound.play('next')
      storeSave(state.save)
    }
  },
  buy: id => {
    sound.unlock()
    if (purchaseUpgrade(state, id)) {
      sound.play('buy')
      storeSave(state.save)
    }
  },
  pause: setPlayerPaused,
  end: () => {
    if (playerPaused && endShift(state)) {
      setPlayerPaused(false)
      storeSave(state.save)
    }
  },
  save: () => saveButton?.click(),
  sound: () => soundButton?.click(),
})
canvas.setAttribute('aria-label', 'Scoopaloo ice cream stand game. Drag anywhere to move, or use W A S D or arrow keys. Walk into dashed rings to pick up and use stations automatically. Stay at prep until an order is finished.')
let previous = performance.now()
let saveClock = 0
let previousSoundPhase = state.phase
const heardEvents = new WeakSet<object>()
const hurriedCustomers = new WeakSet<Customer>()
let hurriedCustomer: Customer | undefined
let hurrySerial = 0
const HURRY_SECONDS = 10

function frame(now: number): void {
  const elapsed = Math.min(.05, (now - previous) / 1000)
  previous = now
  const simulationPaused = debugPaused || playerPaused
  const coachingFrame = !simulationPaused && state.phase === 'playing'
  if (!simulationPaused) step(state, elapsed, controls.vector)
  if (state.phase !== 'playing') playerPaused = false
  if (coachingFrame && coachStep === 'move'
    && Math.hypot(state.player.x - coachOrigin.x, state.player.y - coachOrigin.y) >= 24) coachStep = 'ring'
  if (coachingFrame && coachStep === 'ring'
    && state.events.some(event => event.kind === 'pickup' && event.source)) coachStep = null
  viewportBottomReserve = bottomReserve()
  viewport = computeViewport(
    innerWidth,
    innerHeight,
    devicePixelRatio,
    viewportBottomReserve,
    state.player.x,
    viewport.originX,
  )
  updateSound()
  renderer.draw(state, controls.joystick, viewport)
  updateShiftUi()
  saveClock += elapsed
  if (saveClock >= 1) {
    saveClock = 0
    storeSave(state.save)
  }
  requestAnimationFrame(frame)
}

function updateSound(): void {
  if (state.phase !== previousSoundPhase) {
    if (state.phase === 'results' && (goalMet(state) || !state.shift.endedByPlayer)) sound.play(goalMet(state) ? 'success' : 'fail')
    previousSoundPhase = state.phase
  }
  for (const event of state.events) {
    if (heardEvents.has(event)) continue
    heardEvents.add(event)
    const reachedComboTier = event.kind === 'pay'
      && skin.comboTiers.some(tier => tier.streak === event.streak)
    sound.play(event.kind === 'reject' && event.reason !== 'wrong-item' ? 'blocked'
      : reachedComboTier ? 'combo' : event.kind)
  }
  const front = state.customers.find(customer => !customer.served && !customer.missed)
  if (state.phase === 'playing' && front && front.patience > 0
    && front.patience <= HURRY_SECONDS && !hurriedCustomers.has(front)) {
    hurriedCustomers.add(front)
    hurriedCustomer = front
    hurrySerial++
    sound.play('hurry')
  }
}

function serviceStake(customer: Customer): { tip: number; combo: number; payout: number } {
  const tip = tipFor(customer.patience, customerPatience(state))
  const combo = comboBonus(state, state.shift.streak + 1)
  return { tip, combo, payout: customer.order.price + tip + combo }
}

function updateShiftUi(): void {
  const rules = state.rules
  const directIntro = Boolean(rules.intro?.directSources.length)
  const simple = directIntro && guidedIntro(state)
  const helperSeconds = helperInterval(state)
  const runnerSeconds = counterRunnerInterval(state)
  const runnerUpgrade = skin.upgrades.find(upgrade => upgrade.id === skin.counterRunner?.upgradeId)
  const showHelper = Boolean(visibleHelper(state))
  const showRunner = Boolean(runnerUpgrade && upgradeVisible(runnerUpgrade))
  const waitingCustomers = state.customers.filter(customer => !customer.served && !customer.missed)
  const front = waitingCustomers[0]
  const rejection = [...state.events].reverse().find(event => event.kind === 'reject')
  const nextComboTier = skin.comboTiers.find(tier => tier.streak > state.shift.streak)
  const comboFeedback = [...state.events].reverse().find(event => event.kind === 'combo-break'
    || (event.kind === 'pay' && skin.comboTiers.some(tier => tier.streak === event.streak)))
  let order = null
  let recipe = null
  let neededMarker: { label: string; icon: string; direction: 'left' | 'right' } | null = null
  if (front) {
    const stake = serviceStake(front)
    order = {
      label: front.order.label,
      quantity: front.order.quantity,
      price: front.order.price,
      patience: front.patience / customerPatience(state),
      patienceSeconds: Math.max(0, Math.ceil(front.patience)),
      patienceMax: Math.ceil(customerPatience(state)),
      tip: stake.tip,
      potentialCombo: stake.combo,
      potentialPayout: stake.payout,
      urgent: front.patience > 0 && front.patience <= HURRY_SECONDS,
      icon: front.order.icon,
    }
    const definition = skin.items[front.order.item]
    const directSource = directSourceForItem(state, front.order.item)
    const itemRecipe = definition.recipe
    if (directSource) {
      const carrying = state.player.trayItems[front.order.item] ?? 0
      const atCounter = state.counter.items[front.order.item] ?? 0
      const getting = state.counter.servingCustomerId === front.id
        || state.secondaryCounter.servingCustomerId === front.id
        || atCounter >= front.order.quantity
      const source = skin.producers[directSource]
      if (!carrying && !getting && source) {
        const x = source.interaction[0]
        const direction = x < viewport.originX ? 'left'
          : x > viewport.originX + viewport.viewWidth ? 'right'
            : null
        if (direction) neededMarker = { label: definition.label, icon: definition.icon, direction }
      }
      recipe = {
        instruction: coachStep === 'move' ? 'DRAG ANYWHERE TO MOVE'
          : coachStep === 'ring' ? `WALK INTO ${definition.label} RING`
            : getting ? 'CUSTOMER IS GETTING IT'
              : carrying ? 'TAKE IT TO THE CUSTOMER'
                : `GET THE ${definition.label}`,
        progress: null,
        steps: [{
          label: definition.label,
          icon: definition.icon,
          have: Math.min(front.order.quantity, carrying + atCounter),
          need: front.order.quantity,
        }],
      }
    } else if (itemRecipe) {
      const prep = state.prepStations[itemRecipe.station]
      const working = prep?.job?.item === front.order.item
      const ready = (prep?.outputs[front.order.item] ?? 0) > 0
      const carrying = (state.player.trayItems[front.order.item] ?? 0) > 0
      const progress = working && prep.job
        ? 1 - prep.job.remaining / prepSeconds(state, front.order.item)
        : null
      const steps = Object.entries(itemRecipe.inputs).map(([item, need]) => ({
        item,
        label: skin.items[item].label,
        icon: skin.items[item].icon,
        have: working || ready || carrying ? need : state.player.trayItems[item] ?? 0,
        need,
      }))
      const missing = steps.filter(step => step.have < step.need).map(step => step.label)
      const nextIngredient = steps.find(step => step.have < step.need)
      const source = nextIngredient && Object.entries(state.sources)
        .find(([, producer]) => producer.item === nextIngredient.item)?.[0]
      if (nextIngredient && source) {
        const x = skin.producers[source].interaction[0]
        const direction = x < viewport.originX ? 'left'
          : x > viewport.originX + viewport.viewWidth ? 'right'
            : null
        if (direction) neededMarker = {
          label: nextIngredient.label,
          icon: nextIngredient.icon,
          direction,
        }
      }
      recipe = {
        instruction: coachStep === 'move' ? 'DRAG ANYWHERE TO MOVE'
          : coachStep === 'ring' ? `WALK INTO ${missing[0] ?? 'INGREDIENT'} RING`
            : carrying ? 'DELIVER TO COUNTER'
              : ready ? `PICK UP ${front.order.label}`
                : working ? prep.job?.assisted
                  ? `${skin.helper?.name ?? 'HELPER'} IS MAKING ${front.order.label}`
                  : `MAKING ${front.order.label}`
                  : missing.length ? `GET ${missing.join(' + ')}` : 'GO TO PREP',
        progress,
        steps,
      }
    }
  }
  shiftUi.update({
    phase: state.phase,
    simple,
    day: rules.kind === 'score-chase' ? `${rules.label} ${rules.level}` : rules.label,
    challenge: simple ? 'DRAG TO MOVE · SERVE 3 CONES TO OPEN SUNDAES' : rules.challenge,
    readyBanner: introActive(state)
      ? (directIntro ? 'FIRST 3 ORDERS · NO TIMER' : 'FIRST ORDER · NO TIMER · FOLLOW THE RECIPE')
      : coachStep && rules.kind === 'campaign' && rules.level === 1
      ? FIRST_SHIFT_COACH
      : rules.kind === 'score-chase'
        ? rules.level === 1 ? state.skin.days.at(-1)?.unlockBanner : `RUSH ${rules.level} UNLOCKED`
        : state.save.currentDay > 0 ? state.skin.days[state.save.currentDay - 1]?.unlockBanner : '',
    resultBanner: goalMet(state) ? rules.unlockBanner : '',
    rush: rules.kind === 'score-chase' ? {
      level: rules.level,
      best: state.save.scoreChaseBest,
      previousBest: previousScoreChaseBest,
      arrivalSeconds: rules.spawnInterval,
      patienceSeconds: customerPatience(state),
    } : undefined,
    secondsRemaining: state.shift.remaining,
    revenue: state.shift.revenue,
    goal: rules.cashGoal,
    served: state.shift.served,
    missed: state.shift.missed,
    streak: state.shift.streak,
    comboBonus: comboBonus(state, state.shift.streak),
    comboNextAt: nextComboTier?.streak,
    comboEvent: comboFeedback ? {
      serial: Math.round((state.time - comboFeedback.age) * 1000),
      kind: comboFeedback.kind === 'combo-break' ? 'break' : 'gain',
      streak: comboFeedback.streak ?? 0,
    } : undefined,
    urgentEvent: front && hurriedCustomer === front ? { serial: hurrySerial } : undefined,
    bestStreak: state.shift.bestStreak,
    stars: state.shift.stars,
    success: goalMet(state),
    endedByPlayer: state.shift.endedByPlayer,
    cash: state.save.coins,
    canAdvance: goalMet(state),
    finalDay: rules.kind === 'campaign' && rules.level === state.skin.days.length,
    canStartScoreChase: rules.kind === 'campaign'
      && rules.level === state.skin.days.length && Boolean(state.skin.scoreChase),
    shopReturnPhase: state.shopReturnPhase,
    upgrades: skin.upgrades.filter(upgradeVisible).map(upgrade => upgradeUi(upgrade, rules.customerPatience)),
    helper: skin.helper && showHelper ? {
      name: skin.helper.name,
      remaining: state.helper.remaining,
      enabled: helperSeconds !== null,
    } : undefined,
    runner: skin.counterRunner && showRunner ? {
      name: skin.counterRunner.name,
      remaining: state.counterRunner.remaining,
      enabled: runnerSeconds !== null,
      available: secondCounterBuilt(state),
    } : undefined,
    warning: rejection?.reason === 'returned-raw' ? 'EXTRA RETURNED TO SOURCE'
      : rejection?.reason === 'needs-prep' ? 'FINISH IT AT PREP'
        : rejection ? 'WRONG ITEM' : '',
    recipe,
    trayItems: inventoryUi(state.player.trayItems),
    counterItems: inventoryUi(state.counter.items),
    neededMarker,
    upcomingOrders: (simple ? [] : upcomingOrders(state, 2)).map((upcoming, index) => ({
      label: upcoming.label,
      icon: upcoming.icon,
      quantity: upcoming.quantity,
      actionable: Boolean(waitingCustomers[index + 1]) && index + 1 < rules.activeOrderWindow,
      patience: waitingCustomers[index + 1]
        ? waitingCustomers[index + 1].patience / customerPatience(state)
        : null,
      seconds: waitingCustomers[index + 1]
        ? Math.max(0, Math.ceil(waitingCustomers[index + 1].patience))
        : null,
    })),
    order,
    paused: playerPaused,
  })
  const descriptions = [showHelper && 'helper-status', showRunner && 'runner-status'].filter(Boolean).join(' ')
  if (descriptions) canvas.setAttribute('aria-describedby', descriptions)
  else canvas.removeAttribute('aria-describedby')
  if (bottomNav) bottomNav.hidden = state.phase === 'playing' || state.phase === 'shop'
}

function upgradeVisible(upgrade: SkinUpgrade): boolean {
  const day = state.rules.kind === 'score-chase' ? Number.POSITIVE_INFINITY : state.rules.level
  if (upgrade.kind === 'walkSpeed' || upgrade.kind === 'trayCapacity') return true
  if (upgrade.kind === 'churnTime' || upgrade.kind === 'customerPatience') return day >= 2
  if (upgrade.kind === 'helperRate') return day >= 3
  if (upgrade.kind === 'counterLanes') return campaignCompleted(state)
  return upgrade.kind === 'runnerRate' && secondCounterBuilt(state)
}

function upgradeUi(upgrade: SkinUpgrade, basePatience: number): UpgradeUiItem {
  const offer = upgradeOffer(state, upgrade)
  const display = (bonus: number): string => {
    const value = upgrade.kind === 'walkSpeed' ? 185 + bonus
      : upgrade.kind === 'trayCapacity' ? 2 + bonus
        : upgrade.kind === 'customerPatience' ? basePatience + bonus
          : bonus
    return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')
  }
  return {
    id: upgrade.id,
    name: upgrade.name,
    level: offer.level,
    maxLevel: upgrade.levels.length,
    price: offer.price,
    before: display(offer.before),
    after: display(offer.after),
    stat: upgrade.unit,
    affordable: offer.affordable,
    capped: offer.capped,
    construction: skin.counterExpansion?.upgradeId === upgrade.id
      ? { available: campaignCompleted(state) }
      : undefined,
    staff: skin.helper?.upgradeId === upgrade.id
      ? {
          name: skin.helper.name,
          image: skin.helper.image,
          role: 'Prep Pal',
          description: 'MAKES THE FRONT ORDER',
          activity: 'Makes the front order',
          stat: 'ORDERS/MIN',
          available: true,
        }
      : skin.counterRunner?.upgradeId === upgrade.id
        ? {
            name: skin.counterRunner.name,
            role: 'Counter Runner',
            description: 'MOVES FINISHED ORDERS.',
            activity: 'Moves finished orders to the shared counter',
            stat: 'MOVES/MIN',
            available: secondCounterBuilt(state),
          }
        : undefined,
  }
}

function inventoryUi(inventory: Record<string, number>): { label: string; icon: string; count: number }[] {
  return Object.entries(inventory)
    .filter(([, count]) => count > 0)
    .map(([item, count]) => ({ label: skin.items[item].label, icon: skin.items[item].icon, count }))
}

requestAnimationFrame(frame)
addEventListener('pagehide', () => storeSave(state.save))
document.addEventListener('visibilitychange', () => {
  if (document.hidden && state.phase === 'playing') setPlayerPaused(true)
})

const dialog = document.querySelector<HTMLDialogElement>('#save-dialog')
const aboutDialog = document.querySelector<HTMLDialogElement>('#about-dialog')
const qr = document.querySelector<HTMLImageElement>('#save-qr')
const link = document.querySelector<HTMLAnchorElement>('#rescue-link')

playButton?.addEventListener('click', () => {
  if (state.phase === 'ready') beginShift()
  else if (state.phase === 'results') replayShift()
})
storeButton?.addEventListener('click', openShop)
aboutButton?.addEventListener('click', () => aboutDialog?.showModal())

if (dialog && saveButton && qr && link) {
  saveButton.addEventListener('click', async () => {
    storeSave(state.save)
    const url = await rescueUrl(state.save)
    qr.src = await QRCode.toDataURL(url, { width: 512, margin: 2, color: { dark: '#4A3B45', light: '#FFF3E6' } })
    link.href = url
    dialog.showModal()
  })
}

if (soundButton) {
  const updateButton = () => {
    soundButton.ariaPressed = String(sound.enabled())
    const label = sound.enabled() ? 'Mute sound' : 'Turn sound on'
    soundButton.title = label
    soundButton.setAttribute('aria-label', label)
  }
  soundButton.addEventListener('click', () => {
    const enabled = sound.toggle()
    updateButton()
    if (enabled) sound.play('pickup')
  })
  updateButton()
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  addEventListener('load', () => navigator.serviceWorker.register('/sw.js'))
}

// The update toast (#19): navigations are network-first (#18), so a reload IS
// the update. This just tells a mid-session player one is waiting: probe the
// served shell, compare against the shell we booted from, and show a wordless
// refresh pill when they differ. Tap = reload. Probes ride visibility changes
// (the natural "came back to the game" moment) plus a slow interval.
const updateToast = document.querySelector<HTMLButtonElement>('#update-toast')
if (import.meta.env.PROD && updateToast) {
  let baseline: string | null = null
  const probe = async (): Promise<void> => {
    try {
      const response = await fetch('/?update-probe', { cache: 'no-store' })
      if (!response.ok) return
      const text = await response.text()
      if (baseline === null) baseline = text
      else if (text !== baseline) updateToast.hidden = false
    } catch { /* offline: nothing to say */ }
  }
  updateToast.addEventListener('click', () => location.reload())
  probe()
  setInterval(probe, 5 * 60 * 1000)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void probe() })
}

if (import.meta.env.DEV || import.meta.env.MODE === 'test') {
  window.__scoopaloo = {
    snapshot: () => structuredClone(state),
    movePlayer: point => { state.player.x = point.x; state.player.y = point.y },
    stockCounter: items => {
      state.counter.items = { ...items }
      state.counter.stock = Object.values(items).reduce((total, quantity) => total + quantity, 0)
    },
    advance: (seconds, input) => runFor(state, seconds, input),
    viewport: () => ({ ...viewport }),
    joystickOrigin: () => (controls.joystick.active ? { ...controls.joystick.origin } : null),
    pause: on => { debugPaused = on },
    // fixed-time control (#14): the display clock drives dash offsets and idle
    // wiggles, so deterministic captures pin it to a chosen instant
    setTime: seconds => { state.time = seconds },
    atlasReady: () => renderer.assetsReady(),
    startShift: () => {
      setPlayerPaused(false)
      previousScoreChaseBest = state.save.scoreChaseBest
      startShift(state)
    },
    retryShift: () => {
      setPlayerPaused(false)
      if (retryShift(state)) previousScoreChaseBest = state.save.scoreChaseBest
    },
  }
}
