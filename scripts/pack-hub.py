"""Build the Windows x64 source + portable release in a new empty staging tree."""
from hashlib import file_digest, sha256
from pathlib import Path
from shutil import copy2, copytree, ignore_patterns
from subprocess import run
from zipfile import ZipFile, ZIP_DEFLATED
from hub_models import install as install_models
import io
import sys

root = Path(__file__).resolve().parents[1]
kit = root / 'release/hub-kit'
out = root / 'release' / (sys.argv[1] if len(sys.argv) > 1 else 'portable')
if out.resolve().parent != (root / 'release').resolve():
    raise ValueError("choose a plain output directory name")
stage = out / 'StrongholdHub-Windows-x64'
hub = stage / 'StrongholdHub'
assistant = Path('Stronghold/Core/stronghold-protocol-assistant')
ai = Path('Stronghold/AI/arknights-stronghold-ai')
weights = {
    'models/local_solo2801.onnx': 'f25e35defad236320f40d2d82325abec729c9a9f3984a780bd7efdfc07c68b78',
    'models/best.onnx': 'a2e29589b6e928414f84080dd7065675d809eb337c69271a133459dfb9957eb9',
    'resource/base/model/ocr/det.onnx': 'decf4b48bc8c456ef33545f5aef53e9329ab2d137b7a1f2c81a38fc30ec2f317',
    'resource/base/model/ocr/rec.onnx': 'f9439bc49866e39c5403dd73f6807cf1d19800a0c25ef014b4786d39c6bc34e2',
    'resource/base/model/ocr/keys.txt': '769e7fa79bb297b5f18d8dbd149e364a45bc61f2b3f574e5ea836f0b261c23a6',
}


def verify(file, expected):
    with file.open('rb') as stream:
        if file_digest(stream, 'sha256').hexdigest() != expected:
            raise ValueError(f'Unexpected file: {file.name}')


def export(repo, ref, dest):
    raw = run(['git', 'archive', '--format=zip', ref], cwd=repo,
              check=True, capture_output=True).stdout
    with ZipFile(io.BytesIO(raw)) as archive:
        for name in archive.namelist():
            if name != 'stronghold_maa/bin/stronghold_cap.exe':
                archive.extract(name, dest)


def batch(name, lines):
    (stage / name).write_text('@echo off\nsetlocal\ncd /d "%~dp0StrongholdHub" || exit /b 1\n'
                              'set "ELECTRON_RUN_AS_NODE="\n' + lines + '\n',
                              encoding='ascii', newline='\r\n')


def build_launcher():
    obj = out / 'launcher.o'
    run(['windres', '--codepage=65001', 'native/hub-launcher/hub.rc', '-O', 'coff', '-o', obj],
        cwd=root, check=True)
    run(['gcc', '-std=c11', '-Wall', '-Wextra', '-municode', '-mwindows', '-Os', '-s', '-static',
         'native/hub-launcher/main.c', obj, '-o', stage / '卫戍终端.exe'], cwd=root, check=True)


def build_installer(files):
    exe = out / 'StrongholdHub-Setup-x64.exe'
    cleanup = out / 'installed-files.nsh'
    paths = [f.relative_to(stage) for f in files]
    dirs = {p for rel in paths for p in rel.parents if p.parts}
    # Avoid wildcard removal. User files created after installation must survive.
    with cleanup.open('x', encoding='utf-8-sig') as fp:
        for rel in paths:
            fp.write('Delete "$INSTDIR\\' + str(rel).replace('$', '$$') + '"\n')
        for rel in sorted(dirs, key=lambda p: (-len(p.parts), str(p))):
            fp.write('RMDir "$INSTDIR\\' + str(rel).replace('$', '$$') + '"\n')
    kib = sum(f.stat().st_size for f in files) // 1024
    limit = 246 - max(len(str(p)) for p in paths)
    compiler = kit / 'nsis/makensis.exe'
    run([compiler, '/V2', '/INPUTCHARSET', 'UTF8', f'/DPAYLOAD={stage}', f'/DOUTPUT={exe}',
         f'/DCLEANUP={cleanup}', f'/DKIB={kib}', f'/DMAXDIR={limit}', root / 'scripts/hub-installer.nsi'],
        cwd=kit / 'nsis', check=True)
    return exe


def assemble():
    out.mkdir(exist_ok=False)
    export(root, 'HEAD', hub)
    for component in ('workbench.zip', 'workbench.sha256'):
        copy2(root / 'release/coop-kit' / component, hub / component)
    verify(hub / 'workbench.zip', (hub / 'workbench.sha256').read_text().strip())
    export(root.parent / ai, '812fcbfd9e1719153bf7d0b659ef758d7c1c674b', stage / ai)
    export(root.parent / assistant, '7eb533387af674f66bd2ed94df4d30bd37c2b9e7', stage / assistant)
    install_models(root / 'release/coop-kit', stage / ai / 'stronghold_maa')
    for name, digest in weights.items():
        rel = ai / 'stronghold_maa' / name
        verify(root.parent / rel, digest)
        (stage / rel).parent.mkdir(parents=True, exist_ok=True)
        copy2(root.parent / rel, stage / rel)
    runtime = hub / 'runtime'
    verify(kit / 'python.zip', '4acbed6dd1c744b0376e3b1cf57ce906f9dc9e95e68824584c8099a63025a3c3')
    with ZipFile(kit / 'python.zip') as python:
        python.extractall(runtime)
    (runtime / 'python312._pth').write_text('python312.zip\n.\nLib/site-packages\n', encoding='ascii')
    # Isolated embedded Python, no machine-specific pip launchers or Android input binaries.
    site = runtime / 'Lib/site-packages'
    for item in (kit / 'site-packages').iterdir():
        if item.name in ('bin', 'MaaAgentBinary', '__pycache__'):
            continue
        if item.is_dir():
            copytree(item, site / item.name, ignore=ignore_patterns('__pycache__', '*.pyc'))
        else:
            copy2(item, site / item.name)
    for folder in ['node_modules/electron/dist', 'dist/ui']:
        copytree(root / folder, hub / folder)
    for ts in (hub / 'src').rglob('*.ts'):
        if not ts.name.endswith('.d.ts'):
            js = Path('dist') / ts.relative_to(hub / 'src').with_suffix('.js')
            (hub / js).parent.mkdir(parents=True, exist_ok=True)
            copy2(root / js, hub / js)
    (hub / 'bin').mkdir(exist_ok=True)
    for name in ['ak-cap.exe', 'ak-win.exe', 'ak-updater.exe']:
        copy2(root / 'bin' / name, hub / 'bin' / name)
    for package in ['preact', '@preact/signals', '@preact/signals-core',
                    'lucide-preact', 'echarts', 'zrender', 'tslib']:
        dest = hub / 'notices' / package
        dest.mkdir(parents=True)
        for file in (root / 'node_modules' / package).iterdir():
            if file.name.lower().startswith(('license', 'notice', 'copyright')):
                (copytree if file.is_dir() else copy2)(file, dest / file.name)
    batch('启动卫戍终端.cmd', r'start "" "node_modules\electron\dist\electron.exe" . --hub')
    batch('离线自检.cmd', r'''set "STRONGHOLD_TEST_NO_DEVICES=1"
set "HUB=%CD%"
"%HUB%\runtime\python.exe" -I -B -X utf8 "%HUB%\scripts\test-workbench.py" || goto failed
pushd "..\Stronghold\Core\stronghold-protocol-assistant" || goto failed
"%HUB%\runtime\python.exe" -B -s -X utf8 "%HUB%\scripts\test-hub-control.py" cycle || goto failed
"%HUB%\runtime\python.exe" -B -s -X utf8 "%HUB%\scripts\test-hub-trade.py" || goto failed
"%HUB%\runtime\python.exe" -B -s -X utf8 "%HUB%\scripts\test-hub-assistant.py" || goto failed
popd
pushd "..\Stronghold\AI\arknights-stronghold-ai\stronghold_maa" || goto failed
"%HUB%\runtime\python.exe" -B -s -X utf8 "%HUB%\scripts\test-hub-control.py" ai || goto failed
popd
echo PASS - offline checks only
pause
exit /b 0
:failed
echo FAILED
pause
exit /b 1''')
    copy2(hub / 'docs/PORTABLE.md', stage / '便携版说明.md')
    commit = run(['git', 'rev-parse', 'HEAD'], cwd=root, check=True,
                 capture_output=True, text=True).stdout.strip()
    (stage / 'SOURCE.txt').write_text('https://github.com/montongyu/StrongholdHub/tree/' + commit + '\n')
    setup = '--setup' in sys.argv[2:]
    if setup:
        build_launcher()
    files = [p for p in sorted(stage.rglob('*')) if p.is_file()]
    for file in files:
        rel = file.relative_to(stage)
        if rel.parts[:2] == ('StrongholdHub', 'records'):
            raise RuntimeError('Personal replays must stay outside the installer')
        if any(x in rel.parts for x in ['.git', 'local', '.venv', 'shots', 'logs', 'debug',
                                        'model_library', '__pycache__']) or file.name in ('.env', '.env.release'):
            raise RuntimeError(f'Unexpected path: {rel}')
    if setup:
        archive = build_installer(files)
    else:
        archive = stage.with_suffix('.zip')
        with ZipFile(archive, 'x', ZIP_DEFLATED, compresslevel=3) as z:
            for file in files:
                z.write(file, file.relative_to(out))
    with archive.open('rb') as fp:
        h = sha256()
        for block in iter(lambda: fp.read(1024 * 1024), b''):
            h.update(block)
    line = h.hexdigest() + '  ' + archive.name
    (out / 'SHA256SUMS.txt').write_text(line + '\n', encoding='ascii')
    print(line)


if __name__ == '__main__':
    assemble()
