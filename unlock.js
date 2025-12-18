import { ethers } from "ethers";
import "dotenv/config";

// ===== CONFIG =====
const TOKEN = process.env.TOKEN || "0x899b3210A850bB6eD3d99c9D276c83e6ec3bF32e";
const OUTPUT_TOKEN = process.env.OUTPUT_TOKEN || "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9";
const WETH = "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1";

// SushiSwap V2 Router di Arbitrum (verified)
const SUSHI_ROUTER = "0x1b02dA8Cb0d097eB8D57A175b88c7D8b47997506";

const SAFE_WALLET = process.env.SAFE_WALLET || "0x6172462ea8c497EA62817028d37AE18839B6D7A9";
const INTERVAL = parseInt(process.env.INTERVAL || "15000");
const SPLIT_PERCENT = parseFloat(process.env.SPLIT_PERCENT || "0.25");
const SLIPPAGE_PERCENT = parseFloat(process.env.SLIPPAGE_PERCENT || "50");

// ===== STATE =====
let provider, wallet, token, outputToken, router;
let tokenDecimals = 18;
let outputTokenDecimals = 6;
let isProcessing = false;
let intervalId = null;

// ===== ABIs =====
const ERC20_ABI = [
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address,address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)",
  "function decimals() view returns (uint8)",
  "function transfer(address,uint256) returns (bool)"
];

// SushiSwap V2 Router ABI (UniswapV2 compatible)
const ROUTER_ABI = [
  "function swapExactTokensForTokens(uint256 amountIn, uint256 amountOutMin, address[] calldata path, address to, uint256 deadline) external returns (uint256[] memory amounts)",
  "function swapExactTokensForTokensSupportingFeeOnTransferTokens(uint256 amountIn, uint256 amountOutMin, address[] calldata path, address to, uint256 deadline) external",
  "function getAmountsOut(uint256 amountIn, address[] calldata path) external view returns (uint256[] memory amounts)",
  "function WETH() external pure returns (address)"
];

// ===== INITIALIZATION =====
async function initialize() {
  try {
    console.log("=".repeat(70));
    console.log("🔥 TMCH BRUTAL SELLER - SUSHISWAP V2 ROUTER (DIRECT)");
    console.log("=".repeat(70));

    provider = new ethers.JsonRpcProvider(process.env.RPC);
    wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);

    token = new ethers.Contract(TOKEN, ERC20_ABI, wallet);
    outputToken = new ethers.Contract(OUTPUT_TOKEN, ERC20_ABI, wallet);
    router = new ethers.Contract(SUSHI_ROUTER, ROUTER_ABI, wallet);

    console.log("💰 Wallet:", wallet.address);
    console.log("🎯 Token (TMCH):", TOKEN);
    console.log("💵 Output (USDT0):", OUTPUT_TOKEN);
    console.log("🔀 WETH:", WETH);
    console.log("⚡ Sushi Router:", SUSHI_ROUTER);
    console.log("🏦 Safe Wallet:", SAFE_WALLET);
    console.log("⏱️  Interval:", INTERVAL / 1000, "seconds");
    console.log("📦 Batch Size:", SPLIT_PERCENT * 100, "%");
    console.log("📉 Slippage:", SLIPPAGE_PERCENT, "%");

    // Get decimals
    tokenDecimals = await token.decimals();
    outputTokenDecimals = await outputToken.decimals();

    console.log("📊 TMCH Decimals:", tokenDecimals);
    console.log("📊 USDT0 Decimals:", outputTokenDecimals);

    // Check ETH balance
    const ethBalance = await provider.getBalance(wallet.address);
    console.log("⛽ ETH Balance:", ethers.formatEther(ethBalance), "ETH");

    console.log("=".repeat(70));

    return true;
  } catch (error) {
    console.error("❌ Initialization failed:", error.message);
    return false;
  }
}

// ===== HELPERS =====
function formatTokenBalance(raw) {
  return ethers.formatUnits(raw, tokenDecimals);
}

function formatUSDT0Balance(raw) {
  return ethers.formatUnits(raw, outputTokenDecimals);
}

async function approveIfNeeded(amount) {
  const allowance = await token.allowance(wallet.address, SUSHI_ROUTER);
  if (allowance >= amount) {
    console.log("✅ Already approved to Sushi Router");
    return true;
  }

  console.log(`🔓 Approving TMCH to Sushi Router...`);
  try {
    const tx = await token.approve(SUSHI_ROUTER, ethers.MaxUint256, {
      gasLimit: 100000n,
      maxFeePerGas: ethers.parseUnits("0.01", "gwei"),
      maxPriorityFeePerGas: ethers.parseUnits("0", "gwei")
    });
    console.log(`   ⏳ Approval TX: ${tx.hash}`);
    await tx.wait();
    console.log(`✅ Approval confirmed`);
    return true;
  } catch (error) {
    console.error(`❌ Approval failed: ${error.message}`);
    return false;
  }
}

// ===== SWAP METHODS =====

// Method 1: Standard swapExactTokensForTokens
async function swapViaRouter(amount) {
  if (amount === 0n) return null;

  console.log(`\n🔄 [Method 1] swapExactTokensForTokens...`);
  console.log(`   Amount: ${formatTokenBalance(amount)} TMCH`);

  // Path: TMCH → WETH → USDT0
  const path = [TOKEN, WETH, OUTPUT_TOKEN];
  const deadline = Math.floor(Date.now() / 1000) + 3600; // 1 hour

  // Get expected output (might fail if no liquidity)
  let minOutput = 1n; // Minimal untuk testing
  try {
    const amounts = await router.getAmountsOut(amount, path);
    const expectedOutput = amounts[amounts.length - 1];
    minOutput = expectedOutput * BigInt(Math.floor((100 - SLIPPAGE_PERCENT) * 100)) / 10000n;
    console.log(`   Expected output: ${formatUSDT0Balance(expectedOutput)} USDT0`);
    console.log(`   Min output (${SLIPPAGE_PERCENT}% slippage): ${formatUSDT0Balance(minOutput)} USDT0`);
  } catch (error) {
    console.log(`   ⚠️  Cannot estimate output: ${error.message.substring(0, 50)}`);
    console.log(`   Using min output: 1 wei`);
  }

  // Approve first
  const approved = await approveIfNeeded(amount);
  if (!approved) return null;

  try {
    const tx = await router.swapExactTokensForTokens(
      amount,
      minOutput,
      path,
      wallet.address,
      deadline,
      {
        gasLimit: 300000n,
        maxFeePerGas: ethers.parseUnits("0.01", "gwei"),
        maxPriorityFeePerGas: ethers.parseUnits("0", "gwei")
      }
    );

    console.log(`   ⏳ TX sent: ${tx.hash}`);
    const receipt = await tx.wait();

    if (receipt.status === 1) {
      console.log(`✅ Swap successful! Gas used: ${receipt.gasUsed}`);
      const newBalance = await outputToken.balanceOf(wallet.address);
      console.log(`💰 New USDT0 balance: ${formatUSDT0Balance(newBalance)}`);
      return receipt;
    } else {
      console.log(`❌ Swap reverted`);
      return null;
    }
  } catch (error) {
    console.error(`❌ Swap failed: ${error.message.substring(0, 100)}`);
    return null;
  }
}

// Method 2: swapExactTokensForTokensSupportingFeeOnTransferTokens (untuk token dengan fee)
async function swapWithFeeSupport(amount) {
  if (amount === 0n) return null;

  console.log(`\n🔄 [Method 2] swapExactTokensForTokensSupportingFeeOnTransferTokens...`);
  console.log(`   Amount: ${formatTokenBalance(amount)} TMCH`);

  const path = [TOKEN, WETH, OUTPUT_TOKEN];
  const deadline = Math.floor(Date.now() / 1000) + 3600;
  const minOutput = 1n; // Accept any output

  // Approve first
  const approved = await approveIfNeeded(amount);
  if (!approved) return null;

  try {
    const tx = await router.swapExactTokensForTokensSupportingFeeOnTransferTokens(
      amount,
      minOutput,
      path,
      wallet.address,
      deadline,
      {
        gasLimit: 350000n,
        maxFeePerGas: ethers.parseUnits("0.01", "gwei"),
        maxPriorityFeePerGas: ethers.parseUnits("0", "gwei")
      }
    );

    console.log(`   ⏳ TX sent: ${tx.hash}`);
    const receipt = await tx.wait();

    if (receipt.status === 1) {
      console.log(`✅ Swap successful! Gas used: ${receipt.gasUsed}`);
      const newBalance = await outputToken.balanceOf(wallet.address);
      console.log(`💰 New USDT0 balance: ${formatUSDT0Balance(newBalance)}`);
      return receipt;
    } else {
      console.log(`❌ Swap reverted`);
      return null;
    }
  } catch (error) {
    console.error(`❌ Swap failed: ${error.message.substring(0, 100)}`);
    return null;
  }
}

// Method 3: Direct path tanpa WETH (TMCH → USDT0)
async function swapDirectPath(amount) {
  if (amount === 0n) return null;

  console.log(`\n🔄 [Method 3] Direct path TMCH → USDT0...`);
  console.log(`   Amount: ${formatTokenBalance(amount)} TMCH`);

  const path = [TOKEN, OUTPUT_TOKEN]; // Direct
  const deadline = Math.floor(Date.now() / 1000) + 3600;
  const minOutput = 1n;

  // Approve first
  const approved = await approveIfNeeded(amount);
  if (!approved) return null;

  try {
    const tx = await router.swapExactTokensForTokensSupportingFeeOnTransferTokens(
      amount,
      minOutput,
      path,
      wallet.address,
      deadline,
      {
        gasLimit: 300000n,
        maxFeePerGas: ethers.parseUnits("0.01", "gwei"),
        maxPriorityFeePerGas: ethers.parseUnits("0", "gwei")
      }
    );

    console.log(`   ⏳ TX sent: ${tx.hash}`);
    const receipt = await tx.wait();

    if (receipt.status === 1) {
      console.log(`✅ Swap successful! Gas used: ${receipt.gasUsed}`);
      const newBalance = await outputToken.balanceOf(wallet.address);
      console.log(`💰 New USDT0 balance: ${formatUSDT0Balance(newBalance)}`);
      return receipt;
    } else {
      console.log(`❌ Swap reverted`);
      return null;
    }
  } catch (error) {
    console.error(`❌ Swap failed: ${error.message.substring(0, 100)}`);
    return null;
  }
}

// ===== ASSET MANAGEMENT =====
async function drainAssets() {
  console.log("\n💰 Draining assets to safe wallet...");

  // Drain USDT0
  try {
    const usdt0Balance = await outputToken.balanceOf(wallet.address);
    if (usdt0Balance > ethers.parseUnits("0.01", outputTokenDecimals)) {
      console.log(`💸 Draining ${formatUSDT0Balance(usdt0Balance)} USDT0...`);
      const tx = await outputToken.transfer(SAFE_WALLET, usdt0Balance, {
        gasLimit: 60000n,
        maxFeePerGas: ethers.parseUnits("0.01", "gwei"),
        maxPriorityFeePerGas: ethers.parseUnits("0", "gwei")
      });
      await tx.wait();
      console.log(`✅ USDT0 drained to safe wallet`);
    } else {
      console.log(`📊 USDT0 balance too low: ${formatUSDT0Balance(usdt0Balance)}`);
    }
  } catch (error) {
    console.error(`⚠️  Failed to drain USDT0: ${error.message.substring(0, 50)}`);
  }

  // Drain ETH (keep some for gas)
  try {
    const ethBalance = await provider.getBalance(wallet.address);
    const minGas = ethers.parseEther("0.001");

    if (ethBalance > minGas * 2n) {
      const drainAmount = ethBalance - minGas;
      console.log(`💸 Draining ${ethers.formatEther(drainAmount)} ETH...`);
      const tx = await wallet.sendTransaction({
        to: SAFE_WALLET,
        value: drainAmount,
        gasLimit: 21000n,
        maxFeePerGas: ethers.parseUnits("0.01", "gwei"),
        maxPriorityFeePerGas: ethers.parseUnits("0", "gwei")
      });
      await tx.wait();
      console.log(`✅ ETH drained to safe wallet`);
    } else {
      console.log(`📊 ETH balance low: ${ethers.formatEther(ethBalance)} ETH`);
    }
  } catch (error) {
    console.error(`⚠️  Failed to drain ETH: ${error.message.substring(0, 50)}`);
  }
}

// ===== MAIN LOOP =====
async function mainLoop() {
  if (isProcessing) {
    console.log("⏳ Still processing previous transaction...");
    return;
  }

  isProcessing = true;

  try {
    console.log("\n" + "=".repeat(70));
    console.log(`⏰ ${new Date().toLocaleTimeString()}`);

    // Check balance
    const balance = await token.balanceOf(wallet.address);
    console.log(`📊 TMCH Balance: ${formatTokenBalance(balance)}`);

    if (balance === 0n) {
      console.log("✅ No tokens left. Draining and exiting...");
      await drainAssets();
      stopMonitor();
      return;
    }

    // Check ETH for gas
    const ethBalance = await provider.getBalance(wallet.address);
    console.log(`⛽ ETH Balance: ${ethers.formatEther(ethBalance)} ETH`);

    if (ethBalance < ethers.parseEther("0.00001")) {
      console.log("❌ Not enough ETH for gas! Need at least 0.00001 ETH");
      isProcessing = false;
      return;
    }

    console.log("⚡ BRUTAL MODE - Attempting sell without safety checks...");

    // Calculate batch size
    const batchAmount = balance * BigInt(Math.floor(SPLIT_PERCENT * 100)) / 100n;
    const sellAmount = batchAmount > 0n ? batchAmount : balance;

    console.log(`\n🎯 Selling batch: ${formatTokenBalance(sellAmount)} TMCH`);

    // Try all methods in sequence
    let result = null;

    // Method 1: Standard swap
    result = await swapViaRouter(sellAmount);

    // Method 2: Fee-supporting swap (untuk token dengan transfer tax)
    if (!result) {
      result = await swapWithFeeSupport(sellAmount);
    }

    // Method 3: Direct path
    if (!result) {
      result = await swapDirectPath(sellAmount);
    }

    if (result) {
      console.log("\n🎉 SWAP SUCCEEDED!");
      await new Promise(resolve => setTimeout(resolve, 2000));
      await drainAssets();
    } else {
      console.log("\n⚠️  All swap methods failed. Will retry next interval...");
    }

  } catch (error) {
    console.error(`❌ Error in main loop: ${error.message}`);
  } finally {
    isProcessing = false;
  }
}

// ===== MONITOR CONTROL =====
function startMonitor() {
  console.log("\n🚀 Starting TMCH Brutal Seller Monitor...");
  console.log("Press Ctrl+C to stop\n");

  // Run immediately
  mainLoop();

  // Set interval
  intervalId = setInterval(mainLoop, INTERVAL);
}

function stopMonitor() {
  if (intervalId) {
    clearInterval(intervalId);
    console.log("\n🛑 Monitor stopped");
  }
}

// ===== STARTUP =====
async function start() {
  const initialized = await initialize();
  if (!initialized) {
    process.exit(1);
  }

  startMonitor();

  // Handle graceful shutdown
  process.on('SIGINT', async () => {
    console.log("\n\n🛑 Stopping monitor...");
    stopMonitor();
    await drainAssets();
    console.log("👋 Goodbye!");
    process.exit(0);
  });
}

// Start the application
start();
