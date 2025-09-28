// 环境检测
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
	GachaMachine: "0xA15BB66138824a1c7167f5E85b957d04Dd34E468",
	GachaNFT: "0x700b6A60ce7EaaEA56F065753d8dcB9653dbAD35",
}

// 生产环境地址（sepolia）
const PRODUCTION_ADDRESSES = {
	GachaMachine: "0xA94c249BEb0D3323C8C52d66c86463248Cb876e2",
	GachaNFT: "0xEcd19A0C08329C0947DE7440da749a99b30Fc83B",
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
