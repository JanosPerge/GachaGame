# GachaGame - Blockchain

## 准备

1. 安装依赖
```
npm install
```

2. 配置环境变量（可选）
```
copy .env.example .env
set RPC_URL=<your_rpc>
set PRIVATE_KEY=<deployer_private_key>
```

## 常用命令

```
npm run build
npm test
npm run deploy -- --network localhost   # 本地网络
npm run deploy -- --network <your_network>  # 指定网络（来自 hardhat.config.ts）
```

部署成功后会输出 `GachaNFT` 与 `GachaMachine` 地址。


