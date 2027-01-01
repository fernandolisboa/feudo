import { describe, expect, it } from "vitest";

import { reserveNoticeOutdated, shouldNotifyReserveTargetChange } from "./notice";

describe("shouldNotifyReserveTargetChange", () => {
  it("does not notify with no previous record", () => {
    expect(
      shouldNotifyReserveTargetChange({
        previousAverageFixedCostCentavos: null,
        previousAnalysisStart: null,
        currentAnalysisStart: null,
        previousPeopleHash: null,
        currentPeopleHash: "group",
        hasOwnStarts: false,
        currentMultiple: 6,
        nextTargetCentavos: 600000,
      }),
    ).toEqual({ notify: false, previousTargetCentavos: 0 });
  });

  it("notifies when the rescaled previous target moves by strictly more than 10%", () => {
    // previous average 100000 rescaled to the current multiple (6) = 600000;
    // next target 660001 is just over 10% above that.
    expect(
      shouldNotifyReserveTargetChange({
        previousAverageFixedCostCentavos: 100000,
        previousAnalysisStart: null,
        currentAnalysisStart: null,
        previousPeopleHash: null,
        currentPeopleHash: "group",
        hasOwnStarts: false,
        currentMultiple: 6,
        nextTargetCentavos: 660001,
      }),
    ).toEqual({ notify: true, previousTargetCentavos: 600000 });
  });

  it("does not notify at exactly 10%", () => {
    expect(
      shouldNotifyReserveTargetChange({
        previousAverageFixedCostCentavos: 100000,
        previousAnalysisStart: null,
        currentAnalysisStart: null,
        previousPeopleHash: null,
        currentPeopleHash: "group",
        hasOwnStarts: false,
        currentMultiple: 6,
        nextTargetCentavos: 660000,
      }).notify,
    ).toBe(false);
  });

  it("does not notify just below 10%", () => {
    expect(
      shouldNotifyReserveTargetChange({
        previousAverageFixedCostCentavos: 100000,
        previousAnalysisStart: null,
        currentAnalysisStart: null,
        previousPeopleHash: null,
        currentPeopleHash: "group",
        hasOwnStarts: false,
        currentMultiple: 6,
        nextTargetCentavos: 659999,
      }).notify,
    ).toBe(false);
  });

  it("does not notify on a decrease at exactly 10%", () => {
    expect(
      shouldNotifyReserveTargetChange({
        previousAverageFixedCostCentavos: 100000,
        previousAnalysisStart: null,
        currentAnalysisStart: null,
        previousPeopleHash: null,
        currentPeopleHash: "group",
        hasOwnStarts: false,
        currentMultiple: 6,
        nextTargetCentavos: 540000,
      }).notify,
    ).toBe(false);
  });

  it("notifies on a decrease strictly more than 10%", () => {
    expect(
      shouldNotifyReserveTargetChange({
        previousAverageFixedCostCentavos: 100000,
        previousAnalysisStart: null,
        currentAnalysisStart: null,
        previousPeopleHash: null,
        currentPeopleHash: "group",
        hasOwnStarts: false,
        currentMultiple: 6,
        nextTargetCentavos: 539999,
      }).notify,
    ).toBe(true);
  });

  it("a multiple change alone never notifies: rescales the previous average to the new multiple first", () => {
    // Previous average 100000 at multiple 6 => previous target was 600000.
    // The household changes its multiple to 9; the new target is exactly
    // the rescaled previous target (100000 * 9), so nothing moved.
    expect(
      shouldNotifyReserveTargetChange({
        previousAverageFixedCostCentavos: 100000,
        previousAnalysisStart: null,
        currentAnalysisStart: null,
        previousPeopleHash: null,
        currentPeopleHash: "group",
        hasOwnStarts: false,
        currentMultiple: 9,
        nextTargetCentavos: 900000,
      }).notify,
    ).toBe(false);
  });

  it("notifies when the previous average was zero and the next target is positive", () => {
    expect(
      shouldNotifyReserveTargetChange({
        previousAverageFixedCostCentavos: 0,
        previousAnalysisStart: null,
        currentAnalysisStart: null,
        previousPeopleHash: null,
        currentPeopleHash: "group",
        hasOwnStarts: false,
        currentMultiple: 6,
        nextTargetCentavos: 1,
      }).notify,
    ).toBe(true);
  });

  it("does not notify when both the previous and the next are zero", () => {
    expect(
      shouldNotifyReserveTargetChange({
        previousAverageFixedCostCentavos: 0,
        previousAnalysisStart: null,
        currentAnalysisStart: null,
        previousPeopleHash: null,
        currentPeopleHash: "group",
        hasOwnStarts: false,
        currentMultiple: 6,
        nextTargetCentavos: 0,
      }).notify,
    ).toBe(false);
  });

  it("floors a negative previous average at zero, so an unchanged floored target never notifies", () => {
    expect(
      shouldNotifyReserveTargetChange({
        previousAverageFixedCostCentavos: -50000,
        previousAnalysisStart: null,
        currentAnalysisStart: null,
        previousPeopleHash: null,
        currentPeopleHash: "group",
        hasOwnStarts: false,
        currentMultiple: 6,
        nextTargetCentavos: 0,
      }),
    ).toEqual({ notify: false, previousTargetCentavos: 0 });
  });

  it("flooring a negative previous average still notifies on a real move away from zero", () => {
    expect(
      shouldNotifyReserveTargetChange({
        previousAverageFixedCostCentavos: -50000,
        previousAnalysisStart: null,
        currentAnalysisStart: null,
        previousPeopleHash: null,
        currentPeopleHash: "group",
        hasOwnStarts: false,
        currentMultiple: 6,
        nextTargetCentavos: 600000,
      }).notify,
    ).toBe(true);
  });

  it("treats a previous record computed with another analysis start as no previous record", () => {
    const input = {
      previousAverageFixedCostCentavos: 100000,
      previousPeopleHash: null,
      currentPeopleHash: "group",
      hasOwnStarts: false,
      currentMultiple: 6,
      nextTargetCentavos: 900000,
    };

    for (const [previousAnalysisStart, currentAnalysisStart] of [
      [null, "2026-03-10"],
      ["2026-03-10", null],
      ["2026-03-10", "2026-05-01"],
    ] as const) {
      expect(
        shouldNotifyReserveTargetChange({ ...input, previousAnalysisStart, currentAnalysisStart }),
      ).toEqual({ notify: false, previousTargetCentavos: 0 });
    }
  });

  it("still compares two records computed with the same analysis start", () => {
    expect(
      shouldNotifyReserveTargetChange({
        previousAverageFixedCostCentavos: 100000,
        previousAnalysisStart: "2026-03-10",
        currentAnalysisStart: "2026-03-10",
        previousPeopleHash: null,
        currentPeopleHash: "group",
        hasOwnStarts: false,
        currentMultiple: 6,
        nextTargetCentavos: 900000,
      }),
    ).toEqual({ notify: true, previousTargetCentavos: 600000 });
  });

  const moved = {
    previousAverageFixedCostCentavos: 100000,
    previousAnalysisStart: "2026-03-10",
    currentAnalysisStart: "2026-03-10",
    currentMultiple: 6,
    nextTargetCentavos: 900000,
  };

  it("does not notify when a person entered, left or changed date since the previous record", () => {
    expect(
      shouldNotifyReserveTargetChange({
        ...moved,
        previousPeopleHash: "two-people",
        currentPeopleHash: "three-people",
        hasOwnStarts: false,
      }),
    ).toEqual({ notify: false, previousTargetCentavos: 0 });
  });

  it("compares two records of the same people", () => {
    expect(
      shouldNotifyReserveTargetChange({
        ...moved,
        previousPeopleHash: "three-people",
        currentPeopleHash: "three-people",
        hasOwnStarts: true,
      }).notify,
    ).toBe(true);
  });

  it("does not compare a record made before people were recorded once someone has a date", () => {
    expect(
      shouldNotifyReserveTargetChange({
        ...moved,
        previousPeopleHash: null,
        currentPeopleHash: "three-people",
        hasOwnStarts: true,
      }).notify,
    ).toBe(false);
  });
});

describe("reserveNoticeOutdated", () => {
  const raised = {
    previousAnalysisStart: "2026-03-10",
    currentAnalysisStart: "2026-03-10",
    previousPeopleHash: "two-people",
    currentPeopleHash: "three-people",
    hasOwnStarts: false,
  };

  it("keeps a raised notice when only the people changed and nobody has an own date", () => {
    expect(reserveNoticeOutdated(raised)).toBe(false);
    expect(reserveNoticeOutdated({ ...raised, previousPeopleHash: null })).toBe(false);
  });

  it("hides it when the date of the averages moved", () => {
    expect(reserveNoticeOutdated({ ...raised, currentAnalysisStart: "2026-04-01" })).toBe(true);
  });

  it("hides it when the people changed and someone has an own date", () => {
    expect(reserveNoticeOutdated({ ...raised, hasOwnStarts: true })).toBe(true);
    expect(
      reserveNoticeOutdated({ ...raised, currentPeopleHash: "two-people", hasOwnStarts: true }),
    ).toBe(false);
  });
});
