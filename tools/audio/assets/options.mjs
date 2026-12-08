import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

// The no-argument default is the committed production RNNoise 0.2 delivery.
// Source identity is projected from the independently pinned release source
// lock and the shipped bytes are anchored by the pinned delivery identity, so
// the manifest under test never supplies its own trust.
export function assetOptions(args, root) {
  if (args.length === 0) {
    const folder = resolve(root, 'tools/audio/runtime_assets/rnnoise')
    const release = JSON.parse(readFileSync(resolve(root, 'tools/audio/release_source/lock.json'), 'utf8'))
    const identity = JSON.parse(readFileSync(resolve(root, 'tools/audio/release_web_assets/identity.json'), 'utf8'))
    if (identity.schema_version !== 1 || identity.scope !== 'production') throw new Error('Invalid engine delivery identity')
    const sha = bytes => createHash('sha256').update(bytes).digest('hex')
    if (sha(readFileSync(resolve(folder, 'rnnoise-manifest.json'))) !== identity.files['rnnoise/rnnoise-manifest.json'])
      throw new Error('RNNoise delivery manifest checksum mismatch')
    if (sha(readFileSync(resolve(folder, 'rnnoise.wasm'))) !== identity.files['rnnoise/rnnoise.wasm'])
      throw new Error('RNNoise delivery WASM checksum mismatch')
    return {
      folder,
      lock: {
        version: `v${release.version}-${release.sourceCommit.slice(0, 7)}`,
        sourceCommit: release.sourceCommit,
        modelSha256: release.files['src/rnnoise_data.c'],
      },
    }
  }
  if (args.length !== 4 || args[0] !== '--asset-dir' || !args[1] ||
      args[2] !== '--lock' || !args[3] || args[1].startsWith('--') || args[3].startsWith('--')) {
    throw new Error('Provide both --asset-dir <path> and --lock <path>')
  }
  return { folder: resolve(args[1]), lockPath: resolve(args[3]) }
}
