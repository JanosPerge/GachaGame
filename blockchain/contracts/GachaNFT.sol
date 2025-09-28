// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC721/extensions/ERC721Enumerable.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import { FHE, euint64, externalEuint64 } from "@fhevm/solidity/lib/FHE.sol";
import { SepoliaConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract GachaNFT is SepoliaConfig, ERC721Enumerable, Ownable {
	// 使用同态加密存储 NFT 属性（密文）
	struct AttributesEnc {
		euint64 rarity;   // 0:N, 1:R, 2:SR, 3:SSR
		euint64 level;    // 等级
		euint64 category; // 0: character, 1: item
	}

	mapping(uint256 => AttributesEnc) private _attributesEnc;
	string private _baseTokenURI;

	// 记录最近一次属性解密结果（便于前端缓存/展示）
	struct AttributesReveal { uint64 rarity; uint64 level; uint64 category; uint256 timestamp; }
	mapping(uint256 => AttributesReveal) private _latestReveal;

	// 解密请求记录（按字段）
	struct RevealReq { uint256 tokenId; uint8 field; }
	mapping(uint256 => RevealReq) private _revealRequests;

	constructor(string memory name_, string memory symbol_, string memory baseTokenURI_) ERC721(name_, symbol_) Ownable() {
		_baseTokenURI = baseTokenURI_;
	}

	function setBaseURI(string calldata baseTokenURI_) external onlyOwner {
		_baseTokenURI = baseTokenURI_;
	}

	function _baseURI() internal view override returns (string memory) {
		return _baseTokenURI;
	}

	// ============ 铸造（密文输入） ============
	function mintEncryptedFor(
		address to,
		uint256 tokenId,
		euint64 rarity,
		euint64 level,
		euint64 category
	) external onlyOwner {
		_safeMint(to, tokenId);
		_attributesEnc[tokenId] = AttributesEnc({ rarity: rarity, level: level, category: category });
		_authorizeAttributes(tokenId, to);
	}

	function mintEncryptedExternal(
		address to,
		uint256 tokenId,
		externalEuint64 rarityExt,
		externalEuint64 levelExt,
		externalEuint64 categoryExt,
		bytes calldata proof
	) external onlyOwner {
		euint64 rarity = FHE.fromExternal(rarityExt, proof);
		euint64 level = FHE.fromExternal(levelExt, proof);
		euint64 category = FHE.fromExternal(categoryExt, proof);
		_safeMint(to, tokenId);
		_attributesEnc[tokenId] = AttributesEnc({ rarity: rarity, level: level, category: category });
		_authorizeAttributes(tokenId, to);
	}

	// ============ 查询（密文） ============
	function getAttributesEncrypted(uint256 tokenId) external view returns (euint64 rarity, euint64 level, euint64 category) {
		require(_exists(tokenId), "Token does not exist");
		AttributesEnc storage a = _attributesEnc[tokenId];
		return (a.rarity, a.level, a.category);
	}

	// ============ 解密请求与回调（按字段） ============
	function requestRevealRarity(uint256 tokenId) external returns (uint256 requestId) {
		require(_exists(tokenId), "Token does not exist");
		require(ownerOf(tokenId) == msg.sender, "Not token owner");
		bytes32[] memory c = new bytes32[](1);
		c[0] = FHE.toBytes32(_attributesEnc[tokenId].rarity);
		requestId = FHE.requestDecryption(c, this.callbackRevealRarity.selector);
		_revealRequests[requestId] = RevealReq({ tokenId: tokenId, field: 0 });
	}

	function requestRevealLevel(uint256 tokenId) external returns (uint256 requestId) {
		require(_exists(tokenId), "Token does not exist");
		require(ownerOf(tokenId) == msg.sender, "Not token owner");
		bytes32[] memory c = new bytes32[](1);
		c[0] = FHE.toBytes32(_attributesEnc[tokenId].level);
		requestId = FHE.requestDecryption(c, this.callbackRevealLevel.selector);
		_revealRequests[requestId] = RevealReq({ tokenId: tokenId, field: 1 });
	}

	function requestRevealCategory(uint256 tokenId) external returns (uint256 requestId) {
		require(_exists(tokenId), "Token does not exist");
		require(ownerOf(tokenId) == msg.sender, "Not token owner");
		bytes32[] memory c = new bytes32[](1);
		c[0] = FHE.toBytes32(_attributesEnc[tokenId].category);
		requestId = FHE.requestDecryption(c, this.callbackRevealCategory.selector);
		_revealRequests[requestId] = RevealReq({ tokenId: tokenId, field: 2 });
	}

	function callbackRevealRarity(uint256 requestId, uint64 value, bytes[] memory signatures) external {
		FHE.checkSignatures(requestId, abi.encode(value), abi.encode(signatures));
		RevealReq memory req = _revealRequests[requestId];
		require(req.field == 0 && req.tokenId != 0, "Invalid request");
		_latestReveal[req.tokenId].rarity = value;
		_latestReveal[req.tokenId].timestamp = block.timestamp;
	}

	function callbackRevealLevel(uint256 requestId, uint64 value, bytes[] memory signatures) external {
		FHE.checkSignatures(requestId, abi.encode(value), abi.encode(signatures));
		RevealReq memory req = _revealRequests[requestId];
		require(req.field == 1 && req.tokenId != 0, "Invalid request");
		_latestReveal[req.tokenId].level = value;
		_latestReveal[req.tokenId].timestamp = block.timestamp;
	}

	function callbackRevealCategory(uint256 requestId, uint64 value, bytes[] memory signatures) external {
		FHE.checkSignatures(requestId, abi.encode(value), abi.encode(signatures));
		RevealReq memory req = _revealRequests[requestId];
		require(req.field == 2 && req.tokenId != 0, "Invalid request");
		_latestReveal[req.tokenId].category = value;
		_latestReveal[req.tokenId].timestamp = block.timestamp;
	}

	function getLatestAttributesReveal(uint256 tokenId) external view returns (uint64 rarity, uint64 level, uint64 category, uint256 timestamp) {
		require(_exists(tokenId), "Token does not exist");
		AttributesReveal memory r = _latestReveal[tokenId];
		return (r.rarity, r.level, r.category, r.timestamp);
	}

	// ============ 内部工具 ============
	function _authorizeAttributes(uint256 tokenId, address user) private {
		AttributesEnc storage a = _attributesEnc[tokenId];
		_authorizeHandle(a.rarity, user);
		_authorizeHandle(a.level, user);
		_authorizeHandle(a.category, user);
	}

	function _authorizeHandle(euint64 handle, address user) private {
		FHE.allowThis(handle);
		FHE.allow(handle, user);
	}
}


