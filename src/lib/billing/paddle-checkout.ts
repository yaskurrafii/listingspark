/**
 * Paddle Billing, browser side: open the overlay checkout for the Pro price.
 * Docs: https://developer.paddle.com/paddlejs/methods/paddle-checkout-open
 */
import { initializePaddle, type Paddle } from "@paddle/paddle-js";
import { publicEnv } from "@/lib/env";
import type { CheckoutCustomer } from "./types";

let paddle: Promise<Paddle | undefined> | null = null;

export function paddleCheckoutReady(): boolean {
  return Boolean(publicEnv.paddleClientToken() && publicEnv.paddleProPriceId());
}

/** Throws if Paddle isn't configured or Paddle.js fails to load. */
export async function openPaddleCheckout(customer: CheckoutCustomer, successUrl: string): Promise<void> {
  const token = publicEnv.paddleClientToken();
  const priceId = publicEnv.paddleProPriceId();
  if (!token || !priceId) throw new Error("Paddle checkout is not configured");

  // Initialize only once per page, as Paddle.js requires.
  paddle ??= initializePaddle({ environment: publicEnv.paddleEnv(), token });
  const instance = await paddle.catch(() => undefined);
  if (!instance) {
    paddle = null;
    throw new Error("Paddle.js did not load");
  }
  instance.Checkout.open({
    items: [{ priceId, quantity: 1 }],
    ...(customer.email ? { customer: { email: customer.email } } : {}),
    // Paddle copies this onto the subscription; the webhook reads data.custom_data.user_id.
    customData: { user_id: customer.userId },
    settings: { displayMode: "overlay", successUrl },
  });
}
