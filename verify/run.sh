#!/bin/sh
# 先按 README 装好依赖
cd "$(dirname "$0")"
{ echo "== 一、两套互不相关的算法逐条光线比较（240 条随机光线） =="
  node rays.mjs > /dev/null && python3 reference.py /tmp/rays.json /tmp/ref.json && python3 compare.py
  echo; echo "== 二、着色器（单精度）对双精度小步长 =="; node harness/gpu.mjs
  echo; echo "== 三、对照闭式解 =="; node measure.mjs && python3 theory.py; } 2>&1 | tee results.txt
