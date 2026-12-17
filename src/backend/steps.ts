import { createId } from '../lib/id'
import type { Roadmap, SkillNode } from '../types/game'
import type { Award } from './contracts'

export type LocalNode = SkillNode & {award?: Award; parts?: Record<string, Award>}

// V5.8 maps are upgraded lazily on an edit, completion or explicit adapter export.
export function stepIdsFor(node: SkillNode, allocate: () => string = createId) {
  return node.stepIds ?? node.steps.map(() => allocate())
}

// Mixed maps are valid while old nodes are being upgraded lazily. Loading a
// partially upgraded save must never mint new IDs or silently reassign credit.
export function validateIdentities(map: Roadmap) {
  if (map.graphRevision !== undefined &&
      (!Number.isSafeInteger(map.graphRevision) || map.graphRevision < 0))
    throw Error('INVALID_REVISION')
  const ids = new Set(map.nodes.map(n => n.id))
  if (ids.size !== map.nodes.length) throw Error('DUPLICATE_NODE')
  for (const node of map.nodes) {
    if (node.kind !== 'Phase') continue
    node.steps.forEach((_,i) => {
      const alias = node.id + ':' + i
      if (ids.has(alias)) throw Error('AMBIGUOUS_TASK')
      ids.add(alias)
    })
  }
  for (const {stepIds, steps} of map.nodes) {
    if (stepIds === undefined) continue
    if (!Array.isArray(stepIds) || stepIds.length !== steps.length) throw Error('INVALID_STEPS')
    for (const id of stepIds) {
      if (typeof id !== 'string' || !id || ids.has(id)) throw Error('INVALID_STEP_ID')
      ids.add(id)
    }
  }
}

// A textarea supplies labels only. Reserve unchanged rows first, then match
// moves by occurrence and finally retain the ID for an in-place rename.
export function editChecklist(node: LocalNode, steps: string[]) {
  const ids = stepIdsFor(node)
  const unchanged = (i: number) => steps[i] === node.steps[i]
  const positions = new Map<string, number[]>()
  for (let i = node.steps.length - 1; i >= 0; i--) {
    if (unchanged(i)) continue
    const text = node.steps[i]
    if (!positions.has(text)) positions.set(text, [])
    positions.get(text)!.push(i)
  }
  const old = steps.map((text,i) => unchanged(i) ? i : positions.get(text)?.pop())
  const used = new Set(old)
  if (steps.length === node.steps.length) {
    for (let i = 0; i < old.length; i++) {
      if (old[i] == null && !used.has(i)) old[i] = i
    }
  }
  const remap = (values: boolean[]) => old.map(i => i != null && !!values[i])
  const patch: Partial<LocalNode> = {
    steps,
    checked: remap(node.checked),
    stepIds: old.map(i => i == null ? createId() : ids[i]),
  }
  if (node.award?.checks) patch.award = {...node.award, checks:remap(node.award.checks)}
  return patch
}
