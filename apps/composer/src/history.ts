/**
 * Undo and redo over whole states. States are never changed in place, so
 * keeping two hundred of them costs little.
 */
export class History<T> {
  private past: T[] = [];
  private future: T[] = [];
  private lastKey: string | null = null;

  constructor(
    private now: T,
    private readonly limit = 200,
  ) {}

  get present(): T {
    return this.now;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  /**
   * Moves to a new state. Changes in a row with the same `key` count as one
   * step, so dragging a slider is undone in one go.
   */
  push(next: T, key: string | null = null): void {
    if (key === null || key !== this.lastKey) {
      this.past.push(this.now);
      if (this.past.length > this.limit) this.past.shift();
    }
    this.lastKey = key;
    this.now = next;
    this.future = [];
  }

  /** Changes the present without a step to undo, for things like which layer is selected. */
  replace(next: T): void {
    this.now = next;
  }

  /** Ends a run of merged changes: the next one is a new step. */
  settle(): void {
    this.lastKey = null;
  }

  undo(): boolean {
    const back = this.past.pop();
    if (back === undefined) return false;
    this.future.push(this.now);
    this.now = back;
    this.lastKey = null;
    return true;
  }

  /** Takes the last step back for good, as if it never happened. */
  drop(): void {
    const back = this.past.pop();
    if (back === undefined) return;
    this.now = back;
    this.lastKey = null;
  }

  redo(): boolean {
    const next = this.future.pop();
    if (next === undefined) return false;
    this.past.push(this.now);
    this.now = next;
    this.lastKey = null;
    return true;
  }

  /** Starts over from a state. */
  reset(state: T): void {
    this.past = [];
    this.future = [];
    this.now = state;
    this.lastKey = null;
  }
}
