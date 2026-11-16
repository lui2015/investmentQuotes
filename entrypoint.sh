#!/bin/sh
# 所有持久化数据（quotes.db / avatars / backups）都位于 /app/data。
# 生产环境该目录由 Lighthouse COS 挂载提供；本地开发则使用仓库内的 data/ 目录。
DATA_DIR="${DATA_DIR:-/app/data}"
mkdir -p "$DATA_DIR"
if [ ! -w "$DATA_DIR" ]; then
  echo "[entrypoint] 数据目录不可写：$DATA_DIR" >&2
  exit 1
fi
echo "[entrypoint] 数据目录：$DATA_DIR"

# 初始化数据库数据（已有库会跳过种子写入）
node scripts/init-data.mjs
# 启动 Next.js
exec npx next start -p 3000
