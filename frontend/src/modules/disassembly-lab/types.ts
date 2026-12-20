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

export interface PartDefinition {
  id: string
  nameZh: string
  nameEn: string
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
  functionZh: string
  physicsPrinciple: string
  ioSpec?: string
  electricalParams?: string
  relatedFormula?: string
  commonFaults: string[]
  virtualTestMethod?: string
  sourceRef?: string
  videoTimeSec?: number
  magnifierDetail?: string
  meterReadingNormal?: { mode: 'DCV' | 'OHM' | 'CONT'; value: string; note: string }
  meterReadingFaulty?: { mode: 'DCV' | 'OHM' | 'CONT'; value: string; note: string }
  deepDive?: DeepDiveNode[]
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

export interface DeviceDefinition {
  id: string
  nameZh: string
  nameEn: string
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
  { id: 'caliper', nameZh: '游標卡尺', nameEn: 'Vernier Caliper', implemented: false, description: '（預留工具：量測軸徑、孔距與散熱片厚度，規劃中）', suitableFor: '機械尺寸量測（規劃中）' },
  { id: 'thermometer', nameZh: '紅外線溫度計', nameEn: 'IR Thermometer', implemented: true, description: '檢測 CPU 散熱器、VRM、馬達外殼與壓縮機工作溫度。', suitableFor: '散熱器、CPU、馬達與電源發熱檢查' },
  { id: 'oscilloscope', nameZh: '訊號示波器', nameEn: 'Oscilloscope', implemented: false, description: '（請至左側「虛擬儀器」頁面操作完整波形示波器）', suitableFor: '請於虛擬儀器實驗室使用' },
]
