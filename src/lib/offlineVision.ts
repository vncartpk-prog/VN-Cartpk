import type { Product } from '../types';

interface NamedColor {
  name: string;
  r: number;
  g: number;
  b: number;
}

const PALETTE: NamedColor[] = [
  { name: 'Midnight Black', r: 22, g: 24, b: 29 },
  { name: 'Charcoal Gray', r: 68, g: 73, b: 82 },
  { name: 'Titanium Gray', r: 132, g: 137, b: 145 },
  { name: 'Silver', r: 196, g: 201, b: 209 },
  { name: 'Pearl White', r: 238, g: 239, b: 242 },
  { name: 'Ocean Blue', r: 34, g: 98, b: 178 },
  { name: 'Sky Blue', r: 96, g: 165, b: 230 },
  { name: 'Navy Blue', r: 24, g: 45, b: 92 },
  { name: 'Emerald Green', r: 22, g: 145, b: 95 },
  { name: 'Mint Green', r: 120, g: 205, b: 168 },
  { name: 'Crimson Red', r: 195, g: 38, b: 48 },
  { name: 'Rose Pink', r: 225, g: 135, b: 158 },
  { name: 'Champagne Gold', r: 212, g: 178, b: 112 },
  { name: 'Amber Orange', r: 224, g: 124, b: 36 },
  { name: 'Violet Purple', r: 118, g: 72, b: 186 },
];

export interface OfflineAnalysisResult {
  detectedColor: string;
  secondaryColor: string;
  hexColor: string;
  aspectHint: string;
  suggestedCategory: string;
  similarProducts: Product[];
}

function closestNamedColor(r: number, g: number, b: number): string {
  let best = PALETTE[0].name;
  let minDist = Infinity;
  for (const c of PALETTE) {
    const dist = (r - c.r) ** 2 * 0.3 + (g - c.g) ** 2 * 0.59 + (b - c.b) ** 2 * 0.11;
    if (dist < minDist) {
      minDist = dist;
      best = c.name;
    }
  }
  return best;
}

export async function analyzeProductImageOffline(
  imageSrc: string,
  existingProducts: Product[]
): Promise<OfflineAnalysisResult> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const size = 64;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({
          detectedColor: 'Neutral',
          secondaryColor: 'Neutral',
          hexColor: '#64748B',
          aspectHint: 'Standard item',
          suggestedCategory: 'Accessories',
          similarProducts: [],
        });
        return;
      }

      ctx.drawImage(img, 0, 0, size, size);
      const data = ctx.getImageData(0, 0, size, size).data;

      // Focus slightly toward the center 60% where the product sits, ignoring plain studio backdrop corners
      const colorCounts = new Map<string, { r: number; g: number; b: number; count: number }>();
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let centerCount = 0;

      for (let y = 12; y < size - 12; y++) {
        for (let x = 12; x < size - 12; x++) {
          const idx = (y * size + x) * 4;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];
          const a = data[idx + 3];
          if (a < 128) continue;

          sumR += r;
          sumG += g;
          sumB += b;
          centerCount++;

          const named = closestNamedColor(r, g, b);
          const entry = colorCounts.get(named) || { r: 0, g: 0, b: 0, count: 0 };
          entry.r += r;
          entry.g += g;
          entry.b += b;
          entry.count += 1;
          colorCounts.set(named, entry);
        }
      }

      const sorted = Array.from(colorCounts.entries()).sort((a, b) => b[1].count - a[1].count);
      const primary = sorted[0]?.[0] || 'Titanium Gray';
      const secondary = sorted[1]?.[0] || primary;

      const avgR = centerCount ? Math.round(sumR / centerCount) : 100;
      const avgG = centerCount ? Math.round(sumG / centerCount) : 110;
      const avgB = centerCount ? Math.round(sumB / centerCount) : 120;
      const hexColor = `#${[avgR, avgG, avgB].map((v) => v.toString(16).padStart(2, '0')).join('')}`;

      const ratio = img.width / Math.max(1, img.height);
      const aspectHint =
        ratio < 0.8 ? 'Tall handheld device profile' : ratio > 1.35 ? 'Wide accessory / case layout' : 'Compact square device / wearable';
      const suggestedCategory = ratio < 0.8 ? 'Smartphones' : ratio > 1.35 ? 'Accessories' : 'Wearables';

      // Duplicate / match check against existing inventory by color similarity
      const primaryToken = primary.split(' ').pop()?.toLowerCase() || '';
      const similarProducts = existingProducts
        .filter((p) => {
          const pColor = p.color.toLowerCase();
          return pColor.includes(primaryToken) || pColor === primary.toLowerCase();
        })
        .slice(0, 4);

      resolve({
        detectedColor: primary,
        secondaryColor: secondary,
        hexColor,
        aspectHint,
        suggestedCategory,
        similarProducts,
      });
    };

    img.onerror = () => {
      resolve({
        detectedColor: 'Neutral',
        secondaryColor: 'Neutral',
        hexColor: '#64748B',
        aspectHint: 'Image unavailable',
        suggestedCategory: 'General',
        similarProducts: [],
      });
    };

    img.src = imageSrc;
  });
}
