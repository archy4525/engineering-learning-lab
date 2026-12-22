import { TOOLS, type DeviceDefinition, type PartDefinition } from './types'

function readingModeLabel(mode: NonNullable<PartDefinition['meterReadingNormal']>['mode']): string {
  return mode === 'AIRFLOW' ? '風速' : `${mode} 檔`
}

function recommendedMeasureToolName(part: PartDefinition): string {
  return TOOLS.find((t) => t.id === (part.measureTool ?? 'multimeter'))?.nameZh ?? '數位三用電表'
}

export interface ResolvedPartKnowledge {
  f01_nameZh: string
  f02_nameEn: string
  f03_commonAliasesZh: string
  f04_oemPartNumber: string
  f05_appearance: string
  f06_locationInDevice: string
  f07_mainFunction: string
  f08_material: string
  f09_materialReason: string
  f10_manufacturingMethod: string
  f11_internalStructure: string
  f12_electricalSpecs: string
  f13_mechanicalSpecs: string
  f14_dimensionsWeight: string
  f15_workingPrinciple: string
  f16_ioSpec: string
  f17_energyConversion: string
  f18_relatedParts: { id: string; nameZh: string; relation: string }[]
  f18_relationshipNotes: string
  f19_normalOperatingState: string
  f20_commonFaults: string[]
  f21_faultSymptoms: string[]
  f22_testMethod: string
  f23_repairNotes: string
  f24_safetyNotes: string
}

const KIND_DEFAULTS: Record<
  PartDefinition['kind'],
  {
    alias: string
    materialReason: string
    mfg: string
    energy: string
    normalState: string
    safety: string
  }
> = {
  shell: {
    alias: '外殼／機箱結構件',
    materialReason: '兼顧結構剛性、防觸電絕緣／電磁屏蔽與耐衝擊重量比。',
    mfg: '鈑金沖壓折彎或工程塑膠射出成型（視材質而定）。',
    energy: '無主動能量轉換；主要承擔機械支撐、散熱風道導引與防護。',
    normalState: '鎖固平整無變形共振、通風孔暢通無堵塞。',
    safety: '拆卸前確認所有隱藏螺絲與卡扣，避免暴力撬折造成結構斷裂或割手。',
  },
  fastener: {
    alias: '固定螺絲／緊固件',
    materialReason: '高抗拉與抗剪強度，並施以防鏽電鍍以承受重複拆鎖扭力。',
    mfg: '冷鐓成型（Cold Heading）與滾牙製程、表面鍍鋅或鍍鎳。',
    energy: '透過螺旋斜面將旋轉扭矩轉換為軸向預緊夾持力。',
    normalState: '牙紋完整、鎖緊無滑牙、無鬆動異音。',
    safety: '請使用吻合規格的起子頭垂直施力，避免滑牙並依位置分類擺放不同長度螺絲。',
  },
  latch: {
    alias: '卡扣／定位鎖扣',
    materialReason: '具彈性疲勞壽命與耐磨性，可重複扣合釋放而不脆裂。',
    mfg: '工程塑膠精密射出成型。',
    energy: '彈性形變儲存與釋放位能以提供機械自鎖力。',
    normalState: '扣合到位具清脆回饋感，能確實鎖定對應模組。',
    safety: '解除卡榫時沿設計開啟方向平穩施力，勿強行拉扯未解鎖之零件。',
  },
  cable: {
    alias: '線束／軟排線',
    materialReason: '高純度無氧銅導體提供低阻傳輸，外層耐溫阻燃絕緣護套防短路。',
    mfg: '多股銅絲絞合押出絕緣皮、端子壓接或 FPC 撓性電路蝕刻製程。',
    energy: '電能與電訊號之低損耗傳導（含微小焦耳熱損耗 I²R）。',
    normalState: '端子插接到底無氧化焦黑，彎折半徑符合規範無斷芯。',
    safety: '拔插請握持接頭本體而非拉扯線身；檢修前務必先斷開主電源與電池排線。',
  },
  pcb: {
    alias: '電路板／主控板',
    materialReason: 'FR-4 玻纖環氧樹脂具高絕緣耐溫與機械穩定性，搭配銅箔走線與綠漆防焊。',
    mfg: '多層壓合、光學微影蝕刻、防焊印刷與 SMT 表面黏著迴焊製程。',
    energy: '整合電力分配、訊號處理與微控制器邏輯運算（伴隨局部半導體熱耗散）。',
    normalState: '各路供電軌電壓穩定、電容無鼓包漏液、元件無異常高溫焦痕。',
    safety: '操作 PCB 務必配戴防靜電手環或釋放靜電，並握持板邊避免觸碰精密 SMD 元件。',
  },
  ic: {
    alias: '晶片／感測與電子元件',
    materialReason: '高純度矽晶圓半導體或專用精密電介質，具精準電氣特性與高可靠度。',
    mfg: '半導體微影封裝（IC）或自動捲繞／燒結封裝（電容、感測器）。',
    energy: '電能／電訊號之切換、放大、整流、儲能或物理量轉電訊號感測。',
    normalState: '輸出訊號與阻值落在原廠手冊公差範圍內，溫升平穩。',
    safety: '注意元件極性與靜電防護；高壓電容未放電前嚴禁直接觸碰接腳。',
  },
  cooling: {
    alias: '散熱／熱交換／過濾模組',
    materialReason: '銅／鋁高導熱係數提升傳熱效率，或特殊濾膜具低壓損高攔截率。',
    mfg: '鋁擠型／沖壓疊片鰭片、銅管脹管焊接或多孔膜折疊製程。',
    energy: '熱能傳導、對流或相變潛熱交換，維持核心元件安全工作溫度。',
    normalState: '鰭片與風道清潔無厚重灰塵、接觸面導熱介質完整。',
    safety: '散熱鰭片邊緣銳利注意防割傷；剛斷電設備之散熱片或熱管可能殘留高溫。',
  },
  storage: {
    alias: '儲存裝置／硬碟',
    materialReason: '精密防震金屬外殼或高密度 PCB，保護快閃記憶體與高速訊號完整度。',
    mfg: '無塵室 SMT 封裝（SSD）或精密磁頭碟盤組裝（HDD）。',
    energy: '將數位二進位電訊號轉換為非揮發性電荷狀態（NAND）或磁性方向儲存。',
    normalState: '讀寫健康度正常、SMART 無壞軌或過熱降速。',
    safety: '拆裝前確實關機斷電並備份資料，避免震動摔落與靜電擊穿。',
  },
  power: {
    alias: '供電／發熱／高壓保護模組',
    materialReason: '高絕緣耐壓、耐高溫合金或高能量密度電化學材料，確保安全電力轉換。',
    mfg: '自動繞線、真空含浸絕緣漆、電池極片捲繞或合金絲精密成形。',
    energy: '電能之變壓、交直流轉換、化學能↔電能轉換或電能→熱能焦耳加熱。',
    normalState: '輸出電壓／電阻值符合銘牌標示，保護元件處於導通待命狀態。',
    safety: '【高危注意】電力、電池與高壓部件具觸電、電弧或熱失控風險，務必先斷電並確認殘壓放電至安全值！',
  },
  actuator: {
    alias: '馬達／壓縮機／動力致動總成',
    materialReason: '低鐵損矽鋼片、高導電無氧銅線與高強度軸承鋼，兼顧高轉矩與長壽命。',
    mfg: '矽鋼片高速沖壓疊鉚、自動繞線含浸、動平衡校正與精密軸承壓配。',
    energy: '電能透過電磁感應／勞倫茲力轉換為機械旋轉動能、流體動能或冷媒壓力能。',
    normalState: '運轉平順低振動、繞組電阻平衡、溫升低於絕緣等級上限。',
    safety: '確認完全停止轉動且電源已切斷才可接觸；壓縮機冷媒管路禁止私自割開排放。',
  },
  acoustic: {
    alias: '發聲單體／揚聲器元件',
    materialReason: '輕質高剛性振膜減少分割振動失真，高磁能積磁鐵提供強力氣隙磁場。',
    mfg: '振膜模壓成型、自動音圈繞製、精準磁隙對心膠合與充磁製程。',
    energy: '將音頻交流電訊號透過電磁音圈轉換為振膜往復振動與空氣聲波能量。',
    normalState: '音圈往復無擦圈異音、阻抗曲線正常、懸邊與彈波無龜裂脫膠。',
    safety: '勿用硬物戳刺脆弱振膜與球頂高音；強磁體請遠離磁性儲存媒體與起子吸附。',
  },
  gear: {
    alias: '齒輪／軸承／機械傳動件',
    materialReason: '高耐磨工程塑膠（POM/尼龍）、軸承鋼或氧化鋁陶瓷，降低摩擦磨損與噪音。',
    mfg: '精密齒形射出、CNC 滾齒加工或精密研磨配對。',
    energy: '機械能之轉速變換、扭矩放大、方向轉換或低摩擦軸向／徑向支撐。',
    normalState: '齒合順暢無跳齒卡滯、軸承轉動安靜無軸向間隙與異響。',
    safety: '檢修時防夾手並保持齒輪與軸承表面清潔，勿混入金屬碎屑。',
  },
}

export function resolvePartKnowledge(
  part: PartDefinition,
  activeParts: PartDefinition[],
  device: DeviceDefinition,
): ResolvedPartKnowledge {
  const d = KIND_DEFAULTS[part.kind]
  const partMap = new Map(activeParts.map((p) => [p.id, p]))

  // Gather related parts from explicit relatedPartIds + blockedBy + reverse blockedBy
  const relMap = new Map<string, { id: string; nameZh: string; relation: string }>()
  for (const rid of part.relatedPartIds ?? []) {
    const target = partMap.get(rid)
    if (target && rid !== part.id) {
      relMap.set(rid, { id: rid, nameZh: target.nameZh, relation: '電氣／機械關聯' })
    }
  }
  for (const bid of part.blockedBy) {
    const target = partMap.get(bid)
    if (target && bid !== part.id && !relMap.has(bid)) {
      relMap.set(bid, { id: bid, nameZh: target.nameZh, relation: '拆卸前置遮擋／鎖固件' })
    }
  }
  for (const other of activeParts) {
    if (other.id !== part.id && other.blockedBy.includes(part.id) && !relMap.has(other.id)) {
      relMap.set(other.id, { id: other.id, nameZh: other.nameZh, relation: '受此零件保護／鎖固之下游件' })
    }
  }

  const relatedParts = Array.from(relMap.values())

  const defaultAppearance = part.magnifierDetail
    ? part.magnifierDetail
    : `機身內部之 ${part.nameEn} 構件（材質：${part.material}），可透過 3D 放大聚焦與剖面視角觀察幾何特徵。`

  const defaultLocation = part.blockedBy.length > 0
    ? `安裝於「${part.blockedBy.map((id) => partMap.get(id)?.nameZh ?? id).join('、')}」之內側／後方。`
    : `位於 ${device.modelNumber ?? device.nameZh} 外層或主結構基準位置，可直接目視定位。`

  const defaultInternalStructure = part.subAssembly
    ? `內部包含 ${part.subAssembly.parts.length} 項可 3D 深入拆解微結構（${part.subAssembly.parts.map((x) => x.nameZh).slice(0, 5).join('、')}${part.subAssembly.parts.length > 5 ? ' 等' : ''}）— 請點上方「深入內部 3D」實際進入觀察！`
    : part.deepDive && part.deepDive.length > 0
      ? part.deepDive.map((n) => `${n.titleZh}：${n.summary}`).join('；')
      : `由 ${part.material} 構成之單一功能模組或結構體，負責實現「${part.functionZh}」。`

  const defaultFaultSymptoms = part.faultSymptoms && part.faultSymptoms.length > 0
    ? part.faultSymptoms
    : part.meterReadingFaulty
      ? [
          `量測異常（${readingModeLabel(part.meterReadingFaulty.mode)}）：${part.meterReadingFaulty.value}（${part.meterReadingFaulty.note}）`,
          `對應功能「${part.functionZh}」失效或效能大幅下降。`,
        ]
      : [
          `導致「${part.functionZh}」無法正常運作，可能引發整機保護停機、異音、過熱或無輸出。`,
        ]

  const defaultTestMethod = part.virtualTestMethod
    ? part.virtualTestMethod
    : part.meterReadingNormal
      ? `使用「${recommendedMeasureToolName(part)}」量測（${readingModeLabel(part.meterReadingNormal.mode)}）：正常值 ${part.meterReadingNormal.value}（${part.meterReadingNormal.note}）。`
      : '使用放大鏡檢查外觀變形、氧化、燒蝕或鬆動，必要時搭配三用電表／紅外線溫度計驗證。'

  return {
    f01_nameZh: part.nameZh,
    f02_nameEn: part.nameEn,
    f03_commonAliasesZh: part.commonAliasesZh?.length ? part.commonAliasesZh.join('、') : d.alias,
    f04_oemPartNumber: part.oemPartNumber ?? '未單獨公開原廠料號（隨總成供應／依產線批號異動）',
    f05_appearance: part.appearance ?? defaultAppearance,
    f06_locationInDevice: part.locationInDevice ?? defaultLocation,
    f07_mainFunction: part.functionZh,
    f08_material: part.material,
    f09_materialReason: part.materialReason ?? d.materialReason,
    f10_manufacturingMethod: part.manufacturingMethod ?? d.mfg,
    f11_internalStructure: part.internalStructure ?? defaultInternalStructure,
    f12_electricalSpecs: part.electricalParams ?? '純機械／結構件（無獨立主動電氣額定參數）',
    f13_mechanicalSpecs: part.mechanicalSpecs ?? `依 ${device.manufacturer ?? '原廠'} ${device.modelNumber ?? device.nameZh} 結構公差與裝配規範設計。`,
    f14_dimensionsWeight: part.dimensionsWeight ?? (device.overallSpecs?.dimensions ? `隸屬整機尺寸 ${device.overallSpecs.dimensions} 之對應模組` : '依原廠機構圖面規格（未公開單件重量）'),
    f15_workingPrinciple: part.physicsPrinciple,
    f16_ioSpec: part.ioSpec ?? '依系統機械連結或匯流排介面進行能量／訊號傳遞。',
    f17_energyConversion: part.energyConversion ?? d.energy,
    f18_relatedParts: relatedParts,
    f18_relationshipNotes:
      part.relationshipNotes ??
      (relatedParts.length > 0
        ? `與 ${relatedParts.map((r) => r.nameZh).join('、')} 構成直接裝配、氣流、熱傳或電氣耦合關係。`
        : '作為整機獨立基準結構或終端單元。'),
    f19_normalOperatingState: part.normalOperatingState ?? d.normalState,
    f20_commonFaults: part.commonFaults.length > 0 ? part.commonFaults : ['機械疲勞、老化或接觸不良'],
    f21_faultSymptoms: defaultFaultSymptoms,
    f22_testMethod: defaultTestMethod,
    f23_repairNotes:
      part.repairNotes ??
      (part.removable
        ? `確認前置件解除後，使用「${part.requiredTool}」標準工具拆卸檢查或依原廠料號更換總成。`
        : '屬整機基準固定結構，維修時應檢查變形、裂紋與接地導通，避免破壞主體。'),
    f24_safetyNotes: part.safetyNotes ?? d.safety,
  }
}
