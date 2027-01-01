import { createHash } from "node:crypto";

import { peopleFingerprint, type CalculationStarts } from "@feudo/core";

export function peopleHash(starts: CalculationStarts): string {
  return createHash("sha256").update(peopleFingerprint(starts)).digest("hex");
}
