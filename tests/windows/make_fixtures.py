"""Makes the small input files in tests/windows/fixtures.

Run once on a machine with ffmpeg (libx264, libx265), Pillow and reportlab:
    python tests/windows/make_fixtures.py
Every picture, film and document here is drawn by this script.
"""
import io
import struct
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw
from reportlab.lib.pagesizes import A4, landscape
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

HERE = Path(__file__).resolve().parent
OUT = HERE / 'fixtures'
ROOT = HERE.parents[1]
QUADS = [(220, 40, 40), (40, 180, 60), (40, 80, 220), (240, 220, 40)]  # top left, top right, bottom left, bottom right


def quads(w, h):
    img = Image.new('RGB', (w, h))
    d = ImageDraw.Draw(img)
    for i, c in enumerate(QUADS):
        x, y = (i % 2) * w // 2, (i // 2) * h // 2
        d.rectangle([x, y, x + w // 2, y + h // 2], fill=c)
    return img


def ffmpeg(*args, data=None):
    return subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', *args], input=data, stdout=subprocess.PIPE, check=True).stdout


def photo_with_gps():
    """A phone photo: stored lying down (640x480), orientation 6, so it is shown 480x640."""
    upright = quads(480, 640)
    stored = upright.transpose(Image.Transpose.ROTATE_90)
    ex = Image.Exif()
    ex[0x010F] = 'TestMaker'
    ex[0x0110] = 'TestPhone 9'
    ex[0x0112] = 6
    ex.get_ifd(0x8769)[0x9003] = '2026:05:04 03:02:01'
    gps = ex.get_ifd(0x8825)
    gps.update({1: 'N', 2: (37.0, 30.0, 0.0), 3: 'E', 4: (127.0, 0.0, 0.0)})
    stored.save(OUT / 'phone.jpg', quality=92, exif=ex)


def film():
    colours = ['red', 'lime', 'blue', 'yellow']
    src = []
    for c in colours:
        src += ['-f', 'lavfi', '-i', f'color=c={c}:s=640x360:r=30:d=1']
    join = ''.join(f'[{i}:v]' for i in range(4)) + 'concat=n=4:v=1[v]'
    ffmpeg(*src, '-filter_complex', join, '-map', '[v]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '30', '-movflags', '+faststart', str(OUT / 'film.mp4'))
    # a recording whose header holds no length, as browser recorders write it
    live = ffmpeg('-i', str(OUT / 'film.mp4'), '-c:v', 'libvpx', '-b:v', '200k', '-f', 'webm', 'pipe:1')
    (OUT / 'film-no-length.webm').write_bytes(live)


def box(kind, *parts, full=None):
    body = b''.join(parts)
    if full is not None:
        body = struct.pack('>I', full) + body
    return struct.pack('>I', len(body) + 8) + kind + body


def heic():
    w, h = 640, 480
    raw = io.BytesIO()
    quads(w, h).save(raw, 'PNG')
    stream = ffmpeg('-f', 'png_pipe', '-i', 'pipe:0', '-frames:v', '1', '-vf', 'scale=out_color_matrix=bt709:out_range=full,format=yuv420p',
                    '-c:v', 'libx265', '-x265-params', 'log-level=error:qp=10:range=full:colormatrix=bt709:info=0', '-f', 'hevc', 'pipe:1', data=raw.getvalue())
    nals = [n for n in stream.replace(b'\0\0\0\1', b'\0\0\1').split(b'\0\0\1') if n]
    kinds = {}
    for n in nals:
        kinds.setdefault((n[0] >> 1) & 0x3F, []).append(n)
    sps = kinds[33][0]
    rbsp = sps.replace(b'\0\0\3', b'\0\0')
    ptl = rbsp[3:15]  # general profile, compatibility, constraint and level
    hvcc = b'\1' + ptl + struct.pack('>HBBBBHB', 0xF000, 0xFC, 0xFD, 0xF8, 0xF8, 0, 0x0F) + bytes([3])
    for t in (32, 33, 34):
        hvcc += bytes([0x80 | t]) + struct.pack('>HH', 1, len(kinds[t][0])) + kinds[t][0]
    pic = b''.join(struct.pack('>I', len(n)) + n for t, ns in kinds.items() if t < 32 for n in ns)

    def meta(offset):
        return box(b'meta',
                   box(b'hdlr', struct.pack('>I4s12x', 0, b'pict'), b'\0', full=0),
                   box(b'pitm', struct.pack('>H', 1), full=0),
                   box(b'iloc', struct.pack('>HHHHHII', 0x4400, 1, 1, 0, 1, offset, len(pic)), full=0),
                   box(b'iinf', struct.pack('>H', 1), box(b'infe', struct.pack('>HH4s', 1, 0, b'hvc1'), b'\0', full=2 << 24), full=0),
                   box(b'iprp',
                       box(b'ipco', box(b'hvcC', hvcc), box(b'ispe', struct.pack('>II', w, h), full=0),
                           box(b'colr', b'nclx', struct.pack('>HHHB', 1, 13, 1, 0x80))),
                       box(b'ipma', struct.pack('>IHBBBB', 1, 1, 3, 0x81, 2, 3), full=0)),
                   full=0)

    ftyp = box(b'ftyp', b'heic', struct.pack('>I', 0), b'mif1heic')
    start = len(ftyp) + len(meta(0)) + 8
    (OUT / 'phone.heic').write_bytes(ftyp + meta(start) + box(b'mdat', pic))


def documents():
    pdfmetrics.registerFont(TTFont('Nanum', str(ROOT / 'vendor/fonts/NanumGothic-Regular.ttf')))
    for name, size, words in (('a.pdf', A4, ['가나다 첫째 쪽', '라마바 둘째 쪽', '사아자 셋째 쪽']),
                              ('b.pdf', landscape(A4), ['차카타 넷째 쪽', '파하하 다섯째 쪽'])):
        c = canvas.Canvas(str(OUT / name), pagesize=size, invariant=1)
        for w in words:
            c.setFont('Nanum', 40)
            c.drawString(72, 300, w)
            c.showPage()
        c.save()
    # older Korean documents: the font is not embedded and needs a predefined character map
    pdfmetrics.registerFont(UnicodeCIDFont('HYSMyeongJo-Medium'))
    c = canvas.Canvas(str(OUT / 'old-font.pdf'), pagesize=A4, invariant=1)
    c.setFont('HYSMyeongJo-Medium', 40)
    c.drawString(72, 300, '오래된 한글 문서')
    c.showPage()
    c.save()
    character_maps()


def character_maps():
    """PDFs that name a character map the page does not have, though everything visible can be drawn."""
    def write(name, fonts, text, extra):
        picture = quads(200, 150).tobytes()
        used = ' '.join(f'/F{i} {n} 0 R' for i, n in enumerate(fonts, 1))
        objects = [b'<< /Type /Catalog /Pages 2 0 R >>', b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
                   f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 400] /Contents 5 0 R /Resources << /XObject << /P 4 0 R >> /Font << {used} >> >> >>'.encode(),
                   stream('/Type /XObject /Subtype /Image /Width 200 /Height 150 /ColorSpace /DeviceRGB /BitsPerComponent 8', picture),
                   stream('', b'q 400 0 0 300 0 100 cm /P Do Q ' + text)] + extra
        out, at = b'%PDF-1.5\n', []
        for i, body in enumerate(objects, 1):
            at.append(len(out))
            out += b'%d 0 obj\n' % i + body + b'\nendobj\n'
        table = b''.join(b'%010d 00000 n \n' % n for n in at)
        end = b'trailer << /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n' % (len(at) + 1, len(out))
        (OUT / name).write_bytes(out + b'xref\n0 %d\n0000000000 65535 f \n' % (len(at) + 1) + table + end)

    def stream(entries, data):
        return f'<< {entries} /Length {len(data)} >>\nstream\n'.encode() + data + b'\nendstream'

    def font(name, encoding, ordering, first, more=''):
        return [f'<< /Type /Font /Subtype /Type0 /BaseFont /{name} /Encoding /{encoding} /DescendantFonts [{first + 1} 0 R] {more} >>'.encode(),
                f'<< /Type /Font /Subtype /CIDFontType2 /BaseFont /{name} /CIDSystemInfo << /Registry (Adobe) /Ordering ({ordering}) /Supplement 0 >> /DW 1000 /CIDToGIDMap /Identity /FontDescriptor {first + 2} 0 R >>'.encode()]

    about = '<< /Type /FontDescriptor /FontName /%s /Flags 4 /FontBBox [0 -200 1000 900] /ItalicAngle 0 /Ascent 800 /Descent -200 /CapHeight 700 /StemV 80 %s >>'
    # a scan with an invisible text layer (render mode 3) in Korean fonts that are not embedded
    layer, extra = b'BT 3 Tr ', []
    for i, encoding in enumerate(('KSCms-UHC-H', 'UniKS-UCS2-H', 'Identity-H'), 1):
        layer += b'/F%d 40 Tf 1 0 0 1 40 %d Tm <b1e8b1e8> Tj ' % (i, 60 * i)
        extra += font('Dotum', encoding, 'Korea1', 3 * i + 3) + [(about % ('Dotum', '')).encode()]
    write('scan-hidden-text.pdf', (6, 9, 12), layer + b'ET', extra)
    # an embedded font that draws by itself; only its ToUnicode stream builds on a character map
    data = TTFont('Sub', str(ROOT / 'vendor/fonts/NanumGothic-Regular.ttf')).face.makeSubset([0x20, *map(ord, '한글')])
    names = b'begincmap\n/Adobe-Korea1-UCS2 usecmap\n1 begincodespacerange\n<0000> <ffff>\nendcodespacerange\n2 beginbfchar\n<0001> <d55c>\n<0002> <ae00>\nendbfchar\nendcmap'
    write('own-glyphs.pdf', (6,), b'BT /F1 60 Tf 40 25 Td <00010002> Tj ET',
          font('Sub', 'Identity-H', 'Identity', 6, '/ToUnicode 10 0 R') + [(about % ('Sub', '/FontFile2 9 0 R')).encode(), stream(f'/Length1 {len(data)}', data), stream('', names)])


if __name__ == '__main__':
    OUT.mkdir(exist_ok=True)
    photo_with_gps()
    film()
    heic()
    documents()
    for p in sorted(OUT.iterdir()):
        print(p.name, p.stat().st_size)
