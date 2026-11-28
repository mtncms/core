import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { translator } from "./i18n/index.ts";
import { Status } from "./render/snowReport.tsx";

const en = translator("en-US");

describe("statuses", () => {
    it.each(["run", "trail", "park", "amenity"] as const)(
        "show a %s on hold",
        (of) => {
            expect(
                renderToStaticMarkup(<Status status="on_hold" of={of} t={en} />)
            ).toBe(
                '<span class="mtn-status" data-status="on_hold">On hold</span>'
            );
        }
    );

    it("show nothing for an amenity whose status is unknown or missing", () => {
        for (const status of ["unknown", undefined, "something_new"]) {
            expect(
                renderToStaticMarkup(
                    <Status status={status} of="amenity" t={en} />
                )
            ).toBe("");
        }
    });
});
