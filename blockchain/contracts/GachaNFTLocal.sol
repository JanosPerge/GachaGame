// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC721/extensions/ERC721Enumerable.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

contract GachaNFTLocal is ERC721Enumerable, Ownable {
	// 使用明文存储 NFT 属性
	struct Attributes {
		uint8 rarity;   // 0:N, 1:R, 2:SR, 3:SSR
		uint8 level;    // 等级
		uint8 category; // 0: character, 1: item
	}

	mapping(uint256 => Attributes) private _attributes;
	string private _baseTokenURI;

	constructor(string memory name_, string memory symbol_, string memory baseTokenURI_) ERC721(name_, symbol_) Ownable() {
		_baseTokenURI = baseTokenURI_;
	}

	function setBaseURI(string calldata baseTokenURI_) external onlyOwner {
		_baseTokenURI = baseTokenURI_;
	}

	function _baseURI() internal view override returns (string memory) {
		return _baseTokenURI;
	}

	// 铸造（明文输入）
	function mintFor(
		address to,
		uint256 tokenId,
		uint8 rarity,
		uint8 level,
		uint8 category
	) external onlyOwner {
		_safeMint(to, tokenId);
		_attributes[tokenId] = Attributes({ rarity: rarity, level: level, category: category });
	}

	// 获取属性
	function getAttributes(uint256 tokenId) external view returns (uint8 rarity, uint8 level, uint8 category) {
		require(_exists(tokenId), "Token does not exist");
		Attributes memory attrs = _attributes[tokenId];
		return (attrs.rarity, attrs.level, attrs.category);
	}

	// 获取稀有度
	function getRarity(uint256 tokenId) external view returns (uint8) {
		require(_exists(tokenId), "Token does not exist");
		return _attributes[tokenId].rarity;
	}

	// 获取等级
	function getLevel(uint256 tokenId) external view returns (uint8) {
		require(_exists(tokenId), "Token does not exist");
		return _attributes[tokenId].level;
	}

	// 获取类型
	function getCategory(uint256 tokenId) external view returns (uint8) {
		require(_exists(tokenId), "Token does not exist");
		return _attributes[tokenId].category;
	}

	// 获取稀有度名称
	function getRarityName(uint8 rarity) external pure returns (string memory) {
		if (rarity == 0) return "N";
		if (rarity == 1) return "R";
		if (rarity == 2) return "SR";
		if (rarity == 3) return "SSR";
		return "Unknown";
	}
}
