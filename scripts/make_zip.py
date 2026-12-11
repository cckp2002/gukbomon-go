"""제출용 zip 만들기.   실행:  python scripts/make_zip.py 학번 이름
결과: 프로젝트 폴더의 위 폴더에 '기말프로젝트_학번_이름.zip' 생성 (학습사진·zip·개발 도구 설정은 제외)
"""
import os, sys, zipfile

SKIP_DIRS = {'학습사진', '.claude', '.git', '__pycache__', 'node_modules'}
SKIP_FILES = {'CLAUDE2.md', '학습사진_제외목록.txt', 'Thumbs.db', '.DS_Store'}

def main():
    if len(sys.argv) != 3:
        print('사용법: python scripts/make_zip.py 학번 이름'); return 1
    sid, name = sys.argv[1], sys.argv[2]
    root = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
    out = os.path.join(os.path.dirname(root), f'기말프로젝트_{sid}_{name}.zip')
    n = 0
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        for dp, dns, fns in os.walk(root):
            dns[:] = [d for d in dns if d not in SKIP_DIRS]
            for f in fns:
                if f in SKIP_FILES or f.lower().endswith('.zip'): continue
                full = os.path.join(dp, f)
                z.write(full, os.path.join('gukbomon-go', os.path.relpath(full, root))); n += 1
    print(f'{n}개 파일 → {out}  ({os.path.getsize(out)/1024/1024:.1f}MB)')
    return 0

if __name__ == '__main__':
    sys.exit(main())
