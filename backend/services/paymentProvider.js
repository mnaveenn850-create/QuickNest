/*
 * Payment provider seam for Item Recovery courier charges.
 *
 * STATUS: there is NO online payment gateway in this project. Today the
 * courier charge is paid offline (UPI/cash at the apartment office) and an
 * admin confirms receipt on the request page (PATCH /recovery/:id/payment/confirm).
 * The only providers are:
 *
 *   manual — default. The resident gets a payment reference; an admin confirms.
 *   mock   — development/test only. Lets a resident simulate a success/failure
 *            so the workflow can be exercised. Ignored when NODE_ENV=production.
 *
 * HOW TO ADD A REAL GATEWAY LATER (without touching the recovery workflow):
 *   1. Add a provider object below with the same shape:
 *        name          string id, selected via RECOVERY_PAYMENT_MODE
 *        canSimulate   false (only the dev mock is true)
 *        instructions()           text shown to the resident while waiting
 *        initiate({ request, payment })  -> { reference }   create the order at the
 *                                         gateway and return its id (and, if the
 *                                         gateway needs one, extend the response
 *                                         with a redirect/checkout URL)
 *   2. Add a webhook route that verifies the gateway's signature, finds the
 *      payment by reference, and calls the controller's completePayment() — the
 *      single function that moves a request into "Courier Processing" — so
 *      courier work can still never start without a recorded payment.
 *   3. Keep the amount server-side: it is always read from app_settings /
 *      item_recovery_payment, never from the browser.
 * The controller, routes, database tables and frontend do not need rewriting.
 */
const crypto = require('crypto');

const DEFAULT_INSTRUCTIONS =
  'Pay the courier charge at the apartment office (UPI or cash) and quote your payment reference. The office will confirm your payment here.';

const newReference = () => `PAY-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;

const manual = {
  name: 'manual',
  canSimulate: false,
  instructions: () => process.env.RECOVERY_PAYMENT_INSTRUCTIONS || DEFAULT_INSTRUCTIONS,
  async initiate() {
    return { reference: newReference() };
  },
};

const mock = {
  name: 'mock',
  canSimulate: true,
  instructions: () => 'Test mode: no real payment is taken. Use the buttons to simulate a result.',
  async initiate() {
    return { reference: newReference() };
  },
};

const PROVIDERS = { manual, mock };

/** The provider selected by RECOVERY_PAYMENT_MODE; unknown values and production fall back to manual. */
function activeProvider() {
  const wanted = process.env.RECOVERY_PAYMENT_MODE;
  if (wanted === 'mock' && process.env.NODE_ENV === 'production') return manual;
  return PROVIDERS[wanted] || manual;
}

module.exports = { activeProvider, PROVIDERS };
