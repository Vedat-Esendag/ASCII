import type { CharGrid, RGB } from '../grid/CharGrid';
import type { GlyphAtlas } from './GlyphAtlas';
import { Program, RenderTarget, createTexture } from './gl';
import { BLUR_FS, COMPOSITE_FS, DOWNSAMPLE_FS, FULLSCREEN_VS, GLYPH_FS, LOOSE_FS, LOOSE_VS } from './shaders';

export interface RenderSettings {
  /** Background color behind every cell. */
  background: RGB;
  /** Glow strength. 0 turns the glow passes off. */
  glow: number;
  /** 0 = wide, soft haze; 1 = tight halo hugging each glyph. */
  glowTightness: number;
  /** Corner darkening, 0..1. */
  vignette: number;
  /** How much far cells (depth 1) dim, 0..1. */
  fog: number;
  /** Dark lines across the picture, like an old monitor, 0..1. */
  scanlines: number;
}

export const DEFAULT_RENDER_SETTINGS: RenderSettings = {
  background: { r: 0, g: 0, b: 0 },
  glow: 0.5,
  glowTightness: 0.5,
  vignette: 0,
  fog: 0,
  scanlines: 0,
};

/** What {@link LOOSE_VS} draws: fills, free characters, or the ones that are held. */
const FILLS = 0;
const LETTERS = 1;
const HELD = 2;

/** Glow is blurred at three sizes, then added back. */
const GLOW_LEVELS = 3;

/** Cell height the glow was tuned at. Other sizes scale it, so an export glows like the preview. */
const GLOW_CELL = 20;

/** A grid on the graphics card: characters, colours and fills. */
interface GridTextures {
  cols: number;
  rows: number;
  textures: WebGLTexture[];
}

interface GlowLevel {
  a: RenderTarget;
  b: RenderTarget;
}

/**
 * Turns a {@link CharGrid} into pixels with WebGL2.
 *
 * 1. Glyph pass: one full-screen draw reads the grid from two small data
 *    textures and stamps each cell's glyph from the atlas.
 * 2. Glow: the result is downsampled and blurred at three sizes.
 * 3. Composite: background, cells, glow, scanlines and a vignette go to the screen.
 *
 * Cost doesn't depend on how many cells are filled, so a full screen of
 * characters is as cheap as an empty one.
 */
export class Renderer {
  readonly gl: WebGL2RenderingContext;
  readonly settings: RenderSettings;

  private readonly glyphProgram: Program;
  private readonly downProgram: Program;
  private readonly blurProgram: Program;
  private readonly compositeProgram: Program;
  /** Made when characters first leave their cells. */
  private looseProgram: Program | null = null;
  private readonly vao: WebGLVertexArrayObject;

  private atlasTexture: WebGLTexture | null = null;
  private atlasVersion = -1;
  private atlasRef: GlyphAtlas | null = null;
  private readonly back: GridTextures = { cols: -1, rows: -1, textures: [] };
  private readonly front: GridTextures = { cols: -1, rows: -1, textures: [] };
  private poseTexture: WebGLTexture | null = null;
  private poseSize = { cols: -1, rows: -1 };

  private scene: RenderTarget | null = null;
  private glowLevels: GlowLevel[] = [];
  /** How many times the glow is halved before its first blur. -1 when there are no targets. */
  private glowShift = -1;
  private width = 0;
  private height = 0;

  constructor(
    readonly canvas: HTMLCanvasElement | OffscreenCanvas,
    settings: Partial<RenderSettings> = {},
  ) {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    }) as WebGL2RenderingContext | null;
    if (!gl) throw new Error('WebGL2 is not available in this browser');
    this.gl = gl;
    this.settings = { ...DEFAULT_RENDER_SETTINGS, ...settings };

    this.glyphProgram = new Program(gl, FULLSCREEN_VS, GLYPH_FS);
    this.downProgram = new Program(gl, FULLSCREEN_VS, DOWNSAMPLE_FS);
    this.blurProgram = new Program(gl, FULLSCREEN_VS, BLUR_FS);
    this.compositeProgram = new Program(gl, FULLSCREEN_VS, COMPOSITE_FS);
    this.vao = gl.createVertexArray()!;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  }

  /** Size of the drawing buffer in device pixels. */
  get size(): { width: number; height: number } {
    return { width: this.width, height: this.height };
  }

  /** Sets the drawing buffer size in device pixels. */
  resize(width: number, height: number): void {
    width = Math.max(1, Math.floor(width));
    height = Math.max(1, Math.floor(height));
    if (width === this.width && height === this.height) return;
    this.width = width;
    this.height = height;
    this.canvas.width = width;
    this.canvas.height = height;

    this.scene?.dispose();
    this.scene = new RenderTarget(this.gl, width, height);
    this.dropGlow();
  }

  private dropGlow(): void {
    this.glowLevels.forEach((l) => (l.a.dispose(), l.b.dispose()));
    this.glowLevels = [];
    this.glowShift = -1;
  }

  /** Makes the glow targets for a cell size. Bigger cells blur at a smaller scale, so the halo grows with them. */
  private prepareGlow(cellHeight: number): number {
    const shift = Math.max(0, Math.round(Math.log2(cellHeight / GLOW_CELL)));
    if (shift !== this.glowShift) {
      this.dropGlow();
      for (let i = 1; i <= GLOW_LEVELS; i++) {
        const w = Math.max(1, Math.round(this.width / 2 ** (i + shift)));
        const h = Math.max(1, Math.round(this.height / 2 ** (i + shift)));
        this.glowLevels.push({ a: new RenderTarget(this.gl, w, h), b: new RenderTarget(this.gl, w, h) });
      }
      this.glowShift = shift;
    }
    return cellHeight / GLOW_CELL / 2 ** shift;
  }

  /**
   * Where the grid's top-left corner lands, in device pixels. The grid is
   * centered, so any leftover pixels are split evenly on each side.
   */
  gridOffset(grid: CharGrid, atlas: GlyphAtlas): { x: number; y: number } {
    return {
      x: Math.floor((this.width - grid.cols * atlas.cellWidth) / 2),
      y: Math.floor((this.height - grid.rows * atlas.cellHeight) / 2),
    };
  }

  /**
   * Draws one frame. `level` is the loudness of a soundtrack, 0..1: the glow
   * swells with it. With `pose`, characters are drawn away from their cells:
   * four numbers per cell, as in {@link Loose.pose}. `front` is a second grid
   * of the same size and charset that stays in place. Loose characters pass
   * behind it, except the ones that are held.
   */
  render(grid: CharGrid, atlas: GlyphAtlas, level = 0, pose?: Float32Array, front?: CharGrid): void {
    if (front && (front.charset !== grid.charset || front.cols !== grid.cols || front.rows !== grid.rows)) {
      throw new Error('The grid in front must have the same size and charset as the one behind it');
    }
    if (!this.scene) throw new Error('Call resize() before render()');
    const gl = this.gl;
    const s = this.settings;

    atlas.update(grid.charset);
    this.uploadAtlas(atlas);
    this.uploadGrid(grid, this.back);
    if (front) this.uploadGrid(front, this.front);
    gl.bindVertexArray(this.vao);

    // 1. Glyphs
    this.scene.bind();
    if (pose) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      this.uploadPose(grid, pose);
      const loose = (this.looseProgram ??= new Program(gl, LOOSE_VS, LOOSE_FS));
      this.useGrid(loose, atlas, grid, this.back, gl.LINEAR);
      this.drawLoose(loose, grid, FILLS);
      this.drawLoose(loose, grid, LETTERS);
      if (front) {
        this.useGrid(this.glyphProgram, atlas, front, this.front, gl.NEAREST);
        this.draw();
        this.useGrid(loose, atlas, grid, this.back, gl.LINEAR);
      }
      this.drawLoose(loose, grid, HELD);
      gl.disable(gl.BLEND);
    } else {
      this.useGrid(this.glyphProgram, atlas, grid, this.back, gl.NEAREST);
      this.draw();
    }

    // 2. Glow
    const glowOn = s.glow > 0;
    if (glowOn) {
      const spread = this.prepareGlow(atlas.cellHeight);
      let source: RenderTarget = this.scene;
      for (const level of this.glowLevels) {
        level.a.bind();
        this.downProgram.use().int('uSource', 0).vec2('uTexel', 1 / source.width, 1 / source.height);
        this.bindTexture(0, source.texture);
        this.draw();

        level.b.bind();
        this.blurProgram.use().int('uSource', 0).vec2('uDirection', spread / level.a.width, 0);
        this.bindTexture(0, level.a.texture);
        this.draw();

        level.a.bind();
        this.blurProgram.vec2('uDirection', 0, spread / level.a.height);
        this.bindTexture(0, level.b.texture);
        this.draw();

        source = level.a;
      }
    }

    // 3. Composite
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    this.compositeProgram
      .use()
      .int('uScene', 0)
      .int('uGlow0', 1)
      .int('uGlow1', 2)
      .int('uGlow2', 3)
      .vec3('uBackground', s.background.r, s.background.g, s.background.b)
      .float('uGlow', glowOn ? s.glow * (1 + 0.8 * level) : 0)
      .float('uGlowTight', s.glowTightness)
      .float('uVignette', s.vignette)
      .float('uScanlines', s.scanlines)
      .float('uLine', Math.max(3, atlas.cellHeight / 3))
      .vec2('uResolution', this.width, this.height);
    this.bindTexture(0, this.scene.texture);
    for (let i = 0; i < GLOW_LEVELS; i++) this.bindTexture(1 + i, glowOn ? this.glowLevels[i]!.a.texture : null);
    this.draw();
    gl.bindVertexArray(null);
  }

  /** Gets a program ready to draw a grid. Characters in their cells line up with the pixels. Turned ones need smoothing. */
  private useGrid(program: Program, atlas: GlyphAtlas, grid: CharGrid, from: GridTextures, filter: number): void {
    const gl = this.gl;
    const offset = this.gridOffset(grid, atlas);
    program
      .use()
      .int('uAtlas', 0)
      .int('uCells', 1)
      .int('uColors', 2)
      .int('uFills', 3)
      .vec2('uResolution', this.width, this.height)
      .vec2('uOffset', offset.x, offset.y)
      .vec2('uCellSize', atlas.cellWidth, atlas.cellHeight)
      .vec2('uAtlasSize', atlas.width, atlas.height)
      .float('uFog', this.settings.fog);
    gl.uniform2i(program.loc('uGridSize'), grid.cols, grid.rows);
    gl.uniform1i(program.loc('uAtlasColumns'), atlas.columns);
    from.textures.forEach((texture, i) => this.bindTexture(1 + i, texture));
    this.bindTexture(0, this.atlasTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  }

  private uploadPose({ cols, rows }: CharGrid, pose: Float32Array): void {
    const gl = this.gl;
    if (pose.length !== cols * rows * 4) throw new RangeError('The pose must have four numbers per cell');
    gl.activeTexture(gl.TEXTURE4);
    if (!this.poseTexture) this.poseTexture = createTexture(gl, 1, 1, gl.NEAREST);
    gl.bindTexture(gl.TEXTURE_2D, this.poseTexture);
    if (cols !== this.poseSize.cols || rows !== this.poseSize.rows) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, cols, rows, 0, gl.RGBA, gl.FLOAT, pose);
      this.poseSize = { cols, rows };
    } else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols, rows, gl.RGBA, gl.FLOAT, pose);
  }

  private drawLoose(program: Program, { cols, rows }: CharGrid, part: number): void {
    program.int('uPose', 4).int('uPart', part);
    this.gl.drawArraysInstanced(this.gl.TRIANGLE_STRIP, 0, 4, cols * rows);
  }

  /** Frees every GPU resource, and the context itself. Browsers only allow about 16 at once. */
  dispose(): void {
    const gl = this.gl;
    this.scene?.dispose();
    this.dropGlow();
    [this.atlasTexture, this.poseTexture, ...this.back.textures, ...this.front.textures].forEach((t) => t && gl.deleteTexture(t));
    [this.glyphProgram, this.downProgram, this.blurProgram, this.compositeProgram, this.looseProgram].forEach((p) => p?.dispose());
    gl.deleteVertexArray(this.vao);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  private draw(): void {
    this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
  }

  private bindTexture(unit: number, texture: WebGLTexture | null): void {
    this.gl.activeTexture(this.gl.TEXTURE0 + unit);
    this.gl.bindTexture(this.gl.TEXTURE_2D, texture);
  }

  private uploadAtlas(atlas: GlyphAtlas): void {
    if (this.atlasRef === atlas && this.atlasVersion === atlas.version && this.atlasTexture) return;
    const gl = this.gl;
    if (!this.atlasTexture) this.atlasTexture = createTexture(gl, 1, 1, gl.NEAREST);
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, atlas.canvas as TexImageSource);
    this.atlasRef = atlas;
    this.atlasVersion = atlas.version;
  }

  private uploadGrid(grid: CharGrid, to: GridTextures): void {
    const gl = this.gl;
    const { cols, rows } = grid;
    if (cols === 0 || rows === 0) return;
    const parts = [grid.cells, grid.colors, grid.fills];
    if (cols !== to.cols || rows !== to.rows) {
      to.textures.forEach((t) => gl.deleteTexture(t));
      to.textures = parts.map((data) => createTexture(gl, cols, rows, gl.NEAREST, data));
      to.cols = cols;
      to.rows = rows;
      return;
    }
    parts.forEach((data, i) => {
      gl.bindTexture(gl.TEXTURE_2D, to.textures[i]!);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols, rows, gl.RGBA, gl.UNSIGNED_BYTE, data);
    });
  }
}
