# UDECS for You app — restyle to the boss's mockup

Target: the HTML mockup he sent (navy #102b55 / gold #e5b84b, 520 max width, five-item bottom nav).
Source of the mockup: his WhatsApp file, 2026-12-10. It is a mockup only: no emoji art, no placeholder products.

## Do not break
- The auth flow is approved and stays: OTP dropdown with Gmail first, password, 4-digit PIN.
  Files: `src/customer-app/auth.tsx`, entry `src/customer-app/main.tsx` (AuthGate wraps CustomerApp).
- Real data only. No invented discounts, ratings or stock labels. This is his standing rule.

## The five changes, in the order he approved
1. **Header** — solid navy bar: `UDECS` white + `for You` gold, tagline `SHOP SMART. LIVE BETTER.` under it,
   wishlist and cart as outlined icons on the navy, and the search pill inside the navy bar.
   Live today: white bar, logo tile, three round icon buttons, search on cream below.
   Code: `<header className="app-header">` in `CustomerApp.tsx`; `.app-header` rules at the top of `app.css`
   and the "Ivory Minimal B" overrides further down. Keep the back-arrow/title behaviour for cart, orders, profile.
2. **Hero** — one navy card: gold eyebrow `WELCOME TO UDECS`, white headline `Find your everyday favourites.`,
   one line under it, gold `SHOP NOW` button, white shopping-bag illustration right.
   Code: the `.app-hero` block in `CustomerApp.tsx`; the Smart Shopping panel (`.smart`) can move below it
   or into the hero's place — decide against the real catalogue, not the mockup's placeholders.
3. **Categories** — four white rounded tiles with icon + label and a `View all` link, instead of the chip row.
   Code: `.app-categories` markup in `CustomerApp.tsx`; CSS-only shape change plus a small icon map.
4. **Product cards** — badge top-left of the photo, heart top-right, two-line bold title, price.
   Badge rule: a TRUE label only (`In stock`, `Wholesale rate`, low-stock) until he sets compare-at prices,
   then a real discount badge. Hearts already exist as `.app-wish`.
5. **Bottom nav** — five items: Home, Categories, Shop, Orders, Account.
   Map Shop to `tab='home'` with `mode='all'`; Account to `tab='profile'`; rename the rest.
   Code: `.app-bottom` block in `CustomerApp.tsx`.

## State at the end of the 2026-12-10 run
- Auth flow live and verified at https://udecs.store/customer-app.html (Gmail OTP real, password, PIN, PIN login).
- Profile security panel + PIN address lock live (`profile.tsx`), layout fix in commit a12af86.
- Restyle: NOT started. Nothing of the five changes above is in the code yet.
- APK: build workflow drafted at `android/customer/apk-build.workflow.yml` in `udecs-order-backend`;
  it has to be moved to `.github/workflows/build-customer-apk.yml` (needs the `workflow` token scope or the UI).
  It wraps https://udecs.store/customer-app.html, versionCode 12 / 1.2.0, signs with the existing four secrets,
  verifies cert fingerprint 62bd42…dd54f, then installs on an Android 14 emulator and fails on a crash.
