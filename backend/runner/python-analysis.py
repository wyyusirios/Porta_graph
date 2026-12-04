import ast, json, os, sys

files, errors, imports = [], [], []
limited = False
for directory, children, names in os.walk('/work'):
    children[:] = sorted(n for n in children if n not in ('.git', 'node_modules', 'vendor', 'dist', 'build', 'target', 'coverage', '.next', '__pycache__', '.venv', 'venv'))
    for name in sorted(names):
        if not name.endswith('.py'):
            continue
        file = os.path.join(directory, name)
        relative = os.path.relpath(file, '/work').replace(os.sep, '/')
        if len(files) >= 5000 or os.path.getsize(file) > 1048576:
            limited = True
            continue
        try:
            with open(file, 'r', encoding='utf-8-sig') as source:
                tree = ast.parse(source.read(), filename=relative)
            files.append(relative)
            for node in ast.walk(tree):
                if len(imports) >= 10000:
                    limited = True
                    break
                if isinstance(node, ast.Import):
                    for alias in node.names:
                        imports.append({'file': relative, 'line': node.lineno, 'module': alias.name[:200], 'level': 0})
                elif isinstance(node, ast.ImportFrom):
                    imports.append({'file': relative, 'line': node.lineno, 'module': (node.module or '')[:200], 'level': node.level})
        except SyntaxError as error:
            files.append(relative)
            if len(errors) < 100:
                errors.append({'file': relative, 'line': error.lineno, 'message': str(error.msg)[:400]})
            else:
                limited = True
        except (UnicodeError, RecursionError, MemoryError, OSError):
            limited = True
print(json.dumps({'files': files, 'errors': errors, 'imports': imports, 'partial': limited, 'python': '.'.join(map(str, sys.version_info[:3]))}))
