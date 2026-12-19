"""Build two unsigned .app test archives on any host. No extraction of Mac symlinks on Windows."""
import hashlib
import io
import json
from pathlib import Path
import plistlib
import stat
import subprocess
import sys
import urllib.request
import zipfile
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'
APP = DIST / 'mac-stage' / 'app'
ELECTRON = '45.8.2'
SUMS = {
    'arm64': '4b70082b29acbb746d1a0d4f20290ca7f988f2c07a29a2082b2b3b88bac79b1e',
    'x64': '5f24b6b10fdc4c40ca1ff4927cc4f7f29a3743f63230a4970d10c282f5b8ab2f',
}
CONTENTS = 'TuTu.app/Contents/'
RES = CONTENTS + 'Resources/'

def sha(file):
    with file.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()

def runtime(arch):
    file = DIST / 'mac-runtime' / f'electron-v{ELECTRON}-darwin-{arch}.zip'
    if not file.exists():
        file.parent.mkdir(parents=True, exist_ok=True)
        part = file.with_suffix('.part')
        urllib.request.urlretrieve(f'https://github.com/electron/electron/releases/download/v{ELECTRON}/{file.name}', part)
        if sha(part) != SUMS[arch]:
            raise ValueError('Electron checksum mismatch')
        part.replace(file)
    if sha(file) != SUMS[arch]:
        raise ValueError(f'Unexpected runtime {file}')
    return file

def icon():
    # Same source viewport as desktop/Build.ps1, packed as a native multi-resolution ICNS.
    img = Image.open(ROOT/'public/moon.jpg').crop((539,143,1061,665)).resize((864,864),Image.Resampling.LANCZOS)
    mask = Image.new('L',img.size)
    ImageDraw.Draw(mask).rounded_rectangle((0,0,863,863),190,fill=255)
    canvas = Image.new('RGBA',(1024,1024))
    canvas.paste(img,(80,80),mask)
    buf = io.BytesIO()
    canvas.save(buf,format='ICNS')
    return buf.getvalue()

def put(z, name, data):
    e = zipfile.ZipInfo(name)
    e.create_system = 3
    e.external_attr = (stat.S_IFREG | 0o644) << 16
    z.writestr(e,data,compress_type=zipfile.ZIP_DEFLATED)

def build(arch):
    version = json.loads((APP/'package.json').read_text())['version']
    out = DIST / f'TuTu-{version}-macOS-preview-{arch}.zip'
    with zipfile.ZipFile(runtime(arch)) as source, zipfile.ZipFile(out,'w') as target:
        for entry in source.infolist():
            if not entry.filename.startswith('Electron.app/'):
                if entry.filename in ('LICENSE','LICENSES.chromium.html'):
                    put(target,RES+'electron-licenses/'+entry.filename,source.read(entry))
                continue
            name = 'TuTu.app/'+entry.filename[len('Electron.app/'):]
            if name == RES+'default_app.asar':
                continue
            data = source.read(entry)
            if name == CONTENTS+'Info.plist':
                p = plistlib.loads(data)
                p.pop('ElectronAsarIntegrity',None)
                p.update(CFBundleIdentifier='com.komarif.tutu',CFBundleName='TuTu',CFBundleDisplayName='兔兔',
                         CFBundleShortVersionString=version,CFBundleVersion=version,
                         LSApplicationCategoryType='public.app-category.entertainment')
                data = plistlib.dumps(p)
            if name == RES+'electron.icns':
                data = icon()
            entry.filename = name
            entry.compress_type = zipfile.ZIP_DEFLATED
            target.writestr(entry,data,compresslevel=5)
        for path in sorted(APP.rglob('*')):
            if path.is_file():
                put(target,RES+'app/'+path.relative_to(APP).as_posix(),path.read_bytes())
    verify(out,arch)
    digest=sha(out)
    out.with_suffix('.zip.sha256').write_text(digest+'  '+out.name+'\n',encoding='ascii')
    print(out,digest,flush=True)

def verify(file,arch):
    with zipfile.ZipFile(file) as z:
        if z.testzip():
            raise ValueError('Bad ZIP entry')
        p=plistlib.loads(z.read(CONTENTS+'Info.plist'))
        exe=CONTENTS+'MacOS/'+p['CFBundleExecutable']
        assert p['CFBundleIdentifier']=='com.komarif.tutu'
        assert z.getinfo(exe).external_attr>>16 & 0o111
        assert z.read(exe)[:8] == bytes.fromhex('cffaedfe'+('0c' if arch=='arm64' else '07')+'000001')
        link=CONTENTS+'Frameworks/Electron Framework.framework/Versions/Current'
        assert stat.S_ISLNK(z.getinfo(link).external_attr>>16)
        assert z.read(link)==b'A'
        assert z.read(RES+'electron.icns')[:4]==b'icns'
        assert RES+'default_app.asar' not in z.namelist()
        for name in ['main.cjs','game-preload.cjs','public/index.html','public/moon.jpg','server.mjs','sync.mjs']:
            assert z.read(RES+'app/'+name)==(APP/name).read_bytes()
        for name in z.namelist():
            if name.startswith(RES+'app/'):
                assert not any(x in name for x in ['sqlite','cache/','Profile/','.xml','.mjlog','.env','.gz'])

if __name__=='__main__':
    subprocess.run(['node','macos/build.mjs'],cwd=ROOT,check=True)
    for a in sys.argv[1:] or SUMS:
        build(a)
