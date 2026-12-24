import type { Page } from "@playwright/test";

export function findLayoutProblems(page: Page): Promise<string[]>;
