import type { Endpoint } from "payload";

import { hasRole } from "../access.ts";
import { demoRefusal, isDemoAccount } from "../demo.ts";
import { adminText } from "../i18n/admin/index.ts";
import { getOptions, resolveResort } from "../options.ts";
import { syncAmenities } from "../amenities.ts";

/** The admin's "Sync from {source}" button on the Amenities list. */
export const syncAmenitiesEndpoint: Endpoint = {
    path: "/mtncms/amenities/sync",
    method: "post",
    handler: async (req) => {
        if (!req.user) {
            return Response.json({ error: "Unauthorized" }, { status: 401 });
        }
        if (!hasRole(req.user, "edit")) {
            return Response.json({ error: "Forbidden" }, { status: 403 });
        }
        // The sync writes without the request, past `refuseDemoWrites`.
        if (isDemoAccount(req)) {
            return Response.json({ error: demoRefusal(req) }, { status: 403 });
        }
        const { name } = getOptions(req.payload.config).dataSource;
        const resort = await resolveResort(req);
        try {
            return Response.json(await syncAmenities(req.payload, { resort }));
        } catch (error) {
            req.payload.logger.error({
                err: error,
                msg: `MtnCMS: couldn't sync amenities from ${name}`,
            });
            return Response.json(
                {
                    error: adminText(
                        req.i18n?.language,
                        "Couldn't reach {source}",
                        {
                            source: name,
                        }
                    ),
                },
                { status: 502 }
            );
        }
    },
};
