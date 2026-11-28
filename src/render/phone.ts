/**
 * Phone numbers for the powder alert sign-up, formatted and checked by
 * libphonenumber-js with metadata for just the countries it offers (see
 * scripts/phoneMetadata.ts). The form loads this when it's first used, so
 * pages don't carry it until then.
 */

import {
    AsYouType,
    parsePhoneNumberFromString,
    type CountryCode,
    type MetadataJson,
} from "libphonenumber-js/core";

import metadataJson from "./phoneMetadata.json" with { type: "json" };

const metadata = metadataJson as unknown as MetadataJson;

/** The number as it's being typed, written the way its country does. */
export function formatPhone(country: string, typed: string): string {
    return new AsYouType(country as CountryCode, metadata).input(typed);
}

/** An E.164 number written for anyone, e.g. "+41 79 123 45 67". */
export function formatInternational(number: string): string {
    return (
        parsePhoneNumberFromString(number, metadata)?.formatInternational() ??
        number
    );
}

/** The number in E.164 ("+41791234567"), or null when it isn't valid. */
export function e164(country: string, typed: string): string | null {
    const phone = parsePhoneNumberFromString(
        typed,
        country as CountryCode,
        metadata
    );
    return phone?.isValid() ? phone.number : null;
}
