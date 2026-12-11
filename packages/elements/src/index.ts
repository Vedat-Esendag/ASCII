export { aurora, type AuroraOptions } from './aurora';
export { moon, type MoonOptions } from './moon';
export { snow, type SnowOptions } from './snow';
export { starfield, type StarfieldOptions } from './starfield';
export { auroraDef, moonDef, photoDef, snowDef, starfieldDef } from './builtin';
export { photo, type PhotoOptions } from './photo';
export { suggestLayers, type LayerSuggestion } from './suggest';
export {
  color,
  defineElement,
  getElementDef,
  listElementDefs,
  num,
  resolveSettings,
  type ElementDef,
  type NumberSpec,
  type ColorSpec,
  type Settings,
  type SettingSpec,
  type SettingValue,
} from './registry';
export { buildScene, parseScene, type LayerFile, type SceneFile, type Blend } from './scene';
export type { Element } from './util';
export type { BuildContext, ImageLike } from './registry';
