import { describe, expect, it } from "vitest";
import { RefreshScheduler } from "../src/panels/refresh-scheduler";

describe("refresh scheduler", () => {
  it("coalesces repeated requests into one run", () => {
    const queued: Array<() => void> = [];
    let runs = 0;
    const scheduler = new RefreshScheduler(
      () => { runs += 1; },
      (callback) => { queued.push(callback); return queued.length; },
      () => undefined
    );

    scheduler.request();
    scheduler.request();
    scheduler.request();

    expect(queued).toHaveLength(1);
    queued[0]?.();
    expect(runs).toBe(1);
  });

  it("allows a new request after the scheduled run", () => {
    const queued: Array<() => void> = [];
    const scheduler = new RefreshScheduler(
      () => undefined,
      (callback) => { queued.push(callback); return queued.length; },
      () => undefined
    );

    scheduler.request();
    queued[0]?.();
    scheduler.request();

    expect(queued).toHaveLength(2);
  });

  it("cancels a pending refresh", () => {
    const cancelled: number[] = [];
    const scheduler = new RefreshScheduler(
      () => undefined,
      () => 42,
      (handle) => { cancelled.push(handle); }
    );

    scheduler.request();
    scheduler.cancel();

    expect(cancelled).toEqual([42]);
  });
});
