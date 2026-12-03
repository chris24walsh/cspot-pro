import { expect, it } from "vitest";
import { harmonyKey, harmonySongKey, harmonyTranspose } from "./harmonyTransposition";

it("aligns the uploaded key to the base song and then follows live transposition", () => {
  expect(harmonyTranspose("C", "D", 2)).toBe(4); // C score → D song → E live
  expect(harmonyTranspose("D", "D", 2)).toBe(2);
  expect(harmonyTranspose("C", "B", 1)).toBe(0); // B song raised back to C
  expect(harmonyTranspose("D", "C", 0)).toBe(-2);
});
it("offers an extra singer offset and an independent playback override", () => {
  expect(harmonyTranspose("C", "D", 2, true, -12)).toBe(-8);
  expect(harmonyTranspose("C", "D", 2, false, -12)).toBe(-12);
  expect(harmonyTranspose(null, "D", 3, true, 0)).toBe(3);
  expect(harmonyTranspose(null, null, 0, true, 5)).toBe(5);
});
it("uses sounding keys for capo songs without applying the capo twice", () => {
  const key = harmonySongKey({ absoluteKey: "F#", capoKey: "E", capo: 2 });
  expect(key).toBe("F#");
  expect(harmonyTranspose("E", key, 0)).toBe(2);
  expect(harmonySongKey({ absoluteKey: null, capoKey: "E", capo: 2 })).toBe("F#");
  expect(harmonySongKey({ absoluteKey: null, capoKey: null, capo: 0 })).toBeNull();
});
it("accepts equivalent key spellings", () => {
  expect(harmonyKey("Db")).toBe("C#");
  expect(harmonyTranspose("Db", "C#", 0)).toBe(0);
});
