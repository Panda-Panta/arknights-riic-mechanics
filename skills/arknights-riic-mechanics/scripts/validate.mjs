import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

export const skillRoot = fileURLToPath(new URL('../', import.meta.url))
const manifestPath = 'references/package-manifest.json'
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const assert = (condition, message) => { if (!condition) throw new Error(message) }
const json = (root, filename) => JSON.parse(fs.readFileSync(path.join(root, filename), 'utf8'))

function filesIn(root, current = root) {
  return fs.readdirSync(current, { withFileTypes: true }).flatMap(entry => {
    const filename = path.join(current, entry.name)
    assert(!entry.isSymbolicLink(), `Symbolic link is not portable: ${filename}`)
    if (entry.isDirectory()) return filesIn(root, filename)
    assert(entry.isFile(), `Unsupported file type: ${filename}`)
    const relative = path.relative(root, filename).split(path.sep).join('/')
    return relative === manifestPath || relative === 'freshness-check.json' ? [] : [relative]
  }).sort()
}

export function packageManifest(root = skillRoot) {
  const files = filesIn(root).map(filename => {
    const bytes = fs.readFileSync(path.join(root, filename))
    return { path: filename, bytes: bytes.length, sha256: hash(bytes) }
  })
  return { schemaVersion: 1, algorithm: 'SHA-256', packageSha256: hash(JSON.stringify(files)), files }
}

export function validateUnpackerSource(pc, source, counts) {
  assert(pc.schemaVersion === 1 && pc.provider === 'ArknightsUnpacker', 'Invalid Unpacker provenance')
  assert(pc.mirror?.commit === source.commit, 'Mixed Unpacker mirror commit')
  if (pc.status === 'unverified') {
    assert(pc.sourceVersion === source.sourceVersion, 'Mixed unverified Unpacker version')
    assert(!['tables', 'checkedAt', 'localGame', 'verification', 'receiptSha256'].some(key => Object.hasOwn(pc, key)),
      'Unverified Unpacker status contains earlier verification evidence')
    return
  }
  assert(pc.status === 'verified' && /^[a-f0-9]{64}$/.test(pc.receiptSha256), 'Missing verified Unpacker receipt')
  const version = /VersionControl:([^\s]+)/.exec(source.sourceVersion)?.[1]
  assert(version && pc.localGame?.sourceVersion === source.sourceVersion && pc.localGame.dataVersion === version,
    'Mixed Unpacker data version')
  const names = ['building_data', 'character_table', 'gamedata_const', 'item_table', 'data_version']
  assert(Object.keys(pc.tables ?? {}).length === names.length, 'Incorrect Unpacker table count')
  for (const name of names) {
    const filename = name + (name === 'data_version' ? '.txt' : '.json')
    const expected = source.sources[filename]?.sha256
    assert(expected && pc.tables[name]?.mirrorSha256 === expected, 'Mixed Unpacker mirror hash: ' + filename)
  }
  for (const [key, count] of Object.entries(counts)) assert(pc.verification?.[key] === count, 'Mixed Unpacker count: ' + key)
}

export function validateSkill(root = skillRoot, { verifyManifest = true } = {}) {
  root = path.resolve(root)
  const entry = fs.readFileSync(path.join(root, 'SKILL.md'), 'utf8').replaceAll('\r\n', '\n')
  const frontmatter = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(entry)
  assert(frontmatter, 'SKILL.md must start with YAML frontmatter')
  const metadata = {}
  for (const line of frontmatter[1].split('\n')) {
    const field = /^(name|description): (.+)$/.exec(line)
    assert(field && !Object.hasOwn(metadata, field[1]), 'Expected one non-empty name and description, with no duplicate keys')
    metadata[field[1]] = field[2]
  }
  assert(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(metadata.name ?? '') && metadata.name.length <= 64, 'Skill name must use lowercase letters, digits and single hyphens, at most 64 characters')
  assert(metadata.name === path.basename(root), 'Skill name must match its directory name')
  assert(metadata.description?.length > 0 && metadata.description.length <= 1024, 'Description must contain 1..1024 characters')
  assert(!/[<>]/.test(metadata.description), 'Description contains unsupported angle brackets')
  assert(!/(?:[A-Za-z]:[\\/]|file:\/\/)/.test(entry), 'Entrypoint contains a machine-specific absolute path')

  let references = 0
  const files = filesIn(root)
  for (const filename of files) {
    const bytes = fs.readFileSync(path.join(root, filename))
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    if (filename.endsWith('.json')) JSON.parse(text)
    if (!filename.endsWith('.md')) continue
    for (const link of text.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
      const target = link[1].replace(/^<|>$/g, '').split('#')[0]
      if (!target || /^https?:\/\//.test(target)) continue
      assert(!/^(?:[A-Za-z]+:|[\\/])/.test(target), `${filename}: reference must be relative: ${target}`)
      const resolved = path.resolve(path.dirname(path.join(root, filename)), decodeURIComponent(target))
      const relative = path.relative(root, resolved)
      assert(relative && !relative.startsWith('..') && !path.isAbsolute(relative), `${filename}: reference escapes skill: ${target}`)
      assert(fs.statSync(resolved).isFile(), `${filename}: reference is not a file: ${target}`)
      references++
    }
  }

  const catalog = json(root, 'references/catalog.json')
  const decoded = json(root, 'references/catalog.decoded.json')
  const terms = json(root, 'references/terms.json')
  const source = json(root, 'references/gamedata-source-manifest.json')
  const update = json(root, 'references/logistics-update-manifest.json')
  const stages = catalog.operators.flatMap(operator => operator.slots.flat())
  const counts = { operators: catalog.operators.length, skillStages: stages.length,
    highestSkills: catalog.operators.flatMap(operator => operator.slots).filter(slot => slot.length).length,
    buffDefinitions: Object.keys(catalog.building.buffs).length, terms: Object.keys(terms.terms).length }
  for (const [key, count] of Object.entries(counts)) assert(source.counts[key] === count && update.gameData.counts[key] === count, `Inconsistent ${key} count`)
  assert(catalog.manifest.sourceCommit === source.commit && decoded.metadata.sourceCommit === source.commit && terms.sourceCommit === source.commit && update.gameData.commit === source.commit, 'Mixed source commits in package')
  const versionControl = /VersionControl:([^\s]+)/.exec(source.sourceVersion)?.[1]
  assert(catalog.manifest.sourceVersion === source.sourceVersion && decoded.metadata.sourceVersion === source.sourceVersion && terms.dataVersion === versionControl && update.gameData.version === versionControl, 'Mixed GameData versions in package')
  const unpackerPath = 'references/unpacker-source-manifest.json'
  if (files.includes(unpackerPath)) {
    const rooms = ['CONTROL', 'POWER', 'MANUFACTURE', 'TRADING', 'DORMITORY', 'MEETING', 'HIRE', 'WORKSHOP', 'TRAINING', 'RECYCLE']
    validateUnpackerSource(json(root, unpackerPath), source, { ...counts, itemNames: Object.keys(catalog.itemNames).length,
      workshopFormulas: Object.keys(catalog.building.workshopFormulas).length,
      roomLevels: rooms.reduce((sum, name) => sum + catalog.building.rooms[name].phases.length, 0) })
  }
  assert(catalog.manifest.operatorCount === counts.operators && catalog.manifest.skillStageCount === counts.skillStages && catalog.manifest.highestSkillCount === counts.highestSkills && catalog.manifest.buffDefinitionCount === counts.buffDefinitions, 'Catalog metadata count mismatch')
  assert(Object.keys(decoded.operators).length === counts.operators && decoded.metadata.skillStageCount === counts.skillStages, 'Decoded catalog is incomplete')
  for (const [filename, evidence] of Object.entries(source.sources)) assert(catalog.manifest.sources[filename]?.sha256 === evidence.sha256 && /^[a-f0-9]{64}$/.test(evidence.sha256) && evidence.url.includes(`/${source.commit}/`), `Inconsistent pinned source: ${filename}`)
  for (const text of [...stages.map(stage => stage.description), ...Object.values(terms.terms).map(term => term.description)]) {
    for (const [, id] of String(text ?? '').matchAll(/<\$([^>]+)>/g)) assert(Object.hasOwn(terms.terms, id), `Missing referenced term: ${id}`)
  }
  for (const page of update.prts) {
    const operator = catalog.operators.find(operator => operator.sourceId === page.characterId)
    assert(operator, `PRTS operator missing: ${page.name}`)
    const actual = operator.slots.flat()
    for (const check of page.checks) assert(actual.some(stage => stage.buffId === check.buffId && JSON.stringify(stage.unlock) === JSON.stringify(check.unlock)), `PRTS stage missing: ${page.name}/${check.buffId}`)
  }
  assert(update.prtsRecycle?.revision > 0 && /^[a-f0-9]{64}$/.test(update.prtsRecycle.responseSha256 ?? ''), 'Recycle PRTS provenance missing')
  assert(update.mowerRecycle?.branch === 'alpha' && /^[a-f0-9]{40}$/.test(update.mowerRecycle.commit ?? '') && update.mowerRecycle.files?.length > 0, 'Mower recycle provenance missing')
  const review = json(root, 'references/mower-plan-source-manifest.json').scheduleReview20261227
  for (const source of [review?.mower, review?.mowerRecycle]) {
    assert(source?.branch === 'alpha' && /^[a-f0-9]{40}$/.test(source.commit) && source.files?.length, 'Mower scheduling snapshot missing')
    const paths = new Set()
    for (const file of source.files) {
      assert(file.path && !paths.has(file.path) && file.url === `https://raw.githubusercontent.com/ArkMowers/arknights-mower/${source.commit}/${file.path}`, 'Invalid Mower source path')
      assert(Number.isInteger(file.bytes) && file.bytes > 0 && /^[a-f0-9]{64}$/.test(file.sha256), 'Invalid Mower source hash')
      paths.add(file.path)
    }
  }
  const ui = fs.readFileSync(path.join(root, 'agents/openai.yaml'), 'utf8')
  const fields = [...ui.matchAll(/^  (display_name|short_description|default_prompt): "([^"\n]+)"$/gm)]
  assert(fields.length === 3, 'openai.yaml must contain three quoted interface strings')
  const shortDescription = fields.find(field => field[1] === 'short_description')?.[2]
  assert(shortDescription.length >= 25 && shortDescription.length <= 64, 'openai.yaml short_description must contain 25..64 characters')
  assert(ui.includes(`$${metadata.name}`), 'openai.yaml default_prompt must mention the skill name')
  const manifest = packageManifest(root)
  if (verifyManifest) {
    const expected = json(root, manifestPath)
    assert(JSON.stringify(expected) === JSON.stringify(manifest), 'Package file list or SHA-256 differs from package-manifest.json')
  }
  return { valid: true, name: metadata.name, counts, relativeReferences: references, files: manifest.files.length,
    packageSha256: manifest.packageSha256, sourceCommit: source.commit, sourceVersion: source.sourceVersion }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2)
    assert(args.every(arg => arg === '--write-manifest'), 'Usage: node scripts/validate.mjs [--write-manifest]')
    const result = validateSkill(skillRoot, { verifyManifest: !args.includes('--write-manifest') })
    if (args.includes('--write-manifest')) fs.writeFileSync(path.join(skillRoot, manifestPath), JSON.stringify(packageManifest(), null, 2) + '\n')
    console.log(JSON.stringify(result, null, 2))
  } catch (error) { console.error(error.message); process.exitCode = 1 }
}
