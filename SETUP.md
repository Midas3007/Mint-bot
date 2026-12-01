# Robinhood Chain Free-Mint Bot

A small Node.js bot that waits until an exact UTC timestamp, prepares a transaction locally, and sends it once. It is designed for the Robinhood Chain free mint described below.

## Important: verify the mint interface first

The real contract can be checked at:

- `https://robinhoodchain.blockscout.com/address/0x0802689abb6762e146a979556794cb9e1b9afc45`
- `https://robinhoodchain.blockscout.com/tx/<txHash>`

Do not assume that every contract uses `mint()` or `mint(uint256)`. Use the **ABI / contract source** tab in Blockscout. The bot is deliberately configured with `mint(uint256,uint256)` in `bot.js`—update only after confirming the exact function and argument types.

## 1. Install Node.js

1. Visit `https://nodejs.org/` and install the **LTS** version (Node.js 20 or newer).
2. Open a terminal or Command Prompt.
3. Confirm the installation:

```bash
node -v
npm -v
```

## 2. Create and download the project

1. Create a GitHub repository or create a local folder:

```bash
mkdir robinhood-mint-bot
cd robinhood-mint-bot
```

2. Save the project files in that folder.
3. Install dependencies:

```bash
npm install
```

## 3. Configure environment variables

Copy `.env.example` to `.env`:

- macOS/Linux:

```bash
cp .env.example .env
```

- Windows Command Prompt:

```cmd
copy .env.example .env
```

Open `.env` and fill in the real values. `.env` is listed in `.gitignore` and must never be committed.

### `PRIVATE_KEY`

Create a **new burner wallet** in Rabby or MetaMask. Export its private key from Account Details / Security & Privacy. It must start with `0x`.

Safety rules:

- Never use a vault or main wallet.
- Never paste the key into chat, issues, screenshots, or GitHub.
- Send only enough ETH on Robinhood Chain (Chain ID `4663`) to cover gas.
- A private key grants complete control of that wallet.

### `RPC_HTTP_URL`

Use an RPC provider that supports Robinhood Chain, such as Alchemy, QuickNode, Chainstack, or Goldstone/Goldsky. Create an HTTPS endpoint and copy the full `https://...` URL.

The public `https://rpc.mainnet.chain.robinhood.com` endpoint may be rate-limited and is not recommended for launch-time transactions.

### `RPC_WSS_URL`

In the same provider project, copy a WebSocket endpoint beginning with `wss://`. A provider WSS endpoint is preferable. The bot uses WebSockets only to print useful new-block events; the transaction itself is sent through the HTTP RPC.

### `NFT_CONTRACT_ADDRESS`

The default contract is:

```text
0x0802689abb6762e146a979556794cb9e1b9afc45
```

Verify it against the official announcement and the Blockscout address page before funding or minting.

### `MINT_START_UTC_ISO`

Convert the local launch time to UTC first. The requested 5:00 PM GMT+1 becomes 4:00 PM UTC.

Example for December 1, 2026:

```text
2026-12-01T16:00:00.000Z
```

Use the exact mint date. A wrong date will make the bot wait until the wrong day.

## 4. Confirm the contract function

Open:

```text
https://robinhoodchain.blockscout.com/address/0x0802689abb6762e146a979556794cb9e1b9afc45
```

On the contract page:

1. Open the **Contract** or **ABI** section.
2. Find the mint function.
3. Record its exact name and arguments.
4. Update `MINT_ABI` in `bot.js` if it is not already correct.

The default implementation currently encodes:

```solidity
mint(uint256,uint256)
```

It passes `1n` and `1n`. If Blockscout shows `mint()` or `mint(uint256)`, replace the ABI and the `encodeFunctionData` call in `bot.js`.

Never send a transaction until you know the contract accepts it.

## 5. Preflight check locally

Run:

```bash
npm run check
```

For a normal run:

```bash
npm start
```

Stop it with `Ctrl+C`.

## 6. Push to GitHub safely

Before pushing:

```bash
git status
```

Confirm that `.env` is not listed. Then:

```bash
git init
git add .
git commit -m "Add Robinhood mint bot"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO.git
git push -u origin main
```

The repository should remain private if there is any concern about operational details. GitHub repository history can retain accidentally committed secrets.

## 7. Deploy on Render

1. Sign in to `https://render.com/`.
2. Select **New +** → **Background Worker**.
3. Connect the GitHub repository.
4. Configure:
   - **Build command:** `npm install`
   - **Start command:** `node bot.js`
   - **Region:** `US East (Virginia)`
   - **Instance:** Starter or higher
5. Under **Environment**, add each variable by key and value. Do not add quotes around values.
6. Create the worker.
7. Start it 15–30 minutes before the mint.

Do not use a Free Web Service. Web Services sleep, require an open HTTP port, and are unsuitable for this launch worker.

## 8. Verify and troubleshoot

Check logs for:

- `Chain 4663 RPC connected`
- `Wallet 0x...`
- `Pending nonce: ...`
- `Waiting ... ms...`
- `Mint transaction sent`

Useful causes of failure:

- Wrong private key format
- Insufficient ETH for gas
- RPC URL from a non-supporting network
- Wrong mint function ABI
- Mint not yet open
- Contract has an allowlist or a limit enforced on-chain
- Launch time is wrong
- Worker has no Internet or has restarted

After sending, open the printed Blockscout URL. A transaction hash does not guarantee success; check for a successful receipt.

## 9. Responsible use

Use the bot only for contracts and launches you are authorized to interact with. Obey the contract's rules and local laws. This guide does not bypass allowlists, limits, captchas, or other access controls.
