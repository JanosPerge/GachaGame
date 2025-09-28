import { HardhatUserConfig } from "hardhat/config";
import "@nomicfoundation/hardhat-toolbox";
import * as dotenv from "dotenv";

dotenv.config();

const PRIVATE_KEY = process.env.PRIVATE_KEY || "";
const MNEMONIC = process.env.MNEMONIC || "";
const RPC_URL = process.env.RPC_URL || "http://127.0.0.1:8545";
const SEPOLIA_RPC_URL = process.env.SEPOLIA_RPC_URL || "";

const config: HardhatUserConfig = {
	solidity: {
		version: "0.8.24",
		settings: {
			optimizer: { enabled: true, runs: 200 }
		}
	},
	networks: {
		localhost: {
			url: "http://127.0.0.1:8545",
			accounts: PRIVATE_KEY ? [PRIVATE_KEY] : undefined
		},
		sepolia: {
			url: SEPOLIA_RPC_URL || "https://rpc.sepolia.org",
			chainId: 11155111,
			accounts: MNEMONIC
				? { mnemonic: MNEMONIC }
				: (PRIVATE_KEY ? [PRIVATE_KEY] : undefined)
		},
		custom: {
			url: RPC_URL,
			accounts: PRIVATE_KEY ? [PRIVATE_KEY] : []
		}
	},
	paths: {
		sources: "contracts",
		tests: "test",
		artifacts: "artifacts",
		cache: "cache"
	}
};

export default config;


