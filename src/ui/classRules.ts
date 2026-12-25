import { createContext, useContext } from "react";

/**
 * What a student's class work lets the board do. The free app has no keeper, so everything is on there.
 * Set by the teacher in a test's supports; read by the parts of the board that offer help (the step-by-step
 * hints, the X-box's hint).
 */
export interface ClassRules {
  /** False when the teacher turned hints off for this test. */
  readonly hints: boolean;
}

const OPEN: ClassRules = { hints: true };

const ClassRulesContext = createContext<ClassRules>(OPEN);
export const ClassRulesProvider = ClassRulesContext.Provider;

export function useHintsAllowed(): boolean {
  return useContext(ClassRulesContext).hints;
}

/** What is said when a hint is asked for in a test that doesn't allow them. */
export const HINTS_OFF = "Your teacher turned hints off for this test.";
