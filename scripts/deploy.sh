#!/bin/sh
# 投资名言 - 生产部署
# 约定：系统所有持久化数据都存放在 Lighthouse COS 挂载目录 /lhcos-data/investment-quotes/data
set -e

COS_MOUNT="/lhcos-data"
DATA_DIR="$COS_MOUNT/investment-quotes/data"
PORT="${PORT:-3030}"

echo "[deploy] 检查 COS 挂载 ..."
if ! grep -q " $COS_MOUNT " /proc/mounts; then
  echo "[deploy] 错误：$COS_MOUNT 未挂载 COS，请先在 Lighthouse 控制台完成挂载" >&2
  exit 1
fi
mkdir -p "$DATA_DIR"

echo "[deploy] 更新代码 ..."
cd "$(dirname "$0")/.."
git fetch --depth=1 origin main
git checkout -B main FETCH_HEAD

echo "[deploy] 构建镜像 ..."
docker compose build

echo "[deploy] 启动容器 ..."
# 兼容历史手动 docker run 创建的同名容器，避免与 compose 冲突
if docker ps -a --format '{{.Names}}' | grep -qx 'iq'; then
  docker rm -f iq >/dev/null
fi
docker compose up -d

echo "[deploy] 等待服务就绪 ..."
i=0
while [ "$i" -lt 30 ]; do
  if curl -fsS -o /dev/null "http://localhost:$PORT/investmentQuotes"; then
    echo "[deploy] 部署完成：http://localhost:$PORT/investmentQuotes"
    exit 0
  fi
  i=$((i + 1))
  sleep 2
done

echo "[deploy] 服务未在预期时间内响应，请检查 docker logs iq" >&2
exit 1
