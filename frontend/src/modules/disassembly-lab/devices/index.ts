import type { DeviceDefinition } from '../types'
import { CONSUMER_3C_DEVICES } from './consumer3cDevices'
import { DESKTOP_PC_DEVICE } from './desktopPc'
import { BUILTIN_DEVICES_EXTRA } from './extraDevices'
import { HOME_APPLIANCE_DEVICES } from './homeAppliances'
import { INDUSTRIAL_DEVICES } from './industrialDevices'
import { RESIDENTIAL_LAB_DEVICES } from './residential'

export const ALL_BUILTIN_DEVICES: DeviceDefinition[] = [
  DESKTOP_PC_DEVICE,
  ...CONSUMER_3C_DEVICES,
  ...BUILTIN_DEVICES_EXTRA,
  ...HOME_APPLIANCE_DEVICES,
  ...INDUSTRIAL_DEVICES,
  ...RESIDENTIAL_LAB_DEVICES,
]

export const DEVICE_CATEGORY_GROUPS = [
  { key: '3c', label: '💻 電腦與 3C 消費性電子', ids: ['desktop_pc', 'smartphone', 'laptop', 'gaming_controller', 'wireless_earbuds_case'] },
  { key: 'home', label: '🏠 家用電器與聲學', ids: ['desk_fan', 'passive_speaker', 'vacuum_cleaner', 'refrigerator', 'washing_machine', 'hair_dryer', 'rice_cooker', 'microwave_oven', 'toy_train'] },
  { key: 'industrial', label: '⚙️ 空調、電機與電力設備', ids: ['air_conditioner', 'dc_motor', 'power_transformer', 'water_pump'] },
  { key: 'residential', label: '⚡🚰 住宅水電工程實驗室', ids: RESIDENTIAL_LAB_DEVICES.map((d) => d.id) },
]
