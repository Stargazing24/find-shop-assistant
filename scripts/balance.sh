#!/bin/sh
# 查询 OpenRouter 余额：只显示 usage（已花费）和 limit_remaining（剩余），不打印 key。
cd "$(dirname "$0")/.." || exit 1
if [ -z "$OPENROUTER_API_KEY" ] && [ -f .env ]; then
  OPENROUTER_API_KEY=$(sed -n 's/^OPENROUTER_API_KEY=//p' .env | head -n 1 | tr -d '\r"'"'"' ')
fi
if [ -z "$OPENROUTER_API_KEY" ]; then echo "没有读到 OPENROUTER_API_KEY（.env 或环境变量）"; exit 1; fi
# 用 -H @- 从标准输入读请求头，key 不出现在命令行参数里
printf 'Authorization: Bearer %s\n' "$OPENROUTER_API_KEY" \
  | curl -s https://openrouter.ai/api/v1/key -H @- \
  | node -e 'let s="";process.stdin.on("data",c=>s+=c).on("end",()=>{try{const d=JSON.parse(s).data;if(!d)throw 0;console.log("usage(已花费): $"+Number(d.usage).toFixed(4)+"   limit_remaining(剩余): "+(d.limit_remaining==null?"无上限":"$"+Number(d.limit_remaining).toFixed(4)))}catch{console.log("查询失败（key 无效或网络问题）")}})'
