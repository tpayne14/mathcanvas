/** The assignment a screen is about, opened for as long as the screen is there. */
import { useEffect, useState, useSyncExternalStore } from "react";
import { failureOf, type Failure } from "../../logic/api";
import { openAssignment, type AssignmentState, type OpenAssignment } from "../../logic/assignments/open";

export function useAssignment(userId: string, assignmentId: string) {
  const [tries, setTries] = useState(0);
  const [found, setFound] = useState<{ open: OpenAssignment | null; failure: Failure | null }>({
    open: null,
    failure: null,
  });
  useEffect(() => {
    let left = false;
    const opening = openAssignment(userId, assignmentId);
    opening.then(
      (open) => !left && setFound({ open, failure: null }),
      (caught) => !left && setFound({ open: null, failure: failureOf(caught) }),
    );
    return () => {
      left = true;
      setFound({ open: null, failure: null });
      void opening.then((open) => open.close()).catch(() => {});
    };
  }, [userId, assignmentId, tries]);
  return { ...found, retry: () => setTries((n) => n + 1) };
}

export function useAssignmentState(open: OpenAssignment): AssignmentState {
  return useSyncExternalStore(open.subscribe, open.state);
}
