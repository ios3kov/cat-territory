// Measurements in the original painted tray. The inner playing surface is 1080 × 1080.
export const size = 1254,
  field = 1080,
  left = 84,
  top = 87;
export type Source = HTMLCanvasElement | HTMLImageElement;
type Ctx = CanvasRenderingContext2D;
export function surface(w: number, h: number, draw: (g: Ctx) => void) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w);
  c.height = Math.ceil(h);
  const g = c.getContext('2d');
  if (g) draw(g);
  return c;
}

// Only immutable artwork is shared. A decoded atlas owns its cache, so
// switching the source also releases the previous set of canvas textures.
export function textureCache(limit: number) {
  const textures = new WeakMap<Source, Map<string, HTMLCanvasElement>>();
  return (image: Source, key: string, bake: () => HTMLCanvasElement) => {
    let entries = textures.get(image);
    if (!entries) {
      entries = new Map();
      textures.set(image, entries);
    }
    const cached = entries.get(key);
    if (cached) {
      entries.delete(key);
      entries.set(key, cached);
      return cached;
    }
    const canvas = bake();
    if (entries.size >= limit) entries.delete(entries.keys().next().value!);
    entries.set(key, canvas);
    return canvas;
  };
}
