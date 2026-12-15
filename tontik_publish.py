#!/usr/bin/env python3
import json
from pathlib import Path
names={"report":"tontik-report.json","learning":"tontik-learning.json","training":"tontik-training-report.json"}
payload={}
for key,filename in names.items():
    p=Path(filename)
    payload[key]=json.loads(p.read_text(encoding="utf-8")) if p.exists() else None
Path("tontik-data.js").write_text("window.TONTIK_DATA = "+json.dumps(payload,ensure_ascii=False,separators=(",",":"))+";\n",encoding="utf-8")
print("Tontik browser payload generated.")
