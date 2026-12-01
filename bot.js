import 'dotenv/config';
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  encodeFunctionData,
  http,
  webSocket,
  formatEther,
  parseAbi,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

const chain = defineChain({
  id: 4663,
  name: 'Robinhood Chain',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: {
    default: { http: [] },
    public: { http: [] },
  },
  blockExplorers: {
    default: {
      name: 'Blockscout',
      url: 'https://robinhoodchain.blockscout.com',
    },
  },
});

const required = [
  'PRIVATE_KEY',
  'RPC_HTTP_URL',
  'RPC_WSS_URL',
  'NFT_CONTRACT_ADDRESS',
  'MINT_START_UTC_ISO',
];

for (const name of required) {
  if (!process.env[name]) throw new Error(`Missing environment variable: ${name}`);
}

const account = privateKeyToAccount(process.env.PRIVATE_KEY);
const contractAddress = process.env.NFT_CONTRACT_ADDRESS;
const mintStartMs = Date.parse(process.env.MINT_START_UTC_ISO);

if (!/^0x[0-9a-fA-F]{40}$/.test(contractAddress)) {
  throw new Error('NFT_CONTRACT_ADDRESS must be a valid 0x address');
}
if (!Number.isFinite(mintStartMs)) {
  throw new Error('MINT_START_UTC_ISO must be a valid ISO-8601 date');
}

const publicClient = createPublicClient({
  chain,
  transport: http(process.env.RPC_HTTP_URL, { timeout: 10_000, retryCount: 2 }),
});

const walletClient = createWalletClient({
  account,
  chain,
  transport: http(process.env.RPC_HTTP_URL, { timeout: 10_000, retryCount: 0 }),
});

// Confirm this ABI against the verified contract before launch.
const mintAbi = parseAbi([
  'function mint(uint256 quantity, uint256 value) external payable',
]);

const calldata = encodeFunctionData({
  abi: mintAbi,
  functionName: 'mint',
  args: [1n, 1n],
});

let hasSent = false;

async function preflight() {
  const [chainId, balance, nonce, code] = await Promise.all([
    publicClient.getChainId(),
    publicClient.getBalance({ address: account.address }),
    publicClient.getTransactionCount({ address: account.address, blockTag: 'pending' }),
    publicClient.getBytecode({ address: contractAddress }),
  ]);

  if (chainId !== 4663) throw new Error(`Wrong chain: expected 4663, got ${chainId}`);
  if (!code) throw new Error('No contract bytecode found at NFT_CONTRACT_ADDRESS');

  console.log(`Chain ${chainId} RPC connected`);
  console.log(`Wallet ${account.address}`);
  console.log(`ETH balance: ${formatEther(balance)} ETH`);
  console.log(`Pending nonce: ${nonce}`);
  console.log(`Contract: ${contractAddress}`);
  console.log(`Call data: ${calldata}`);
}

async function sendMint() {
  if (hasSent) return;
  hasSent = true;

  try {
    const nonce = await publicClient.getTransactionCount({
      address: account.address,
      blockTag: 'pending',
    });

    const gasLimit = await publicClient.estimateGas({
      account: account.address,
      to: contractAddress,
      data: calldata,
      value: 0n,
    });

    const tx = await walletClient.signTransaction({
      to: contractAddress,
      data: calldata,
      value: 0n,
      nonce,
      gas: gasLimit,
    });

    const txHash = await publicClient.sendRawTransaction({ serializedTransaction: tx });
    console.log(`Mint transaction sent: ${txHash}`);
    console.log(`https://robinhoodchain.blockscout.com/tx/${txHash}`);
  } catch (error) {
    hasSent = false;
    console.error('Mint failed:', error.shortMessage || error.message);
  }
}

async function watchBlocks() {
  try {
    const transport = webSocket(process.env.RPC_WSS_URL, { reconnect: true });
    const wsClient = createPublicClient({ chain, transport });
    const unwatch = wsClient.watchBlockNumber({
      onBlockNumber: (number) => console.log(`New block: ${number}`),
      onError: (error) => console.error('WebSocket error:', error.message),
      poll: true,
    });

    process.once('SIGTERM', () => unwatch());
    process.once('SIGINT', () => unwatch());
  } catch (error) {
    console.warn('WebSocket unavailable:', error.message);
  }
}

async function main() {
  await preflight();
  await watchBlocks();

  const wakeMs = 150;
  const wakeAt = mintStartMs - wakeMs;
  const now = Date.now();

  if (now < wakeAt) {
    const delay = wakeAt - now;
    console.log(`Waiting ${delay} ms; launch UTC: ${new Date(mintStartMs).toISOString()}`);

    setTimeout(() => {
      while (Date.now() < mintStartMs) {
        // Busy-wait only for the final milliseconds.
      }
      void sendMint();
    }, delay);
  } else {
    while (Date.now() < mintStartMs) {
      // Busy-wait only for the final milliseconds.
    }
    await sendMint();
  }
}

main().catch((error) => {
  console.error(error.shortMessage || error.message);
  process.exitCode = 1;
});
