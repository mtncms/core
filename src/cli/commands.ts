import path from "node:path";
import { fileURLToPath } from "node:url";

import type { CLICommands } from "payload/cli";

/**
 * MtnCMS's Payload commands, added to every site's CLI by the plugin:
 * `payload mtncms:db-sync`, `mtncms:db-reset`, `mtncms:migrate-check` and
 * `mtncms:migrate-test`, which the `mtncms` command runs.
 *
 * By file path, as Payload recommends, so the commands load only when the
 * CLI runs one and stay out of the site's bundle. A path rather than
 * `@mtncms/core/…`: Payload imports commands from its own package, which
 * can't see MtnCMS's under pnpm. TypeScript in the repo, JavaScript once
 * published, as this file is.
 */
export function mtncmsCommands(): CLICommands {
    let here: string;
    try {
        here = fileURLToPath(import.meta.url);
    } catch {
        // Bundled into the site, where the CLI never runs.
        return {};
    }
    const dir = path.dirname(here);
    const extension = path.extname(here);
    const command = (file: string, name: string) =>
        `${path.join(dir, `${file}${extension}`)}#${name}`;
    return {
        "mtncms:db-sync": command("dbSync", "dbSyncCommand"),
        "mtncms:db-reset": command("dbReset", "dbResetCommand"),
        "mtncms:migrate-check": command("migrateCheck", "migrateCheckCommand"),
        "mtncms:migrate-test": command("migrateTest", "migrateTestCommand"),
    };
}
