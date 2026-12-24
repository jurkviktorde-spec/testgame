export type RGBA = [number, number, number, number]
/** Colours of the legend, the same ones are used on the screen. */
export const SHADES = {
  sig: [[87, 211, 195, 175], [60, 160, 175, 150], [58, 105, 140, 120], [70, 84, 105, 95]], g: [[79, 134, 232, 175], [79, 134, 232, 105], [79, 134, 232, 50]],
  speed: [[214, 238, 255, 190], [120, 186, 250, 180], [62, 126, 220, 165], [40, 80, 160, 150], [44, 56, 100, 130]], load: [[47, 165, 151, 130], [255, 179, 71, 165], [255, 92, 82, 185]], holes: [[255, 92, 82, 205], [255, 179, 71, 165]], rival: [[161, 140, 255, 150], [161, 140, 255, 80]], people: [161, 140, 255],
} satisfies Record<string, unknown> as { sig: RGBA[]; g: RGBA[]; speed: RGBA[]; load: RGBA[]; holes: RGBA[]; rival: RGBA[]; people: [number, number, number] }
