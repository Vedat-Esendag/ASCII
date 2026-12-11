export { aurora, type AuroraOptions } from './aurora';
export { moon, type MoonOptions } from './moon';
export { snow, type SnowOptions } from './snow';
export { starfield, type StarfieldOptions } from './starfield';
export {
  asciiImageDef,
  auroraDef,
  firefliesDef,
  matrixDef,
  moonDef,
  photoDef,
  plasmaDef,
  rainDef,
  snowDef,
  sparksDef,
  starfieldDef,
  tunnelDef,
  wavesDef,
} from './builtin';
export { plasma, tunnel, matrix, sparks, waves } from './motion';
export { rain, type RainOptions } from './rain';
export { fireflies, type FirefliesOptions } from './fireflies';
export { photo, type PhotoOptions } from './photo';
export { asciiImage, type ConvertOptions } from './convert';
export { suggestLayers, type LayerSuggestion } from './suggest';
export {
  color,
  choice,
  text,
  toggle,
  defineElement,
  getElementDef,
  listElementDefs,
  num,
  resolveSettings,
  type ElementDef,
  type NumberSpec,
  type ColorSpec,
  type ChoiceSpec,
  type ToggleSpec,
  type TextSpec,
  type Settings,
  type SettingSpec,
  type SettingValue,
} from './registry';
export { buildScene, parseScene, type LayerFile, type SceneFile, type Blend } from './scene';
export type { Element } from './util';
export type { BuildContext, ImageLike } from './registry';
