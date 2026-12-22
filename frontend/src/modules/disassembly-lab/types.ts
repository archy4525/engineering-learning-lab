export type ToolId =
  | 'hand'
  | 'phillips_screwdriver'
  | 'flathead_screwdriver'
  | 'hex_key'
  | 'torx_driver'
  | 'pliers'
  | 'tweezers'
  | 'pry_tool'
  | 'flashlight'
  | 'magnifier'
  | 'multimeter'
  | 'caliper'
  | 'thermometer'
  | 'oscilloscope'
  | 'pipe_wrench'
  | 'adjustable_wrench'
  | 'voltage_tester'
  | 'clamp_meter'
  | 'pressure_gauge'
  | 'flow_meter'
  | 'spirit_level'
  | 'endoscope'
  | 'anemometer'

/** 可代替 requiredTool 使用的工具（例如水管鉗、活動扳手可完成原本以尖嘴鉗拆裝的管件）。 */
export const TOOL_ALTERNATIVES: Partial<Record<ToolId, ToolId[]>> = {
  pliers: ['pipe_wrench', 'adjustable_wrench'],
}

export function toolSatisfies(required: ToolId, active: ToolId): boolean {
  return required === active || (TOOL_ALTERNATIVES[required]?.includes(active) ?? false)
}

/** 點選零件時會記錄為「量測」的儀器 */
export const MEASURING_TOOLS: ToolId[] = ['multimeter', 'thermometer', 'clamp_meter', 'voltage_tester', 'pressure_gauge', 'flow_meter', 'anemometer']

export interface ToolDefinition {
  id: ToolId
  nameZh: string
  nameEn: string
  implemented: boolean
  description: string
  suitableFor: string
}

export type PartKind =
  | 'shell'
  | 'fastener'
  | 'latch'
  | 'cable'
  | 'pcb'
  | 'ic'
  | 'cooling'
  | 'storage'
  | 'power'
  | 'actuator'
  | 'acoustic'
  | 'gear'

export type MeshShape =
  | 'pc_chassis'
  | 'side_panel_vented'
  | 'front_bezel'
  | 'screw_phillips'
  | 'motherboard_pcb'
  | 'cpu_chip'
  | 'cpu_socket'
  | 'heatsink_fins'
  | 'axial_fan'
  | 'ram_stick'
  | 'ram_latch'
  | 'ram_slot'
  | 'gpu_card'
  | 'pcie_slot'
  | 'psu_unit'
  | 'storage_drive'
  | 'm2_ssd'
  | 'cable_tube'
  | 'coin_battery'
  | 'chipset_block'
  | 'vrm_array'
  | 'capacitor_bank'
  | 'inductor_row'
  | 'mosfet_row'
  | 'fan_grille'
  | 'fan_blades'
  | 'motor_stator'
  | 'motor_rotor'
  | 'fan_base'
  | 'speaker_enclosure'
  | 'speaker_cone'
  | 'speaker_magnet'
  | 'train_shell'
  | 'gear_assembly'
  | 'wheel_axle'
  | 'heating_coil'
  | 'compressor_dome'
  | 'serpentine_coil'
  | 'drum_cylinder'
  | 'belt_pulley'
  | 'transformer_core'
  | 'copper_winding'
  | 'impeller_wheel'
  | 'filter_cartridge'
  | 'magnetron_unit'
  | 'hv_capacitor'
  | 'crossflow_blower'
  | 'phone_display'
  | 'camera_module'
  | 'lipo_battery'
  | 'wireless_coil'
  | 'joystick_module'
  | 'box'

export interface DeepDiveNode {
  titleZh: string
  titleEn: string
  summary: string
  principle: string
  formula?: string
}

export interface TechnicalSourceRecord {
  sourceUrl: string
  sourceTitle: string
  manufacturer: string
  modelNumber: string
  productRevision: string
  documentType: string
  pageNumber: string
  accessDate: string
  supportedComponents: string[]
  verificationStatus: 'verified_official' | 'verified_teardown' | 'partial_public'
  licenseInformation: string
}

export interface SubAssemblyDefinition {
  id: string
  titleZh: string
  titleEn: string
  description: string
  cameraPosition: [number, number, number]
  cameraTarget?: [number, number, number]
  parts: PartDefinition[]
}

export interface PartDefinition {
  id: string
  nameZh: string
  nameEn: string
  commonAliasesZh?: string[]
  oemPartNumber?: string
  appearance?: string
  locationInDevice?: string
  kind: PartKind
  shape: MeshShape
  color: string
  accentColor?: string
  position: [number, number, number]
  rotation?: [number, number, number]
  size: [number, number, number]
  cablePoints?: [number, number, number][]
  explodeOffset: [number, number, number]
  removeDirection?: [number, number, number]
  requiredTool: ToolId
  removable: boolean
  isLatch?: boolean
  isShell?: boolean
  blockedBy: string[]
  installRequires?: string[]
  material: string
  materialReason?: string
  manufacturingMethod?: string
  internalStructure?: string
  functionZh: string
  physicsPrinciple: string
  ioSpec?: string
  electricalParams?: string
  mechanicalSpecs?: string
  dimensionsWeight?: string
  energyConversion?: string
  relatedPartIds?: string[]
  relationshipNotes?: string
  normalOperatingState?: string
  relatedFormula?: string
  commonFaults: string[]
  faultSymptoms?: string[]
  virtualTestMethod?: string
  repairNotes?: string
  safetyNotes?: string
  sourceRef?: string
  videoTimeSec?: number
  magnifierDetail?: string
  meterReadingNormal?: { mode: 'DCV' | 'ACV' | 'OHM' | 'CONT' | 'AIRFLOW'; value: string; note: string }
  meterReadingFaulty?: { mode: 'DCV' | 'ACV' | 'OHM' | 'CONT' | 'AIRFLOW'; value: string; note: string }
  measureTool?: ToolId
  deepDive?: DeepDiveNode[]
  subAssembly?: SubAssemblyDefinition
}

export type SuccessCondition =
  | { type: 'part_inspected'; part_id: string }
  | { type: 'part_removed'; part_id: string }
  | { type: 'part_installed'; part_id: string }
  | { type: 'part_replaced'; part_id: string }
  | { type: 'latch_unlocked'; part_id: string }
  | { type: 'part_measured'; part_id: string }
  | { type: 'all_parts_installed' }
  | { type: 'all_removable_removed' }

export interface MissionDefinition {
  mission_id: string
  number: number
  title: string
  device_id?: string
  mission_type: string
  difficulty: number
  target_parts?: string[]
  required_tools?: ToolId[]
  instructions: string
  initial_removed?: string[]
  initial_unlocked?: string[]
  initial_faulty?: string[]
  success_conditions: SuccessCondition[]
  hints: string[]
  xp_reward: number
  skill_keys: string[]
  source_references?: string[]
}

export interface DeviceOverallSpecs {
  powerRating?: string
  dimensions?: string
  weight?: string
  operatingParams?: string
  keyArchitecture?: string
}

export interface DeviceDefinition {
  id: string
  nameZh: string
  nameEn: string
  manufacturer?: string
  modelNumber?: string
  productRevision?: string
  releaseYear?: string
  verificationStatus?: 'verified_real_model' | 'partial_real_model' | 'generic_pending'
  /** 教學提示建議的量測儀器（未設定時為數位三用電表） */
  defaultMeasureTool?: ToolId
  overallSpecs?: DeviceOverallSpecs
  sources?: TechnicalSourceRecord[]
  category: string
  description: string
  cameraPosition: [number, number, number]
  cameraTarget?: [number, number, number]
  parts: PartDefinition[]
  missions: MissionDefinition[]
}

export interface PartRuntimeState {
  installed: boolean
  unlocked?: boolean
  inspected: boolean
  measured: boolean
  faulty: boolean
  replaced: boolean
}

export interface HistoryEntry {
  action: string
  partId: string
  partName: string
  tool: ToolId
  timestamp: number
}

export interface AssemblyState {
  parts: Record<string, PartRuntimeState>
  trayOrder: string[]
  history: HistoryEntry[]
  errorsCount: number
  explodedRatio: number
}

export type LabMode = 'teach' | 'challenge' | 'exam' | 'free'
export type QualityPreset = 'low' | 'medium' | 'high'

export const TOOLS: ToolDefinition[] = [
  { id: 'hand', nameZh: '徒手／防靜電手套', nameEn: 'ESD Hand', implemented: true, description: '取下已解鎖的側板、RAM、顯示卡、硬碟，或拔插接頭與撥開卡榫。', suitableFor: '側板、卡榫、RAM、顯示卡、電源與資料線接頭' },
  { id: 'phillips_screwdriver', nameZh: '十字螺絲起子', nameEn: 'Phillips #2', implemented: true, description: '拆卸與鎖緊機殼、電源、顯卡擋板、散熱器及主機板的十字螺絲。', suitableFor: '十字固定螺絲' },
  { id: 'pry_tool', nameZh: '塑膠撬棒', nameEn: 'Plastic Spudger', implemented: true, description: '安全撬開塑膠卡榫、前面板與防塵網，避免刮傷 PCB 或外殼。', suitableFor: '塑膠卡扣、CMOS 電池、前面板' },
  { id: 'pliers', nameZh: '尖嘴鉗', nameEn: 'Needle-Nose Pliers', implemented: true, description: '夾持較緊的線材接頭、扇葉螺母或小型五金件。', suitableFor: '緊固螺母、線扣與小型接頭' },
  { id: 'tweezers', nameZh: '防靜電鑷子', nameEn: 'ESD Tweezers', implemented: true, description: '夾取微型螺絲、M.2 固定件與跳線帽。', suitableFor: 'M.2 螺絲與微型電子零件' },
  { id: 'magnifier', nameZh: '放大鏡', nameEn: 'Magnifier', implemented: true, description: '檢視 PCB 印刷型號、電阻色碼、電容鼓包與接腳極性標記。', suitableFor: '任意零件細部與故障痕跡檢查' },
  { id: 'flashlight', nameZh: '檢修手電筒', nameEn: 'Inspection Light', implemented: true, description: '照亮機殼深處的插槽、VRM 與風扇葉片積塵。', suitableFor: '機箱內部照明與視覺檢查' },
  { id: 'multimeter', nameZh: '數位三用電表', nameEn: 'Digital Multimeter', implemented: true, description: '點選零件量測關鍵電壓、電阻或導通狀態，協助故障診斷。', suitableFor: '電源線、風扇、馬達、線圈、電池與主機板測點' },
  { id: 'flathead_screwdriver', nameZh: '一字螺絲起子', nameEn: 'Flathead', implemented: true, description: '鬆開一字槽緊固件與接線端子螺絲。', suitableFor: '接線柱與一字槽螺絲' },
  { id: 'hex_key', nameZh: '六角扳手', nameEn: 'Hex Key', implemented: false, description: '（預留工具：工業機械與馬達法蘭六角螺栓用，於後續機械設備啟用）', suitableFor: '六角內孔螺栓（規劃中）' },
  { id: 'torx_driver', nameZh: 'Torx 星形起子', nameEn: 'Torx Driver', implemented: false, description: '（預留工具：硬碟內部碟盤與筆電星形螺絲用，規劃中）', suitableFor: 'Torx 星形螺絲（規劃中）' },
  { id: 'caliper', nameZh: '游標卡尺', nameEn: 'Vernier Caliper', implemented: true, description: '點選零件讀取外徑、管徑、孔距等尺寸規格。', suitableFor: '管徑、螺紋、零件尺寸量測' },
  { id: 'thermometer', nameZh: '紅外線溫度計', nameEn: 'IR Thermometer', implemented: true, description: '檢測 CPU 散熱器、VRM、馬達外殼與壓縮機工作溫度。', suitableFor: '散熱器、CPU、馬達與電源發熱檢查' },
  { id: 'oscilloscope', nameZh: '訊號示波器', nameEn: 'Oscilloscope', implemented: false, description: '（請至左側「虛擬儀器」頁面操作完整波形示波器）', suitableFor: '請於虛擬儀器實驗室使用' },
  { id: 'pipe_wrench', nameZh: '水管鉗', nameEn: 'Pipe Wrench', implemented: true, description: '夾緊圓管與管件螺牙，拆裝凡而、軟管、壓力桶與泵浦接頭（可代替尖嘴鉗操作管件）。', suitableFor: '給水管件、凡而、泵浦接頭' },
  { id: 'adjustable_wrench', nameZh: '活動扳手', nameEn: 'Adjustable Wrench', implemented: true, description: '調整開口夾持六角螺帽，拆裝軟管螺帽與固定螺帽（可代替尖嘴鉗操作管件）。', suitableFor: '六角螺帽、軟管接頭' },
  { id: 'voltage_tester', nameZh: '非接觸驗電筆', nameEn: 'Non-Contact Voltage Tester', implemented: true, description: '靠近電線或端子判斷是否帶電（只能判斷火線是否有電，不能確認中性線斷路）。', suitableFor: '插座、開關、配電箱帶電確認' },
  { id: 'clamp_meter', nameZh: '鉤錶（交流鉤式電流表）', nameEn: 'AC Clamp Meter', implemented: true, description: '鉤住單一導線量測負載電流，不需斷線；同時鉤住 L 與 N 可檢測漏電差值。', suitableFor: '分路電流、馬達電流、漏電檢測' },
  { id: 'pressure_gauge', nameZh: '水壓表', nameEn: 'Water Pressure Gauge', implemented: true, description: '接在龍頭或測試口讀取給水壓力（kgf/cm²），也用於管路保壓測漏。', suitableFor: '給水壓力、加壓馬達、保壓測試' },
  { id: 'flow_meter', nameZh: '流量計', nameEn: 'Flow Meter', implemented: true, description: '量測出水流量（L/min），判斷起泡器堵塞或管路阻塞。', suitableFor: '龍頭、蓮蓬頭、泵浦流量' },
  { id: 'spirit_level', nameZh: '水平尺', nameEn: 'Spirit Level', implemented: true, description: '檢查排水管坡度與設備是否水平（排水管 Ø50 至少 1/50）。', suitableFor: '排水坡度、馬桶與面盆水平' },
  { id: 'endoscope', nameZh: '管路內視鏡', nameEn: 'Pipe Inspection Camera', implemented: true, description: '伸入管內觀察堵塞、結垢與破損位置。', suitableFor: '排水管、存水彎、立管內部' },
  { id: 'anemometer', nameZh: '風速計', nameEn: 'Anemometer', implemented: true, description: '量測出風口風速（m/s），判斷濾網阻塞或風扇異常。', suitableFor: '冷氣出風口、濾網阻塞、風扇風量' },
]
