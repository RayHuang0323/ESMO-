"""Admit only a reviewed source snapshot and its approved static ZIP."""
import argparse
import base64
from datetime import datetime, timedelta, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import struct
import subprocess
import tempfile
import zipfile

OVERLAY = {
    '.github/workflows/deploy.yml',
    '.github/workflows/publish-approved-pages.yml', '.github/workflows/validate-public-release.yml',
    'pages-release/approval.json',
    'pages-release/site-manifest.json', 'pages-release/restricted-sha256.json',
    'pages-release/README.md', 'tools/pages-release/verify.py',
    'tools/pages-release/route.py', 'tools/pages-release/check_channel.py',
}
GATES = {
    'build', 'v38-activation', 'v38-battle-view', 'v38-browser', 'v38-core', 'v38-cs-flow', 'v38-cs-replay-cancel',
    'v38-cs-unit', 'v38-extra', 'v38-fixes', 'v38-fixes-browser', 'v38-formal-carryover', 'v38-golden-v21a',
    'v38-goldens', 'v38-increments', 'v38-integration-contract', 'v38-live-setup', 'v38-local', 'v38-management',
    'v38-package', 'v38-portraits-private', 'v38-premium-cues', 'v38-production', 'v38-production-deps', 'v38-public',
    'v38-regression', 'v38-replay-capacity', 'v38-save', 'v38-shared', 'v38-td105-public-part',
    'v38-td167-rollback-cs', 'v38-td167-rollback-match', 'v38-td167-rollback-season', 'v38-td167-slow-entry',
    'v38-td98',
}
SAFE_EXTENSIONS = {'css','glb','html','jpg','js','json','md','mp3','ogg','png','svg','wav'}
BLOCKED = {'_hero-combat','heroes','owner4g','debug','artifacts','node_modules','owner-review.html'}
WINDOWS_DEVICES = {'con','prn','aux','nul'} | {f'{kind}{n}' for kind in ('com','lpt') for n in range(1,10)}
TEXT = {'css','html','js','json','md','svg'}
SENSITIVE = re.compile(
    rb'sb_(?:secret|publishable)_[a-z0-9_-]{12,}|'
    rb'https?://[a-z0-9-]+\.supabase\.(?:co|in|net)\b|'
    rb'-----BEGIN [A-Z ]*PRIVATE KEY-----|'
    rb'[a-z]:[/\\](?:users|esmo-local-qa|onedrive)[/\\]', re.I,
)
JWT = re.compile(rb'eyJ[A-Za-z0-9_-]{8,}\.(eyJ[A-Za-z0-9_-]{8,})\.[A-Za-z0-9_-]{12,}')
LIMIT = 250 * 1024 * 1024


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def sha_file(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def digest(value, length):
    return isinstance(value, str) and re.fullmatch(f'[a-f0-9]{{{length}}}', value) is not None


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, 'duplicate JSON key')
        result[key] = value
    return result


def read_json(data):
    return json.loads(data, object_pairs_hook=unique_object)


def date(value):
    moment = datetime.fromisoformat(value)
    require(moment.tzinfo is not None, 'timestamp without timezone')
    return moment


def source_tree(raw):
    first = raw.split(b'\n', 1)[0].decode('ascii')
    require(first.startswith('tree ') and digest(first[5:], 40), 'invalid public source tree')
    return first[5:]


def validate_policy(policy, now):
    require(policy['schema'] == 'esmo.pages-release.v1', 'unknown approval schema')
    require(policy['scope'] == 'desktop-public-static-local-save', 'unsupported release scope')
    for item in ('integrationSha', 'publicSourceSha', 'baseMain'):
        require(digest(policy[item], 40), f'invalid {item}')
    raw = base64.b64decode(policy['publicSourceCommit'], validate=True)
    git_sha = hashlib.sha1(f'commit {len(raw)}\0'.encode() + raw).hexdigest()
    require(git_sha == policy['publicSourceSha'], 'public source commit mismatch')
    source_tree(raw)
    require(not any(line.startswith(b'parent ') for line in raw.split(b'\n\n', 1)[0].splitlines()),
            'public source must be a root snapshot')
    require(re.fullmatch(r'fi-v[0-9]+(?:[.-][a-z0-9]+)*-public', policy['tag']), 'invalid release tag')
    require(policy['asset'] == 'ESMO-public-dist.zip', 'unsupported release asset name')
    require(0 < policy['zipBytes'] <= LIMIT and 0 < policy['files'] <= 4000, 'invalid package size')
    for key in ('zipSha256','manifestSha256','restrictedSha256','assertLogSha256'):
        require(digest(policy[key], 64), f'invalid {key}')
    checked = date(policy['assertedAt'])
    require(checked <= now, 'assert timestamp is in the future')
    receipts = policy['receipts']
    require(len(receipts) == len(GATES) and {r['gate'] for r in receipts} == GATES, 'wrong release receipt set')
    for receipt in receipts:
        gate = receipt['gate']
        require(receipt['status'] == 'PASS' and receipt['targetSha'] == policy['integrationSha'], f'uncertified receipt {gate}')
        require(digest(receipt['rawSha256'], 64) and digest(receipt['digest'], 64), f'invalid receipt digest {gate}')
        finished = date(receipt['finishedAt'])
        require(finished <= checked, f'receipt newer than assert {gate}')
        lifetime = timedelta(hours=72 if gate == 'build' else 24)
        require(date(receipt['expiresAt']) == finished + lifetime and now < finished + lifetime,
                f'expired or invalid receipt {gate}')


def git(root, *args, env=None):
    return subprocess.check_output(['git', *args], cwd=root, env=env)


def verify_source(root, policy, head):
    require(digest(head, 40) and git(root,'rev-parse','HEAD').decode().strip() == head, 'checkout drift')
    require(not git(root,'status','--porcelain','--untracked-files=normal').strip(), 'checkout is dirty')
    paths = git(root,'ls-tree','-rz','--name-only',head).decode().rstrip('\0').split('\0')
    overlay = {p for p in paths if p.startswith(('.github/','pages-release/','tools/pages-release/'))}
    require(overlay == OVERLAY, 'unexpected or missing deployment files')
    require(sha_file(root / '.github/workflows/deploy.yml') ==
            'e1347562197e1e935aadb818672f42bb2c290e36dcf7ac2ca7bcf22227ef84ba',
            'retired workflow marker differs from approved inert bytes')
    with tempfile.TemporaryDirectory() as temp:
        env = {**os.environ, 'GIT_INDEX_FILE': str(Path(temp)/'index')}
        git(root,'read-tree',head,env=env)
        git(root,'update-index','--force-remove','--',*sorted(OVERLAY),env=env)
        projected = git(root,'write-tree',env=env).decode().strip()
    require(projected == source_tree(base64.b64decode(policy['publicSourceCommit'])),
            'main source differs from the approved public root')


# Only the two reviewed static paintings. No wildcard WebP admission.
CS_COVERS = {
    'cs-venues-111.webp': '51c235e518c0fbee4a6097887deef3feb237b7dac30926fdc08513016607de9f',
    'cs-arena-111.webp': 'fb95f0e79c7adf5b18ae3a5658e4c7d92cff9feabd5081eef597fd59c46096f4',
}


def accepted_path(path):
    parts = path.split('/')
    require(all(re.fullmatch(r'[a-zA-Z0-9_+.,() -]+', p) and not p.startswith('.') and
                not p.endswith((' ', '.')) and p.casefold() not in BLOCKED and p.split('.',1)[0].casefold() not in WINDOWS_DEVICES for p in parts),
            'blocked asset path')
    extension = path.rsplit('.', 1)[-1]
    require(extension in SAFE_EXTENSIONS or path in CS_COVERS, 'unsupported public file type')
    return extension


def check_payload(extension, data, hashed, restricted):
    require(hashed not in restricted, 'restricted asset digest')
    if extension in TEXT:
        require(not SENSITIVE.search(data), 'private path or configured credential in public payload')
        for token in JWT.finditer(data):
            body = token[1]
            try:
                payload = json.loads(base64.urlsafe_b64decode(body + b'=' * (-len(body) % 4)))
            except (ValueError, UnicodeDecodeError):
                continue
            require(not isinstance(payload, dict) or payload.get('role') not in {'service_role', 'anon'},
                    'Supabase JWT in local-save release')
    if extension == 'glb':
        require(len(data) >= 20 and struct.unpack_from('<III', data) == (0x46546c67, 2, len(data)), 'invalid GLB')
        chunks, offset = {}, 12
        while offset < len(data):
            size, kind = struct.unpack_from('<II', data, offset)
            offset += 8
            require(kind not in chunks and offset + size <= len(data), 'invalid GLB chunk')
            chunks[kind] = data[offset:offset + size]
            offset += size
        model = read_json(chunks[0x4e4f534a])
        require(all('uri' not in item for item in model.get('buffers', [])), 'external GLB buffer')
        for image in model.get('images', []):
            require('uri' not in image and 'bufferView' in image, 'external GLB image')
            view = model['bufferViews'][image['bufferView']]
            start, size = view.get('byteOffset', 0), view['byteLength']
            blob = chunks[0x004e4942]
            require(view.get('buffer', 0) == 0 and 0 <= start < start + size <= len(blob), 'invalid GLB image range')
            require(sha(blob[start:start + size]) not in restricted, 'restricted embedded image digest')


def verify_zip(archive, manifest_bytes, deny_bytes, policy, site=None):
    require(archive.stat().st_size == policy['zipBytes'] and sha_file(archive) == policy['zipSha256'], 'ZIP SHA-256 or size mismatch')
    require(sha(manifest_bytes) == policy['manifestSha256'], 'site manifest digest mismatch')
    require(sha(deny_bytes) == policy['restrictedSha256'], 'restricted digest list mismatch')
    manifest, deny = read_json(manifest_bytes), read_json(deny_bytes)
    require(isinstance(deny, list) and deny and all(digest(x, 64) for x in deny), 'invalid restricted digest list')
    restricted = set(deny)
    require(isinstance(manifest, dict) and len(manifest) == policy['files'] and 'index.html' in manifest, 'invalid site manifest')
    with zipfile.ZipFile(archive) as package:
        entries = package.infolist()
        paths = {entry.filename for entry in entries}
        require(len(entries) == len(paths) == len({p.casefold() for p in paths}) and paths == set(manifest),
                'ZIP has missing, additional or colliding names')
        require(sum(entry.file_size for entry in entries) <= LIMIT, 'ZIP expands beyond policy limit')
        for entry in entries:
            extension = accepted_path(entry.filename)
            require(entry.orig_filename == entry.filename and not entry.is_dir() and stat.S_IFMT(entry.external_attr >> 16) in (0, stat.S_IFREG)
                    and not entry.flag_bits & 1 and entry.file_size <= 64 * 1024 * 1024,
                    'non-regular or unreadable ZIP member')
            data = package.read(entry)
            hashed = sha(data)
            require(hashed == manifest[entry.filename], 'ZIP member differs from manifest')
            if extension == 'webp':
                require(CS_COVERS.get(entry.filename) == hashed, 'unreviewed CS cover')
            check_payload(extension, data, hashed, restricted)
        if site is not None:
            site.mkdir(exist_ok=False)
            for entry in entries:
                dest = site.joinpath(*entry.filename.split('/'))
                dest.parent.mkdir(parents=True, exist_ok=True)
                with dest.open('xb') as stream:
                    stream.write(package.read(entry))
    return len(paths)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--head', required=True)
    parser.add_argument('--zip', type=Path)
    parser.add_argument('--site', type=Path)
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[2]
    folder = root / 'pages-release'
    policy = read_json((folder/'approval.json').read_bytes())
    validate_policy(policy, datetime.now(timezone.utc))
    verify_source(root, policy, args.head)
    require(args.zip is not None or args.site is None, 'site output requires a ZIP')
    if args.zip:
        count = verify_zip(args.zip, (folder/'site-manifest.json').read_bytes(),
                           (folder/'restricted-sha256.json').read_bytes(), policy, args.site)
        print(f'PAGES_ARTIFACT RESULT=PASS files={count} sha256={policy["zipSha256"]}')
    print(f'PAGES_APPROVAL RESULT=PASS main={args.head} source={policy["publicSourceSha"]}')


if __name__ == '__main__':
    main()
