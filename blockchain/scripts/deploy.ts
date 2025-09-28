import { ethers } from "hardhat";
import { writeFile, mkdir } from "fs/promises";
import path from "path";

async function main() {
	const signers = await ethers.getSigners();
	const deployer = signers[0];
	
	console.log("=== 本地部署信息 ===");
	console.log("可用账户:");
	signers.forEach((signer, index) => {
		console.log(`  ${index}: ${signer.address}`);
	});
	
	console.log("\n使用部署者:", deployer.address);
	
	// 检查部署者余额
	const balance = await deployer.provider.getBalance(deployer.address);
	console.log("部署者余额:", ethers.formatEther(balance), "ETH");
	
	if (balance === 0n) {
		console.warn("⚠️  警告：部署者账户余额为0，可能无法支付gas费用");
	}
	
	console.log("\n开始部署FHE版本合约（本地环境使用Mock加密）...");

	const GachaNFT = await ethers.getContractFactory("GachaNFT");
	const nft = await GachaNFT.deploy("GachaNFT", "GNFT", "https://example.com/metadata/");
	await nft.waitForDeployment();
	console.log("GachaNFT deployed:", await nft.getAddress());

	const GachaMachine = await ethers.getContractFactory("GachaMachine");
	// payToken=0 means native ETH, single=0.0001 ETH, ten=0.00095 ETH
	const single = ethers.parseEther("0.0001");
	const ten = ethers.parseEther("0.00095");
	const machine = await GachaMachine.deploy(ethers.ZeroAddress, single, ten, await nft.getAddress());
	await machine.waitForDeployment();
	console.log("GachaMachine deployed:", await machine.getAddress());

	// transfer NFT ownership to machine so it can mint
	await (await nft.transferOwnership(await machine.getAddress())).wait();
	console.log("Transferred NFT ownership to machine");

	// 写入前端地址文件
	const addressesPath = path.resolve(__dirname, "..", "..", "frontend", "src", "web3", "addresses.ts");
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

// 本地环境地址（使用FHE版本合约，但mock加密过程）
const LOCAL_ADDRESSES = {
	GachaMachine: "${await machine.getAddress()}",
	GachaNFT: "${await nft.getAddress()}",
}

// 生产环境地址（使用FHE版本合约，真实加密过程）
const PRODUCTION_ADDRESSES = {
	GachaMachine: "0x2c4b93b614DdbfAF0807e8F4Ca982e9f9c2e2Aa4", // 将被部署脚本更新
	GachaNFT: "0x5621d0B4D8043524Ac5837918D6a95b1050eF228", // 将被部署脚本更新
}

// 根据环境返回对应地址（本地和生产都使用FHE版本合约）
export const ADDRESSES = isLocalEnvironment() ? LOCAL_ADDRESSES : PRODUCTION_ADDRESSES

// 导出环境信息
export const ENV_INFO = {
	isLocal: isLocalEnvironment(),
	hasFhevm: hasFhevmSupport(),
	contractType: 'FHE', // 统一使用FHE版本合约
	encryptionType: isLocalEnvironment() ? 'Mock' : (hasFhevmSupport() ? 'Real' : 'Mock')
}\n`;
	await mkdir(path.dirname(addressesPath), { recursive: true });
	await writeFile(addressesPath, addressesContent, { encoding: "utf-8" });
	console.log("Wrote addresses to:", addressesPath);
	
	// 显示部署总结
	console.log("\n=== 本地部署完成 ===");
	console.log("部署者地址:", deployer.address);
	console.log("GachaNFT地址:", await nft.getAddress());
	console.log("GachaMachine地址:", await machine.getAddress());
	console.log("剩余余额:", ethers.formatEther(await deployer.provider.getBalance(deployer.address)), "ETH");
	console.log("前端地址文件已更新:", addressesPath);
	console.log("注意: 本地环境使用FHE版本合约，但加密过程使用Mock模拟");
}

main().catch((e) => {
	console.error(e);
	process.exit(1);
});
