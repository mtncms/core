import { MTNCMS_FAVICON } from "../admin/favicon.ts";
import { MTNCMS_ATTRIBUTION } from "../render/attribution.ts";

/**
 * The showcase's logos and icons, which are all MtnCMS's own, and a one-page
 * PDF for downloads. Its photos are in `./photos.ts`.
 */

/** MtnCMS's logo, for light backgrounds. Source: ../admin/mtncms-logo.svg. */
export const MTNCMS_LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="2191" height="453"><clipPath id="a"><path d="M64.758 22.962h417.254c25.292 0 45.796 20.503 45.796 45.796v315.484c0 25.293-20.504 45.796-45.796 45.796H64.758c-25.293 0-45.796-20.503-45.796-45.796V68.758c0-25.293 20.503-45.796 45.796-45.796"/></clipPath><g clip-path="url(#a)"><radialGradient id="b" cx="216.396" cy="499.034" r="560.263" fx="216.396" fy="499.034" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#3478f6"/><stop offset="1" stop-color="#53b6f9"/></radialGradient><path fill="none" stroke="url(#b)" stroke-linejoin="round" stroke-width="33.919" d="M498.749 462.369 356.185 143.76c-2.76-6.25-8.517-10.18-14.791-10.097-6.268.154-11.898 4.294-14.468 10.639l-58.144 143.414s-.446 1.068-.83 1.061c-.468-.008-1.226-1.03-1.226-1.03l-46.277-58.34c-3.332-4.12-8.187-6.313-13.167-5.95-4.943.307-9.49 3.094-12.354 7.574L48.626 460.024c-3.49 5.433-3.99 12.56-1.3 18.527 2.689 5.968 8.129 9.8 14.142 9.962h422.65c5.616.013 10.841-3.192 13.818-8.474 3.037-5.328 3.345-12.028.813-17.67Z"/></g><path fill="none" stroke="#0b0d12" stroke-width="33.923" d="M64.758 22.962h417.254c25.292 0 45.796 20.503 45.796 45.796v315.484c0 25.293-20.504 45.797-45.796 45.797H64.758c-25.293 0-45.796-20.504-45.796-45.797V68.758c0-25.293 20.503-45.796 45.796-45.796Z"/><g fill="#0b0d12"><path d="M95.288 82.327c0 9.368-7.593 16.961-16.961 16.961s-16.962-7.593-16.962-16.961 7.594-16.962 16.962-16.962 16.961 7.594 16.961 16.962M142.78 82.327c0 9.368-7.593 16.961-16.96 16.961s-16.962-7.593-16.962-16.961 7.594-16.962 16.961-16.962c9.368 0 16.962 7.594 16.962 16.962M190.273 82.327c0 9.368-7.594 16.961-16.961 16.961-9.368 0-16.962-7.593-16.962-16.961s7.594-16.962 16.962-16.962 16.961 7.594 16.961 16.962"/></g><path fill-rule="evenodd" d="M2073.68 364.38c73 0 108.405-36.5 108.405-79.205 0-93.805-148.555-61.32-148.555-108.405 0-16.06 13.505-29.2 48.545-29.2 22.63 0 47.085 6.57 70.81 20.075l18.25-44.895c-23.725-14.965-56.575-22.63-88.695-22.63-72.635 0-107.675 36.135-107.675 79.57 0 94.9 148.555 62.05 148.555 109.865 0 15.695-14.235 27.375-49.275 27.375-30.66 0-62.78-10.95-84.315-26.645l-20.075 44.53c22.63 17.52 63.51 29.565 104.025 29.565M1946.66 104.5h-48.545l-94.17 158.775-95.63-158.775h-48.91V360h55.48V209.985l74.825 123.005h26.645l75.19-126.29.365 153.3h55.48Zm-414.275 259.88c44.53 0 81.395-16.06 105.485-45.625l-37.96-35.04c-17.155 20.075-38.69 30.295-64.24 30.295-47.815 0-81.76-33.58-81.76-81.76s33.945-81.76 81.76-81.76c25.55 0 47.085 10.22 64.24 29.93l37.96-35.04c-24.09-29.2-60.955-45.26-105.12-45.26-79.57 0-138.7 55.115-138.7 132.13s59.13 132.13 138.335 132.13m-240.9-203.67c-26.645 0-49.64 9.125-64.97 25.915V163.63h-54.385V360h56.94v-97.09c0-36.135 19.71-52.925 47.085-52.925 25.185 0 39.785 14.6 39.785 46.355V360h56.94V247.58c0-59.86-35.04-86.87-81.395-86.87M1142.93 310.36c-6.205 4.745-14.6 7.3-22.995 7.3-15.33 0-24.455-9.125-24.455-25.915V211.81h48.91v-43.8h-48.91v-47.815h-56.94v47.815h-30.295v43.8h30.295v80.665c0 46.72 27.01 70.445 73.365 70.445 17.52 0 34.675-4.015 46.355-12.41ZM992.55 104.5h-48.545l-94.17 158.775-95.63-158.775h-48.91V360h55.48V209.985L835.6 332.99h26.645l75.19-126.29.365 153.3h55.48Z"/></svg>`;

/** MtnCMS's logo in white, for dark backgrounds, e.g. the header. */
export const MTNCMS_LOGO_WHITE_SVG = fromDataUrl(MTNCMS_ATTRIBUTION.logo.url);

/**
 * MtnCMS's square mark, for icons on a page. Source:
 * ../admin/mtncms-favicon.svg.
 */
export const MTNCMS_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640"><defs><radialGradient id="b" cx="211.371" cy="454.058" r="695.397" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#3478f6"/><stop offset="1" stop-color="#53b6f9"/></radialGradient><clipPath id="a"><rect width="592" height="592" x="24" y="24" rx="110"/></clipPath></defs><g clip-path="url(#a)"><path fill="none" stroke="url(#b)" stroke-linejoin="round" stroke-width="48" d="M561.827 408.549 384.877 13.093C381.452 5.335 374.306.457 366.518.56c-7.78.192-14.768 5.33-17.957 13.205L276.393 191.77s-.554 1.326-1.03 1.318c-.582-.01-1.522-1.28-1.522-1.28l-57.439-72.41c-4.136-5.113-10.162-7.836-16.343-7.385-6.135.38-11.78 3.84-15.334 9.4L3.135 405.639c-4.332 6.744-4.953 15.59-1.614 22.996 3.338 7.407 10.09 12.163 17.554 12.365h524.593c6.97.015 13.455-3.962 17.15-10.519 3.77-6.612 4.152-14.928 1.009-21.932Z" transform="translate(52 220)"/></g><rect width="592" height="592" x="24" y="24" fill="none" stroke="#0b0d12" stroke-width="48" rx="110"/><g fill="#0b0d12"><circle cx="128" cy="128" r="26"/><circle cx="204" cy="128" r="26"/><circle cx="280" cy="128" r="26"/></g></svg>`;

/** MtnCMS's favicon, whose outline turns white in a dark browser theme. */
export const MTNCMS_FAVICON_SVG = fromDataUrl(MTNCMS_FAVICON);

function fromDataUrl(url: string): string {
    return Buffer.from(url.slice(url.indexOf(",") + 1), "base64").toString();
}

/** A one-page PDF saying `text`, e.g. a trail map to download. */
export function pdfFile(text: string): Buffer {
    const content = `BT /F1 24 Tf 72 720 Td (${text.replace(/[()\\]/g, "")}) Tj ET`;
    const objects = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
        `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ];
    let pdf = "%PDF-1.4\n";
    const offsets: number[] = [];
    objects.forEach((object, index) => {
        offsets.push(pdf.length);
        pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    });
    const xref = pdf.length;
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (const offset of offsets) {
        pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return Buffer.from(pdf, "latin1");
}
