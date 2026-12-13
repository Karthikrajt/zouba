# Studio → Analytics (Google Analytics 4)

Studio shows the store's GA4 reports. Until a property is connected, every report shows
**demo data**, labelled as such on every page.

## Reports
- **Overview:** 10 KPIs (active, new and total users, sessions, engaged sessions, engagement rate, average engagement time per active user, event count, key events, total revenue) with change against the comparison period and sparklines. Click KPIs to plot them on the trend chart (daily, weekly or monthly). Also sessions by channel, engagement, key events, countries, devices and top pages.
- **Realtime:** active users in the last 30 minutes, per minute, by country, city and device, active pages, events and key events. Refreshes every 30 seconds.
- **User acquisition / Traffic acquisition:** first-user or session channel trend (top 5), channel table, and source / medium / campaign table.
- **Pages, Landing pages, Events (with per-event sparklines), Key events** (by event and by source / medium).
- **Ecommerce:** revenue KPIs, purchase revenue trend, purchase journey (view item → add to bag → begin checkout → add payment info → purchase; an open funnel of users per step) and products.
- **Geography:** country, region, city and language. **Technology:** device, operating system, browser, screen resolution and platform.

Every report has a date range (presets or custom), comparison (previous period, same period last year, or none), and tables with search, sorting, paging, column choice, a totals row and CSV export.

Metric names are the GA4 Data API's own (`activeUsers`, `keyEvents`, `totalRevenue`, …). Two figures GA4 shows but the API leaves to the client are worked out the same way: average engagement time = `userEngagementDuration ÷ activeUsers` (per session: `÷ sessions`), and events per session = `eventCount ÷ sessions`.

## Connect GA4 (Studio → Analytics → Connect GA4)
1. Google Cloud Console → APIs & Services → Library: enable **Google Analytics Data API**.
2. IAM & Admin → Service accounts: create one, then Keys → Add key → JSON, and download it.
3. Google Analytics → Admin → Property access management: add the service account's email as **Viewer**.
4. Copy the **Property ID** (Admin → Property details; digits, not the `G-` ID).
5. Paste both in Studio and click **Save and test**.

The JSON key is encrypted with `ZOUBA_CONFIG_KEY`, never returned to the browser, and only used on the server to get a read-only (`analytics.readonly`) token. Reports are cached for 10 minutes (realtime 30 seconds); **Refresh** fetches anew. Errors from Google (permissions, quota) are shown as they are, never replaced with demo numbers.

## Not included yet
Retention cohorts, funnel and path explorations, segment comparison, saved filters, Excel/PDF export, a world map, dark mode, and demographics (age, gender and interests need Google signals and pass privacy thresholds only with enough traffic).
