"""把 src/ 里的几段按原样拼成一个独立网页，不压缩、不改写。"""
import os, sys
d = os.path.dirname(os.path.abspath(__file__)); rd = lambda f: open(os.path.join(d, f), encoding='utf-8').read()
font = rd('font.css') if os.path.exists(os.path.join(d, 'font.css')) else ''
html = f'''<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>指尖黑洞</title>
<meta name="claude:search" content="{rd('search.txt').strip()}">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=auto">
<meta name="theme-color" content="#050403">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%23060506'/%3E%3Ccircle cx='16' cy='16' r='7.5' fill='none' stroke='%23ffb25e' stroke-width='3.4'/%3E%3C/svg%3E">
<style>
{font}{rd('style.css')}</style>
</head>
<body>
{rd('body.html')}<script>
{{
{rd('physics.js')}
{rd('shaders.js')}
{rd('renderer.js')}
{rd('app.js')}}}
</script>
</body>
</html>
'''
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(d, '..', 'play.html'); open(out, 'w', encoding='utf-8').write(html); print(out, len(html.encode()), '字节')
