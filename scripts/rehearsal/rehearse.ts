// Rehearse an app update and the downgrade back, and prove the person's data
// came through (docs/operations/update-channels.md, "Rehearsal").
//
//   bun scripts/rehearsal/rehearse.ts --unsigned --from <A.app> --to <B.app>
//   bun scripts/rehearsal/rehearse.ts --signed     # a person, on a scratch account

import { macPorts, runSigned } from "./signed";
import { runUnsigned } from "./unsigned";

export type Command = { mode: "unsigned"; from: string; to: string } | { mode: "signed" };

export const USAGE = `usage:
  bun scripts/rehearsal/rehearse.ts --unsigned --from <A.app> --to <B.app>
  bun scripts/rehearsal/rehearse.ts --signed`;

/** Exactly one of the two shapes above; anything else is null. */
export function parseCommand(args: string[]): Command | null {
  if (args.length === 1 && args[0] === "--signed") return { mode: "signed" };
  if (args.length !== 5 || args[0] !== "--unsigned") return null;
  const values = new Map([
    [args[1], args[2]],
    [args[3], args[4]],
  ]);
  const from = values.get("--from");
  const to = values.get("--to");
  return from && to ? { mode: "unsigned", from, to } : null;
}

async function run(command: Command) {
  if (command.mode === "unsigned") return runUnsigned(command);
  const ports = macPorts();
  try {
    return await runSigned(ports);
  } finally {
    ports.close();
  }
}

if (import.meta.main) {
  const command = parseCommand(process.argv.slice(2));
  if (!command) {
    console.error(USAGE);
    process.exit(2);
  }
  try {
    const result = await run(command);
    console.log(`\nReport: ${result.reportPath}`);
    console.log(result.passed ? "REHEARSAL PASS" : "REHEARSAL FAIL");
    process.exit(result.passed ? 0 : 1);
  } catch (error) {
    console.error(error instanceof Error ? `${error.name}: ${error.message}` : String(error));
    console.error("REHEARSAL FAIL");
    process.exit(1);
  }
}
