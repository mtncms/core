/**
 * Writes src/render/phoneMetadata.json: libphonenumber-js's metadata for just
 * the countries the powder alert sign-up offers, which keeps the formatter
 * small. Run it after changing `COUNTRIES`:
 *
 *     pnpm generate:phone-metadata
 */

import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { COUNTRIES } from "../src/render/powderAlertSignup.ts";

const output = fileURLToPath(
    new URL("../src/render/phoneMetadata.json", import.meta.url)
);

execFileSync(
    "libphonenumber-metadata-generator",
    [output, "--countries", COUNTRIES.map((c) => c.iso).join(",")],
    { stdio: "inherit" }
);
