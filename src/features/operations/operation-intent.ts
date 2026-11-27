/** Hold the exact submitted values until the server has confirmed their outcome. */
export class OperationIntent {
  private payload: Record<string, unknown> | null = null;
  constructor(
    private readonly createKey: () => string = () => crypto.randomUUID(),
  ) {}
  prepare(
    base: Record<string, unknown>,
    values: Record<string, string>,
    fields: { name: string; type?: string }[],
    idempotent: boolean,
  ) {
    if (this.payload) return this.payload;
    const types = new Map(
      fields.map((field) => [field.name, field.type ?? "text"]),
    );
    this.payload = {
      ...structuredClone(base),
      ...Object.fromEntries(
        Object.entries(values)
          .filter(
            ([name, value]) =>
              value !== "" ||
              ["text", "textarea"].includes(types.get(name) ?? "text"),
          )
          .map(([name, value]) => [
            name,
            types.get(name) === "number"
              ? Number(value)
              : types.get(name) === "datetime-local"
                ? new Date(value).toISOString()
                : value,
          ]),
      ),
      ...(idempotent ? { idempotencyKey: this.createKey() } : {}),
    };
    return this.payload;
  }
  clear() {
    this.payload = null;
  }
}
