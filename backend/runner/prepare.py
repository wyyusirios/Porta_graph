import os, tarfile, json
from pathlib import PurePosixPath

# Never extract archives on the application host. Only regular files are copied.
count = size = skipped = 0
with tarfile.open('/input/source.tgz', 'r:gz') as archive:
    for item in archive:
        parts = PurePosixPath(item.name).parts[1:]
        if not item.isfile() or not parts or any(p in ('..', '.', '.git', 'node_modules') for p in parts):
            skipped += 1
            continue
        if any(p.startswith('.npm') or p in ('.yarnrc', '.yarnrc.yml', '.pnpmfile.cjs') for p in parts):
            skipped += 1
            continue
        if item.size > 5 * 1024 * 1024 or count >= 10000 or size + item.size > 150 * 1024 * 1024:
            raise RuntimeError('Repository exceeds execution limits')
        destination = os.path.join('/work', *parts)
        if not os.path.abspath(destination).startswith('/work/'):
            raise RuntimeError('Invalid archive path')
        os.makedirs(os.path.dirname(destination), exist_ok=True)
        with archive.extractfile(item) as source, open(destination, 'wb') as target:
            remaining = item.size
            while remaining:
                chunk = source.read(min(65536, remaining))
                if not chunk:
                    raise RuntimeError('Truncated archive')
                target.write(chunk)
                remaining -= len(chunk)
        os.chmod(destination, 0o755 if item.mode & 0o111 else 0o644)
        count += 1
        size += item.size
print(json.dumps({'files': count, 'bytes': size, 'skipped': skipped}))
