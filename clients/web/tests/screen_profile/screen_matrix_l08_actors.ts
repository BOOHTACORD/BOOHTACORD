import type { Browser, BrowserContext, Page } from '@playwright/test'
import { actorToken } from './screen_matrix_l01_plan'
import { watchUntil } from './screen_matrix_l01_phases'
import type { MatrixSourceSnapshot } from './screen_matrix_l01_fixture'
import type { L08Member } from './screen_matrix_l08_plan'

export function createL08Actors(browser: Browser, url: string, room: string, startedAt: number) {
  const contexts: BrowserContext[] = []
  const pages = new Map<number, Page>()
  const pageOf = (member: L08Member) => pages.get(member.index)!
  const sourceOf = (member: L08Member, source: string): Promise<MatrixSourceSnapshot> =>
    pageOf(member).evaluate(source => window.screenMatrixL01.snapshotSource(source), source)
  const waitSource = (member: L08Member, source: string, event: string, deadline: number,
    condition: (state: MatrixSourceSnapshot) => boolean) =>
    watchUntil(startedAt, `actor ${member.index} ${event}`, deadline, async () => condition(await sourceOf(member, source)))

  async function open(member: L08Member) {
    if (!pages.has(member.index)) {
      const context = await browser.newContext()
      contexts.push(context)
      const page = await context.newPage()
      pages.set(member.index, page)
      await page.goto('/tests/screen_profile/screen_matrix_l01.html')
    }
    const token = await actorToken(room, member.identity, member.publishes)
    await pageOf(member).evaluate(options => window.screenMatrixL01.open(options), {
      url, token, publishes: member.publishes, subscribeToSources: [member.selected, member.alternate],
    })
  }

  async function selectedCount(member: L08Member) {
    const snapshots = await Promise.all([sourceOf(member, member.selected), sourceOf(member, member.alternate)])
    return snapshots.filter(snap => snap.subscriptionActive).length
  }

  async function selectFresh(member: L08Member, source: string, deadline: number) {
    await waitSource(member, source, 'publication discovery', deadline, snap => snap.publicationDiscovered)
    await pageOf(member).evaluate(source => window.screenMatrixL01.selectSource(source), source)
    const healthy = (snap: MatrixSourceSnapshot) => snap.connected && snap.subscriptionActive && snap.attached &&
      snap.identityMatch && snap.sourceMatch && snap.videoWidth > 0
    await waitSource(member, source, 'new track presentation', deadline, healthy)
    const baseline = await sourceOf(member, source)
    const advances = (snap: MatrixSourceSnapshot) => snap.inboundFramesDecoded > baseline.inboundFramesDecoded &&
      snap.presentedFrameCallbacks > baseline.presentedFrameCallbacks
    await waitSource(member, source, 'fresh decoded and presented frames', deadline, snap => healthy(snap) && advances(snap))
    if (await selectedCount(member) !== 1) throw new Error(`actor ${member.index} has an unexpected active subscription count`)
    const current = await sourceOf(member, source)
    if (!healthy(current) || !advances(current)) throw new Error(`actor ${member.index} lost the newly selected source`)
    return {
      decodedDelta: current.inboundFramesDecoded - baseline.inboundFramesDecoded,
      presentedDelta: current.presentedFrameCallbacks - baseline.presentedFrameCallbacks,
    }
  }

  async function deselect(member: L08Member, source: string, deadline: number) {
    await pageOf(member).evaluate(source => window.screenMatrixL01.deselectSource(source), source)
    await waitSource(member, source, 'old track detachment', deadline, snap => !snap.subscriptionActive && !snap.attached)
    if (await selectedCount(member)) throw new Error(`actor ${member.index} has a subscription during the switch`)
  }

  async function verifyMembership(members: L08Member[], deadline: number) {
    await Promise.all(members.map(async member => {
      const peers = members.filter(other => other !== member).map(other => other.identity)
      await watchUntil(startedAt, `actor ${member.index} room membership`, deadline, async () => {
        const visibility = await pageOf(member).evaluate(peers => window.screenMatrixL01.remoteVisibility(peers), peers)
        return visibility.matched && visibility.visibleRemote === peers.length
      })
    }))
  }

  const snapshot = (member: L08Member) => pageOf(member).evaluate(() => window.screenMatrixL01.snapshot())
  const publish = (member: L08Member) => pageOf(member).evaluate(() => window.screenMatrixL01.publish())
  const stop = (member: L08Member) => pageOf(member).evaluate(() => window.screenMatrixL01.stop())

  async function close() {
    await Promise.allSettled([...pages.values()].map(page => page.evaluate(() => window.screenMatrixL01.stop())))
    await Promise.allSettled(contexts.map(context => context.close()))
  }
  return { open, selectFresh, deselect, verifyMembership, snapshot, publish, stop, close }
}
