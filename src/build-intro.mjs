// 把 physics.js、shaders.js、renderer.js 打包成开场页用的 intro/hole.js：node src/build-intro.mjs
// 唯一的改动：着色器改成并行编译，编译期间页面照常能滑
import fs from 'node:fs';
const here = import.meta.dirname, out = here + '/../intro/hole.js', R = (f) => fs.readFileSync(`${here}/${f}`, 'utf8');
let r = R('renderer.js'); const rep = (a, b) => { if (!r.includes(a)) throw new Error('renderer.js 变了，找不到：' + a.slice(0, 80)); r = r.replace(a, b); };
rep("this.vao = gl.createVertexArray();", "this.par = gl.getExtension('KHR_parallel_shader_compile');\n  }\n  /* 等显卡在后台把着色器编译完，再画那几张只画一次的图 */\n  async ready() {\n    const gl = this.gl, P = Object.values(this.p), nap = (ms) => new Promise((f) => setTimeout(f, ms));\n    if (this.par) while (P.some((o) => !gl.getProgramParameter(o.p, this.par.COMPLETION_STATUS_KHR))) await nap(40);\n    for (const o of P) this.finish(o);\n    this.vao = gl.createVertexArray();");
rep("this.bakeNoise(); this.bakeSky(); this.bakeBody();", "this.bakeNoise(); await nap(0); this.bakeSky(); await nap(0); this.bakeBody(); return this;");
rep("const g = this.gl, p = g.createProgram();", "const g = this.gl, p = g.createProgram(), hs = [];");
rep("if (!g.getShaderParameter(h, g.COMPILE_STATUS) && !g.isContextLost()) throw Error('shader: ' + g.getShaderInfoLog(h)); g.attachShader(p, h);", "g.attachShader(p, h); hs.push(h);");
rep("g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS) && !g.isContextLost()) throw Error('link: ' + g.getProgramInfoLog(p));\n    const u = {}, n =", "g.linkProgram(p); return { p, u: {}, hs };\n  }\n  finish(o) {\n    const g = this.gl, { p, u, hs } = o; if (!g.getProgramParameter(p, g.LINK_STATUS) && !g.isContextLost()) throw Error('着色器: ' + hs.map((h) => g.getShaderInfoLog(h)).join('') + g.getProgramInfoLog(p));\n    const n =");
rep("u[k] = g.getUniformLocation(p, a.name); }\n    return { p, u };", "u[k] = g.getUniformLocation(p, a.name); }");
const shaders = R('shaders.js');
fs.writeFileSync(out, `/* 由 src/build-intro.mjs 生成，别直接改 */\nwindow.Hole = (() => {\n${R('physics.js')}\n${shaders}\n${r}\nreturn { Kerr, Frame, Geo, Fall, Renderer, makeView, pixelRay };\n})();\n`);
console.log(out, fs.statSync(out).size, '字节');
