const origin = 'https://v.bootybay.ru'

async function read(request, path) {
  const response = await request(origin + path, { signal: AbortSignal.timeout(10000), redirect: 'error', cache: 'no-store' })
  if (!response.ok || new URL(response.url).origin !== origin) throw Error('Public endpoint unavailable')
  return response.json()
}

export async function publicRevision(request = fetch) {
  if ((await read(request, '/api/v1/health')).status !== 'ok') throw Error('API health failed')
  const receipt = await read(request, '/release-receipt.json')
  const policy = await read(request, '/api/v1/client-updates?platform=web&distribution=browser&channel=stable&arch=any')
  const selector = { application_family: 'boohtacord', platform: 'web', distribution: 'browser', channel: 'stable', arch: 'any' }
  if (policy.state !== 'published' || !policy.target ||
      Object.entries(selector).some(([key, value]) => policy[key] !== value || receipt[key] !== value) ||
      !receipt.release_id || !receipt.version || !Number.isSafeInteger(receipt.release_order) ||
      ['version', 'release_id', 'release_order', 'native_build'].some(key => receipt[key] !== policy.target[key])) {
    throw Error('Web catalog disagrees with installed release')
  }
  return receipt.source_revision
}
