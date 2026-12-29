# Stage 04 local acceptance

Use the development server with local PostgreSQL, Redis and object storage. Open /app/inbox with a member allowed to connect channels. Enter the origin of a second local site, copy the script into its page and send a message from a separate browser session. External providers are simulated.

| Acceptance | Result | Evidence |
| --- | --- | --- |
| Five webhook deliveries leave one message | Pass | tests/integration/inbox.test.ts sends five requests concurrently and replays the provider message with a different event ID. |
| Ordering, retries and manual resend | Pass with local provider | tests/integration/inbox.test.ts holds later replies through an outage, rejects stale callbacks and checks manual resend. The inbox shows resend only on definite failure. Uncertain delivery requires reconciliation. |
| Forged request and unapproved origin refused | Pass | tests/unit/channels.test.ts covers secret and origin checks. tests/e2e/customers.spec.ts verifies HTTP 403 for an outside origin. |
| Web chat to staff and back | Pass | tests/e2e/customers.spec.ts runs a separate local site. It tests a reply after reload, hidden notes, visitor isolation and a quarantined PDF. |
| Login fallback during a campaign | Pass with doubles | tests/unit/sms-routing.test.ts stalls the bulk sender with 50,000 queued jobs and completes login first through provider two. tests/integration/platform-product.test.ts checks stored priorities and a simulated outage. |
| Provider secrets remain write-only | Pass on tested paths | tests/e2e/admin-attacks.spec.ts checks an empty password field and rendered HTML. Platform and inbox integration tests inspect returned objects, storage and audit records. |
| One away message | Pass | tests/integration/inbox.test.ts checks weekday and clock boundaries, holiday override, withdrawal and two inbound messages followed by only one automatic reply. |

Browser evidence uses Chromium at 360 and 1440 px in both themes. The local widget requires a secure browser context or localhost. A production scanner, provider activation, durable provider balances, actual carrier delivery receipts and linked staff Telegram notifications remain outside this local proof. No customer data was sent to an external provider.
