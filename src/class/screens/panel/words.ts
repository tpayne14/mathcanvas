/** The words of the small class panel over a teacher's own board. */
export const PANEL = {
  title: "Class",
  pick: "Class",
  loading: "Loading…",
  none: "No running classes yet.",
  nobody: "No students are on MathCanvas now.",
  stuck: (n: number) => `Stuck: ${n}`,
  away: (n: number) => `Away: ${n}`,
  paused: "Screens are paused.",
  pause: "Pause screens",
  resume: "Resume screens",
  open: "Open class page",
  classes: "All classes",
} as const;
