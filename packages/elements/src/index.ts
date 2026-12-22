export { aurora, type AuroraOptions } from './aurora';
export { moon, type MoonOptions } from './moon';
export { mountains, type MountainsOptions } from './mountains';
export { snow, type SnowOptions } from './snow';
export { starfield, type StarfieldOptions } from './starfield';
export { matrix, plasma, sparks, tunnel, waves } from './motion';
export { Light, Sketch, still } from './light';
export { rain, type RainOptions } from './rain';
export { fireflies, type FirefliesOptions } from './fireflies';
export * from './builtin';
export { picture, type PictureMode, type PictureOptions, type PictureSpace } from './picture/picture';
export { MOTIONS, type MotionName, type MotionOptions } from './picture/motion';
export { DEFAULT_FRAME, boardAspect, windowFor, type Frame, type Window } from './picture/resample';
export { textLayer, type Letterer, type TextOptions } from './text';
export { LOOKS, applyLook, boardLook, findLook, type LookPreset } from './looks';
export { emptyPaint, paintLayer, resizePaint, type Mark, type Paint } from './paint';
export {
  MASK_SIZE,
  drawShape,
  emptyMask,
  maskWeights,
  packMask,
  selectSimilar,
  unpackMask,
  type Mask,
  type Shape,
} from './mask';
export { REVEALS, applyReveal, revealAt, type Reveal, type RevealName } from './reveal';
export {
  applies,
  color,
  choice,
  text,
  toggle,
  defineElement,
  getElementDef,
  listElementDefs,
  num,
  resolveSettings,
  type BuildContext,
  type ElementDef,
  type ImageLike,
  type NumberSpec,
  type ColorSpec,
  type ChoiceSpec,
  type ToggleSpec,
  type TextSpec,
  type Settings,
  type SettingSpec,
  type SettingValue,
} from './registry';
export {
  DEFAULT_LOOK,
  basePicture,
  blankScene,
  buildScene,
  composite,
  contentWindow,
  newLayer,
  parseScene,
  renderSettings,
  sceneToJson,
  type Blend,
  type Board,
  type LayerCache,
  type LayerFile,
  type Look,
  type SceneEnv,
  type SceneFile,
} from './scene';
export type { Element } from './util';
