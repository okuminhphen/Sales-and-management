import { addToServerCart, cartSessionGuard } from "./cartOperations";
import { getLocalStorageCart, mergeLocalStorageCartWithServer } from "../utils/localStorageCart";

/** Moves the guest cart into the cart of the customer who just signed in. An interrupted merge can be repeated. */
export async function mergeGuestCart(customerId: string): Promise<void> {
  const assertOwner = cartSessionGuard();
  const keyOf = (item: { id: string }) => `guest-merge:${customerId}:${item.id}`;
  await mergeLocalStorageCartWithServer(getLocalStorageCart(),
    item => addToServerCart(customerId, item, keyOf(item), assertOwner), item => sessionStorage.removeItem(keyOf(item)));
}
