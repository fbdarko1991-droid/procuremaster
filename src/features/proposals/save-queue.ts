/** Serializes snapshots without discarding edits made while a save is in flight. */
export class SaveQueue<T, R> {
  private tail: Promise<unknown> = Promise.resolve();
  private failure: unknown;
  constructor(private readonly persist: (snapshot: T) => Promise<R>) {}
  save(snapshot: T): Promise<R> {
    const next = this.tail.then(async () => {
      if (this.failure) throw this.failure;
      try {
        return await this.persist(snapshot);
      } catch (error) {
        this.failure = error;
        throw error;
      }
    });
    this.tail = next.catch(() => undefined);
    return next;
  }
  async flush() {
    await this.tail;
    if (this.failure) throw this.failure;
  }
}
