import fc from "fast-check";

// As src/test/setup.ts does: the same cases every run, and a stuck case fails instead of running on.
fc.configureGlobal({ seed: 20261130, interruptAfterTimeLimit: 60_000, markInterruptAsFailure: true });
