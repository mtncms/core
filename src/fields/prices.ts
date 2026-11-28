import type { Field } from "payload";

import type { ResortInfo } from "../data/types.ts";

/** What a price is for, e.g. $55 per day. */
export const PRICE_UNITS = [
    { label: "Day", value: "day" },
    { label: "Hour", value: "hour" },
    { label: "Person", value: "person" },
    { label: "Night", value: "night" },
    { label: "Week", value: "week" },
];

/**
 * A product's or program's prices, e.g. Adult $129 and Child $89, in the
 * currency set in Site settings.
 */
export function priceFields(): Field[] {
    return [
        {
            name: "prices",
            type: "array",
            labels: { singular: "Price", plural: "Prices" },
            admin: {
                description: "Optional",
            },
            fields: [
                {
                    type: "row",
                    fields: [
                        {
                            name: "label",
                            type: "text",
                            localized: true,
                            admin: {
                                description: "Leave empty for a single price.",
                            },
                        },
                        {
                            name: "amount",
                            type: "number",
                            required: true,
                            min: 0,
                        },
                    ],
                },
            ],
        },
        {
            name: "priceUnit",
            type: "select",
            label: "Per",
            options: PRICE_UNITS,
            admin: {
                description: "Shown after each price, e.g. $55 per day.",
            },
        },
        {
            name: "pricesVary",
            type: "checkbox",
            admin: {
                description:
                    'Prices change by date or demand: shows "From" before each price.',
            },
        },
        {
            name: "priceNote",
            type: "text",
            localized: true,
        },
    ];
}

/** Currencies offered in Site settings. */
export const CURRENCIES = [
    "USD",
    "CAD",
    "EUR",
    "CHF",
    "GBP",
    "AUD",
    "NZD",
    "JPY",
    "NOK",
    "SEK",
] as const;

type Currency = (typeof CURRENCIES)[number];

/** Canada's time zones; the rest of the Americas falls back to USD. */
const CANADA = new Set(
    [
        "Atikokan",
        "Blanc-Sablon",
        "Cambridge_Bay",
        "Creston",
        "Dawson",
        "Dawson_Creek",
        "Edmonton",
        "Fort_Nelson",
        "Glace_Bay",
        "Goose_Bay",
        "Halifax",
        "Inuvik",
        "Iqaluit",
        "Moncton",
        "Montreal",
        "Nipigon",
        "Rainy_River",
        "Rankin_Inlet",
        "Regina",
        "Resolute",
        "St_Johns",
        "Swift_Current",
        "Thunder_Bay",
        "Toronto",
        "Vancouver",
        "Whitehorse",
        "Winnipeg",
        "Yellowknife",
    ].map((city) => `America/${city}`)
);

/** Time zones whose country has its own currency on the list. */
const ZONE_CURRENCIES: Record<string, Currency> = {
    "Europe/Zurich": "CHF",
    "Europe/Vaduz": "CHF",
    "Europe/Busingen": "CHF",
    "Europe/London": "GBP",
    "Europe/Jersey": "GBP",
    "Europe/Guernsey": "GBP",
    "Europe/Isle_of_Man": "GBP",
    "Europe/Oslo": "NOK",
    "Arctic/Longyearbyen": "NOK",
    "Europe/Stockholm": "SEK",
    "Asia/Tokyo": "JPY",
    "Pacific/Auckland": "NZD",
    "Pacific/Chatham": "NZD",
};

/**
 * The currency a resort most likely sells in, guessed from its time zone:
 * EUR for the rest of Europe, USD where there's no better guess. Editors
 * can change it in Site settings.
 */
export function guessCurrency(
    resort: Pick<ResortInfo, "timezone" | "region">
): Currency {
    const zone = resort.timezone;
    if (ZONE_CURRENCIES[zone]) return ZONE_CURRENCIES[zone];
    if (CANADA.has(zone)) return "CAD";
    if (zone.startsWith("Australia/")) return "AUD";
    if (zone.startsWith("Europe/")) return "EUR";
    return resort.region === "eu" ? "EUR" : "USD";
}
