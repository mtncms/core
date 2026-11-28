# Changelog

Each release lists what a site needs to do when it upgrades. Most releases only need a new migration: after bumping `@mtncms/core`, run `migrate:create`, then `migrate:test` and `migrate:check`, and commit what it writes.

When a release moves or reshapes data, it lists a **data move**: a helper exported from `@mtncms/core/migrations`. The generated migration drops the old data, so call the helper in it, between the generated create and drop statements (`hoursSchedules` stands for the release's helper):

```ts
import { runCoreMigration, hoursSchedules } from "@mtncms/core/migrations";

export async function up(args: MigrateUpArgs) {
    // …the generated statements that create the new tables and columns
    await runCoreMigration(hoursSchedules, "up", args);
    // …the generated statements that drop the old ones
}

export async function down(args: MigrateDownArgs) {
    // …the generated statements that bring back the old tables and columns
    await runCoreMigration(hoursSchedules, "down", args);
    // …the generated statements that drop the new ones
}
```

A site built by migrations won't start until its database has run every data move its version needs, so data is never dropped without warning.

## 0.1.0

Initial release
