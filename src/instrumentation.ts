export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { validateStartupEnvironment } = await import("@/lib/env");
    validateStartupEnvironment(process.env);
  }
}
