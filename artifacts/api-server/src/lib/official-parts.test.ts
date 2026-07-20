import assert from "node:assert/strict";
import test from "node:test";
import { partsForInstrument } from "./official-parts.js";

test("section filtering preserves distinct same-instrument official part IDs", () => {
  const parts = [
    { id: "clarinet-1", instrument: "Clarinet", partLabel: "Clarinet 1" },
    { id: "clarinet-2", instrument: " clarinet ", partLabel: "Clarinet 2" },
    { id: "flute-1", instrument: "Flute", partLabel: "Flute 1" },
    { id: "flute-2", instrument: "Flute", partLabel: "Flute 2" },
  ];

  assert.deepEqual(
    partsForInstrument(parts, "Clarinet").map((part) => part.id),
    ["clarinet-1", "clarinet-2"],
  );
  assert.deepEqual(
    partsForInstrument(parts, "Flute").map((part) => part.id),
    ["flute-1", "flute-2"],
  );
});
