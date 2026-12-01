# Termux + Render setup: Robinhood Chain mint worker

This project is arranged so that, once the repository changes are merged to the default branch, the intended workflow is: connect the repository to Render as a Blueprint, enter environment values in Render, and deploy. You do not need to install Node.js or run the bot on your Android phone. Render runs it continuously; Termux is only needed if you want to inspect or edit the repository locally.

> **Important blocker before any real mint:** The mint function and arguments for the supplied contract have not been independently confirmed. `bot.js` currently contains a placeholder ABI (`mint(uint256,uint256)`). Do not deploy it for a live mint until the official drop details or verified contract ABI confirms the exact function and arguments. Guessing a function can cause a reverted transaction and lost gas. The bot sends exactly one transaction, with `0` ETH value, but contract-level rules still govern eligibility and limits.

## What the variables mean and where to get them

Render keeps the values in its dashboard. `render.yaml` contains only the variable names with `sync: false`; it does not contain your secret values.

### `PRIVATE_KEY` — burner wallet key

Create a fresh wallet only for this mint. In MetaMask or Rabby, open **Account Details / Security & Privacy → Export Private Key** and enter your wallet password. Paste the complete key beginning with `0x` into Render's `PRIVATE_KEY` field.

**Safety:** Never use your main/vault wallet. Never put this key in GitHub, a message, or a screenshot. Fund this burner with only a small amount of ETH on Robinhood Chain (Chain ID `4663`) for gas. A key gives full control of its wallet.

### `RPC_HTTP_URL` — transaction and chain RPC

Create an endpoint in an RPC provider account that explicitly supports Robinhood Chain (`4663`). Copy the HTTPS endpoint (`https://...`) from that project's dashboard. Providers may include Alchemy, QuickNode, Chainstack, or Goldsky if they offer this network. Avoid the public RPC (`https://rpc.mainnet.chain.robinhood.com`) for launch traffic because it may rate-limit or be slower.

### `RPC_WSS_URL` — WebSocket endpoint

From the same provider dashboard, copy the WebSocket endpoint (`wss://...`). A provider WSS endpoint is preferred. The bot uses this for optional block observations only; transaction submission uses `RPC_HTTP_URL`.

### `NFT_CONTRACT_ADDRESS` — target contract

The supplied default is `0x0802689abb6762e146a979556794cb9e1b9afc45`. Verify this against the official drop announcement and the Blockscout contract page: `https://robinhoodchain.blockscout.com/address/0x0802689abb6762e146a979556794cb9e1b9afc45`.

### `MINT_START_UTC_ISO` — launch timestamp

The requested 5:00 PM GMT+1 is 16:00 UTC. Set the exact date in ISO format, for example `2026-12-01T16:00:00.000Z`. Confirm the announcement's timezone and date; a wrong date causes the worker to wait until the wrong time.

## Simplest workflow: GitHub → Render (no local Node setup)

1. **Merge the bot branch to the repository's default branch.** Render Blueprints normally read `render.yaml` from the default branch. Review and merge `copilot/robinhood-mint-bot` after confirming the ABI placeholder is replaced with the verified contract interface. Do not put secret values in GitHub.
2. **Create or sign in to Render** at `https://render.com/`.
3. In the Render dashboard, choose **New + → Blueprint** (not Web Service), connect your GitHub account, and select this repository and its default branch.
4. Render reads `render.yaml` and proposes a Background Worker named `robinhood-free-mint-bot`. It specifies Node, `npm install`, `npm start`, Starter plan, and Virginia region. Review the plan price and region availability in the dashboard before applying.
5. Render will prompt for variables marked `sync: false`. Enter all five values above directly in the Render dashboard. Do not paste `PRIVATE_KEY` into the YAML or GitHub.
6. Apply/create the Blueprint and watch the worker logs. The bot checks the chain, account, pending nonce, contract bytecode, gas estimate and fees, then signs the zero-value transaction locally in memory before launch. It waits until the timestamp and submits once.
7. Verify the resulting transaction at the printed Blockscout link. A transaction hash only means it was submitted; check the receipt/status for success.

If you use an existing Render service instead, select **New + → Background Worker**, connect the repo, use `npm install` / `npm start`, choose a paid always-on plan, and add the same five values in **Environment**. A Free Web Service is not appropriate for an always-on worker.

## Optional local use from Termux (not required for Render)

1. Install **Termux from F-Droid or the official Termux GitHub release**, not the outdated Play Store build.
2. Open Termux and install Git and Node.js:

```sh
pkg update && pkg upgrade
pkg install git nodejs-lts
node -v
npm -v
```

3. Clone the repository and enter its folder (replace the URL with your repository URL):

```sh
git clone https://github.com/YOUR_USERNAME/YOUR_REPO.git
cd YOUR_REPO
npm install
```

4. To run locally, create `.env` from `.env.example`, enter values, then run `npm start`. Do not commit `.env`; `.gitignore` excludes it. Local Android execution is not recommended for FCFS timing because the phone can sleep, lose connectivity, or be suspended by Android.

## FCFS timing and realistic expectations

The worker prepares calldata, fetches the pending nonce, estimates gas and fees, and signs the transaction before launch. At the target time it makes one raw-transaction submission via HTTP, without waiting for a receipt. It wakes about 150 ms early and briefly spins for the final timing window. The WebSocket block watcher is diagnostic and does not gate the send.

This reduces work on the send path; it cannot guarantee a first-place mint. Render scheduling, provider latency/rate limits, clock accuracy, network congestion, transaction fees, sequencer ordering, contract rules, and other participants affect FCFS outcomes. A dedicated, reliable RPC provider and a funded dedicated burner are important. Do not run multiple copies with the same wallet/nonce. The bot intentionally does not auto-retry an uncertain submission because the first request may already have reached the network.

The bot uses a single wallet and does not bypass wallet limits, allowlists, or other contract controls. `value: 0n` means it sends no mint payment; gas still costs ETH.
