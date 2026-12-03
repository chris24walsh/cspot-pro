import { deriveAbsoluteKey, MUSICAL_KEYS, semitoneDistance, type ChordChartDocument } from "./chordSheet";

export function harmonyKey(key: string | null | undefined): string | null {
  if (!key) return null;
  const normal = ({ Db: "C#", "D#": "Eb", Gb: "F#", "G#": "Ab", "A#": "Bb", Cb: "B", Fb: "E", "E#": "F", "B#": "C" } as Record<string, string>)[key] ?? key;
  return (MUSICAL_KEYS as readonly string[]).includes(normal) ? normal : null;
}

export function harmonySongKey(chart: Pick<ChordChartDocument, "absoluteKey" | "capoKey" | "capo">) {
  return chart.absoluteKey ?? (chart.capoKey ? deriveAbsoluteKey(chart.capoKey, chart.capo) : null);
}

export function harmonyTranspose(sourceKey: string | null | undefined, songKey: string | null | undefined, songTranspose = 0, follow = true, offset = 0) {
  if (!follow) return offset;
  const source = harmonyKey(sourceKey), base = harmonyKey(songKey);
  const delta = ((source && base ? semitoneDistance(source, base) : 0) + songTranspose + 120) % 12;
  // Keep the vocal register close; the singer can explicitly add an octave.
  return (delta > 6 ? delta - 12 : delta) + offset;
}
