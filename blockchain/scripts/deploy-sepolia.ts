import { ethers } from "hardhat";
import { writeFile, mkdir, readFile } from "fs/promises";
import path from "path";

async function main() {
	const [deployer] = await ethers.getSigners();
	const network = await ethers.provider.getNetwork();

	console.log("=== 部署到 Sepolia 测试网 ===");
	console.log("Network:", network.name, `chainId=${network.chainId}`);
	console.log("Deployer:", deployer.address);
	const balance = await deployer.provider.getBalance(deployer.address);
	console.log("Deployer balance:", ethers.formatEther(balance), "ETH");
	if (balance === 0n) {
		console.warn("⚠️  警告：部署者账户余额为0，可能无法支付gas费用");
	}

	console.log("\n开始部署FHE版本合约（目标：sepolia）...");

	const GachaNFT = await ethers.getContractFactory("GachaNFT");
	const nft = await GachaNFT.deploy("GachaNFT", "GNFT", "https://example.com/metadata/");
	await nft.waitForDeployment();
	console.log("GachaNFT deployed:", await nft.getAddress());

	const GachaMachine = await ethers.getContractFactory("GachaMachine");
	const single = ethers.parseEther("0.0001");
	const ten = ethers.parseEther("0.00095");
	const machine = await GachaMachine.deploy(ethers.ZeroAddress, single, ten, await nft.getAddress());
	await machine.waitForDeployment();
	console.log("GachaMachine deployed:", await machine.getAddress());

	await (await nft.transferOwnership(await machine.getAddress())).wait();
	console.log("Transferred NFT ownership to machine");

	// 写入前端地址（仅更新生产环境地址，保留已有本地地址）
	const addressesPath = path.resolve(__dirname, "..", "..", "frontend", "src", "web3", "addresses.ts");
	let localMachine = "0x0000000000000000000000000000000000000000";
	let localNft = "0x0000000000000000000000000000000000000000";
	try {
		const existing = await readFile(addressesPath, { encoding: "utf-8" });
		const m1 = existing.match(/LOCAL_ADDRESSES\s*=\s*\{[\s\S]*?GachaMachine:\s*"(0x[a-fA-F0-9]{40})"/);
		const m2 = existing.match(/LOCAL_ADDRESSES\s*=\s*\{[\s\S]*?GachaNFT:\s*"(0x[a-fA-F0-9]{40})"/);
		if (m1) localMachine = m1[1];
		if (m2) localNft = m2[1];
	} catch {}

	const addressesContent = `// 环境检测
function isLocalEnvironment(): boolean {
	return window.location.hostname === 'localhost' || 
		   window.location.hostname === '127.0.0.1' ||
		   window.location.hostname === '0.0.0.0' ||
		   process.env.NODE_ENV === 'development'
}

// 检查是否支持FHEVM环境
function hasFhevmSupport(): boolean {
	try {
		return !!(window as any).relayerSDK && typeof (window as any).relayerSDK.initSDK === 'function'
	} catch {
		return false
	}
}

// 本地环境地址（保留现有本地部署地址）
const LOCAL_ADDRESSES = {
	GachaMachine: "${localMachine}",
	GachaNFT: "${localNft}",
}

// 生产环境地址（sepolia）
const PRODUCTION_ADDRESSES = {
	GachaMachine: "${await machine.getAddress()}",
	GachaNFT: "${await nft.getAddress()}",
}

// 根据环境返回对应地址
export const ADDRESSES = isLocalEnvironment() ? LOCAL_ADDRESSES : PRODUCTION_ADDRESSES

// 导出环境信息
export const ENV_INFO = {
	isLocal: isLocalEnvironment(),
	hasFhevm: hasFhevmSupport(),
	contractType: isLocalEnvironment() ? 'Local' : 'FHE',
	encryptionType: isLocalEnvironment() ? 'None' : (hasFhevmSupport() ? 'Real' : 'Mock')
}
`;
	await mkdir(path.dirname(addressesPath), { recursive: true });
	await writeFile(addressesPath, addressesContent, { encoding: "utf-8" });
	console.log("Wrote production addresses to:", addressesPath);

	console.log("\n=== sepolia 部署完成 ===");
	console.log("Deployer:", deployer.address);
	console.log("GachaNFT:", await nft.getAddress());
	console.log("GachaMachine:", await machine.getAddress());
	console.log("剩余余额:", ethers.formatEther(await deployer.provider.getBalance(deployer.address)), "ETH");
}

main().catch((e) => {
	console.error(e);
	process.exit(1);
});


