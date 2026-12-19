#!/usr/bin/env bash
# 没有 pm2/systemd 时用的简易守护：服务退出后 5 秒自动重启。
# 用法：DATA_DIR=... PORT=3000 setsid nohup scripts/run-forever.sh >> 日志 2>&1 &
cd "$(dirname "$0")/.." || exit 1
echo $$ > "${DATA_DIR:-data}/run-forever.pid"
while true; do
  echo "[$(date '+%F %T')] 启动服务"
  node scripts/start-standalone.cjs
  echo "[$(date '+%F %T')] 服务退出（代码 $?），5 秒后重启"
  sleep 5
done
