"""Checks a finished Mac zip without a Mac: python build/mac_check.py dist/Gariki-1.0.0-mac-*.zip
Every signature is worked out again from the bytes, so a file that was changed after signing ("Gariki is damaged") is found here.
"""
import hashlib, json, plistlib, posixpath, re, struct, sys, zipfile

MAGIC, bad = b'\xcf\xfa\xed\xfe', []


def fail(*a): bad.append(a); print('  WRONG', *a)


def signature(data):
    """The code directories of a program: [(hash type, cdhash, special slots, flags, identifier)]. Checks every page on the way."""
    o, at = 32, None
    for _ in range(struct.unpack('<I', data[16:20])[0]):
        cmd, size = struct.unpack('<2I', data[o:o + 8])
        if cmd == 0x1D: at = struct.unpack('<2I', data[o + 8:o + 16])
        o += size
    if not at: return None
    blob = data[at[0]:at[0] + at[1]]; out = []
    for i in range(struct.unpack('>I', blob[8:12])[0]):
        kind, off = struct.unpack('>2I', blob[12 + 8 * i:20 + 8 * i])
        if kind != 0 and not 0x1000 <= kind < 0x1005: continue
        size = struct.unpack('>I', blob[off + 4:off + 8])[0]; cd = blob[off:off + size]
        flags, hashes, ident, special, pages, limit = struct.unpack('>6I', cd[12:36]); width, algo, _, shift = cd[36:40]
        h = {1: hashlib.sha1, 2: hashlib.sha256}[algo]; page = 1 << shift
        for n in range(pages):
            if h(data[n * page:min((n + 1) * page, limit)]).digest() != cd[hashes + n * width:hashes + (n + 1) * width]: fail('page', n); break
        out.append((algo, hashlib.new({1: 'sha1', 2: 'sha256'}[algo], cd).digest()[:20], {k: cd[hashes - k * width:hashes - (k - 1) * width] for k in range(1, special + 1)}, flags, cd[ident:].split(b'\0')[0].decode()))
    return out


def commands(data):
    """(the oldest macOS it runs on, the libraries it wants, where it looks for them)"""
    o, least, libs, rpaths = 32, (0, 0), [], []
    for _ in range(struct.unpack('<I', data[16:20])[0]):
        cmd, size = struct.unpack('<2I', data[o:o + 8]); text = lambda: data[o + struct.unpack('<I', data[o + 8:o + 12])[0]:o + size].split(b'\0')[0].decode()
        if cmd in (0x32, 0x24): v = struct.unpack('<I', data[o + (12 if cmd == 0x32 else 8):][:4])[0]; least = (v >> 16, v >> 8 & 255)
        elif cmd in (0xC, 0x80000018): libs.append(text())
        elif cmd == 0x8000001C: rpaths.append(text())
        o += size
    return least, libs, rpaths


def check(path):
    z = zipfile.ZipFile(path); files, links, modes = {}, {}, {}
    for i in z.infolist():
        m = i.external_attr >> 16
        if m & 0xF000 == 0xA000: links[i.filename] = z.read(i).decode()
        elif not i.is_dir(): files[i.filename] = z.read(i); modes[i.filename] = m & 0o777
    if b'const GUIDE' not in files.pop('Read me first.html', b''): fail('no guide')
    app = next(iter(files)).split('/')[0]; print(path, app, len(files), 'files', len(links), 'links')
    for n, to in links.items():
        real = posixpath.normpath(posixpath.join(posixpath.dirname(n), to))
        for _ in range(9): real = next((posixpath.normpath(posixpath.join(posixpath.dirname(k), v)) + real[len(k):] for k, v in links.items() if real == k or real.startswith(k + '/')), real)
        if not any(f == real or f.startswith(real + '/') for f in files): fail('link to nothing', n, to)
    for f in sorted({n.split('.framework/')[0] for n in files if '.framework/' in n}):
        if not {f'{f}.framework/{x}' for x in ('Versions/Current', 'Resources', posixpath.basename(f))} <= set(links): fail('links of the framework', f)
    if not any(n.endswith('/Contents/Resources/voice/voice.bin') for n in files): fail('no voice')
    for n in ('LICENSE.txt', 'LICENSE.electron.txt', 'LICENSES.chromium.html'):
        if not files.get(f'{app}/Contents/Resources/{n}'): fail('no license', n)
    machos = {n: signature(d) for n, d in files.items() if d[:4] == MAGIC}
    for n, s in machos.items():
        if not s: fail('not signed', n)
        if modes[n] & 0o111 != 0o111: fail('may not run', n)
    bundles = sorted((n[:-len('/_CodeSignature/CodeResources')] for n in files if n.endswith('/_CodeSignature/CodeResources')), key=len, reverse=True)
    want = [f'{app}/Contents'] + sorted({m[0] for n in files if (m := re.match(rf'{app}/Contents/Frameworks/[^/]+\.framework/Versions/A|{app}/Contents/Frameworks/[^/]+\.app/Contents', n))})
    if sorted(bundles) != sorted(want): fail('bundles', set(want) ^ set(bundles))
    main = {}
    for b in bundles:
        info = next(p for p in (f'{b}/Info.plist', f'{b}/Resources/Info.plist') if p in files); exe = plistlib.loads(files[info])['CFBundleExecutable']
        main[b] = f'{b}/MacOS/{exe}' if b.endswith('/Contents') else f'{b}/{exe}'
        for algo, _, slots, flags, ident in machos[main[b]]:
            h = {1: hashlib.sha1, 2: hashlib.sha256}[algo]
            if slots[1] != h(files[info]).digest(): fail('Info.plist', b)
            if slots[3] != h(files[f'{b}/_CodeSignature/CodeResources']).digest(): fail('CodeResources', b)
            if not flags & 2: fail('not ad hoc', b)
        seal = plistlib.loads(files[f'{b}/_CodeSignature/CodeResources'])['files2']; left = {n[len(b) + 1:] for n in [*files, *links] if n.startswith(b + '/')}
        for n, s in seal.items():
            if isinstance(s, dict) and 'cdhash' in s:
                f = f'{b}/{n}'; inner = f'{f}/Versions/A' if f.endswith('.framework') else f'{f}/Contents'
                if s['cdhash'] not in [x[1] for x in machos[main.get(inner, f)]]: fail('cdhash', n)
                left = {x for x in left if x != n and not x.startswith(n + '/')}
            elif isinstance(s, dict) and 'symlink' in s:
                if links.get(f'{b}/{n}') != s['symlink']: fail('symlink', n)
                left.discard(n)
            else:
                d = files.get(f'{b}/{n}')
                if d is None: fail('missing', n)
                elif (s['hash2'] if isinstance(s, dict) else s) != hashlib.sha256(d).digest(): fail('changed', n)
                left.discard(n)
        left -= {'_CodeSignature/CodeResources', 'Info.plist', 'PkgInfo', main[b][len(b) + 1:]}
        if left: fail('not sealed', b, sorted(left)[:8])
        print('  ok' if not bad else '  --', b[len(app):], len(seal), 'sealed', machos[main[b]][-1][4])
    # The app's own package: the checksum in Info.plist, and every file that lies next to it.
    info, asar = plistlib.loads(files[f'{app}/Contents/Info.plist']), files[f'{app}/Contents/Resources/app.asar']; head = asar[16:16 + struct.unpack('<I', asar[12:16])[0]]
    if info['ElectronAsarIntegrity']['Resources/app.asar']['hash'] != hashlib.sha256(head).hexdigest(): fail('asar checksum')
    def walk(d, at=''):
        for k, v in d['files'].items():
            if 'files' in v: yield from walk(v, f'{at}{k}/')
            else: yield at + k, v
    inside = dict(walk(json.loads(head))); out = {n for n, v in inside.items() if v.get('unpacked')}; near = f'{app}/Contents/Resources/app.asar.unpacked/'
    if out != {n[len(near):] for n in files if n.startswith(near)}: fail('unpacked files')
    for n in out:
        if n.endswith(('.node', '.dylib')) is False and len(files[near + n]) != inside[n]['size']: fail('size', n)
    if [n for n in inside if 'koffi-win32' in n or 'onnx-win-x64' in n or n.endswith(('.dll', '.exe'))]: fail('Windows files inside')
    natives = sorted(n for n in out if n.endswith(('.node', '.dylib'))); cpu = {struct.unpack('<I', files[n][4:8])[0] for n in machos}
    print('  native', natives, 'cpu', {hex(c) for c in cpu}, '| min', info['LSMinimumSystemVersion'], info['CFBundleIdentifier'], info['CFBundleShortVersionString'])
    name = re.search(r'-(apple-silicon|arm64|intel|x64)\.zip$', path)
    if not name: return fail('name', path)
    arm = name[1] in ('apple-silicon', 'arm64'); have = {0x100000C if arm else 0x1000007}
    if cpu != have: fail('wrong processor for this name', cpu)
    for need in ('koffi.node', 'sherpa-onnx.node', 'libsherpa-onnx-c-api.dylib', 'libonnxruntime.dylib'):
        if not any(n.endswith('/' + need) and ('arm64' if arm else 'x64') in n and near + n in machos for n in natives): fail('missing', need)
    low = tuple(map(int, info['LSMinimumSystemVersion'].split('.')))
    for n in machos:
        least, libs, rpaths = commands(files[n])
        if least > low: fail('needs a newer macOS', n, least)
        if n.startswith(near):
            for l in libs:
                if l.startswith(('/usr/lib/', '/System/')): continue
                spots = [l.replace('@loader_path', posixpath.dirname(n))] if not l.startswith('@rpath') else [l.replace('@rpath', r.replace('@loader_path', posixpath.dirname(n))) for r in rpaths]
                if not any(posixpath.normpath(s) in files for s in spots) and posixpath.basename(l) != posixpath.basename(n): fail('library not found', n, l, rpaths)


if not sys.argv[1:]: sys.exit('Which zip?')
for p in sys.argv[1:]: check(p)
print('ALL RIGHT' if not bad else f'{len(bad)} WRONG'); sys.exit(bool(bad))
