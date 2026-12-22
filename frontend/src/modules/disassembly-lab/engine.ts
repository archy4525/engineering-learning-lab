import { MEASURING_TOOLS, TOOLS, toolSatisfies, type AssemblyState, type DeviceDefinition, type MissionDefinition, type PartDefinition, type PartRuntimeState, type ToolId } from './types'

export interface ActionCheck {
  ok: boolean
  reason?: string
  blockingIds?: string[]
  expectedTool?: ToolId
}

export function createInitialState(device: DeviceDefinition, mission?: MissionDefinition | null): AssemblyState {
  const removed = new Set(mission?.initial_removed ?? [])
  const unlocked = new Set(mission?.initial_unlocked ?? [])
  const faulty = new Set(mission?.initial_faulty ?? [])
  const parts: Record<string, PartRuntimeState> = {}
  const trayOrder: string[] = []
  for (const p of device.parts) {
    const isRemoved = removed.has(p.id)
    parts[p.id] = {
      installed: !isRemoved,
      unlocked: p.isLatch ? unlocked.has(p.id) : undefined,
      inspected: false,
      measured: false,
      faulty: faulty.has(p.id),
      replaced: false,
    }
    if (isRemoved) trayOrder.push(p.id)
  }
  return { parts, trayOrder, history: [], errorsCount: 0, explodedRatio: 0 }
}

const toolName = (id: ToolId) => TOOLS.find((t) => t.id === id)?.nameZh ?? id

function isBlockingActive(partDef: PartDefinition, st: PartRuntimeState | undefined): boolean {
  if (!st) return false
  if (partDef.isLatch) return !st.unlocked
  return st.installed
}

export function canRemoveOrUnlock(
  device: DeviceDefinition,
  state: AssemblyState,
  partId: string,
  activeTool: ToolId,
): ActionCheck {
  const p = device.parts.find((x) => x.id === partId)
  if (!p) return { ok: false, reason: '找不到指定零件' }
  const st = state.parts[partId]
  if (!st) return { ok: false, reason: '零件狀態未初始化' }

  if (!p.removable && !p.isLatch) {
    return { ok: false, reason: `「${p.nameZh}」屬於基準結構件，不可拆卸。` }
  }
  if (p.isLatch && st.unlocked) {
    return { ok: false, reason: `「${p.nameZh}」卡榫已經解除。` }
  }
  if (!p.isLatch && !st.installed) {
    return { ok: false, reason: `「${p.nameZh}」已經在零件盤中。` }
  }

  // Check dependency graph (blockedBy)
  const blocking = p.blockedBy.filter((bid) => {
    const bDef = device.parts.find((x) => x.id === bid)
    return bDef ? isBlockingActive(bDef, state.parts[bid]) : false
  })
  if (blocking.length > 0) {
    const names = blocking.map((bid) => device.parts.find((x) => x.id === bid)?.nameZh ?? bid)
    return {
      ok: false,
      blockingIds: blocking,
      reason: `無法直接操作「${p.nameZh}」：請先拆卸或解除 ${names.join('、')}。`,
    }
  }

  // Check tool match
  if (!toolSatisfies(p.requiredTool, activeTool)) {
    return {
      ok: false,
      expectedTool: p.requiredTool,
      reason: `工具不符！操作「${p.nameZh}」需要使用「${toolName(p.requiredTool)}」（目前為 ${toolName(activeTool)}）。`,
    }
  }

  return { ok: true }
}

export function canInstallOrLock(
  device: DeviceDefinition,
  state: AssemblyState,
  partId: string,
  activeTool: ToolId,
): ActionCheck {
  const p = device.parts.find((x) => x.id === partId)
  if (!p) return { ok: false, reason: '找不到指定零件' }
  const st = state.parts[partId]
  if (!st) return { ok: false, reason: '零件狀態未初始化' }

  if (p.isLatch) {
    if (!st.unlocked) return { ok: false, reason: `「${p.nameZh}」已經鎖定。` }
  } else if (st.installed) {
    return { ok: false, reason: `「${p.nameZh}」已經安裝在設備上。` }
  }

  // Check installRequires (carrier must be installed first)
  const missingReq = (p.installRequires ?? []).filter((rid) => !state.parts[rid]?.installed)
  if (missingReq.length > 0) {
    const names = missingReq.map((rid) => device.parts.find((x) => x.id === rid)?.nameZh ?? rid)
    return {
      ok: false,
      blockingIds: missingReq,
      reason: `無法安裝「${p.nameZh}」：必須先將 ${names.join('、')} 安裝回原位。`,
    }
  }

  // Also ensure any part that is blockedBy THIS part (if it's a shell or fastener) isn't already missing?
  // For example, installing side_panel_left is allowed before its screws; installing a screw requires side_panel_left via installRequires!
  // For RAM: cannot install RAM if latch is locked!
  if (!p.isLatch) {
    const lockedLatches = p.blockedBy.filter((bid) => {
      const bDef = device.parts.find((x) => x.id === bid)
      return bDef?.isLatch && !state.parts[bid]?.unlocked
    })
    if (lockedLatches.length > 0) {
      const names = lockedLatches.map((bid) => device.parts.find((x) => x.id === bid)?.nameZh ?? bid)
      return {
        ok: false,
        blockingIds: lockedLatches,
        reason: `請先打開 ${names.join('、')} 再插入「${p.nameZh}」。`,
      }
    }
  }

  if (!toolSatisfies(p.requiredTool, activeTool)) {
    return {
      ok: false,
      expectedTool: p.requiredTool,
      reason: `安裝「${p.nameZh}」請切換工具為「${toolName(p.requiredTool)}」。`,
    }
  }

  return { ok: true }
}

export function performRemoveOrUnlock(
  device: DeviceDefinition,
  state: AssemblyState,
  partId: string,
  activeTool: ToolId,
): { next: AssemblyState; check: ActionCheck } {
  const check = canRemoveOrUnlock(device, state, partId, activeTool)
  if (!check.ok) {
    return { next: { ...state, errorsCount: state.errorsCount + 1 }, check }
  }
  const p = device.parts.find((x) => x.id === partId)!
  const prevSt = state.parts[partId]
  const updated: PartRuntimeState = p.isLatch
    ? { ...prevSt, unlocked: true, inspected: true }
    : { ...prevSt, installed: false, inspected: true }

  const nextTray = p.isLatch ? state.trayOrder : [...state.trayOrder.filter((id) => id !== partId), partId]
  return {
    check,
    next: {
      ...state,
      parts: { ...state.parts, [partId]: updated },
      trayOrder: nextTray,
      history: [
        ...state.history,
        { action: p.isLatch ? 'unlock_latch' : 'remove', partId, partName: p.nameZh, tool: activeTool, timestamp: Date.now() },
      ],
    },
  }
}

export function performInstallOrLock(
  device: DeviceDefinition,
  state: AssemblyState,
  partId: string,
  activeTool: ToolId,
  asReplacement = false,
): { next: AssemblyState; check: ActionCheck } {
  const check = canInstallOrLock(device, state, partId, activeTool)
  if (!check.ok) {
    return { next: { ...state, errorsCount: state.errorsCount + 1 }, check }
  }
  const p = device.parts.find((x) => x.id === partId)!
  const prevSt = state.parts[partId]
  const updated: PartRuntimeState = p.isLatch
    ? { ...prevSt, unlocked: false }
    : {
        ...prevSt,
        installed: true,
        faulty: asReplacement ? false : prevSt.faulty,
        replaced: asReplacement ? true : prevSt.replaced,
      }
  return {
    check,
    next: {
      ...state,
      parts: { ...state.parts, [partId]: updated },
      trayOrder: state.trayOrder.filter((id) => id !== partId),
      history: [
        ...state.history,
        {
          action: p.isLatch ? 'lock_latch' : asReplacement ? 'replace_install' : 'install',
          partId,
          partName: p.nameZh,
          tool: activeTool,
          timestamp: Date.now(),
        },
      ],
    },
  }
}

export function markInspected(state: AssemblyState, partId: string, partName: string, tool: ToolId): AssemblyState {
  const cur = state.parts[partId]
  if (!cur) return state
  const isMeasure = MEASURING_TOOLS.includes(tool)
  if (cur.inspected && (!isMeasure || cur.measured)) return state
  return {
    ...state,
    parts: {
      ...state.parts,
      [partId]: { ...cur, inspected: true, measured: cur.measured || isMeasure },
    },
    history: [
      ...state.history,
      { action: isMeasure ? 'measure' : 'inspect', partId, partName, tool, timestamp: Date.now() },
    ],
  }
}

export interface MissionEvalResult {
  passed: boolean
  completedCount: number
  totalCount: number
  details: { label: string; done: boolean }[]
}

export function evaluateMission(device: DeviceDefinition, state: AssemblyState, mission: MissionDefinition): MissionEvalResult {
  const nameOf = (id: string) => device.parts.find((p) => p.id === id)?.nameZh ?? id
  const details = mission.success_conditions.map((c) => {
    switch (c.type) {
      case 'part_inspected':
        return { label: `辨識並檢視「${nameOf(c.part_id)}」`, done: !!state.parts[c.part_id]?.inspected }
      case 'part_removed':
        return { label: `拆卸「${nameOf(c.part_id)}」`, done: state.parts[c.part_id]?.installed === false }
      case 'part_installed':
        return { label: `安裝／連接「${nameOf(c.part_id)}」`, done: state.parts[c.part_id]?.installed === true && !state.parts[c.part_id]?.faulty }
      case 'part_replaced':
        return { label: `更換故障「${nameOf(c.part_id)}」並裝回新品`, done: !!state.parts[c.part_id]?.replaced && !!state.parts[c.part_id]?.installed && !state.parts[c.part_id]?.faulty }
      case 'latch_unlocked':
        return { label: `解除卡榫「${nameOf(c.part_id)}」`, done: !!state.parts[c.part_id]?.unlocked }
      case 'part_measured':
        return { label: `使用量測儀器檢測「${nameOf(c.part_id)}」`, done: !!state.parts[c.part_id]?.measured }
      case 'all_parts_installed': {
        const ok = device.parts.every((p) => (p.isLatch ? !state.parts[p.id]?.unlocked : !!state.parts[p.id]?.installed && !state.parts[p.id]?.faulty))
        return { label: '全部零件裝回原位、線材接妥且卡榫鎖緊', done: ok }
      }
      case 'all_removable_removed': {
        const rem = device.parts.filter((p) => p.removable && !p.isLatch)
        const ok = rem.every((p) => !state.parts[p.id]?.installed)
        return { label: `完成全機可拆零件拆解（共 ${rem.length} 件）`, done: ok }
      }
    }
  })
  const completedCount = details.filter((d) => d.done).length
  return { passed: completedCount === details.length && details.length > 0, completedCount, totalCount: details.length, details }
}

export interface NextTeachingAction {
  text: string
  partId?: string
  partName?: string
  requiredTool?: ToolId
  actionKind: 'remove' | 'unlock' | 'install' | 'replace' | 'inspect' | 'measure' | 'done'
}

/** Compute structured next actionable step in Teaching Mode using topological dependency traversal. */
export function getNextTeachingAction(device: DeviceDefinition, state: AssemblyState, mission: MissionDefinition): NextTeachingAction {
  const findFirstBlocker = (partId: string, visited = new Set<string>()): PartDefinition | null => {
    if (visited.has(partId)) return null
    visited.add(partId)
    const p = device.parts.find((x) => x.id === partId)
    if (!p) return null
    for (const bid of p.blockedBy) {
      const bDef = device.parts.find((x) => x.id === bid)
      if (bDef && isBlockingActive(bDef, state.parts[bid])) {
        return findFirstBlocker(bid, visited) ?? bDef
      }
    }
    return p
  }

  for (const cond of mission.success_conditions) {
    if (cond.type === 'part_inspected' && !state.parts[cond.part_id]?.inspected) {
      const p = device.parts.find((x) => x.id === cond.part_id)
      if (p) return { text: `請點擊「${p.nameZh}」查看名稱與功能`, partId: p.id, partName: p.nameZh, actionKind: 'inspect' }
    }
    if (cond.type === 'part_measured' && !state.parts[cond.part_id]?.measured) {
      const p = device.parts.find((x) => x.id === cond.part_id)
      if (p) {
        const meter = p.measureTool ?? device.defaultMeasureTool ?? 'multimeter'
        return {
          text: `請切換「${toolName(meter)}」再點擊「${p.nameZh}」進行量測`,
          partId: p.id,
          partName: p.nameZh,
          requiredTool: meter,
          actionKind: 'measure',
        }
      }
    }
    if (cond.type === 'part_removed' && state.parts[cond.part_id]?.installed) {
      const target = findFirstBlocker(cond.part_id)
      if (target) {
        return {
          text: `請先用「${toolName(target.requiredTool)}」${target.isLatch ? '解開' : '拆卸'}「${target.nameZh}」`,
          partId: target.id,
          partName: target.nameZh,
          requiredTool: target.requiredTool,
          actionKind: target.isLatch ? 'unlock' : 'remove',
        }
      }
    }
    if (cond.type === 'part_replaced' && (!state.parts[cond.part_id]?.replaced || !state.parts[cond.part_id]?.installed)) {
      const st = state.parts[cond.part_id]
      if (st?.installed && st.faulty) {
        const target = findFirstBlocker(cond.part_id)
        if (target) {
          return {
            text: `請先用「${toolName(target.requiredTool)}」${target.isLatch ? '解開' : '拆卸'}「${target.nameZh}」`,
            partId: target.id,
            partName: target.nameZh,
            requiredTool: target.requiredTool,
            actionKind: target.isLatch ? 'unlock' : 'remove',
          }
        }
      } else {
        const p = device.parts.find((x) => x.id === cond.part_id)
        if (p) {
          return {
            text: `請用「${toolName(p.requiredTool)}」在下方零件盤對「${p.nameZh}」點選「更換新品並裝回」`,
            partId: p.id,
            partName: p.nameZh,
            requiredTool: p.requiredTool,
            actionKind: 'replace',
          }
        }
      }
    }
    if (cond.type === 'part_installed' && (!state.parts[cond.part_id]?.installed || state.parts[cond.part_id]?.faulty)) {
      const p = device.parts.find((x) => x.id === cond.part_id)
      if (p) {
        return {
          text: `請切換「${toolName(p.requiredTool)}」，從下方零件盤裝回「${p.nameZh}」`,
          partId: p.id,
          partName: p.nameZh,
          requiredTool: p.requiredTool,
          actionKind: 'install',
        }
      }
    }
    if (cond.type === 'all_parts_installed') {
      const missing = device.parts.find((p) => !p.isLatch && !state.parts[p.id]?.installed && (p.installRequires ?? []).every((r) => state.parts[r]?.installed))
      if (missing) {
        return {
          text: `請用「${toolName(missing.requiredTool)}」從下方零件盤裝回「${missing.nameZh}」`,
          partId: missing.id,
          partName: missing.nameZh,
          requiredTool: missing.requiredTool,
          actionKind: 'install',
        }
      }
      const latch = device.parts.find((p) => p.isLatch && state.parts[p.id]?.unlocked)
      if (latch) {
        return {
          text: `請用「${toolName(latch.requiredTool)}」扣回卡榫「${latch.nameZh}」`,
          partId: latch.id,
          partName: latch.nameZh,
          requiredTool: latch.requiredTool,
          actionKind: 'install',
        }
      }
    }
    if (cond.type === 'all_removable_removed') {
      const nextRem = device.parts.find((p) => p.removable && !p.isLatch && state.parts[p.id]?.installed)
      if (nextRem) {
        const target = findFirstBlocker(nextRem.id)
        if (target) {
          return {
            text: `請用「${toolName(target.requiredTool)}」${target.isLatch ? '解開' : '拆卸'}「${target.nameZh}」`,
            partId: target.id,
            partName: target.nameZh,
            requiredTool: target.requiredTool,
            actionKind: target.isLatch ? 'unlock' : 'remove',
          }
        }
      }
    }
  }
  return { text: '所有條件已達成！請點選右下角「檢查答案」完成任務領取 XP。', actionKind: 'done' }
}

/** Compute the immediate next actionable step text in Teaching Mode. */
export function getNextTeachingStep(device: DeviceDefinition, state: AssemblyState, mission: MissionDefinition): string | null {
  return getNextTeachingAction(device, state, mission).text
}
