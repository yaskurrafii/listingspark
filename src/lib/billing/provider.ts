/**
 * The one place that picks the payment provider on the server.
 * To switch provider: add a file like paddle.ts that exports a WebhookProvider,
 * point this line at it, and do the same in checkout.ts for the browser.
 */
export { paddleWebhook as webhookProvider } from "./paddle";
