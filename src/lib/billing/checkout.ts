/**
 * The one place that picks the payment provider in the browser.
 * To switch provider, point these two lines at the new provider's checkout file.
 */
export { openPaddleCheckout as openCheckout, paddleCheckoutReady as checkoutReady } from "./paddle-checkout";
