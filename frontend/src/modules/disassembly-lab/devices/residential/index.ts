import type { DeviceDefinition } from '../../types'
import { RES_LED_BULB_E27_DEVICE } from './ledBulbE27'
import { RES_WALL_SWITCH_DEVICE } from './wallSwitch'
import { RES_WALL_OUTLET_DEVICE } from './wallOutlet'
import { RES_TOILET_UNIT_DEVICE } from './toiletUnit'
import { RES_FAUCET_LF6188_DEVICE } from './faucetUnit'
import { RES_WASHBASIN_TRAP_DEVICE } from './sinkTrapDrain'
import { RES_BREAKER_PANEL_DEVICE } from './breakerPanel'
import { RES_WATER_SUPPLY_DEVICE } from './waterSupplySystem'
import { RES_DRAINAGE_SYSTEM_DEVICE } from './drainageSystem'

export const RESIDENTIAL_LAB_DEVICES: DeviceDefinition[] = [
  RES_LED_BULB_E27_DEVICE,
  RES_WALL_SWITCH_DEVICE,
  RES_WALL_OUTLET_DEVICE,
  RES_TOILET_UNIT_DEVICE,
  RES_FAUCET_LF6188_DEVICE,
  RES_WASHBASIN_TRAP_DEVICE,
  RES_BREAKER_PANEL_DEVICE,
  RES_WATER_SUPPLY_DEVICE,
  RES_DRAINAGE_SYSTEM_DEVICE,
]

export {
  RES_LED_BULB_E27_DEVICE,
  RES_WALL_SWITCH_DEVICE,
  RES_WALL_OUTLET_DEVICE,
  RES_TOILET_UNIT_DEVICE,
  RES_FAUCET_LF6188_DEVICE,
  RES_WASHBASIN_TRAP_DEVICE,
  RES_BREAKER_PANEL_DEVICE,
  RES_WATER_SUPPLY_DEVICE,
  RES_DRAINAGE_SYSTEM_DEVICE,
}
export * from './electricalSolver'
export * from './breakerPanelSolver'
export * from './waterSupplySolver'
export * from './drainageSolver'
export * from './toiletTankPhysics'
export * from './faucetPhysics'
export * from './sinkDrainPhysics'
