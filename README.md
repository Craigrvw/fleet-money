# Fleet Money

A private phone app for one household. It shows the household budget, money in every account, bills, what the LLCs owe, and a feed of transactions. It reads and writes the Tiller Google Sheet directly.

- **No server and no database.** Each phone signs in with its own Google account and talks straight to Google Sheets. The code holds no numbers, no sheet link and no passwords.
- **Edits go into the sheet:**
  - A changed **category** goes on the Transactions tab.
  - **Belongs to** (which company) goes on the TR Overrides tab, so the Treasurer's formulas count it.
  - **Budgets** go in the month columns on the Categories tab. A new month column is added when needed, the same way Tiller's template does it.
- **How fresh the numbers are:** Tiller fills the sheet about once a day. The refresh button re-reads the sheet.

## Screens

| Tab | What it shows |
|---|---|
| Today | Left to spend this month, cash, card balances, what the LLCs owe you, and a "Needs attention" list (accounts below their floor, late or due bills, bank connections that stopped, transactions to sort) |
| Budget | Each category against its budget, with a dashed line for even pace. Tap a category to change its budget or move money from another category. Use the arrows to go to next month. |
| Feed | Every transaction, with search and filters (Household, Business, No category, Needs a company, Money in). Tap one to change its category or company. |
| Bills | The TR Bills list with Paid / Upcoming / Late, and what each LLC owes you |
| Business | One card per company: cash against its floor, spending by type, amount owed, and its transactions |

## One-time setup (about 20 minutes)

### 1. Put the app online
The app is a folder of plain files. It needs an `https://` address, because Google sign-in refuses plain `http` except on this Mac. Free options:
- **GitHub Pages:** a repository with Pages turned on, giving an address like `https://<user>.github.io/fleet-money/`.
- **Cloudflare Pages:** needs a Cloudflare account.

### 2. Create the Google sign-in key
In [Google Cloud Console](https://console.cloud.google.com/), signed in as the account that owns the Tiller sheet:
1. Create a project named **Fleet Money**.
2. Go to **APIs & Services → Library**, find **Google Sheets API**, and click **Enable**.
3. Go to **Google Auth Platform → Branding**. Enter the app name *Fleet Money* and a support email.
4. Go to **Audience**:
   - Choose **External**.
   - Leave it in **Testing**.
   - Under **Test users**, add each person's Google account. Only these accounts can sign in.
5. Go to **Data access** and add the scope `https://www.googleapis.com/auth/spreadsheets`.
6. Go to **Clients → Create client** and choose **Web application**:
   - **Authorized JavaScript origins:** `https://<your-host>` and `http://localhost:5180`
   - **Authorized redirect URIs:** the full app address with its ending slash (for example `https://<user>.github.io/fleet-money/`) and `http://localhost:5180/`
7. Copy the **Client ID**. It ends in `.apps.googleusercontent.com`.

### 3. Add the key to the app
Paste the Client ID into `js/config.js` (`clientId: '...'`) and publish the change. The Client ID is meant to be public, so it is safe in the code.

### 4. Make sure everyone can open the sheet
Each person's Google account needs **Editor** access to the Tiller sheet, so they can change budgets and categories.

### 5. Install on each iPhone
1. Open the app address in **Safari**.
2. Paste the Tiller sheet link when it asks. You only do this once per phone.
3. Sign in with Google. While the app is in Testing mode, Google shows "Google hasn't verified this app". Tap **Continue**. This is expected for a private app.
4. Tap **Share → Add to Home Screen**.

## Day to day
- Sign-in lasts about an hour. When you open the app after that, it passes through Google for a moment and comes back.
- The phone keeps a copy of the last numbers, so the app opens instantly; then it fetches fresh numbers. **Settings → Sign out** clears that copy.
- To try the app without touching real data, open it with `?demo=1` on the end of the address. Demo mode uses made-up numbers and saves nothing to Google.

## Running it on the Mac
```bash
cd ~/Developer/fleet-money && python3 -m http.server 5180 --bind 127.0.0.1
```
Then open `http://localhost:5180/?demo=1`.

## Files
| File | Job |
|---|---|
| `index.html` | The page shell and its security rules (it may talk only to Google's Sheets and sign-in services) |
| `css/app.css` | The look, in light and dark mode |
| `js/config.js` | The Google Client ID |
| `js/auth.js` | Google sign-in |
| `js/backend.js` | Reading and writing the sheet |
| `js/demo.js` | The made-up demo data |
| `js/model.js` | Turns the sheet into budgets, totals and alerts |
| `js/views.js` | The five screens |
| `js/sheets.js` | The edit panels and settings |
| `js/app.js` | Startup and the save actions |
| `sw.js` | Keeps the app's own files on the phone so it opens fast. It never stores Google data. |

## What the app expects in the sheet
These tabs, with their header names in row 1:
- Tiller's **Transactions**, **Categories** and **Accounts** tabs
- The Treasurer's **TR Summary**, **TR Accounts**, **TR Bills**, **TR Payback**, **TR Spend**, **TR Review**, **TR Tagged** and **TR Overrides** tabs

Renaming a header or a tab will break the matching screen. The app shows an error saying which tab it could not read.
