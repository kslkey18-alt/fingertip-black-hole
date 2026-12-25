"""用排版引擎 WeasyPrint 给静态 DOM 出图（不是浏览器，只看布局和文字）"""
import sys, subprocess
from weasyprint import HTML, CSS
W,H=int(sys.argv[1]),int(sys.argv[2])
import re
def wide(css):
    # WeasyPrint 不看宽高条件，这里按目标尺寸把该生效的 @media 段落拿出来补在后面
    out=''
    for m in re.finditer(r'@media\((min-width|max-height):(\d+)px\)\{((?:[^{}]*\{[^{}]*\})*)\}',css):
        if (m[1]=='min-width' and W>=int(m[2])) or (m[1]=='max-height' and H<=int(m[2])): out+=m[3]
    return out
for f in sys.argv[3:]:
    css=CSS(string=f'@page{{size:{W}px {H}px;margin:0}} html,body{{width:{W}px;height:{H}px}}')
    src=open(f+'.html').read(); src=src.replace('</head>','<style>'+wide(src)+'</style></head>')
    HTML(string=src,base_url='/').write_pdf(f+'.pdf',stylesheets=[css])
    subprocess.run(['pdftoppm','-r','144','-f','1','-l','1','-png','-singlefile',f+'.pdf',f],check=True)
