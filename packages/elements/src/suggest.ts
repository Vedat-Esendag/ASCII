import type { ImageLike } from './registry';

export interface LayerSuggestion {
  /** Element id to add. */
  element: string;
  /** Why it fits, in plain words, for the person deciding. */
  reason: string;
}

/**
 * Simple rules from the picture's brightness and color. Not an AI model: it
 * looks at where the picture is dark or bright, and suggests a layer that
 * would fit there.
 */
export function suggestLayers(image: ImageLike): LayerSuggestion[] {
  const { width, height, data } = image;
  if (width === 0 || height === 0) return [];

  // Average the top third and the bottom third.
  const band = (fromRow: number, toRow: number) => {
    let r = 0;
    let g = 0;
    let b = 0;
    let n = 0;
    for (let y = fromRow; y < toRow; y += 2) {
      for (let x = 0; x < width; x += 2) {
        const k = (y * width + x) * 4;
        r += data[k] ?? 0;
        g += data[k + 1] ?? 0;
        b += data[k + 2] ?? 0;
        n++;
      }
    }
    const R = r / n / 255;
    const G = g / n / 255;
    const B = b / n / 255;
    return { lum: 0.2126 * R + 0.7152 * G + 0.0722 * B, R, G, B };
  };

  const top = band(0, Math.floor(height / 3));
  const suggestions: LayerSuggestion[] = [];

  if (top.lum < 0.3 && top.B >= top.R) {
    suggestions.push({
      element: 'starfield',
      reason: 'The top of the picture is dark and cool, like a night sky.',
    });
    suggestions.push({
      element: 'moon',
      reason: 'The dark top could hold a moon.',
    });
  }
  if (top.lum > 0.7) {
    suggestions.push({
      element: 'snow',
      reason: 'The top of the picture is bright and pale, so falling snow would read well.',
    });
  }
  if (top.lum >= 0.3 && top.lum <= 0.7 && top.G > top.R && top.G > top.B) {
    suggestions.push({
      element: 'aurora',
      reason: 'The top is green-toned, so a soft aurora could fit.',
    });
  }
  return suggestions;
}
