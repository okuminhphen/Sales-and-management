import { pageChoices, type Solution } from "../../catalog/application/product-profiles.js";
import { plainPage, readPage } from "../../stores/application/storefront-page.js";
import type { PagePart, ProposeRequest } from "./assistant.contract.js";

type Shop = Pick<ProposeRequest, "categories" | "products"> & { name: string; solution: Solution; config: unknown };
type Run = { kind: ProposeRequest["kind"]; words: string; locked: PagePart[] };

/** Only the shop's saved page, choices, category names and active goods go to the designer. */
export function designRequest({ name, solution, config, categories, products }: Shop, run: Run): ProposeRequest {
    const about = {
        solution, shopName: name, page: readPage(solution, config) ?? plainPage(solution, name),
        ...pageChoices(solution), categories, products,
    };
    return run.kind === "options"
        ? { kind: "options", description: run.words, ...about }
        : { kind: "refine", instruction: run.words, locked: run.locked, ...about };
}
