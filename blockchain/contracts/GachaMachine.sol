// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "./GachaNFT.sol";
import { FHE, euint64, externalEuint64, ebool } from "@fhevm/solidity/lib/FHE.sol";
import { SepoliaConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract GachaMachine is SepoliaConfig, Ownable {
	IERC20 public immutable payToken; // zero address means native
	uint256 public singlePrice;
	uint256 public tenPrice;
	uint256 public nextTokenId;
	GachaNFT public immutable nft;

	// 概率阈值（基于 0..9999），保持公开但不泄露用户具体 roll
	uint16 public constant THRESH_N = 7000; // [0, 6999]
	uint16 public constant THRESH_R = 9000; // [7000, 8999]
	uint16 public constant THRESH_SR = 9900; // [9000, 9899]，否则 9900..9999 为 SSR

	// 事件不再暴露明文属性，仅返回 tokenId 数组
	event EncryptedSingleDraw(address indexed user, uint256 tokenId);
	event EncryptedTenDraw(address indexed user, uint256[10] tokenIds);

	constructor(address _payToken, uint256 _singlePrice, uint256 _tenPrice, GachaNFT _nft) Ownable() {
		payToken = IERC20(_payToken);
		singlePrice = _singlePrice;
		tenPrice = _tenPrice;
		nft = _nft;
		nextTokenId = 1;
	}

	function setPrices(uint256 _single, uint256 _ten) external onlyOwner {
		singlePrice = _single;
		tenPrice = _ten;
	}

	function _collectPayment(uint256 amount) internal {
		if (address(payToken) == address(0)) {
			require(msg.value == amount, "Invalid ETH value");
		} else {
			require(payToken.transferFrom(msg.sender, address(this), amount), "ERC20 transfer failed");
		}
	}

	function _rarityFromRandomEnc(euint64 rEnc) private returns (euint64) {
		// m = rEnc % 10000
		euint64 m = FHE.rem(rEnc, 10000);
		// if m <= 6999 -> 0 (N); else if m <= 8999 -> 1 (R); else if m <= 9899 -> 2 (SR); else 3 (SSR)
		ebool condN = FHE.le(m, 6999);
		ebool condR = FHE.le(m, 8999);
		ebool condSR = FHE.le(m, 9899);
		return FHE.select(
			condN,
			FHE.asEuint64(0),
			FHE.select(
				condR,
				FHE.asEuint64(1),
				FHE.select(condSR, FHE.asEuint64(2), FHE.asEuint64(3))
			)
		);
	}

	function _mintEncrypted(address user, euint64 rarityEnc) internal returns (uint256 tokenId) {
		tokenId = nextTokenId++;
		nft.mintEncryptedFor(user, tokenId, rarityEnc, FHE.asEuint64(1), FHE.asEuint64(0));
	}

	// 使用加密随机数的单抽
	function drawSingleEnc(externalEuint64 randomExt, bytes calldata proof) external payable returns (uint256 tokenId) {
		_collectPayment(singlePrice);
		euint64 rEnc = FHE.fromExternal(randomExt, proof);
		euint64 rarityEnc = _rarityFromRandomEnc(rEnc);
		tokenId = _mintEncrypted(msg.sender, rarityEnc);
		emit EncryptedSingleDraw(msg.sender, tokenId);
	}

	// 使用加密随机数的十连（不做明文保底逻辑）
	function drawTenEnc(externalEuint64[10] calldata randomExts, bytes calldata proof) external payable returns (uint256[10] memory tokenIds) {
		_collectPayment(tenPrice);
		for (uint256 j = 0; j < 10; j++) {
			euint64 rEnc = FHE.fromExternal(randomExts[j], proof);
			euint64 rarityEnc = _rarityFromRandomEnc(rEnc);
			tokenIds[j] = _mintEncrypted(msg.sender, rarityEnc);
		}
		emit EncryptedTenDraw(msg.sender, tokenIds);
	}

	function withdraw(address to) external onlyOwner {
		if (address(payToken) == address(0)) {
			(bool ok, ) = payable(to).call{ value: address(this).balance }("");
			require(ok, "ETH transfer failed");
		} else {
			require(payToken.transfer(to, payToken.balanceOf(address(this))), "ERC20 payout failed");
		}
	}
}


