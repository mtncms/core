import { hasCapability } from "../data/types.ts";
import { cardToneOf } from "../fields/tone.ts";
import type { RenderContext } from "./context.ts";
import { ImageCard } from "./MediaImage.tsx";
import { PowderAlertsForm } from "./PowderAlertsForm.tsx";
import {
    chosenCountries,
    chosenThresholds,
    POWDER_ALERT_MESSAGES,
} from "./powderAlertSignup.ts";
import { unitSwitching } from "./units.ts";

/**
 * The powder alerts block: a sign-up for text alerts when fresh snow falls,
 * with the amounts and dial codes the editor offers. A heading or text puts
 * the form beside them, so it can sit inline on another page. The admin
 * only offers the block when the resort offers alerts (see
 * `powderAlertsFilter()`), so it's shown without asking again.
 */
export async function PowderAlerts({
    block,
    context,
}: {
    block: Record<string, unknown>;
    context: RenderContext;
}) {
    const { data, source } = context;
    if (!hasCapability(source, "powderAlerts")) return null;

    // Both are required; without either, there's nothing to sign up for.
    const thresholds = chosenThresholds(block.thresholds);
    const countries = chosenCountries(block.countries);
    if (!thresholds.length || !countries.length) return null;

    // With a heading or text, they share the form's card.
    const inline = Boolean(block.heading || block.body);
    const tone = cardToneOf(block);
    const [signup, resort] = await Promise.all([
        data.getPowderAlerts().catch(() => undefined),
        data.getResort().catch(() => undefined),
    ]);
    // Guests agree to the privacy policy, so there's no form without one.
    const form =
        signup?.privacyPolicyUrl && resort ? (
            <PowderAlertsForm
                signupUrl={signup.signupUrl}
                privacyPolicyUrl={signup.privacyPolicyUrl}
                resortName={resort.name}
                defaultUnits={resort.units}
                switchable={unitSwitching(context.settings)}
                thresholds={thresholds}
                countries={countries}
                messages={context.t.pick(...POWDER_ALERT_MESSAGES)}
                locale={context.locale}
                tone={inline ? undefined : tone}
            />
        ) : (
            <p className="mtn-muted">{context.t("unavailable.powderAlerts")}</p>
        );

    const heading = typeof block.heading === "string" ? block.heading : "";
    const body = typeof block.body === "string" ? block.body : "";
    return (
        <section
            className="mtn-block"
            data-block="powder-alerts"
            data-mtn-default-units={resort?.units}
        >
            <ImageCard image={block.image} height={block.imageHeight}>
                {inline ? (
                    <div className="mtn-powder-alerts-inline" data-tone={tone}>
                        <div className="mtn-powder-alerts-inline__text">
                            {heading ? <h2>{heading}</h2> : null}
                            {body ? <p>{body}</p> : null}
                        </div>
                        {form}
                    </div>
                ) : (
                    form
                )}
            </ImageCard>
        </section>
    );
}
