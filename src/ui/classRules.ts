import { createContext, useContext } from "react";

/**
 * What a student's class work lets the board do. The free app has no keeper, so everything is on there.
 * Set by the teacher in a test's supports; read by the parts of the board that offer help (the step-by-step
 * hints, the X-box's hint).
 */
export interface ClassRules {
  /** False when the teacher turned hints off for this test. */
  readonly hints: boolean;
  /** False when the teacher turned the calculator off: one on the board shows, and nothing works it. */
  readonly calculator: boolean;
}

const OPEN: ClassRules = { hints: true, calculator: true };

const ClassRulesContext = createContext<ClassRules>(OPEN);
export const ClassRulesProvider = ClassRulesContext.Provider;

export function useHintsAllowed(): boolean {
  return useContext(ClassRulesContext).hints;
}

export function useCalculatorAllowed(): boolean {
  return useContext(ClassRulesContext).calculator;
}

/** What is said of a calculator, and by it, when the teacher turned it off (a test, or the class). */
export const CALCULATOR_OFF = "Your teacher has turned the calculator off.";

/** What is said when a hint is asked for in a test that doesn't allow them. */
export const HINTS_OFF = "Your teacher turned hints off.";
