# Online payments (Razorpay) and payment stages

## How payments work in the store

- **Small orders** (up to the COD limit in Admin → Settings): the customer chooses **Pay online now**
  or **Cash on Delivery** at checkout.
- **Bigger orders** are paid in **stages**, set in Admin → Settings → Payments, for example:

  | Stage | % | When |
  |---|---|---|
  | First payment (advance) | 40% | At order |
  | Second payment | 30% | After proof approval |
  | Final payment | 30% | Before dispatch |

  "When" can be: *At order*, *After proof approval*, *Before dispatch* (when you set the order to
  **Ready for dispatch**), *On delivery*, or *When we request it*.
- On the order page the customer sees every stage with **Pay ₹…** when it is due. They can also
  pay a stage early or pay the full balance at once.
- On any order in Admin you can:
  - **Record payment** for cash, UPI or bank transfer received at the shop;
  - **Request now**, which makes a later stage due straight away;
  - **Change stages**, e.g. split the final payment in two or add an extra;
  - **Check online payments**, which asks Razorpay about anything not yet recorded;
  - tick **Refunded**.
- A new order status, **Ready for dispatch**, sits between Printing and Dispatched. Setting it
  makes "Before dispatch" payments due.

## Test it on your PC (no real money)

1. Sign up free at **razorpay.com**. Test mode works straight away, before KYC.
2. In the Razorpay dashboard, switch to **Test Mode** (toggle at the top), then go to
   **Account & Settings → API Keys → Generate Test Key**. Copy the **Key ID** (`rzp_test_…`) and
   the **Key Secret**. The secret is shown only once.
3. Start the store (`start.bat`), open **Admin → Settings → Online payments (Razorpay)** and:
   - paste the Key ID and Key Secret;
   - tick **Accept online payments**;
   - press **Save**, then **Test connection**. It should say *Connected to Razorpay (test mode)*.
4. Log in as a customer on the website (not admin) and place an order:
   - **small order:** choose *Pay online now*;
   - **big order:** the first stage opens for payment right after you place the order.
5. In the Razorpay window, pay with:
   - **UPI** → UPI ID `success@razorpay` (to test a failure: `failure@razorpay`), or
   - **Card** → a test card from Razorpay's docs (search "Razorpay test card details"), any
     future expiry and any CVV. On the test bank page, click **Success**.
6. Back in the store, the stage shows **Paid**, and the payment appears in Admin on that order
   and in the Razorpay dashboard → Transactions → Payments.

Also try:
- closing the payment window without paying (nothing changes; the Pay button stays);
- paying stage 2 early;
- *Pay full balance*;
- *Record payment* in admin.

## Webhook (after the store is on the VPS)

Your PC isn't reachable from the internet, so Razorpay can't send notifications to it. Locally
the store asks Razorpay instead whenever an order is opened. Once the store is online at
`https://shop.yescore.dpdns.org`:

1. Razorpay dashboard → **Account & Settings → Webhooks → Add New Webhook**.
2. URL: `https://shop.yescore.dpdns.org/api/payments/razorpay/webhook`
3. Secret: type any long password. Paste the same one in Admin → Settings → Online payments →
   Webhook.
4. Events: **payment.captured**, **payment.authorized**, **order.paid**.

Do this once in Test mode and again in Live mode. Razorpay keeps them separate.

## Going live

1. Finish Razorpay KYC (business PAN, GST, bank account).
2. Switch the dashboard to **Live Mode** and generate **Live keys** (`rzp_live_…`).
3. Paste them in Admin → Settings → Online payments and save. The badge changes to **LIVE**.
4. Add the Live webhook (see above).
5. Make one small real payment yourself, then refund it from the Razorpay dashboard and tick
   **Refunded** on that order.

Refunds are made in the Razorpay dashboard (Payments → select the payment → Refund). The store
only keeps the "Refunded" mark.

## Android apps

The Razorpay window opens inside both apps the same way as on the website, and no new APK is
needed. Inside an app, UPI apps (GPay/PhonePe) may not open automatically. Customers can still
type their UPI ID, or use a card or netbanking. Test this on your phone once the store is on
the VPS.
