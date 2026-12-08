#!/bin/bash
# Verify the downloaded SAM 3 bundle against its manifest and extract only the listed files.
set -euo pipefail
cd "$(dirname "$0")/../.."
Z=models/dl-sam3/sam3_vit_h.zip M=scripts/sam3/MANIFEST.json OUT=models/sam3
want=$(node -e "console.log(require('./$M').archive.sha256)")
got=$(sha256sum "$Z" | cut -d' ' -f1)
[ "$want" = "$got" ] || { echo "ARCHIVE CHECKSUM MISMATCH $got"; exit 1; }
echo "archive checksum ok"
# members in the archive must be exactly the manifest's (folders aside), with no odd paths
node -e "
const m=require('./$M').members.map(x=>x.path).sort();
const z=require('child_process').execSync('unzip -Z1 $Z').toString().trim().split('\n').filter(p=>!p.endsWith('/'));
const bad=z.filter(p=>p.includes('..')||p.startsWith('/')||/^[a-z]:/i.test(p));
const base=z.map(p=>p.split('/').pop()).sort();
if(bad.length||JSON.stringify(base)!==JSON.stringify(m)){console.log('UNEXPECTED MEMBERS',z);process.exit(1)}
console.log('members ok:',z.join(' '))"
mkdir -p "$OUT"
for p in $(node -e "require('./$M').members.forEach(x=>console.log(x.path))"); do
  member=$(unzip -Z1 "$Z" | grep -E "(^|/)$p\$" | head -1)
  unzip -o -j -q "$Z" "$member" -d "$OUT"
  want=$(node -e "console.log(require('./$M').members.find(x=>x.path==='$p').sha256)")
  got=$(sha256sum "$OUT/$p" | cut -d' ' -f1)
  [ "$want" = "$got" ] || { echo "FILE CHECKSUM MISMATCH $p"; exit 1; }
  echo "ok $p"
done
cp models/dl-sam3/LICENSE "$OUT/LICENSE"
cat "$OUT/config.yaml"
