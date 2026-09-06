type Schedule = (callback: () => void) => number;
type Cancel = (handle: number) => void;

/** Coalesces repeated refresh requests into one scheduled run. */
export class RefreshScheduler {
  private handle: number | undefined;

  constructor(
    private readonly run: () => void,
    private readonly schedule: Schedule = (callback) => window.setTimeout(callback, 16),
    private readonly cancelScheduled: Cancel = (handle) => window.clearTimeout(handle)
  ) {}

  request(): void {
    if (this.handle !== undefined) return;
    this.handle = this.schedule(() => {
      this.handle = undefined;
      this.run();
    });
  }

  cancel(): void {
    if (this.handle === undefined) return;
    this.cancelScheduled(this.handle);
    this.handle = undefined;
  }
}
