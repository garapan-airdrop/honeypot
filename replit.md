# Ethereum Token Unlock Monitor

## Overview
This is a Node.js script that monitors an Ethereum token for unlock status and automatically sells tokens in batches when unlocked. It uses SushiSwap router on Arbitrum network.

## Project Structure
- `unlock.js` - Main script that monitors token status and executes swaps
- `package.json` - Node.js project configuration
- `.env.example` - Example environment variables file

## Environment Variables
**Required (secrets):**
- `RPC` - Ethereum RPC endpoint (Arbitrum mainnet)
- `PRIVATE_KEY` - Wallet private key for signing transactions

**Configurable (via .env):**
- `TOKEN` - Token contract address (default: 0x899b3210...)
- `ROUTER` - DEX router address (default: SushiSwap 0x1b02dA8C...)
- `WETH` - Wrapped ETH address (default: 0x82aF49447...)
- `SAFE_WALLET` - Destination wallet for ETH proceeds
- `INTERVAL` - Check interval in milliseconds (default: 15000)
- `SPLIT_PERCENT` - Percentage to sell per batch (default: 0.25 = 25%)

## How to Run
1. Secrets already configured: `RPC`, `PRIVATE_KEY`
2. Edit `.env` for token-specific configuration (TOKEN, ROUTER, SAFE_WALLET, etc)
3. Run `npm start` or `node unlock.js`

## How It Works
**Every 15 seconds (configurable):**
1. Get token balance
2. Test transfer ability (honeypot detection)
3. If honeypot → ALERT and EXIT
4. If token unlock/can sell:
   - Approve router
   - Sell in batches (25% per batch)
   - Drain ETH to safe wallet
   - Exit when done

## Features
- ✅ Honeypot detection - Identifies locked/scam tokens
- ✅ Human-readable balance formatting
- ✅ Batch selling strategy
- ✅ Automatic ETH drainage to safe wallet
- ✅ Detailed console logging with emojis
- ✅ Configurable via environment variables
- ✅ Error handling and retry logic

## Dependencies
- ethers - Ethereum library for blockchain interactions
- dotenv - Environment variable management

## Status
- Wallet connected: `0x51cE179a856935A9eCe628733b089bb3A732Cabe`
- Monitor running every 15 seconds
- Waiting for unlock detection
