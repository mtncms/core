import type { CollapsibleField } from "payload";

import { BOOKING_ENGINES, checkBookingLink } from "../render/booking.ts";

/**
 * A booking engine and its booking page: where the booking form sends
 * guests. Another engine takes a template in Google Hotel Ads' variables.
 *
 * In a section that starts closed, as most amenities aren't to stay at. The
 * group inside keeps the data under `name`.
 */
export function bookingField({
    name = "booking",
    label,
    description,
}: {
    name?: string;
    label: string;
    description: string;
}): CollapsibleField {
    return {
        type: "collapsible",
        label,
        admin: { initCollapsed: true, description },
        fields: [
            {
                name,
                type: "group",
                label: false,
                admin: { hideGutter: true },
                fields: [
                    {
                        type: "row",
                        fields: [
                            {
                                name: "engine",
                                type: "select",
                                label: "Booking engine",
                                defaultValue: "custom",
                                options: [...BOOKING_ENGINES],
                                admin: { width: "35%" },
                            },
                            {
                                name: "url",
                                type: "text",
                                label: "Booking page",
                                validate: (
                                    value: string | null | undefined,
                                    {
                                        siblingData,
                                    }: {
                                        siblingData: { engine?: string | null };
                                    }
                                ) =>
                                    checkBookingLink({
                                        engine: siblingData?.engine,
                                        url: value,
                                    }),
                                admin: {
                                    width: "65%",
                                    description:
                                        "The booking page's address, e.g. https://hotels.cloudbeds.com/reservation/AbC123. For another engine, a link with Google Hotel Ads' variables where the stay goes: (CHECKINYEAR), (CHECKINMONTH), (CHECKINDAY), (LENGTH) or the check-out date's, and (NUM-ADULTS) with (NUM-CHILDREN), or (NUM-GUESTS). Your engine's Google hotel links use the same ones.",
                                },
                            },
                        ],
                    },
                ],
            },
        ],
    };
}
