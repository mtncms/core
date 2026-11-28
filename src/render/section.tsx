import type { RenderContext } from "./context.ts";

export type LayoutBlock = { blockType: string; id?: string | null } & Record<
    string,
    unknown
>;

/** What every block's renderer is given. */
export type BlockProps = {
    block: Record<string, unknown>;
    context: RenderContext;
};

/** Every block is wrapped in one element carrying a stable styling hook. */
export function Section({
    name,
    children,
}: {
    name: string;
    children: React.ReactNode;
}) {
    return (
        <section className="mtn-block" data-block={name}>
            {children}
        </section>
    );
}
