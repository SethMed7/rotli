import { expect, test } from "bun:test";

import { setupOrder } from "../host/registry";
import { onboardingPhaseOf } from "./onboardingPhase";
import {
  offeredSteps,
  phaseOfStep,
  setupStepNow,
  stepAfter,
  stepBefore,
  stepCount,
  stepOfPhase,
} from "./setupSequence";

// A synthetic host order: You, a step of its own, then the folder.
const HOSTED = ["you", "synthetic-tools", "vault"] as const;

test("standalone Rotli keeps its four steps, counted and walked as before", () => {
  const order = setupOrder(null);
  expect(order).toEqual(["you", "vault", "librarian", "shortcuts"]);
  expect(order.map((step) => stepCount(step, order))).toEqual(["1 of 4", "2 of 4", "3 of 4", "4 of 4"]);
  expect(order.map((step) => stepAfter(step, order))).toEqual(["vault", "librarian", "shortcuts", null]);
  expect(order.map((step) => stepBefore(step, order))).toEqual([null, "you", "vault", "librarian"]);
  expect(order.map((step) => phaseOfStep(step, order))).toEqual([
    "preferences",
    "vault",
    "librarian",
    "shortcuts",
  ]);
  for (const phase of ["preferences", "vault", "librarian", "shortcuts"] as const)
    expect(phaseOfStep(setupStepNow(phase, order), order)).toBe(phase);
  expect(setupStepNow("skipped", order)).toBe("skipped");
});

test("a host's own step is saved as host:<id> and read back", () => {
  expect(phaseOfStep("synthetic-tools")).toBe("host:synthetic-tools");
  expect(stepOfPhase("host:synthetic-tools")).toBe("synthetic-tools");
  expect(onboardingPhaseOf("host:synthetic-tools")).toBe("host:synthetic-tools");
  expect(onboardingPhaseOf("host:not a step!")).toBe("preferences");
  expect(setupStepNow("host:synthetic-tools", HOSTED)).toBe("synthetic-tools");
  expect(stepAfter("synthetic-tools", HOSTED)).toBe("vault");
  expect(stepCount("vault", HOSTED)).toBe("3 of 3");
});

test("a host's own step first: setup starts there, and You is saved as you", () => {
  const order = ["synthetic-look", "you", "vault"] as const;
  // a fresh install, Reset and the end of setup save "preferences": the first step
  expect(setupStepNow("preferences", order)).toBe("synthetic-look");
  expect(order.map((step) => phaseOfStep(step, order))).toEqual(["preferences", "you", "vault"]);
  for (const step of order) expect(setupStepNow(phaseOfStep(step, order), order)).toBe(step);
  expect(onboardingPhaseOf("you")).toBe("you");
  // standalone reading "you" (a host build's mid-setup phase) starts at You
  expect(setupStepNow("you", setupOrder(null))).toBe("you");
});

test("a saved phase the order doesn't hold starts again at the first step", () => {
  // a host step since removed
  expect(setupStepNow("host:gone", HOSTED)).toBe("you");
  // a step of Rotli's the host left out
  expect(setupStepNow("librarian", HOSTED)).toBe("you");
  // standalone Rotli reading a host's phase
  expect(setupStepNow("host:synthetic-tools", setupOrder(null))).toBe("you");
});

test("a build with no system-wide shortcuts offers no Shortcuts step; one with them offers every step", () => {
  const order = setupOrder(null);
  expect(offeredSteps(order, true)).toEqual(order);
  expect(offeredSteps(order, false)).toEqual(["you", "vault", "librarian"]);
  expect(offeredSteps(HOSTED, false)).toEqual([...HOSTED]);
  // a saved Shortcuts phase starts again at the first step
  expect(setupStepNow("shortcuts", offeredSteps(order, false))).toBe("you");
});
