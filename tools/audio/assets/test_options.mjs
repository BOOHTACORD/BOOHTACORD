import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assetOptions } from './options.mjs'

const repository = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')

test('default selects the committed production RNNoise 0.2 delivery', () => {
  const selection = assetOptions([], repository)
  const release = JSON.parse(readFileSync(resolve(repository, 'tools/audio/release_source/lock.json'), 'utf8'))
  const manifest = JSON.parse(readFileSync(resolve(selection.folder, 'rnnoise-manifest.json'), 'utf8'))
  assert.deepEqual(selection, {
    folder: resolve(repository, 'tools/audio/runtime_assets/rnnoise'),
    lock: {
      version: `v${release.version}-${release.sourceCommit.slice(0, 7)}`,
      sourceCommit: release.sourceCommit,
      modelSha256: release.files['src/rnnoise_data.c'],
    },
  })
  assert.equal(selection.lock.version, manifest.version)
  assert.equal(selection.lock.sourceCommit, manifest.sourceCommit)
  assert.equal(selection.lock.modelSha256, manifest.modelSha256)
})

test('supports an explicit asset pair', () => {
  const root = resolve('example')
  assert.deepEqual(assetOptions(['--asset-dir', 'fixture', '--lock', 'lock.json'], root), {
    folder: resolve('fixture'), lockPath: resolve('lock.json'),
  })
})

test('rejects a partial or ambiguous asset selection', () => {
  for (const args of [['--asset-dir', 'fixture'], ['--lock', 'lock.json'],
    ['--asset-dir', 'fixture', '--lock'], ['--asset-dir', 'fixture', '--lock', 'lock.json', 'extra']]) {
    assert.throws(() => assetOptions(args, resolve('.')), /asset-dir.*lock/)
  }
})

function deliveryFixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'rnnoise-selection-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, 'tools/audio/runtime_assets/rnnoise'), { recursive: true })
  mkdirSync(join(root, 'tools/audio/release_source'), { recursive: true })
  mkdirSync(join(root, 'tools/audio/release_web_assets'), { recursive: true })
  writeFileSync(join(root, 'tools/audio/release_source/lock.json'), JSON.stringify({
    version: '0.2', sourceCommit: '904a876dce1f9ab8860c0a5000ed151f9f6eef58',
    files: { 'src/rnnoise_data.c': 'pinned-model' },
  }))
  const manifest = Buffer.from('{"version":"v0.2-904a876"}')
  const wasm = Buffer.from('fixture wasm bytes')
  const sha = bytes => createHash('sha256').update(bytes).digest('hex')
  writeFileSync(join(root, 'tools/audio/runtime_assets/rnnoise/rnnoise-manifest.json'), manifest)
  writeFileSync(join(root, 'tools/audio/runtime_assets/rnnoise/rnnoise.wasm'), wasm)
  writeFileSync(join(root, 'tools/audio/release_web_assets/identity.json'), JSON.stringify({
    schema_version: 1, scope: 'production',
    files: { 'rnnoise/rnnoise-manifest.json': sha(manifest), 'rnnoise/rnnoise.wasm': sha(wasm) },
  }))
  const folder = join(root, 'tools/audio/runtime_assets/rnnoise')
  return { root, manifestPath: join(folder, 'rnnoise-manifest.json'), wasmPath: join(folder, 'rnnoise.wasm') }
}

test('default anchors shipped bytes to the pinned delivery identity', t => {
  const { root } = deliveryFixture(t)
  assert.deepEqual(assetOptions([], root).lock, {
    version: 'v0.2-904a876', sourceCommit: '904a876dce1f9ab8860c0a5000ed151f9f6eef58', modelSha256: 'pinned-model',
  })
})

test('default rejects tampered WASM bytes', t => {
  const { root, wasmPath } = deliveryFixture(t)
  writeFileSync(wasmPath, Buffer.from('tampered wasm bytes'))
  assert.throws(() => assetOptions([], root), /WASM checksum/)
})

test('default rejects a substituted manifest', t => {
  const { root, manifestPath } = deliveryFixture(t)
  writeFileSync(manifestPath, Buffer.from('{"version":"v0.9"}'))
  assert.throws(() => assetOptions([], root), /manifest checksum/)
})

test('default rejects a non-production delivery identity', t => {
  const { root } = deliveryFixture(t)
  const identityPath = join(root, 'tools/audio/release_web_assets/identity.json')
  const identity = JSON.parse(readFileSync(identityPath, 'utf8'))
  writeFileSync(identityPath, JSON.stringify({ ...identity, scope: 'research' }))
  assert.throws(() => assetOptions([], root), /Invalid engine delivery identity/)
})
