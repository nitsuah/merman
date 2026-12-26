// Extra node:test reporter. On Node 22 a `describe` block that throws while it is
// being built prints "not ok" but counts as 0 failures and exits 0; this makes
// any reported failure set a non-zero exit code.
export default async function* failOnTestError(events) {
  for await (const { type, data } of events) {
    if (type !== 'test:fail' || data.todo !== undefined) continue;
    process.exitCode = 1;
    yield `FAILED: ${data.name} (${data.file}): ${data.details.error.message}\n`;
  }
}
