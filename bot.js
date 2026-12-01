import 'dotenv/config';
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  encodeFunctionData,
  formatEther,
  http,
  parseAbi,
  webSocket,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

const chain = defineChain({
  id: 4663,
  name: 'Robinhood Chain',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: [] } },
  blockExplorers: {
    default: { name: 'Blockscout', url: 'https://robinhoodchain.blockscout.com' },
  },
});

const required = ['PRIVATE_KEY', 'RPC_HTTP_URL', 'RPC_WSS_URL', 'NFT_CONTRACT_ADDRESS', 'MINT_START_UTC_ISO'];
for (const name of required) {
  if (!process.env[name]) throw new Error(`Missing environment variable: ${name}`);
}

const contractAddress = process.env.NFT_CONTRACT_ADDRESS;
const mintStartMs = Date.parse(process.env.MINT_START_UTC_ISO);
if (!/^0x[\da-fA-F]{40}$/.test(contractAddress)) throw new Error('NFT_CONTRACT_ADDRESS is not a valid address');
if (!Number.isFinite(mintStartMs)) throw new Error('MINT_START_UTC_ISO must be a valid ISO-8601 timestamp');

const account = privateKeyToAccount(process.env.PRIVATE_KEY);
const publicClient = createPublicClient({
  chain,
  transport: http(process.env.RPC_HTTP_URL, { timeout: 5_000, retryCount: 0 }),
});
const walletClient = createWalletClient({
  account,
  chain,
  transport: http(process.env.RPC_HTTP_URL, { timeout: 5_000, retryCount: 0 }),
});

// IMPORTANT: this signature is a placeholder, NOT confirmed for the target contract.
// Verify the contract ABI and replace this with its exact mint function before using.
const mintAbi = parseAbi(['function mint(uint256 quantity, uint256 value) external payable']);
const calldata = encodeFunctionData({ abi: mintAbi, functionName: 'mint', args: [1n, 1n] });

let hasSent = false;

async function prepareTransaction() {
  const [chainId, balance, nonce, code] = await Promise.all([
    publicClient.getChainId(),
    publicClient.getBalance({ address: account.address }),
    publicClient.getTransactionCount({ address: account.address, blockTag: 'pending' }),
    publicClient.getBytecode({ address: contractAddress }),
  ]);
  if (chainId !== 4663) throw new Error(`Wrong chain: expected 4663, received ${chainId}`);
  if (!code) throw new Error('No contract bytecode at NFT_CONTRACT_ADDRESS');
  if (Date.now() >= mintStartMs) throw new Error('Launch time has passed; refusing to send a possibly stale mint');

  const estimatedGas = await publicClient.estimateGas({
    account: account.address,
    to: contractAddress,
    data: calldata,
    value: 0n,
  });
  const gas = (estimatedGas * 120n) / 100n;
  const fees = await publicClient.estimateFeesPerGas();
  const tx = await walletClient.signTransaction({
    account,
    chain,
    to: contractAddress,
    data: calldata,
    value: 0n,
    nonce,
    gas,
    maxFeePerGas: fees.maxFeePerGas,
    maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
  });

  console.log(`Chain ${chainId} connected; wallet ${account.address}`);
  console.log(`Balance: ${formatEther(balance)} ETH; pending nonce: ${nonce}`);
  console.log(`Gas limit: ${gas}; signed transaction is ready in memory`);
  console.log(`Mint start: ${new Date(mintStartMs).toISOString()}`);
  return tx;
}

async function sendOnce(serializedTransaction) {
  if (hasSent) return;
  hasSent = true;
  try {
    // Submit immediately through the HTTP RPC; no receipt wait or extra RPC round-trip.
    const txHash = await publicClient.sendRawTransaction({ serializedTransaction });
    console.log(`Transaction submitted: ${txHash}`);
    console.log(`https://robinhoodchain.blockscout.com/tx/${txHash}`);
  } catch (error) {
    // Intentionally do not auto-retry: a timeout can mean the RPC accepted the tx.
    console.error('Submission result uncertain or failed; not retrying automatically:', error.shortMessage || error.message);
  }
}

function startOptionalBlockWatch() {
  // Diagnostic only. The WebSocket is not on the transaction submission path.
  try {
    const wsClient = createPublicClient({ chain, transport: webSocket(process.env.RPC_WSS_URL, { retryCount: 2 }) });
    wsClient.watchBlockNumber({
      onBlockNumber: (number) => console.log(`Observed block ${number}`),
      onError: (error) => console.warn('Block WebSocket:', error.shortMessage || error.message),
    });
  } catch (error) {
    console.warn('Could not start optional WebSocket block watch:', error.message);
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForLaunch() {
  const wakeAt = mintStartMs - 150;
  while (Date.now() < wakeAt) {
    // Chunk waits to avoid Node's setTimeout maximum for long waits.
    await sleep(Math.min(wakeAt - Date.now(), 60_000));
  }
  // Short final spin reduces timer wake-up jitter, at the cost of one CPU core for <=150ms.
  while (Date.now() < mintStartMs) {}
}

async function main() {
  if (process.argv.includes('--check')) {
    console.log('Configuration loaded. The contract mint ABI still requires verification.');
    return;
  }
  const serializedTransaction = await prepareTransaction();
  startOptionalBlockWatch();
  await waitForLaunch();
  await sendOnce(serializedTransaction);
}

main().catch((error) => {
  console.error(error.shortMessage || error.message);
  process.exitCode = 1;
});
