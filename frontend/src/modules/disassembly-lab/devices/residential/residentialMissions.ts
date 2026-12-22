import type { DeviceDefinition, MissionDefinition } from '../../types'
import { RES_BREAKER_PANEL_DEVICE } from './breakerPanel'
import { RES_DRAINAGE_SYSTEM_DEVICE } from './drainageSystem'
import { RES_FAUCET_LF6188_DEVICE } from './faucetUnit'
import { RES_LED_BULB_E27_DEVICE } from './ledBulbE27'
import { RES_WASHBASIN_TRAP_DEVICE } from './sinkTrapDrain'
import { RES_TOILET_UNIT_DEVICE } from './toiletUnit'
import { RES_WALL_OUTLET_DEVICE } from './wallOutlet'
import { RES_WALL_SWITCH_DEVICE } from './wallSwitch'
import { RES_WATER_SUPPLY_DEVICE } from './waterSupplySystem'

export type ResidentialMissionCategory = 'electrical' | 'plumbing' | 'toilet_house'

export interface ResidentialMissionEntry {
  missionId: string
  number: number
  titleZh: string
  category: ResidentialMissionCategory
  deviceId: string
  /** 透天厝中的設備位置（對應 townhouse4F 設備 id） */
  houseEquipmentId: string
  symptomZh: string
  /** 隨機化故障原因：每次出題抽一個作為情境敘述，最終維修目標仍為該任務的故障零件 */
  causeVariantsZh: string[]
}

const DEVICES: DeviceDefinition[] = [
  RES_LED_BULB_E27_DEVICE,
  RES_WALL_SWITCH_DEVICE,
  RES_WALL_OUTLET_DEVICE,
  RES_BREAKER_PANEL_DEVICE,
  RES_FAUCET_LF6188_DEVICE,
  RES_WASHBASIN_TRAP_DEVICE,
  RES_DRAINAGE_SYSTEM_DEVICE,
  RES_TOILET_UNIT_DEVICE,
  RES_WATER_SUPPLY_DEVICE,
]

export const RESIDENTIAL_MISSION_CATALOG: ResidentialMissionEntry[] = [
  { missionId: 'RES-01', number: 1, titleZh: '電燈不亮', category: 'electrical', deviceId: 'res_led_bulb_e27', houseEquipmentId: 'eq_2f_light', symptomZh: '2F 房間開關按下燈不亮', causeVariantsZh: ['LED 驅動電路電容老化', '燈泡長期高溫使用', '雷雨後突波損壞驅動板'] },
  { missionId: 'RES-02', number: 2, titleZh: '燈泡接觸異常', category: 'electrical', deviceId: 'res_led_bulb_e27', houseEquipmentId: 'eq_2f_light', symptomZh: '燈泡忽亮忽暗、燈座發熱', causeVariantsZh: ['燈座中央接點彈片疲乏', '燈頭螺紋氧化', '燈泡未旋緊'] },
  { missionId: 'RES-03', number: 3, titleZh: '開關故障', category: 'electrical', deviceId: 'res_wall_switch', houseEquipmentId: 'eq_2f_switch', symptomZh: '按開關沒反應，換燈泡也無效', causeVariantsZh: ['開關接點燒蝕', '端子螺絲鬆脫', '翹板內彈簧斷裂'] },
  { missionId: 'RES-04', number: 4, titleZh: '樓梯兩地控制異常', category: 'electrical', deviceId: 'res_wall_switch', houseEquipmentId: 'eq_stair_switch', symptomZh: '樓梯燈樓下能開、樓上卻關不掉', causeVariantsZh: ['雙切開關 1/3 端子接反', '雙切開關內部切換片卡死', '跨接線（travelers）一條斷路'] },
  { missionId: 'RES-05', number: 5, titleZh: '插座沒電', category: 'electrical', deviceId: 'res_wall_outlet', houseEquipmentId: 'eq_3f_outlet', symptomZh: '插座沒電但驗電筆測短孔會亮', causeVariantsZh: ['中性線退線', '插座背面快速端子接觸不良', '上一個插座的跨接 N 線鬆脫'] },
  { missionId: 'RES-06', number: 6, titleZh: '房間全停電', category: 'electrical', deviceId: 'res_breaker_panel', houseEquipmentId: 'eq_panel', symptomZh: '2F 房間燈與插座同時沒電', causeVariantsZh: ['N 端子排螺絲鬆脫氧化', '裝修時 N 線被壓斷', '端子排過熱燒黑'] },
  { missionId: 'RES-07', number: 7, titleZh: '分路斷路器跳脫', category: 'electrical', deviceId: 'res_breaker_panel', houseEquipmentId: 'eq_panel', symptomZh: '廚房開關跳脫後扳不回去', causeVariantsZh: ['熱動雙金屬片疲勞', '脫扣機構損壞', '開關多次短路分斷接點燒蝕'] },
  { missionId: 'RES-08', number: 8, titleZh: '過載', category: 'electrical', deviceId: 'res_breaker_panel', houseEquipmentId: 'eq_panel', symptomZh: '同時用電暖器與吹風機就跳電', causeVariantsZh: ['電暖器 1500 W＋吹風機 1400 W 同迴路', '烤箱＋電鍋＋微波爐同迴路', '延長線串接多個大功率電器'] },
  { missionId: 'RES-09', number: 9, titleZh: '虛擬漏電', category: 'electrical', deviceId: 'res_breaker_panel', houseEquipmentId: 'eq_panel', symptomZh: '浴室插上吹風機就跳電', causeVariantsZh: ['吹風機受潮絕緣劣化', '浴室插座進水', '電熱水器加熱管破裂'] },
  { missionId: 'RES-10', number: 10, titleZh: 'PE 接地異常辨識', category: 'electrical', deviceId: 'res_wall_outlet', houseEquipmentId: 'eq_3f_outlet', symptomZh: '電腦機殼摸起來麻麻的', causeVariantsZh: ['假三孔插座未接 PE', 'PE 線在接線盒內斷開', 'PE 被誤接到中性線'] },
  { missionId: 'RES-11', number: 11, titleZh: '水龍頭滴水', category: 'plumbing', deviceId: 'res_faucet_lf6188', houseEquipmentId: 'eq_2f_basin', symptomZh: '龍頭關緊仍持續滴水', causeVariantsZh: ['陶瓷片刮傷', '砂粒卡在閥芯', '閥芯 O 型環老化'] },
  { missionId: 'RES-12', number: 12, titleZh: '底座漏水', category: 'plumbing', deviceId: 'res_faucet_lf6188', houseEquipmentId: 'eq_2f_basin', symptomZh: '龍頭底座周圍一直有水', causeVariantsZh: ['底座 U 型墊老化', '固定片鬆動', '安裝時墊片偏位'] },
  { missionId: 'RES-13', number: 13, titleZh: '出水量不足', category: 'plumbing', deviceId: 'res_faucet_lf6188', houseEquipmentId: 'eq_2f_basin', symptomZh: '只有這個龍頭水量很小', causeVariantsZh: ['起泡器濾網水垢', '停水復水後砂粒堵塞', '起泡器整流片變形'] },
  { missionId: 'RES-14', number: 14, titleZh: '三角凡而異常', category: 'plumbing', deviceId: 'res_washbasin_trap', houseEquipmentId: 'eq_2f_basin', symptomZh: '冷水明顯比熱水小', causeVariantsZh: ['凡而閥心卡死半開', '凡而內濾網堵塞', '凡而把手滑牙'] },
  { missionId: 'RES-15', number: 15, titleZh: '軟管漏水', category: 'plumbing', deviceId: 'res_washbasin_trap', houseEquipmentId: 'eq_2f_basin', symptomZh: '洗手台下櫃底板潮濕', causeVariantsZh: ['編織軟管內管老化', '軟管螺帽墊片硬化', '軟管被彎折過度'] },
  { missionId: 'RES-16', number: 16, titleZh: '洗手台排水慢', category: 'plumbing', deviceId: 'res_washbasin_trap', houseEquipmentId: 'eq_2f_basin', symptomZh: '洗臉水要好久才排掉', causeVariantsZh: ['落水頭提籃纏頭髮', '皂垢沉積', '牙膏蓋掉入落水頭'] },
  { missionId: 'RES-17', number: 17, titleZh: '落水頭漏水', category: 'plumbing', deviceId: 'res_washbasin_trap', houseEquipmentId: 'eq_2f_basin', symptomZh: '排水時盆下滴水', causeVariantsZh: ['上密封墊老化', '固定螺帽鬆動', '矽利康剝離'] },
  { missionId: 'RES-18', number: 18, titleZh: '存水彎堵塞', category: 'plumbing', deviceId: 'res_washbasin_trap', houseEquipmentId: 'eq_2f_basin', symptomZh: '洗手台完全不排水', causeVariantsZh: ['存水彎內頭髮皂垢結塊', '異物掉入', '長期未清潔'] },
  { missionId: 'RES-19', number: 19, titleZh: '浴室臭味', category: 'plumbing', deviceId: 'res_drainage_vent', houseEquipmentId: 'eq_drain_stack', symptomZh: '水封都正常，天花板仍有臭味', causeVariantsZh: ['通管後清潔口未鎖回', '清潔口墊圈遺失', '清潔口蓋裂開'] },
  { missionId: 'RES-20', number: 20, titleZh: '地排防臭失效', category: 'plumbing', deviceId: 'res_washbasin_trap', houseEquipmentId: 'eq_2f_floor_drain', symptomZh: '浴室地排一直冒臭味', causeVariantsZh: ['深水封芯乾涸', '防臭蓋板卡頭髮', '水封芯破裂'] },
  { missionId: 'RES-21', number: 21, titleZh: '水箱持續進水', category: 'toilet_house', deviceId: 'res_toilet_unit', houseEquipmentId: 'eq_1f_toilet', symptomZh: '馬桶整天有流水聲', causeVariantsZh: ['進水閥隔膜卡砂', '浮筒卡住', '水位調太高超過溢流管'] },
  { missionId: 'RES-22', number: 22, titleZh: '水箱無法進水', category: 'toilet_house', deviceId: 'res_toilet_unit', houseEquipmentId: 'eq_1f_toilet', symptomZh: '沖完水後水箱不再進水', causeVariantsZh: ['三角凡而濾網堵塞', '三角凡而被關閉', '進水軟管折到'] },
  { missionId: 'RES-23', number: 23, titleZh: '沖水無力', category: 'toilet_house', deviceId: 'res_toilet_unit', houseEquipmentId: 'eq_1f_toilet', symptomZh: '按大水卻沖不乾淨', causeVariantsZh: ['水位設定過低', '按鈕頂桿過短', '排水閥卡滯開啟不足'] },
  { missionId: 'RES-24', number: 24, titleZh: '底部異味', category: 'toilet_house', deviceId: 'res_toilet_unit', houseEquipmentId: 'eq_1f_toilet', symptomZh: '馬桶底座周圍有糞臭味', causeVariantsZh: ['油泥圈老化龜裂', '馬桶晃動擠裂油泥', '重新安裝未換油泥'] },
  { missionId: 'RES-25', number: 25, titleZh: '水封異常', category: 'toilet_house', deviceId: 'res_toilet_unit', houseEquipmentId: 'eq_1f_toilet', symptomZh: '便器水面比平常低', causeVariantsZh: ['補水管脫落', '水道內異物產生毛細虹吸', '樓上排水造成負壓抽吸'] },
  { missionId: 'RES-26', number: 26, titleZh: '四樓水壓不足', category: 'toilet_house', deviceId: 'res_water_supply_roof', houseEquipmentId: 'eq_roof_booster', symptomZh: '4F 蓮蓬頭水量很小', causeVariantsZh: ['加壓馬達壓力開關膜片破損', '控制盒進水接點鏽蝕', '壓力開關設定值被調太低'] },
  { missionId: 'RES-27', number: 27, titleZh: '水塔水位異常', category: 'toilet_house', deviceId: 'res_water_supply_roof', houseEquipmentId: 'eq_roof_tank', symptomZh: '溢流管整天流水', causeVariantsZh: ['高水位電極結垢', '電極線被老鼠咬斷', '水位控制器繼電器黏住'] },
  { missionId: 'RES-28', number: 28, titleZh: '加壓馬達頻繁啟動', category: 'toilet_house', deviceId: 'res_water_supply_roof', houseEquipmentId: 'eq_roof_booster', symptomZh: '加壓馬達噠噠噠一直啟停', causeVariantsZh: ['壓力桶隔膜破損失壓', '壓力桶預壓多年未補', '充氣嘴漏氣'] },
  { missionId: 'RES-29', number: 29, titleZh: '全屋疑似漏水', category: 'toilet_house', deviceId: 'res_water_supply_roof', houseEquipmentId: 'eq_cold_riser', symptomZh: '水費翻倍、牆面壁癌', causeVariantsZh: ['牆內壓接頭 O 型環老化', '地震造成管線位移', '施工鑽孔誤傷水管'] },
  { missionId: 'RES-30', number: 30, titleZh: '排水通氣異常', category: 'toilet_house', deviceId: 'res_drainage_vent', houseEquipmentId: 'eq_vent_cap', symptomZh: '樓上沖水樓下咕嚕冒臭', causeVariantsZh: ['通氣帽被鳥巢堵住', '落葉堆積在防蟲網', '裝修時通氣管被封死'] },
]

export function findResidentialMission(missionId: string): { entry: ResidentialMissionEntry; device: DeviceDefinition; mission: MissionDefinition } | null {
  const entry = RESIDENTIAL_MISSION_CATALOG.find((e) => e.missionId === missionId)
  if (!entry) return null
  const device = DEVICES.find((d) => d.id === entry.deviceId)
  const mission = device?.missions.find((m) => m.mission_id === missionId)
  return device && mission ? { entry, device, mission } : null
}

/** 隨機抽一個已實作任務與故障原因（random 可注入以便測試） */
export function pickRandomResidentialMission(random: () => number = Math.random, category?: ResidentialMissionCategory) {
  const pool = RESIDENTIAL_MISSION_CATALOG.filter((e) => (!category || e.category === category) && findResidentialMission(e.missionId))
  const entry = pool[Math.floor(random() * pool.length) % pool.length]
  const cause = entry.causeVariantsZh[Math.floor(random() * entry.causeVariantsZh.length) % entry.causeVariantsZh.length]
  return { entry, causeZh: cause }
}

const REPAIR_KEY = 'res-house-repaired'

export function loadResidentialRepairs(): string[] {
  if (typeof localStorage === 'undefined') return []
  try {
    const parsed = JSON.parse(localStorage.getItem(REPAIR_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

/** 拆解頁完成住宅任務時呼叫，透天厝頁面據此清除對應故障（回寫住宅狀態）。 */
export function recordResidentialRepair(deviceId: string, missionId: string): void {
  if (typeof localStorage === 'undefined') return
  if (!RESIDENTIAL_MISSION_CATALOG.some((e) => e.missionId === missionId && e.deviceId === deviceId)) return
  const cur = loadResidentialRepairs()
  if (cur.includes(missionId)) return
  localStorage.setItem(REPAIR_KEY, JSON.stringify([...cur, missionId]))
}

export function clearResidentialRepairs(): void {
  if (typeof localStorage !== 'undefined') localStorage.removeItem(REPAIR_KEY)
}
