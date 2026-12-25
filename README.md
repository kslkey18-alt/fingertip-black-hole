# 指尖黑洞

一个在手机上就能玩的实时黑洞。每个像素都是一条光线，由显卡按旋转（克尔）黑洞的测地线方程现场计算。

**[在线打开](https://kslkey18-alt.github.io/fingertip-black-hole/)**

也可以下载 `play.html`，直接用浏览器打开就能玩。它是单个文件，不加载任何外部资源，需要浏览器支持 WebGL 2。

## 能做什么

- 拖动环绕，双指或滚轮缩放。
- 点一下盘面放一个光斑，看它绕远路来的其他像先后出现。
- 「坠落」：沿真实的自由落体轨迹掉进黑洞，一路穿过视界。
- 「调节」：改自转、盘的温度和时间快慢，单独关掉吸积盘或频移。
- 「讲解」：说明画面里每样东西是什么，并在你的设备上当场核对计算精度。

## 算得准不准

完整输出在 [`verify/results.txt`](verify/results.txt)。

| 核对项 | 最大相对误差 |
| --- | --- |
| 黑影边缘（着色器单精度，自转 0 到 0.998） | 1.4e-6 |
| 光的偏折角（双精度，对照椭圆积分） | 6.0e-10 |
| 最内稳定圆轨道 | 6.0e-4 |
| 自由下落的固有时 | 4.5e-8 |
| 盘的辐射通量曲线（对照 Page–Thorne 积分式） | 9.3e-11 |

另外还用一套独立写的算法（Kerr–Schild 直角坐标、DOP853）逐条比较了 240 条随机光线，去向判断全部一致。

**为了好看画的部分：** 盘上的花纹，盘的整体温度，盘没有厚度，随机生成的星星和银河，光晕和自动曝光。

**还没测过的：** 真实手机上的帧率，以及各家手机显卡驱动。目前的测试都跑在 Mesa 软件显卡和 jsdom 上，没有用真实浏览器。

## 目录

- `play.html`：能玩的部分，由 `src/` 拼成。
- `index.html`、`intro/`：网页的开场。往下滑，沿自由落体的轨迹掉到视界门口，用的是同一套追光代码。
- `src/`：源码。`physics.js` 是物理方程，`shaders.js` 是着色器，`renderer.js` 负责渲染，`app.js` 是界面。改完运行 `python3 src/build.py`，重新拼成 `play.html`；动过前三个文件的话，再运行 `node src/build-intro.mjs` 更新开场用的 `intro/hole.js`。
- `verify/`：核对脚本。`reference.py` 是那套独立算法，`theory.py` 对照闭式解，`harness/` 让整页代码不用浏览器也能跑，`tests/` 模拟触屏操作。

## 自己跑一遍核对

以 Ubuntu 24.04 为例：

```sh
sudo apt install libegl1 libegl-mesa0 libgles2 libgles-dev libgl1-mesa-dri
pip install numpy scipy mpmath pillow
npm install
npm run verify
npm test
```

## 字体

标题用的是思源宋体（Noto Serif CJK SC）的子集，只包含标题里出现的字，按 SIL Open Font License 1.1 授权，许可全文见 [`licenses/OFL.txt`](licenses/OFL.txt)。
