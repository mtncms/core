import { describe, expect, it } from "vitest";

import { tolerateCascade } from "./cli/dbSync.ts";

describe("db:sync", () => {
    it("drops constraints and indexes a dropped table's cascade may have removed", () => {
        expect(
            tolerateCascade(
                'ALTER TABLE "pages_rels" DROP CONSTRAINT "pages_rels_articles_fk";'
            )
        ).toBe(
            'ALTER TABLE "pages_rels" DROP CONSTRAINT IF EXISTS "pages_rels_articles_fk";'
        );
        expect(
            tolerateCascade('DROP INDEX "pages_rels_articles_id_idx";')
        ).toBe('DROP INDEX IF EXISTS "pages_rels_articles_id_idx";');
        expect(tolerateCascade('DROP INDEX IF EXISTS "a";')).toBe(
            'DROP INDEX IF EXISTS "a";'
        );
        expect(tolerateCascade('DROP TABLE "articles" CASCADE;')).toBe(
            'DROP TABLE "articles" CASCADE;'
        );
    });
});
