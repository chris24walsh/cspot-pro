import { expect, it } from "vitest";
import type { PlanItem } from "./api";
import { orderedWorshipSongs, worshipSongInsertion } from "./worshipSections";
const item = (id: string, type: string, sequence: string, parent: string | null = null) => ({ id, plan_id: "set", title: id, comment: null, key_signature: null, teacher_notes: null, files: [], item_type: type, sequence, parent_item_id: parent, song_id: type === "song" ? id : null }) as PlanItem;
const items = [item("closing", "worship_set", "20"), item("opening", "worship_set", "10"), item("b", "song", "10", "closing"), item("a", "song", "10", "opening"), item("outside", "song", "100")];
it("flattens sections in order while retaining songs outside sections", () => {
  expect(orderedWorshipSongs(items).map(item => item.id)).toEqual(["outside", "a", "b"]);
});
it("adds into a selected empty or populated section without mixing sibling sequences", () => {
  expect(worshipSongInsertion(items, null, "opening")).toEqual({ parent_item_id: "opening", sequence: "20.00" });
  expect(worshipSongInsertion(items, "a", "closing")).toEqual({ parent_item_id: "opening", sequence: "20.00" });
  expect(worshipSongInsertion(items, "outside", "opening").parent_item_id).toBeNull();
  expect(worshipSongInsertion(items, null, "old-date-section").parent_item_id).toBeNull();
});
