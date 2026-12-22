/**
 * The shape of a cell. Every cell is 3 units wide and 5 units tall, at any
 * size, so a grid always covers the same picture area in the preview and in
 * every export. Rows sit close together, which keeps large areas even instead
 * of striped.
 */
export const CELL_W = 3;
export const CELL_H = 5;
export const CELL_ASPECT = CELL_W / CELL_H;

/** Rows needed so that `cols` columns fill a picture of the given width / height ratio. */
export const rowsFor = (cols: number, aspect: number): number => Math.max(1, Math.round((cols * CELL_ASPECT) / aspect));

/** The nearest whole cell size in pixels for a wanted cell height. */
export function cellPixels(cellHeight: number): { width: number; height: number } {
  const unit = Math.max(1, Math.round(cellHeight / CELL_H));
  return { width: unit * CELL_W, height: unit * CELL_H };
}

/** The smallest whole cell size whose grid is at least `width` pixels wide. */
export function cellHeightFor(cols: number, width: number): number {
  return Math.max(1, Math.ceil(width / (cols * CELL_W) - 1e-6)) * CELL_H;
}
