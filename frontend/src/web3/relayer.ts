// 环境检测和加密模式切换

// 检查是否为本地开发环境
function isLocalDevelopment(): boolean {
	return window.location.hostname === 'localhost' || 
		   window.location.hostname === '127.0.0.1' ||
		   window.location.hostname === '0.0.0.0' ||
		   process.env.NODE_ENV === 'development'
}

// 检查是否支持FHEVM环境
async function checkFhevmSupport(): Promise<boolean> {
	try {
		const w = window as any
		return !!(w.relayerSDK && typeof w.relayerSDK.initSDK === 'function')
	} catch {
		return false
	}
}

// 模拟的加密函数，用于本地开发
function createMockEncryptedInput(contractAddress: string, userAddress?: string) {
	const values: bigint[] = []
	return {
		add64: (value: bigint) => {
			values.push(value)
		},
		encrypt: () => ({
			handles: values.map(() => '0x' + Array.from({length: 64}, () => Math.floor(Math.random() * 16).toString(16)).join('')), // 模拟handle
			inputProof: '0x' + Array.from({length: 64}, () => Math.floor(Math.random() * 16).toString(16)).join('') // 模拟proof
		})
	}
}

// 模拟的relayer实例
const mockRelayerInstance = {
	createEncryptedInput: createMockEncryptedInput,
	generateKeypair: () => ({
		publicKey: '0x' + Math.random().toString(16).substr(2, 64),
		privateKey: '0x' + Math.random().toString(16).substr(2, 64)
	}),
	createEIP712: () => ({
		domain: {},
		types: {},
		message: {}
	}),
	userDecrypt: async () => ({})
}

export async function getRelayerInstance(): Promise<any> {
	// 优先使用真实的 FHEVM（即使前端在本地域名），否则回退到 mock
	const w = window as any
	const hasFhe = await checkFhevmSupport()
	if (hasFhe && w.relayerSDK) {
		await w.relayerSDK.initSDK()
		const { createInstance, SepoliaConfig } = w.relayerSDK
		return createInstance(SepoliaConfig)
	}
	console.warn('⚠️ 未检测到可用的 FHEVM Relayer，使用 mock 加密')
	return mockRelayerInstance
}

// 便捷：返回 { payload, proof }
export async function buildEncryptedRandom64(contractAddress: string): Promise<{ payload: any, proof: string }>
{
	const relayer = await getRelayerInstance()
	const user = (window as any)?.ethereum?.selectedAddress
	const input = relayer.createEncryptedInput(contractAddress, user)
	const rand = Math.floor(Math.random() * Number.MAX_SAFE_INTEGER)
	input.add64(rand)
	const enc = input.encrypt()
	const handle = (enc as any)?.handles?.[0]
	const proof = (enc as any)?.inputProof || '0x'
	return { payload: handle, proof }
}

// 便捷：十连，返回 { payloads, proof }
export async function buildTenEncryptedRandom64(contractAddress: string): Promise<{ payloads: any[], proof: string }>
{
	const relayer = await getRelayerInstance()
	const user = (window as any)?.ethereum?.selectedAddress
	const input = relayer.createEncryptedInput(contractAddress, user)
	for (let i = 0; i < 10; i++) {
		const r = Math.floor(Math.random() * Number.MAX_SAFE_INTEGER)
		input.add64(r)
	}
	const enc = input.encrypt()
	const handles: any[] = (enc as any)?.handles || []
	const proof = (enc as any)?.inputProof || '0x'
	return { payloads: handles, proof }
}

// 与 App.tsx 兼容的导出：可指定值（或省略随机）
export async function encryptUint64For(contractAddress: string, userAddress?: string, value?: bigint) {
	const relayer = await getRelayerInstance()
	const input = relayer.createEncryptedInput(contractAddress, userAddress)
	
	let actualValue: bigint
	if (typeof value === 'bigint') {
		actualValue = value
		input.add64(value)
	} else {
		actualValue = BigInt(Math.floor(Math.random() * Number.MAX_SAFE_INTEGER))
		input.add64(actualValue)
	}
	
	const enc = input.encrypt()
	
	if (isLocalDevelopment()) {
		console.log(`🔐 本地加密: 合约=${contractAddress}, 用户=${userAddress}, 值=${actualValue}`)
		console.log(`📦 生成的handles:`, (enc as any)?.handles)
		console.log(`🔑 生成的proof:`, (enc as any)?.inputProof)
	}
	
	return {
		handles: (enc as any)?.handles || [],
		inputProof: (enc as any)?.inputProof || '0x'
	}
}

// 安全封装：真实加密失败则回退到 mock 加密
export async function encryptUint64ForSafe(contractAddress: string, userAddress?: string, value?: bigint) {
    try {
        const res = await encryptUint64For(contractAddress, userAddress, value)
        return { ...res, usedMock: false }
    } catch (e) {
        console.warn('⚠️ 真实加密失败，回退到 mock 加密:', e)
        const input = mockRelayerInstance.createEncryptedInput(contractAddress, userAddress)
        const actual = typeof value === 'bigint' ? value : BigInt(Math.floor(Math.random() * Number.MAX_SAFE_INTEGER))
        input.add64(actual)
        const enc = input.encrypt()
        return {
            handles: (enc as any)?.handles || [],
            inputProof: (enc as any)?.inputProof || '0x',
            usedMock: true
        }
    }
}

export async function encryptManyUint64For(contractAddress: string, userAddress?: string, values?: bigint[]) {
	const relayer = await getRelayerInstance()
	const input = relayer.createEncryptedInput(contractAddress, userAddress)
	
	const actualValues: bigint[] = []
	if (Array.isArray(values) && values.length > 0) {
		for (const v of values) {
			actualValues.push(v)
			input.add64(v)
		}
	} else {
		for (let i = 0; i < 10; i++) {
			const v = BigInt(Math.floor(Math.random() * Number.MAX_SAFE_INTEGER))
			actualValues.push(v)
			input.add64(v)
		}
	}
	
	const enc = input.encrypt()
	
	if (isLocalDevelopment()) {
		console.log(`🔐 本地十连加密: 合约=${contractAddress}, 用户=${userAddress}`)
		console.log(`🎲 随机值:`, actualValues)
		console.log(`📦 生成的handles:`, (enc as any)?.handles)
		console.log(`🔑 生成的proof:`, (enc as any)?.inputProof)
	}
	
	return {
		handles: (enc as any)?.handles || [],
		inputProof: (enc as any)?.inputProof || '0x'
	}
}

// 安全封装：十连真实加密失败则回退到 mock 加密
export async function encryptManyUint64ForSafe(contractAddress: string, userAddress?: string, values?: bigint[]) {
    try {
        const res = await encryptManyUint64For(contractAddress, userAddress, values)
        return { ...res, usedMock: false }
    } catch (e) {
        console.warn('⚠️ 真实十连加密失败，回退到 mock 加密:', e)
        const input = mockRelayerInstance.createEncryptedInput(contractAddress, userAddress)
        const actualValues: bigint[] = Array.isArray(values) && values.length > 0
            ? values
            : Array.from({ length: 10 }, () => BigInt(Math.floor(Math.random() * Number.MAX_SAFE_INTEGER)))
        for (const v of actualValues) input.add64(v)
        const enc = input.encrypt()
        return {
            handles: (enc as any)?.handles || [],
            inputProof: (enc as any)?.inputProof || '0x',
            usedMock: true
        }
    }
}

// 轻量检测：在当前网络上尝试初始化并创建一次输入
export async function checkFheAvailability(contractAddress: string): Promise<{ ok: boolean, reason?: string }>
{
	try {
		await getRelayerInstance()
		const relayer = await getRelayerInstance()
		const user = (window as any)?.ethereum?.selectedAddress
		relayer.createEncryptedInput(contractAddress, user)
		return { ok: true }
	} catch (e: any) {
		return { ok: false, reason: e?.message || String(e) }
	}
}

// EIP712 解密辅助：创建签名并调用 relayer 解密
export async function createEip712AndDecrypt(
	contractAddresses: string[],
	handles: string[],
	signTypedData: (domain: any, types: any, message: any) => Promise<string>,
	userAddress: string,
	startTimeStamp: string,
	durationDays: string,
): Promise<Record<string, unknown>> {
	const relayer = await getRelayerInstance()
	const keypair = relayer.generateKeypair()
	const eip712 = relayer.createEIP712(
		keypair.publicKey,
		contractAddresses,
		startTimeStamp,
		durationDays,
	)
	const signature = await signTypedData(
		eip712.domain,
		{ UserDecryptRequestVerification: eip712.types.UserDecryptRequestVerification },
		eip712.message,
	)
	const handleContractPairs = handles.map((h, i) => ({
		handle: h,
		contractAddress: contractAddresses[Math.min(i, contractAddresses.length - 1)],
	}))
	const result = await relayer.userDecrypt(
		handleContractPairs,
		keypair.privateKey,
		keypair.publicKey,
		signature.replace('0x', ''),
		contractAddresses,
		userAddress,
		startTimeStamp,
		durationDays,
	)
	return result as Record<string, unknown>
}


