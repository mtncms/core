import { trailMapKind } from "../blocks/live.ts";
import { entityCapability } from "../data/entities.ts";
import {
    hasCapability,
    type TrailMap as SourceTrailMap,
} from "../data/types.ts";
import type { Translator } from "../i18n/translator.ts";
import type { LayoutBlock } from "./section.tsx";
import { mediaDoc, type MediaDoc, type RenderContext } from "./context.ts";
import { HostedFrame } from "./HostedFrame.tsx";
import { Icon } from "./icons.tsx";
import { MediaImage } from "./MediaImage.tsx";
import { TrailMapTabs } from "./TrailMapTabs.tsx";

/**
 * The trail map block: one of the source's interactive maps, or an image
 * the editor uploaded, on a card under its name. A file to download, such
 * as a PDF, can be linked beside it; an uploaded map then opens that file.
 */
export async function TrailMap({
    block,
    context,
}: {
    block: LayoutBlock;
    context: RenderContext;
}) {
    const map = await resolveTrailMap(block, context, sourceMapList(context));
    return map ? <TrailMapView map={map} t={context.t} /> : null;
}

/**
 * Trail map blocks one after another. Small screens show one at a time,
 * with a button for each (see `TrailMapTabs`); wider screens show them all.
 */
export async function TrailMapGroup({
    blocks,
    context,
}: {
    blocks: LayoutBlock[];
    context: RenderContext;
}) {
    const list = sourceMapList(context);
    const resolved = await Promise.all(
        blocks.map((block) => resolveTrailMap(block, context, list))
    );
    const maps = blocks.flatMap((block, index) => {
        const map = resolved[index];
        return map ? [{ block, map }] : [];
    });
    if (!maps.length) return null;

    return (
        <TrailMapTabs
            label={context.t("trailMap.tabs")}
            tabs={maps.map(({ block, map }, index) => ({
                key: block.id ?? `${index}`,
                label:
                    map.name ??
                    context.t("trailMap.numbered", { number: index + 1 }),
            }))}
        >
            {maps.map(({ block, map }, index) => (
                <TrailMapView key={block.id ?? index} map={map} t={context.t} />
            ))}
        </TrailMapTabs>
    );
}

type ResolvedTrailMap = {
    name?: string;
    download?: DownloadFile;
} & (
    | { kind: "image"; image: MediaDoc }
    | { kind: "source"; src: string; heightMessage: string; height: number }
);

/**
 * What a block shows, or null when it's incomplete or the source no longer
 * hosts the map. `list` is the source's maps, with the address to embed.
 */
async function resolveTrailMap(
    block: LayoutBlock,
    context: RenderContext,
    list: () => Promise<SourceTrailMap[]>
): Promise<ResolvedTrailMap | null> {
    const { source } = context;
    const widgets = source.widgets;
    const sourceMaps = Boolean(
        widgets &&
        hasCapability(source, "trailMaps") &&
        hasCapability(source, entityCapability("trail_map"))
    );
    const download = downloadFile(block.download);
    const name = text(block.name);

    if (trailMapKind(block, sourceMaps) === "image") {
        const image = mediaDoc(block.image as MediaDoc | undefined);
        return image?.url ? { kind: "image", name, download, image } : null;
    }

    const id = text(block.trailMap);
    if (!widgets || !id) return null;
    const map = (await list()).find((map) => map.id === id);
    if (!map?.url) return null;
    return {
        kind: "source",
        name: name ?? map.name,
        download,
        src: map.url,
        heightMessage: widgets.heightMessage,
        height: Number(block.height) || 640,
    };
}

/** The source's trail maps, fetched once when first needed. */
function sourceMapList(context: RenderContext) {
    let maps: Promise<SourceTrailMap[]> | undefined;
    return () => (maps ??= context.data.getTrailMaps().catch(() => []));
}

function TrailMapView({ map, t }: { map: ResolvedTrailMap; t: Translator }) {
    const { name, download } = map;
    if (map.kind === "image") {
        const shown = (
            <MediaImage
                media={map.image}
                layout="wide"
                alt={map.image.alt || name || t("title.trailMap")}
            />
        );
        return (
            <TrailMapCard name={name} kind="image" download={download} t={t}>
                {download ? (
                    <a
                        className="mtn-trail-map__image"
                        href={download.url}
                        target="_blank"
                        rel="noopener"
                    >
                        {shown}
                    </a>
                ) : (
                    <div className="mtn-trail-map__image">{shown}</div>
                )}
            </TrailMapCard>
        );
    }
    return (
        <TrailMapCard name={name} kind="source" download={download} t={t}>
            <HostedFrame
                title={name ?? t("title.trailMap")}
                heightMessage={map.heightMessage}
                src={map.src}
                height={map.height}
                fixedHeight
                allow="fullscreen; geolocation"
            />
        </TrailMapCard>
    );
}

function TrailMapCard({
    name,
    kind,
    download,
    children,
    t,
}: {
    name: string | undefined;
    kind: "source" | "image";
    download: DownloadFile | undefined;
    children: React.ReactNode;
    t: Translator;
}) {
    return (
        <section
            className="mtn-block mtn-trail-map"
            data-block="trail-map"
            data-kind={kind}
        >
            {name || download ? (
                <div className="mtn-trail-map__head">
                    {name ? (
                        <h2 className="mtn-trail-map__name">{name}</h2>
                    ) : null}
                    {download ? (
                        <a
                            className="mtn-button mtn-button--secondary mtn-trail-map__download"
                            href={download.url}
                            download={download.filename ?? ""}
                        >
                            <Icon name="download" />
                            {t("trailMap.download")}
                        </a>
                    ) : null}
                </div>
            ) : null}
            <div className="mtn-trail-map__stage">{children}</div>
        </section>
    );
}

function text(value: unknown): string | undefined {
    return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

interface DownloadFile {
    url: string;
    filename?: string;
}

/** A populated document's address and file name. */
function downloadFile(value: unknown): DownloadFile | undefined {
    if (!value || typeof value !== "object") return undefined;
    const doc = value as { url?: unknown; filename?: unknown };
    const url = text(doc.url);
    return url ? { url, filename: text(doc.filename) } : undefined;
}
