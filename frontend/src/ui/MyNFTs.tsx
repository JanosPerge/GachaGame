import React, { useEffect, useMemo, useState } from 'react'
import { BrowserProvider, Contract, isAddress } from 'ethers'
import { abi as nftFheAbi } from '../web3/GachaNFT.json'
import { abi as nftLocalAbi } from '../web3/GachaNFTLocal.json'
import { ADDRESSES, ENV_INFO } from '../web3/addresses'
import { createEip712AndDecrypt, getRelayerInstance } from '../web3/relayer'

export const MyNFTs: React.FC<{ account?: string, refreshKey?: number }> = ({ account, refreshKey }) => {
	const [tokenIds, setTokenIds] = useState<number[]>([])
	const [loading, setLoading] = useState(false)
	const [attrs, setAttrs] = useState<Record<number, { rarity: number, level: number, category: number }>>({})
	const [transferTo, setTransferTo] = useState<string>('')
	const [decrypting, setDecrypting] = useState<Record<number, boolean>>({})
	const [revealQueryEnabled] = useState<boolean>(false)

	const provider = useMemo(() => (window as any).ethereum ? new BrowserProvider((window as any).ethereum) : undefined, [])

	useEffect(() => {
		async function load() {
			if (!account || !(window as any).ethereum) return
			setLoading(true)
			try {
				const provider = new BrowserProvider((window as any).ethereum)
				// 若当前网络上该地址没有合约代码，则跳过查询，防止 BAD_DATA
				async function safeGetCode(addr: string): Promise<string> {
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
				const code = await safeGetCode(ADDRESSES.GachaNFT as any)
				if (!code || code === '0x') {
					setTokenIds([])
					return
				}
				// 根据环境选择正确的ABI
				const isLocalContract = ENV_INFO.contractType === 'Local'
				const nftAbi = isLocalContract ? nftLocalAbi : nftFheAbi
				const nft = new Contract(ADDRESSES.GachaNFT, nftAbi, provider)
				// 使用可枚举接口：balanceOf + tokenOfOwnerByIndex
				const balance: bigint = await nft.balanceOf(account)
				const count = Number(balance)
				const ids: number[] = []
				for (let i = 0; i < count; i++) {
					const tokenId: bigint = await nft.tokenOfOwnerByIndex(account, i)
					ids.push(Number(tokenId))
				}
				setTokenIds(ids)
				// 获取NFT属性（根据合约版本选择方法）
				const newAttrs: Record<number, { rarity: number, level: number, category: number }> = {}
				for (const id of ids) {
					try {
						if (isLocalContract) {
							// Local版本：直接获取明文属性
							const [rarity, level, category] = await nft.getAttributes(id)
							newAttrs[id] = { rarity: Number(rarity), level: Number(level), category: Number(category) }
						} else {
							// FHE版本：尝试获取解密后的属性
							try {
								const [rarity, level, category, timestamp] = await nft.getLatestAttributesReveal(id)
								if (timestamp > 0) {
									newAttrs[id] = { rarity: Number(rarity), level: Number(level), category: Number(category) }
								} else {
									// 如果未解密，显示占位符
									newAttrs[id] = { rarity: -1, level: -1, category: -1 }
								}
							} catch (e) {
								// 如果解密失败，显示占位符
								newAttrs[id] = { rarity: -1, level: -1, category: -1 }
							}
						}
					} catch (e) {
						console.warn(`获取NFT ${id} 属性失败:`, e)
						newAttrs[id] = { rarity: -1, level: -1, category: -1 }
					}
				}
				setAttrs(newAttrs)
			} finally {
				setLoading(false)
			}
		}
		load()
	}, [account, refreshKey])

	if (!account) return null

	// 解密NFT属性（仅FHE版本）
	async function decryptAttributes(tokenId: number) {
		if (ENV_INFO.contractType === 'Local') {
			alert('Local版本合约无需解密，属性已明文显示')
			return
		}

		if (!account || !provider) {
			alert('请先连接钱包')
			return
		}

		setDecrypting(prev => ({ ...prev, [tokenId]: true }))

		try {
			const signer = await provider.getSigner()
			const isLocalContract = ENV_INFO.contractType === 'Local'
			const nftAbi = isLocalContract ? nftLocalAbi : nftFheAbi
			const nft = new Contract(ADDRESSES.GachaNFT, nftAbi, signer)

			console.log(`🔓 开始解密NFT ${tokenId} 的属性...`)

			// 请求解密稀有度
			console.log('请求解密稀有度...')
			await nft.requestRevealRarity(tokenId)
			
			// 请求解密等级
			console.log('请求解密等级...')
			await nft.requestRevealLevel(tokenId)
			
			// 请求解密类型
			console.log('请求解密类型...')
			await nft.requestRevealCategory(tokenId)

			console.log('✅ 解密请求已发送，请等待解密完成...')
			alert('解密请求已发送！请等待几秒钟后刷新页面查看结果。')

			// 等待一段时间后自动刷新
			setTimeout(() => {
				window.location.reload()
			}, 5000)

		} catch (error: any) {
			console.error('解密失败:', error)
			alert(`解密失败：${error?.message || error}`)
		} finally {
			setDecrypting(prev => ({ ...prev, [tokenId]: false }))
		}
	}

	async function transfer(tokenId: number) {
		try {
			if (!provider) return alert('请安装 MetaMask')
			if (!isAddress(transferTo)) return alert('请输入有效的以太坊地址')
			const signer = await provider.getSigner()
			const isLocalContract = ENV_INFO.contractType === 'Local'
			const nftAbi = isLocalContract ? nftLocalAbi : nftFheAbi
			const nft = new Contract(ADDRESSES.GachaNFT, nftAbi, signer)
			await (await nft.transferFrom(account, transferTo, tokenId)).wait()
			setTransferTo('')
			alert('转移成功')
		} catch (e: any) {
			alert(`转移失败：${e?.shortMessage || e?.message || e}`)
		}
	}

	return (
		<div>
			<div className="section-title">我的 NFT</div>
			{loading ? (
				<div className="flex" style={{ gap: 10 }}>
					<div className="spinner" />
					<div className="muted">加载中...</div>
				</div>
			) : (
				<div className="nfts">
					{tokenIds.map((id) => (
						<div key={id} className="nft">
							<div className="flex" style={{ justifyContent: 'space-between' }}>
								<div className="id"># {id}</div>
								{(() => { 
									const a = attrs[id]; 
									const map = ['N', 'R', 'SR', 'SSR']; 
									const cls = ['n','r','sr','ssr'][a?.rarity ?? 0]; 
									if (a && a.rarity >= 0) {
										return <span className={`chip ${cls}`}>{map[a.rarity] || a.rarity}</span>
									} else {
										return <span className="chip n">{ENV_INFO.isLocal ? '未解密' : '加密中'}</span>
									}
								})()}
							</div>
							<div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
								{(() => { 
									const a = attrs[id]; 
									if (a && a.level >= 0) {
										return `等级: ${a.level}`
									} else {
										return '属性加密中'
									}
								})()}
							</div>
							<div className="row">
								<input className="input" value={transferTo} onChange={(e) => setTransferTo(e.target.value)} placeholder="转移到地址" />
								<button className="btn secondary" onClick={() => transfer(id)}>转移</button>
							</div>
							<div className="row">
								{ENV_INFO.contractType === 'FHE' && attrs[id]?.rarity === -1 && (
									<button 
										className="btn" 
										onClick={() => decryptAttributes(id)}
										disabled={decrypting[id]}
									>
										{decrypting[id] ? '解密中...' : '解密属性'}
									</button>
								)}
								<button className="btn secondary" onClick={async () => {
									try {
										if (!provider) return alert('请安装 MetaMask')
										const signer = await provider.getSigner()
										const isLocalContract = ENV_INFO.contractType === 'Local'
										const nftAbi = isLocalContract ? nftLocalAbi : nftFheAbi
										const nft = new Contract(ADDRESSES.GachaNFT, nftAbi, signer)
										
										// 刷新NFT属性（根据合约版本选择方法）
										if (isLocalContract) {
											// Local版本：直接获取明文属性
											const [rarity, level, category] = await nft.getAttributes(id)
											setAttrs((prev) => ({ ...prev, [id]: { rarity: Number(rarity), level: Number(level), category: Number(category) } }))
											alert('属性已刷新')
										} else {
											// FHE版本：获取解密后的属性
											try {
												const [rarity, level, category, timestamp] = await nft.getLatestAttributesReveal(id)
												if (timestamp > 0) {
													setAttrs((prev) => ({ ...prev, [id]: { rarity: Number(rarity), level: Number(level), category: Number(category) } }))
													alert('属性已刷新')
												} else {
													alert('属性尚未解密，请先点击"解密属性"按钮')
												}
											} catch (e) {
												alert('属性解密失败，请先点击"解密属性"按钮')
											}
										}
									} catch (e: any) {
										alert('刷新属性失败：' + (e?.message || e))
									}
								}}>刷新属性</button>
							</div>
						</div>
					))}
					{tokenIds.length === 0 && <div className="alert">暂无 NFT</div>}
				</div>
			)}
		</div>
	)
}


