/**
 * A value in both units, when they differ; CSS shows the visitor's (see
 * `unitsScript()`). An ancestor's `data-mtn-default-units` says which shows
 * before the visitor picks.
 */
export function InUnits({
    metric,
    imperial,
}: {
    metric: string;
    imperial: string | undefined;
}) {
    if (imperial === undefined || imperial === metric) return <>{metric}</>;
    return (
        <>
            <span data-mtn-unit="metric">{metric}</span>
            <span data-mtn-unit="imperial">{imperial}</span>
        </>
    );
}
