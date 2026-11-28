import type { Endpoint } from "payload";

import { entityCapability, isEntityType } from "../data/entities.ts";
import { hasCapability } from "../data/types.ts";
import { adminText } from "../i18n/admin/index.ts";
import { resortData } from "../options.ts";

/** Lists a resort's entities of one type for the admin's entity picker. */
export const entitiesEndpoint: Endpoint = {
    path: "/mtncms/entities/:type",
    method: "get",
    handler: async (req) => {
        if (!req.user) {
            return Response.json({ error: "Unauthorized" }, { status: 401 });
        }

        const type = req.routeParams?.type;
        const { resort, source, data } = await resortData(req);
        if (
            !isEntityType(type) ||
            !hasCapability(source, entityCapability(type))
        ) {
            return Response.json(
                {
                    error: `${source.name} doesn't provide "${String(type)}" entities`,
                },
                { status: 400 }
            );
        }

        try {
            const entities = await data.listEntities(type);
            return Response.json({ resort: resort.slug, entities });
        } catch (error) {
            req.payload.logger.error({
                err: error,
                msg: `MtnCMS: couldn't list ${type} entities for ${resort.slug}`,
            });
            return Response.json(
                {
                    error: adminText(
                        req.i18n?.language,
                        "Couldn't reach {source}",
                        {
                            source: source.name,
                        }
                    ),
                },
                { status: 502 }
            );
        }
    },
};
