import { getCart } from "./cartService";
import { parseV2CartReadResponse } from "./cart-v2.contract";
import { loadAllPages } from "./pagination";

export async function readCompleteCart(customerId: string) {
  const response = await loadAllPages(async pageNumber => {
    const response = await getCart(customerId, pageNumber);
    const page = parseV2CartReadResponse(response.data);
    if (!page) throw new TypeError("Invalid cart page");
    return { ...response, data: { ...response.data, DT: [...page.items] } };
  });
  return response.data.DT;
}
