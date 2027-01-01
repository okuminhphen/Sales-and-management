import { shopKey } from "../config/shop";
import { addToServerCart, cartSessionGuard, runCartOperation } from "./cartOperations";
import { getLocalStorageCart, mergeLocalStorageCartWithServer } from "../utils/localStorageCart";

/** Moves the guest cart into the cart of the customer who just signed in. An interrupted merge can be repeated. */
export function mergeGuestCart(customerId: string): Promise<void> {
  const assertOwner = cartSessionGuard();
  const keyOf = (item: { id: string }) => shopKey(`guest-merge:${customerId}:${item.id}`);
  const merge = () => {
    assertOwner();
    return mergeLocalStorageCartWithServer(
      getLocalStorageCart(),
      item => addToServerCart(customerId, item, keyOf(item), assertOwner, localStorage),
      item => localStorage.removeItem(keyOf(item)),
    );
  };
  // Read guest storage only after acquiring the lock so another tab's acknowledgements are visible.
  return runCartOperation(async () => {
    if (navigator.locks) await navigator.locks.request(shopKey("guest-cart-merge"), merge);
    else await merge();
  });
}
