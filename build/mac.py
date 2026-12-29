"""Makes the Mac app on Windows: python build/mac.py <rcodesign.exe>   (after "npm run dist", whose files it takes over)

On a Mac "npm run dist:mac" does the same with electron-builder. Here the official Electron for the Mac is taken as it is,
our files and the Mac's native parts go in, everything is signed "ad hoc" (without a certificate: Apple Silicon starts nothing unsigned),
and it is written straight into a zip, because Windows cannot make the links a Mac app needs.
"""
import base64, hashlib, json, os, plistlib, re, shutil, struct, subprocess, sys, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST, WORK = ROOT / 'dist', ROOT / 'dist' / 'mac-work'
PKG = json.loads((ROOT / 'package.json').read_text('utf8'))
LOCK = json.loads((ROOT / 'package-lock.json').read_text('utf8'))['packages']
MODS = next(p / 'node_modules' for p in [ROOT, *ROOT.parents] if (p / 'node_modules' / 'electron').exists())
NAME, VERSION, APPID = PKG['build']['productName'], PKG['version'], PKG['build']['appId']
LANGS = {'en', 'ko', 'ja', 'es', 'fr', 'de', 'pt_BR'}
MIC = {
    'en': 'Gariki listens only while you talk with the AI about your screen.', 'ko': 'AI와 화면을 보며 이야기하는 동안에만 마이크를 사용합니다.',
    'ja': 'AIと画面について話している間だけマイクを使用します。', 'es': 'Gariki solo escucha mientras hablas con la IA sobre tu pantalla.',
    'fr': 'Gariki n’écoute que pendant que vous parlez de votre écran avec l’IA.', 'de': 'Gariki hört nur zu, während du mit der KI über deinen Bildschirm sprichst.',
    'pt_BR': 'O Gariki só ouve enquanto você fala com a IA sobre a sua tela.',
}


def node(code, *args):
    r = subprocess.run(['node', '--input-type=module', '-e', code, *map(str, args)], capture_output=True, text=True, encoding='utf8', cwd=ROOT)
    if r.returncode: sys.exit(r.stderr[-1500:])
    return r.stdout.strip()


def electron(arch):
    """The official zip, checked against the checksums that came with the electron package."""
    return node("""const [m, arch] = process.argv.slice(1), u = 'file:///' + m; const { createRequire } = await import('node:module'), r = createRequire(u + '/x.js');
const { downloadArtifact } = await import(u + '/@electron/get/dist/index.js'); console.log(await downloadArtifact({ version: r('electron/package.json').version, artifactName: 'electron', platform: 'darwin', arch, checksums: r('electron/checksums.json') }));""", MODS.as_posix(), arch)


def package(name, to):
    """One npm package, in the version and with the checksum of package-lock.json."""
    lock = LOCK[f'node_modules/{name}']
    out = subprocess.run(['npm.cmd' if os.name == 'nt' else 'npm', 'pack', f'{name}@{lock["version"]}', '--json', '--pack-destination', str(WORK)], capture_output=True, text=True, encoding='utf8', cwd=WORK)
    if out.returncode: sys.exit(out.stderr[-800:])
    file = WORK / (name.lstrip('@').replace('/', '-') + f'-{lock["version"]}.tgz')
    if 'sha512-' + base64.b64encode(hashlib.sha512(file.read_bytes()).digest()).decode() != lock['integrity']: sys.exit(f'{name}: wrong checksum')
    import tarfile
    with tarfile.open(file) as t:
        for m in t.getmembers():
            if m.isfile():
                p = to / Path(*Path(m.name).parts[1:]); p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes(t.extractfile(m).read())


def icns(png):
    """The pictures a Mac wants, on its grid: the shape takes 824 of 1024 pixels."""
    from io import BytesIO
    from PIL import Image
    big = Image.open(png).convert('RGBA'); base = Image.new('RGBA', (1024, 1024)); base.alpha_composite(big.resize((824, 824), Image.LANCZOS), (100, 100)); body = b''
    for kind, size in [(b'icp4', 16), (b'icp5', 32), (b'ic07', 128), (b'ic08', 256), (b'ic09', 512), (b'ic10', 1024), (b'ic11', 32), (b'ic12', 64), (b'ic13', 256), (b'ic14', 512)]:
        o = BytesIO(); base.resize((size, size), Image.LANCZOS).save(o, 'PNG'); body += kind + struct.pack('>I', len(o.getvalue()) + 8) + o.getvalue()
    return b'icns' + struct.pack('>I', len(body) + 8) + body


def make(arch, rcodesign):
    if arch not in ('arm64', 'x64'): sys.exit(f'{arch}: arm64 or x64')
    work = WORK / arch; shutil.rmtree(work, ignore_errors=True); work.mkdir(parents=True)
    links, modes, terms, app = {}, {}, {}, work / f'{NAME}.app'
    rename = lambda n: n.replace('Electron.app', f'{NAME}.app', 1).replace('Electron Helper', f'{NAME} Helper').replace('Contents/MacOS/Electron', f'Contents/MacOS/{NAME}')
    with zipfile.ZipFile(electron(arch)) as z:
        for i in z.infolist():
            n = rename(i.filename)
            if n in ('LICENSE', 'LICENSES.chromium.html'): terms['LICENSE.electron.txt' if n == 'LICENSE' else n] = z.read(i)  # Electron's own terms lie beside its app
            if not n.startswith(f'{NAME}.app/') or i.is_dir() or n.endswith(('/default_app.asar', '/electron.icns')): continue
            lang = re.search(r'/([\w-]+)\.lproj/', n)
            if lang and lang[1] not in LANGS: continue
            mode = i.external_attr >> 16
            if mode & 0xF000 == 0xA000: links[n] = z.read(i).decode(); continue
            p = work / n; p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes(z.read(i)); modes[n] = mode & 0o777
    res = app / 'Contents' / 'Resources'

    # Our own files: those of the Windows build, with the Mac's native parts in place of the Windows ones.
    src = work / 'app'
    node("""const [m, from, to] = process.argv.slice(1); const a = await import('file:///' + m + '/@electron/asar/lib/asar.js'); (a.extractAll ?? a.default.extractAll)(from, to);""", MODS.as_posix(), DIST / 'win-unpacked' / 'resources' / 'app.asar', src)
    for d in ['@koromix/koffi-win32-x64', 'sherpa-onnx-win-x64']: shutil.rmtree(src / 'node_modules' / d)
    for d in [f'@koromix/koffi-darwin-{arch}', f'sherpa-onnx-darwin-{arch}']: package(d, src / 'node_modules' / d)
    (src / 'build' / 'icon.ico').unlink(); (src / 'build').rmdir()
    head = node("""const [m, from, to] = process.argv.slice(1); const l = await import('file:///' + m + '/@electron/asar/lib/asar.js'), a = l.createPackageWithOptions ? l : l.default, { createHash } = await import('node:crypto');
await a.createPackageWithOptions(from, to, { unpack: '**/THIRD-PARTY.txt', unpackDir: '{node_modules/koffi,node_modules/@koromix,node_modules/sherpa-onnx-node,node_modules/sherpa-onnx-darwin-*}' }); console.log(createHash('sha256').update(a.getRawHeader(to).headerString).digest('hex'));""", MODS.as_posix(), src, res / 'app.asar')
    shutil.rmtree(src)

    shutil.copytree(ROOT / 'build' / 'voice', res / 'voice'); shutil.copy(ROOT / 'LICENSE', res / 'LICENSE.txt')
    for n, data in terms.items(): (res / n).write_bytes(data)
    (res / 'icon.icns').write_bytes(icns(ROOT / 'build' / 'icon.png'))
    for lang, text in MIC.items():
        d = res / f'{lang}.lproj'; d.mkdir(exist_ok=True); (d / 'InfoPlist.strings').write_text(f'"NSMicrophoneUsageDescription" = "{text}";\n', 'utf8')
    info = app / 'Contents' / 'Info.plist'; p = plistlib.loads(info.read_bytes())
    for k in ['NSAudioCaptureUsageDescription', 'NSBluetoothAlwaysUsageDescription', 'NSBluetoothPeripheralUsageDescription', 'NSCameraUsageDescription', 'NSAppTransportSecurity']: p.pop(k, None)
    p.update(CFBundleDisplayName=NAME, CFBundleName=NAME, CFBundleExecutable=NAME, CFBundleIconFile='icon.icns', CFBundleIdentifier=APPID, CFBundleShortVersionString=VERSION, CFBundleVersion=VERSION, CFBundleDevelopmentRegion='en',
             NSMicrophoneUsageDescription=MIC['en'], NSHumanReadableCopyright='Free to use, also for work. See LICENSE.txt.', ElectronAsarIntegrity={'Resources/app.asar': {'algorithm': 'SHA256', 'hash': head}})
    info.write_bytes(plistlib.dumps(p))
    for h in (app / 'Contents' / 'Frameworks').glob(f'{NAME} Helper*.app'):
        f = h / 'Contents' / 'Info.plist'; p = plistlib.loads(f.read_bytes()); kind = re.search(r'\((\w+)\)', h.stem)
        p.update(CFBundleName=h.stem, CFBundleDisplayName=h.stem, CFBundleExecutable=h.stem, CFBundleIdentifier=f'{APPID}.helper' + (f'.{kind[1]}' if kind else ''), CFBundleShortVersionString=VERSION, CFBundleVersion=VERSION)
        f.write_bytes(plistlib.dumps(p))

    # The same switches as in the Windows app.
    fuse, core = PKG['build']['electronFuses'], app / 'Contents/Frameworks/Electron Framework.framework/Versions/A/Electron Framework'
    bare = core.rename(work / 'core')  # by its real name the tool looks for it through a link
    node("""const [m, file, fuses] = process.argv.slice(1), f = await import('file:///' + m + '/@electron/fuses/dist/index.js'), o = JSON.parse(fuses), V = f.FuseV1Options;
await f.flipFuses(file, { version: f.FuseVersion.V1, [V.RunAsNode]: o.runAsNode, [V.EnableNodeOptionsEnvironmentVariable]: o.enableNodeOptionsEnvironmentVariable, [V.EnableNodeCliInspectArguments]: o.enableNodeCliInspectArguments, [V.OnlyLoadAppFromAsar]: o.onlyLoadAppFromAsar });""",
         MODS.as_posix(), bare, json.dumps(fuse))
    bare.rename(core)
    # From the inside to the outside. A framework is found through its links, so plain copies stand in for them while the app itself is signed.
    def sign(what, *more):
        r = subprocess.run([rcodesign, 'sign', *more, str(what)], capture_output=True, text=True, encoding='utf8')
        with open(work / 'sign.log', 'a', encoding='utf8') as log: log.write(r.stdout + r.stderr)
        if r.returncode: sys.exit((r.stdout + r.stderr)[-2500:])
    frames = app / 'Contents' / 'Frameworks'; stand = []
    for f in [*res.rglob('*.dylib'), *res.rglob('*.node'), *frames.glob('*.framework/Versions/A'), *frames.glob('*.app')]: sign(f)
    for f in frames.glob('*.framework'):
        (f / 'Resources').mkdir(); shutil.copy(f / 'Versions/A/Resources/Info.plist', f / 'Resources'); shutil.copy(f / 'Versions/A' / f.stem, f); stand += [f / 'Resources', f / f.stem]
    sign(app, '--shallow')
    for s in stand: shutil.rmtree(s) if s.is_dir() else s.unlink()

    out = DIST / f'{NAME}-{VERSION}-mac-{"apple-silicon" if arch == "arm64" else "intel"}.zip'; out.unlink(missing_ok=True)
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        def put(name, data, mode):
            i = zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0)); i.create_system = 3; i.external_attr = mode << 16; i.compress_type = zipfile.ZIP_DEFLATED; z.writestr(i, data)
        for f in sorted(app.rglob('*')):
            n = f.relative_to(work).as_posix()
            if f.is_dir(): put(n + '/', b'', 0o40755)
            else: put(n, f.read_bytes(), 0o100000 | (0o755 if modes.get(n) == 0o755 or f.suffix in ('.node', '.dylib') else 0o644))
        for n, to in links.items(): put(n, to.encode(), 0o120755)
        put('Read me first.html', (ROOT / 'build' / 'mac-guide.html').read_bytes(), 0o100644)
    print(out.name, out.stat().st_size, hashlib.sha256(out.read_bytes()).hexdigest())


if __name__ == '__main__':
    WORK.mkdir(parents=True, exist_ok=True)
    for a in sys.argv[2:] or ['arm64', 'x64']: make(a, sys.argv[1])
