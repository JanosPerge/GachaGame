// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "./GachaNFTLocal.sol";

contract GachaMachineLocal is Ownable {
	IERC20 public immutable payToken; // zero address means native
	uint256 public singlePrice;
	uint256 public tenPrice;
	uint256 public nextTokenId;
	GachaNFTLocal public immutable nft;

	// 概率阈值（基于 0..9999）
	uint16 public constant THRESH_N = 7000; // [0, 6999]
	uint16 public constant THRESH_R = 9000; // [7000, 8999]
	uint16 public constant THRESH_SR = 9900; // [9000, 9899]，否则 9900..9999 为 SSR

	// 事件
	event SingleDraw(address indexed user, uint256 tokenId, uint8 rarity);
	event TenDraw(address indexed user, uint256[10] tokenIds, uint8[10] rarities);

	constructor(address _payToken, uint256 _singlePrice, uint256 _tenPrice, GachaNFTLocal _nft) Ownable() {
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

	function _rarityFromRandom(uint256 random) private pure returns (uint8) {
		uint256 m = random % 10000;
		if (m <= 6999) return 0; // N
		if (m <= 8999) return 1; // R
		if (m <= 9899) return 2; // SR
		return 3; // SSR
	}

	function _mint(address user, uint8 rarity) internal returns (uint256 tokenId) {
		tokenId = nextTokenId++;
		nft.mintFor(user, tokenId, rarity, 1, 0);
	}

	// 单抽（使用明文随机数）
	function drawSingle(uint256 random) external payable returns (uint256 tokenId) {
		_collectPayment(singlePrice);
		uint8 rarity = _rarityFromRandom(random);
		tokenId = _mint(msg.sender, rarity);
		emit SingleDraw(msg.sender, tokenId, rarity);
	}

	// 十连（使用明文随机数）
	function drawTen(uint256[10] calldata randoms) external payable returns (uint256[10] memory tokenIds, uint8[10] memory rarities) {
		_collectPayment(tenPrice);
		for (uint256 j = 0; j < 10; j++) {
			uint8 rarity = _rarityFromRandom(randoms[j]);
			tokenIds[j] = _mint(msg.sender, rarity);
			rarities[j] = rarity;
		}
		emit TenDraw(msg.sender, tokenIds, rarities);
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
