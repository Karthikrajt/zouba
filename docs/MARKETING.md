# Facebook and Instagram ads (Meta)

Studio → **Marketing** connects the store to Meta so you can run ads on Facebook and Instagram:

- **Product catalogue feed**: your products for catalogue ads and shopping.
- **Meta Pixel**: measures what shoppers do in their browser.
- **Conversions API**: sends the same events from the store's server, so results still count when a browser blocks the Pixel.

## 1. Catalogue
1. In Studio → Marketing, copy a **catalogue feed address**: XML (`https://<your-site>/api/feeds/meta-catalog.xml`) or CSV (`https://<your-site>/api/feeds/meta-catalog.csv`). Both list the same products, so give Meta only one.
2. In Meta Commerce Manager, go to Catalogue → Data sources → Add items → Data feed → **Scheduled feed**. Paste the address and choose daily updates.
3. The feed lists active products with price and sale price in INR, stock, category, the product page link and photos.
   - Meta accepts only JPEG or PNG, so the store keeps a JPEG copy of every product photo you upload.
   - Products without a usable photo are left out.
   - **Demo products are left out** unless you turn on "Include demo products in the catalogue". Keep it off for real ads, because demo products show stock photos of jewellery you don't sell.

## 2. Pixel and Conversions API
1. In Meta Events Manager, open your dataset (Pixel) → Settings.
2. Copy the **dataset / Pixel ID** into Studio.
   - On zouba.in the store's own Pixel (`1120984797277252`) already runs by default. Save another ID to replace it, or a blank one to turn the Pixel off.
   - Local, test and preview copies have no default Pixel.
3. Under Conversions API, choose **Generate access token** and paste the token into Studio. Save.
   - The token is encrypted on the server and never shown again.
   - Leave the field blank to keep the saved token.
4. To check everything works:
   - Copy the code from Events Manager → **Test events** into "Test event code" and save.
   - Press **Send test event**, browse the store in another tab, and accept cookies.
   - The events appear under Test events.
   - **Clear the test code before running real ads**: while it is set, events only go to Test events.

**Events sent**, each from the browser and the server with the same event id, so Meta counts it once:

| Event | When |
|---|---|
| PageView | Every page |
| ViewContent | Product pages |
| AddToCart | Adding to the bag |
| InitiateCheckout | Opening checkout |
| Purchase | Cash on delivery and manual orders: when placed. Online payments: when Razorpay confirms the payment. |

## 3. Google Analytics
1. In Google Analytics, create a GA4 property with a web data stream for `https://zouba.in`.
2. Copy the stream's **Measurement ID** (`G-…`) into Studio → Marketing → Google Analytics and save.
3. The store sends `page_view` (each `#/` page as an ordinary path, e.g. `/product/12`), `view_item`, `add_to_cart`, `begin_checkout` and `purchase` (order number as `transaction_id`, value in INR). Studio pages are never measured.
4. Check it in Google Analytics → Reports → Realtime after accepting cookies on the store.

## Privacy
Once a Pixel ID or a Google Analytics ID is saved, shoppers see a cookie choice the first time they visit. Its wording names the tools in use. Nothing is sent to Meta or Google for shoppers who decline, and Google's script isn't even loaded.

For purchases, the server sends the email and phone number **SHA-256 hashed**, as Meta requires. It also sends the shopper's IP address, browser details and Meta's `_fbp`/`_fbc` cookies. Mention Meta advertising and Google Analytics in your privacy policy (Studio → Settings → Policies) before running ads.

## Limits
- The store uses `#/` page addresses. Meta can link to them, but it cannot read product details from the pages themselves. The catalogue feed provides those details.
- These features exist only in the Node server the store runs on (`tools/dev-api.mjs`), not in the unfinished ASP.NET backend.
