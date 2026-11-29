# Resume Tailor

A mobile-first, chat-style resume tailoring workspace with a one-time purchase, approval-first generation, saved Word documents, and repeat downloads.

## Customer offer

- One-time price: ₹499 + 18% GST (₹588.82 total).
- Up to 70 tailored resume documents, one for each job opportunity.
- The user submits job applications themselves. The product prepares job-specific resumes; it does not apply to jobs or contact recruiters.
- No recurring subscription.
- Saved Word documents can be downloaded again without consuming another generation.
- The customer interface does not display provider names, model names, token counts, API spend, or the private service-cost ceiling.

## Stack

Next.js 15, React 19, Supabase Auth/Postgres/Storage, a server-side language-model API, Razorpay Checkout, and DOCX generation.

## Setup

1. Create a Supabase project, an API provider account, and a Razorpay account.
2. Run `supabase/schema.sql` in the Supabase SQL editor. It is designed to add the generation counters and restrict payment writes to server-side service-role operations.
3. Copy `.env.example` to `.env.local` and fill in credentials. Keep all secret keys server-side.
4. Set the server-side model ID to `claude-sonnet-5-5`. The API request explicitly sets low effort and `thinking: { type: "between_tools" }`, the supported no-upfront-thinking mode for this model at low effort.
5. Enable email/password authentication in Supabase and set the site URL and redirect URLs.
6. Configure the Razorpay webhook URL as `https://YOUR_DOMAIN/api/payment/webhook` and subscribe to `payment.captured` and `order.paid`.
7. Run `npm install`, then `npm run dev`.

## Usage and cost controls

- The product has a hard limit of 70 successfully saved tailored resumes per paid account.
- Each analysis and build API call is metered using the returned input, output, cache-read, and cache-write usage. Output usage includes billable thinking tokens.
- The private API-only service-cost ceiling is ₹249.50 per purchase. It is not displayed to customers. The lower of the 70-generation limit and the private cost ceiling applies. Unusually long inputs or high token consumption can therefore reduce the number of generations available.
- Resume text is limited to 8,000 characters and each job description to 6,000 characters to keep requests bounded. Supported uploads are PDF, DOCX, and TXT, up to 5 MB each.
- The example exchange rate is ₹93/USD. Refresh it before production. The configured token rates must match the provider's live rates and account for any pricing changes.
- Every build requires the approved analysis and an explicit BUILD action in the workspace.

## Important production work still required

- GST-compliant invoice generation, refund handling, and customer support workflows.
- Rate limiting, malware scanning, audit logging, account deletion/export, and privacy/retention policy.
- Test Razorpay in Test Mode, webhook retries, duplicate payment events, and concurrent generation requests.
- Add DOCX-to-PDF rendering and automated one-page validation. The current DOCX layout is compact, but it does not guarantee that every resume fits exactly one page in every Word-compatible application.
- Run representative quality and cost tests before production, especially at the maximum supported resume and job-description lengths.
- Review the legal basis and disclosures for processing resumes and other personal information.

## Business note

₹249.50 is an internal API-only cost ceiling, not net profit. Payment gateway fees, GST on gateway fees, hosting, storage, refunds, support, and marketing are additional costs. The 70-resume count is a maximum, not a promise of recruiter responses or job offers.


## Supabase API keys

Use the current `sb_publishable_...` key as `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and the `sb_secret_...` key as `SUPABASE_SECRET_KEY`. The secret key must remain server-side and must never use a `NEXT_PUBLIC_` prefix.
