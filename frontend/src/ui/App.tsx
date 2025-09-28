import React, { useEffect, useMemo, useState } from 'react'
import { BrowserProvider, Contract, formatEther, parseEther } from 'ethers'
import { abi as gachaFheAbi } from '../web3/GachaMachine.json'
import { abi as nftFheAbi } from '../web3/GachaNFT.json'
import { abi as gachaLocalAbi } from '../web3/GachaMachineLocal.json'
import { abi as nftLocalAbi } from '../web3/GachaNFTLocal.json'
import { encryptUint64ForSafe, encryptManyUint64ForSafe } from '../web3/relayer'
import { MyNFTs } from './MyNFTs'
import { ADDRESSES, ENV_INFO } from '../web3/addresses'

export const App: React.FC = () => {
	const [account, setAccount] = useState<string>()
	const [chainId, setChainId] = useState<number>()
	const [ethBalance, setEthBalance] = useState<string>('0')
	const [lastResult, setLastResult] = useState<string>('')
	const [refreshKey, setRefreshKey] = useState<number>(0)
	const [isConnecting, setIsConnecting] = useState<boolean>(false)
	const [isAutoConnecting, setIsAutoConnecting] = useState<boolean>(true)

	const provider = useMemo(() => {
		if ((window as any).ethereum) {
			return new BrowserProvider((window as any).ethereum)
		}
		return undefined
	}, [])

	async function safeGetCode(addr: string): Promise<string> {
		if (!provider) return '0x'
		try {
			return await provider.getCode(addr as any)
		} catch (e: any) {
			const msg = e?.message || ''
			if (msg.includes('invalid block tag')) {
				try { return await (provider as any).getCode(addr, 'pending') } catch {}
				try { return await (provider as any).getCode(addr, 0 as any) } catch {}
			}
			return '0x'
		}
	}

	async function connect(silent = false) {
		if (!provider) {
			if (!silent) alert('请安装 MetaMask')
			return false
		}
		
		if (!silent) setIsConnecting(true)
		
		try {
			const accounts: string[] = await provider.send('eth_requestAccounts', [])
			if (!accounts || accounts.length === 0) return false
			
			const network = await provider.getNetwork()
			const chainId = Number(network.chainId)
			
			setAccount(accounts[0])
			setChainId(chainId)
			const bal = await provider.getBalance(accounts[0] as any)
			setEthBalance(formatEther(bal))
			return true
		} catch (e: any) {
			console.error('连接钱包失败', e)
			if (!silent) alert(`连接钱包失败：${e?.message || e}`)
			return false
		} finally {
			if (!silent) setIsConnecting(false)
		}
	}

	async function switchToLocalNetwork() {
		if (!provider) return
		
		try {
			// 尝试切换到本地Hardhat网络
			await provider.send('wallet_switchEthereumChain', [{ chainId: '0x7A69' }]) // 31337 in hex
		} catch (switchError: any) {
			// 如果网络不存在，添加它
			if (switchError.code === 4902) {
				try {
					await provider.send('wallet_addEthereumChain', [{
						chainId: '0x7A69',
						chainName: 'Hardhat Local',
						rpcUrls: ['http://127.0.0.1:8545'],
						nativeCurrency: {
							name: 'Ether',
							symbol: 'ETH',
							decimals: 18
						},
						blockExplorerUrls: null
					}])
					// 添加成功后再次尝试切换
					await provider.send('wallet_switchEthereumChain', [{ chainId: '0x7A69' }])
				} catch (addError) {
					console.error('添加本地网络失败:', addError)
					throw addError
				}
			} else {
				throw switchError
			}
		}
	}

	useEffect(() => {
		const eth = (window as any).ethereum
		if (!eth) return
		
		const onAccountsChanged = (accs: string[]) => {
			setAccount(accs && accs.length > 0 ? accs[0] : undefined)
		}
		const onChainChanged = () => {
			window.location.reload()
		}
		eth.on('accountsChanged', onAccountsChanged)
		eth.on('chainChanged', onChainChanged)
		
		// 自动连接钱包
		const autoConnect = async () => {
			try {
				// 检查是否已经连接
				const accounts = await eth.request({ method: 'eth_accounts' })
				if (accounts && accounts.length > 0) {
					console.log('🔗 检测到已连接的钱包，自动连接...')
					const success = await connect(true) // 静默模式
					if (success) {
						console.log('✅ 钱包自动连接成功')
					} else {
						console.log('⚠️ 钱包自动连接失败，请手动连接')
					}
				} else {
					console.log('💡 未检测到已连接的钱包，请手动连接')
				}
			} catch (error) {
				console.log('⚠️ 自动连接钱包失败:', error)
			} finally {
				setIsAutoConnecting(false)
			}
		}
		
		// 延迟执行自动连接，确保页面完全加载
		const timer = setTimeout(autoConnect, 1000)
		
		return () => {
			clearTimeout(timer)
			try {
				eth.removeListener('accountsChanged', onAccountsChanged)
				eth.removeListener('chainChanged', onChainChanged)
			} catch {}
		}
	}, [])

	async function drawSingle() {
		console.log('🎲 开始单抽...')
		console.log('Provider:', provider)
		console.log('Account:', account)
		
		if (!provider || !account) {
			console.error('❌ 缺少provider或account')
			alert('请先连接钱包')
			return
		}
		
		try {
			const signer = await provider.getSigner()
			console.log('Signer:', signer.address)
			
			// 运行前先确认地址上确有合约，避免 BAD_DATA
			console.log('检查GachaMachine合约...')
			const codeG = await safeGetCode(ADDRESSES.GachaMachine as any)
			console.log('GachaMachine code:', codeG)
			if (!codeG || codeG === '0x') { 
				alert('GachaMachine 地址无合约，请检查地址与网络'); 
				return 
			}
			
			console.log('检查GachaNFT合约...')
			const codeN = await safeGetCode(ADDRESSES.GachaNFT as any)
			console.log('GachaNFT code:', codeN)
			if (!codeN || codeN === '0x') { 
				alert('GachaNFT 地址无合约，请检查地址与网络'); 
				return 
			}
			console.log('创建合约实例...')
			// 根据环境信息判断使用哪个版本的ABI
			const isLocalContract = ENV_INFO.contractType === 'Local'
			let gacha: any, nft: any
			
			if (isLocalContract) {
				console.log('🔍 检测到Local版本合约地址，使用Local版本ABI')
				gacha = new Contract(ADDRESSES.GachaMachine, gachaLocalAbi, signer)
				nft = new Contract(ADDRESSES.GachaNFT, nftLocalAbi, signer)
				console.log('✅ Local版本ABI创建成功')
			} else {
				console.log('🔍 使用FHE版本ABI创建合约实例')
				gacha = new Contract(ADDRESSES.GachaMachine, gachaFheAbi, signer)
				nft = new Contract(ADDRESSES.GachaNFT, nftFheAbi, signer)
				console.log('✅ FHE版本ABI创建成功')
			}
			
			// 根据ABI版本选择抽卡方法
			let tx: any
			if (isLocalContract) {
				// Local版本：直接使用明文随机数
				console.log('使用明文随机数...')
				const random = Math.floor(Math.random() * 1e6)
				console.log('随机数:', random)
				console.log('发送明文交易...')
				
				tx = await gacha.drawSingle(random, { value: parseEther('0.0001') })
			} else {
				// FHE版本：尝试使用加密随机数
				try {
					console.log('生成加密随机数(带回退)...')
					const { handles, inputProof, usedMock } = await encryptUint64ForSafe(ADDRESSES.GachaMachine, account)
					console.log('加密handles:', handles)
					if (usedMock && isLocalContract) {
						// 本地且未启用 FHEVM：直接用 Local 明文方法
						const randLocal = Math.floor(Math.random() * 1e6)
						console.log('本地 Local 模式：发送明文交易...')
						tx = await gacha.drawSingle(randLocal, { value: parseEther('0.0001') })
					} else if (!usedMock) {
						console.log('发送加密交易...')
						tx = await gacha.drawSingleEnc(handles[0], inputProof, { value: parseEther('0.0001') })
					} else {
						alert('当前未启用 FHEVM 且未处于 Local 模式，请切换到本地或启用 FHEVM')
						return
					}
				} catch (encryptError) {
					console.error('加密流程失败:', encryptError)
					alert('加密失败。请检查是否已部署 Local 回退合约或启用 FHEVM。')
					return
				}
			}
			
			console.log('交易已发送:', tx.hash)
			const receipt = await tx.wait()
			console.log('交易确认:', receipt)
			
			let mintedId = ''
			let rarity = 0
			
			try {
				// 根据ABI版本选择事件监听
				let events: any[] = []
				if (isLocalContract) {
					// Local版本：监听SingleDraw事件
					events = await gacha.queryFilter((gacha as any).filters.SingleDraw?.(), receipt.blockNumber, receipt.blockNumber)
				} else {
					// FHE版本：先尝试EncryptedSingleDraw，再尝试SingleDraw
					events = await gacha.queryFilter((gacha as any).filters.EncryptedSingleDraw?.(), receipt.blockNumber, receipt.blockNumber)
					if (events.length === 0) {
						events = await gacha.queryFilter((gacha as any).filters.SingleDraw?.(), receipt.blockNumber, receipt.blockNumber)
					}
				}
				
				if (events && events.length > 0) {
					const ev: any = events[0]
					mintedId = ev?.args?.tokenId?.toString?.() || ''
					rarity = ev?.args?.rarity || 0
				} else {
					// 兼容回退：本地解析 receipt.logs
					for (const log of (receipt as any)?.logs || []) {
						try {
							const parsed = (gacha.interface as any).parseLog({ topics: log.topics as string[], data: log.data as string })
							if ((parsed as any)?.name === 'EncryptedSingleDraw' || (parsed as any)?.name === 'SingleDraw') {
								mintedId = (parsed as any)?.args?.tokenId?.toString?.() || ''
								rarity = (parsed as any)?.args?.rarity || 0
								break
							}
						} catch {}
					}
				}
				// 二次确认：监听 NFT Transfer(from=0x0 => to=account)
				if (!mintedId) {
					const zero = '0x0000000000000000000000000000000000000000'
					const transfers = await nft.queryFilter(nft.filters.Transfer(zero, account), receipt.blockNumber, receipt.blockNumber)
					if (transfers && transfers.length > 0) {
						const ev: any = transfers[0]
						mintedId = ev?.args?.tokenId?.toString?.() || mintedId
					}
				}
			} catch {}
			setLastResult(`单抽完成：tx ${receipt?.hash}${mintedId ? `，tokenId ${mintedId}` : ''}`)
			setRefreshKey((k) => k + 1)
		} catch (e: any) {
			console.error('单抽失败:', e)
			alert(`单抽失败：${e?.message || e}`)
		}
	}

	async function drawTen() {
		console.log('🎲 开始十连...')
		console.log('Provider:', provider)
		console.log('Account:', account)
		
		if (!provider || !account) {
			console.error('❌ 缺少provider或account')
			alert('请先连接钱包')
			return
		}
		
		try {
			const signer = await provider.getSigner()
			console.log('Signer:', signer.address)
			console.log('创建合约实例...')
			// 根据环境信息判断使用哪个版本的ABI
			const isLocalContract = ENV_INFO.contractType === 'Local'
			let gacha: any
			
			if (isLocalContract) {
				console.log('🔍 检测到Local版本合约地址，使用Local版本ABI')
				gacha = new Contract(ADDRESSES.GachaMachine, gachaLocalAbi, signer)
				console.log('✅ Local版本ABI创建成功')
			} else {
				console.log('🔍 使用FHE版本ABI创建合约实例')
				gacha = new Contract(ADDRESSES.GachaMachine, gachaFheAbi, signer)
				console.log('✅ FHE版本ABI创建成功')
			}
			
			// 根据ABI版本选择十连方法
			let tx: any
			if (isLocalContract) {
				// Local版本：直接使用明文随机数
				console.log('使用明文随机数...')
				const randoms = Array.from({ length: 10 }, () => Math.floor(Math.random() * 1e6))
				console.log('随机值:', randoms)
				console.log('发送明文十连交易...')
				
				tx = await gacha.drawTen(randoms, { value: parseEther('0.00095') })
			} else {
				// FHE版本：尝试使用加密随机数
				try {
					console.log('生成十连加密随机数(带回退)...')
					const { handles, inputProof, usedMock } = await encryptManyUint64ForSafe(ADDRESSES.GachaMachine, account)
					console.log('加密handles:', handles)
					if (usedMock && isLocalContract) {
						// 本地且未启用 FHEVM：直接用 Local 明文十连方法
						const randoms = Array.from({ length: 10 }, () => Math.floor(Math.random() * 1e6))
						console.log('本地 Local 模式：发送明文十连交易...')
						tx = await gacha.drawTen(randoms, { value: parseEther('0.00095') })
					} else if (!usedMock) {
						console.log('发送加密十连交易...')
						tx = await gacha.drawTenEnc(handles, inputProof, { value: parseEther('0.00095') })
					} else {
						alert('当前未启用 FHEVM 且未处于 Local 模式，请切换到本地或启用 FHEVM')
						return
					}
				} catch (encryptError) {
					console.error('十连加密流程失败:', encryptError)
					alert('十连加密失败，请检查 FHEVM 或刷新重试')
					return
				}
			}
			
			console.log('交易已发送:', tx.hash)
			const receipt = await tx.wait()
			console.log('交易确认:', receipt)
			
			let ids: string | undefined
			let rarities: number[] = []
			
			try {
				// 根据ABI版本选择事件监听
				let events: any[] = []
				if (isLocalContract) {
					// Local版本：监听TenDraw事件
					events = await gacha.queryFilter((gacha as any).filters.TenDraw?.(), receipt.blockNumber, receipt.blockNumber)
				} else {
					// FHE版本：先尝试EncryptedTenDraw，再尝试TenDraw
					events = await gacha.queryFilter((gacha as any).filters.EncryptedTenDraw?.(), receipt.blockNumber, receipt.blockNumber)
					if (events.length === 0) {
						events = await gacha.queryFilter((gacha as any).filters.TenDraw?.(), receipt.blockNumber, receipt.blockNumber)
					}
				}
				
				if (events && events.length > 0) {
					const ev: any = events[0]
					const arr = ev?.args?.tokenIds as bigint[]
					const raritiesArr = ev?.args?.rarities as number[]
					ids = arr?.map((x) => x.toString()).join(', ')
					rarities = raritiesArr || []
				} else {
					// 兼容回退：本地解析 receipt.logs
					for (const log of (receipt as any)?.logs || []) {
						try {
							const parsed = (gacha.interface as any).parseLog({ topics: log.topics as string[], data: log.data as string })
							if ((parsed as any)?.name === 'EncryptedTenDraw' || (parsed as any)?.name === 'TenDraw') {
								const arr2 = (parsed as any)?.args?.tokenIds as bigint[]
								const raritiesArr2 = (parsed as any)?.args?.rarities as number[]
								ids = arr2?.map((x) => x.toString()).join(', ')
								rarities = raritiesArr2 || []
								break
							}
						} catch {}
					}
				}
			} catch {}
			setLastResult(`十连完成：tx ${receipt?.hash}${ids ? `，tokenIds [${ids}]` : ''}`)
			setRefreshKey((k) => k + 1)
		} catch (e: any) {
			console.error('十连失败:', e)
			alert(`十连失败：${e?.message || e}`)
		}
	}

	return (
		<div className="container">
			<div className="header">
				<div className="brand">
					<div className="logo" />
					<div>
						<div className="title">GachaGame DApp</div>
						<div className="subtitle">链上抽卡 · ERC721</div>
					</div>
				</div>
				<div className="wallet">
					{account ? (
						<>
							<div className="badge">{account.slice(0, 6)}…{account.slice(-4)}</div>
							<button className="btn secondary" onClick={() => window.location.reload()}>切换/断开</button>
						</>
					) : (
						<button className="btn" onClick={() => connect()} disabled={isConnecting}>
							{isConnecting ? '连接中...' : '连接钱包'}
						</button>
					)}
				</div>
			</div>

			{account && (
				<div className="grid" style={{ marginTop: 18 }}>
					<div className="card" style={{ gridColumn: 'span 4' }}>
						<div className="section-title">账户状态</div>
						<div className="flex-col">
							<div className="stat">
								<div className="k">网络</div>
								<div className="v" style={{ color: chainId === 31337 ? 'var(--success)' : 'var(--warning)' }}>
									{chainId === 31337 ? 'Hardhat Local' : `Chain ID: ${chainId}`}
								</div>
							</div>
							{chainId !== 31337 && (
								<div className="stat">
									<button className="btn secondary" onClick={switchToLocalNetwork}>切换到本地网络</button>
								</div>
							)}
							<div className="stat"><div className="k">ETH 余额</div><div className="v">{Number(ethBalance).toFixed(6)}</div></div>
							<div className="stat"><div className="k">地址</div><div className="v" style={{ wordBreak: 'break-all' }}>{account}</div></div>
						</div>
					</div>
					<div className="card actions" style={{ gridColumn: 'span 8' }}>
						<div className="section-title">抽卡</div>
						<div className="price">价格：单抽 0.0001 ETH · 十连 0.00095 ETH</div>
						<div className="group">
							<button className="btn" onClick={drawSingle}>单抽</button>
							<button className="btn" onClick={drawTen}>十连</button>
						</div>
						{lastResult && <div className="result">{lastResult}</div>}
					</div>
				</div>
			)}

			{account && (
				<div className="card" style={{ marginTop: 18 }}>
					<MyNFTs account={account} refreshKey={refreshKey} />
				</div>
			)}

			{!account && (
				<div className="card" style={{ marginTop: 18 }}>
					<div className="section-title">开始使用</div>
					<div className="flex" style={{ justifyContent: 'space-between' }}>
						<div className="muted">
							{isAutoConnecting ? '正在尝试自动连接钱包...' : 
							 isConnecting ? '正在连接钱包...' : '连接钱包以开始抽卡并查看你的 NFT'}
						</div>
						<button className="btn" onClick={() => connect()} disabled={isConnecting || isAutoConnecting}>
							{isAutoConnecting ? '自动连接中...' : 
							 isConnecting ? '连接中...' : '连接钱包'}
						</button>
					</div>
				</div>
			)}
		</div>
	)
}


