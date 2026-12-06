import sys, subprocess, glob, os
d, out, *groups = sys.argv[1:]
files = []
for g in groups:
    files += sorted(glob.glob(f"{d}/{g}-*.png"), key=lambda f: float(f.rsplit('-',1)[1][:-4]))
cols = 3
n = len(files)
cmd = ['ffmpeg','-y','-v','error']
for f in files: cmd += ['-i', f]
layout = '|'.join(f"{(i%cols)*960}_{(i//cols)*540}" for i in range(n))
cmd += ['-filter_complex', f"xstack=inputs={n}:layout={layout}", '-frames:v','1', out]
subprocess.run(cmd, check=True)
print(out, n)
