// Captures of a project: src/assets/captures/<id>/* in name order, else the single src/assets/captures/<id>.png.
import type { ImageMetadata } from 'astro';

const dirs = import.meta.glob<{ default: ImageMetadata }>('../assets/captures/*/*.{png,jpg,webp}', { eager: true });
const files = import.meta.glob<{ default: ImageMetadata }>('../assets/captures/*.{png,jpg,webp}', { eager: true });

export function shots(id: string): ImageMetadata[] {
  const many = Object.entries(dirs).filter(([p]) => p.split('/').at(-2) === id).sort(([a], [b]) => a.localeCompare(b));
  if (many.length) return many.map(([, m]) => m.default);
  const one = Object.entries(files).find(([p]) => p.split('/').pop()!.replace(/\.\w+$/, '') === id);
  return one ? [one[1].default] : [];
}
