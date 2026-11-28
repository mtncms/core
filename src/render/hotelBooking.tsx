import { cardToneOf } from "../fields/tone.ts";
import {
    BOOKING_MESSAGES,
    bookingTemplate,
    type BookingSettings,
} from "./booking.ts";
import { BookingForm } from "./BookingForm.tsx";
import type { RenderContext } from "./context.ts";
import { zone } from "./format.ts";
import { ImageCard } from "./MediaImage.tsx";
import { Section } from "./section.tsx";

/** An amenity's booking engine, set on the amenity for a hotel. */
export interface AmenityBooking {
    booking?: BookingSettings | null;
}

/** The form, with the page's language and the resort's day. */
export function Booking({
    template,
    context,
}: {
    template: string;
    context: RenderContext;
}) {
    return (
        <BookingForm
            template={template}
            timeZone={zone(context.settings.timezone)}
            locale={context.locale}
            language={context.language}
            messages={context.t.pick(...BOOKING_MESSAGES)}
        />
    );
}

/**
 * The hotel booking block: an amenity's booking form on another page, e.g. a
 * lodging page. Without the amenity's booking page there's nothing to book,
 * so it shows nothing.
 */
export function HotelBooking({
    block,
    context,
}: {
    block: Record<string, unknown>;
    context: RenderContext;
}) {
    const amenity =
        block.amenity && typeof block.amenity === "object"
            ? (block.amenity as AmenityBooking)
            : undefined;
    const template = bookingTemplate(amenity?.booking);
    if (!template) return null;

    const heading =
        typeof block.heading === "string" && block.heading
            ? block.heading
            : context.t("booking.heading");
    const body = typeof block.body === "string" ? block.body : "";
    return (
        <Section name="hotel-booking">
            <ImageCard image={block.image} height={block.imageHeight}>
                <div
                    className="mtn-booking-panel"
                    data-tone={cardToneOf(block)}
                >
                    <div className="mtn-booking-panel__text">
                        <h2>{heading}</h2>
                        {body ? <p>{body}</p> : null}
                    </div>
                    <Booking template={template} context={context} />
                </div>
            </ImageCard>
        </Section>
    );
}
