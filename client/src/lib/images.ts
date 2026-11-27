/** Verified Unsplash photos (Unsplash License) used for editorial imagery outside destination data. */
const unsplash = (id: string, width: number) =>
  `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${width}&q=70`;

export const IMAGES = {
  hero: {
    src: unsplash('1464822759023-fed622ff2c3b', 1800),
    alt: 'A mountain valley with a winding river under a bright sky',
  },
  hikers: { src: unsplash('1551632811-561732d1e306', 1000), alt: 'Two hikers with backpacks walking a mountain trail' },
  friends: { src: unsplash('1539635278303-d4002c07eae3', 1000), alt: 'A group of friends laughing together on a hike' },
  solo: {
    src: unsplash('1501555088652-021faa106b9b', 1000),
    alt: 'A solo traveller with a backpack looking over a green valley',
  },
  camp: {
    src: unsplash('1504280390367-361c6d9f38f4', 1000),
    alt: 'View from inside a tent across a forest at sunrise',
  },
  road: { src: unsplash('1469854523086-cc02fe5d8800', 1000), alt: 'A camper van on a desert highway' },
  beach: {
    src: unsplash('1507525428034-b723cf961d3e', 1000),
    alt: 'Gentle waves on an empty tropical beach at sunset',
  },
  peaks: { src: unsplash('1506905925346-21bda4d32df4', 1200), alt: 'Mountain peaks rising above a sea of clouds' },
} as const;

/** Re-sizes an Unsplash URL so cards never download a hero-sized file. */
export function sized(url: string | null | undefined, width: number): string | undefined {
  if (!url) return undefined;
  return url.includes('images.unsplash.com') ? url.replace(/([?&])w=\d+/, `$1w=${width}`) : url;
}
