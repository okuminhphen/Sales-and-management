import { pageChoices, type Solution } from "../../catalog/application/product-profiles.js";
import { plainPage, readPage } from "../../stores/application/storefront-page.js";
import type { PagePart, ProposeRequest } from "./assistant.contract.js";

type Shop = Pick<ProposeRequest, "categories" | "products"> & { name: string; solution: Solution; config: unknown; hasPhotos?: boolean };
type Run = { kind: ProposeRequest["kind"]; words: string; locked: PagePart[] };

/** Only the shop's saved page, choices, category names and active goods go to the designer. */
export function prepareDesign({ name, solution, config, hasPhotos, categories, products }: Shop, run: Run) {
    const original = readPage(solution, config) ?? plainPage(solution, name);
    const page = structuredClone(original);
    for (const block of page.home) {
        if (block.type === "hero" || block.type === "story") {
            delete block.imageAssetId;
            delete block.imageAlt;
        }
    }
    const about = {
        solution, shopName: name, page,
        ...pageChoices(solution), categories, products,
    };
    const request: ProposeRequest = run.kind === "options"
        ? { kind: "options", description: run.words, ...(hasPhotos && { hasPhotos }), ...about }
        : { kind: "refine", instruction: run.words, locked: run.locked, ...about };
    return { request, original };
}

/** The same outbound contract for offline examples as for the worker. */
export const designRequest = (shop: Shop, run: Run) => prepareDesign(shop, run).request;
