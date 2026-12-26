import { beforeEach, describe, expect, it, vi } from "vitest";
import { OTHER_TABS, SKIP_WAITING } from "./messages";
import { dismissUpdate, listenToWorker, takeUpdate, useUpdate, watchForUpdate } from "./update";

class Worker extends EventTarget {
  state: ServiceWorkerState = "installing";
  postMessage = vi.fn();
  to(state: ServiceWorkerState) {
    this.state = state;
    this.dispatchEvent(new Event("statechange"));
  }
}

class Registration extends EventTarget {
  waiting: Worker | null = null;
  installing: Worker | null = null;
  found(worker: Worker) {
    this.installing = worker;
    this.dispatchEvent(new Event("updatefound"));
  }
}

const watch = (registration: Registration, controlled = true) =>
  watchForUpdate(registration as unknown as ServiceWorkerRegistration, () => controlled);

const message = (data: unknown) => Object.assign(new Event("message"), { data });

beforeEach(() => useUpdate.setState({ waiting: null, otherTabs: false, dismissed: false }));

describe("offering a new version", () => {
  it("offers one that was already waiting when the page opened", () => {
    const registration = new Registration();
    registration.waiting = new Worker();
    registration.waiting.state = "installed";
    watch(registration);
    expect(useUpdate.getState().waiting).toBe(registration.waiting);
  });

  it("offers one that arrives while the page is open, once it is installed", () => {
    const registration = new Registration();
    watch(registration);
    const worker = new Worker();
    registration.found(worker);
    expect(useUpdate.getState().waiting).toBeNull();
    worker.to("installed");
    expect(useUpdate.getState().waiting).toBe(worker);
  });

  it("follows one already installing", () => {
    const registration = new Registration();
    registration.installing = new Worker();
    watch(registration);
    registration.installing.to("installed");
    expect(useUpdate.getState().waiting).toBe(registration.installing);
  });

  it("says nothing about the first one: the page is already the newest", () => {
    const registration = new Registration();
    watch(registration, false);
    const worker = new Worker();
    registration.found(worker);
    worker.to("installed");
    expect(useUpdate.getState().waiting).toBeNull();
  });

  it("takes the offer away when that version is replaced or takes over", () => {
    const registration = new Registration();
    watch(registration);
    const worker = new Worker();
    registration.found(worker);
    worker.to("installed");
    worker.to("redundant");
    expect(useUpdate.getState().waiting).toBeNull();
  });

  it("offers a newer version again after Later", () => {
    const registration = new Registration();
    watch(registration);
    const first = new Worker();
    registration.found(first);
    first.to("installed");
    dismissUpdate();
    expect(useUpdate.getState().dismissed).toBe(true);
    const second = new Worker();
    registration.found(second);
    second.to("installed");
    expect(useUpdate.getState()).toMatchObject({ waiting: second, dismissed: false });
  });
});

describe("reloading", () => {
  function waitingPage() {
    const container = new EventTarget();
    const reload = vi.fn();
    listenToWorker(container as unknown as ServiceWorkerContainer, reload);
    const registration = new Registration();
    watch(registration);
    const worker = new Worker();
    registration.found(worker);
    worker.to("installed");
    return { container, reload, worker };
  }

  it("never happens by itself, even when another version takes over", () => {
    const { container, reload, worker } = waitingPage();
    container.dispatchEvent(new Event("controllerchange"));
    expect(reload).not.toHaveBeenCalled();
    expect(worker.postMessage).not.toHaveBeenCalled();
  });

  it("happens after Reload, once the new version has taken over", () => {
    const { container, reload, worker } = waitingPage();
    takeUpdate();
    expect(worker.postMessage).toHaveBeenCalledWith({ type: SKIP_WAITING });
    expect(reload).not.toHaveBeenCalled();
    container.dispatchEvent(new Event("controllerchange"));
    expect(reload).toHaveBeenCalledOnce();
  });

  it("waits while other tabs are open, and says so", () => {
    const { container, reload } = waitingPage();
    takeUpdate();
    container.dispatchEvent(message({ type: OTHER_TABS }));
    expect(useUpdate.getState().otherTabs).toBe(true);
    // A take-over later (from another tab) doesn't reload this page.
    container.dispatchEvent(new Event("controllerchange"));
    expect(reload).not.toHaveBeenCalled();
  });
});
