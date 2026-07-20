/** Official-part identity is always the part row ID, never its instrument. */
export type OfficialPartWithInstrument = { id: string; instrument: string };

export function normalizeInstrument(instrument: string | null | undefined) {
  return instrument?.trim().toLocaleLowerCase() ?? "";
}

/** Keep every matching part row: Clarinet 1 and Clarinet 2 are distinct IDs. */
export function partsForInstrument<T extends OfficialPartWithInstrument>(
  parts: T[],
  instrument: string,
) {
  const normalizedInstrument = normalizeInstrument(instrument);
  return parts.filter(
    (part) => normalizeInstrument(part.instrument) === normalizedInstrument,
  );
}
