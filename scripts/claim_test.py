"""End-to-end Proof Pays claim test against the API and deployed Sepolia contracts.

Creates a test student meeting the target milestone, issues a credential, generates a Groth16
proof via packages/zk, then exercises POST /v2/pay/claim for:
  1) Wrong payout address -> expects InvalidProof (HTTP 400)
  2) Real payout address  -> expects payout + tx hash (HTTP 200)
  3) Replay of same proof -> expects AlreadyPaid (HTTP 400)
Finally queries the ProofPays contract via RPC (cast-style output) to verify
nullifierUsed(nullifier) == true and milestone budget decreased by amount.

Never prints private keys, bearer tokens, or holder secrets.

Usage:
    python scripts/claim_test.py --api-url https://disha-pa6e.onrender.com --join-code <CODE>
    python scripts/claim_test.py --api-url http://127.0.0.1:8000 --token <DEVICE_TOKEN>
"""
from __future__ import annotations

import argparse
import json
import os
import secrets
import subprocess
import sys
import time
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "apps" / "api"))

from app import chain  # noqa: E402
from app.zk.poseidon import poseidon  # noqa: E402

WASM = ROOT / "apps" / "web" / "public" / "zk" / "claim.wasm"
ZKEY = ROOT / "apps" / "web" / "public" / "zk" / "claim_final.zkey"


def _fail(msg: str) -> int:
    print(f"FAIL: {msg}", file=sys.stderr)
    return 1


def _register_device(client: httpx.Client, join_code: str) -> tuple[str, str]:
    dev_id = f"claimtest_{secrets.token_hex(6)}"
    r = client.post("/v2/devices", json={"device_id": dev_id, "code": join_code})
    if r.status_code != 200:
        raise RuntimeError(f"POST /v2/devices failed ({r.status_code}): {r.text}")
    return dev_id, r.json()["token"]


def _generate_proof(cred: dict, secret: int, milestone: dict, payout: str, today: int) -> dict:
    if not WASM.is_file() or not ZKEY.is_file():
        raise FileNotFoundError(f"Missing ZK artifacts: {WASM} / {ZKEY}")
    js = (
        "import * as snarkjs from 'snarkjs';\n"
        "import { proveMilestone } from './packages/zk/src/prove.ts';\n"
        "const input = JSON.parse(await new Promise((res) => {\n"
        "  let d = ''; process.stdin.on('data', (c) => d += c); process.stdin.on('end', () => res(d));\n"
        "}));\n"
        "const out = await proveMilestone(\n"
        "  snarkjs, input.wasm, input.zkey, input.cred, BigInt(input.secret),\n"
        "  input.milestone, BigInt(input.payout), input.today\n"
        ");\n"
        "process.stdout.write(JSON.stringify({ proof: out.proof, publicSignals: out.publicSignals }));\n"
    )
    payload = json.dumps({
        "wasm": str(WASM),
        "zkey": str(ZKEY),
        "cred": cred,
        "secret": str(secret),
        "milestone": {
            "id": int(milestone["id"]),
            "subskillIndex": int(milestone["subskill_index"]),
            "minLevel": int(milestone["min_level"]),
            "minOrders": int(milestone["min_orders"]),
            "maxIncomeBand": int(milestone["max_income_band"]),
            "requiredGender": int(milestone["required_gender"]),
        },
        "payout": payout,
        "today": today,
    })
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", js],
        input=payload,
        text=True,
        capture_output=True,
        cwd=str(ROOT),
        timeout=120,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"Proof generation failed: {proc.stderr.strip()}")
    return json.loads(proc.stdout)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--api-url", default="http://127.0.0.1:8000")
    ap.add_argument("--token", default=os.getenv("DEVICE_TOKEN", ""))
    ap.add_argument("--device-id", default="")
    ap.add_argument("--join-code", default="")
    ap.add_argument("--milestone", type=int, default=1)
    ap.add_argument("--payout", default="0x000000000000000000000000000000000000dEaD")
    ap.add_argument("--wrong-payout", default="0x0000000000000000000000000000000000000001")
    args = ap.parse_args()

    if args.payout.lower() == args.wrong_payout.lower():
        return _fail("--payout and --wrong-payout must be different addresses")

    with httpx.Client(base_url=args.api_url.rstrip("/"), timeout=60.0) as client:
        cfg = client.get("/v2/pay/config").json()
        if not cfg.get("enabled"):
            return _fail(f"Proof Pays is not enabled on {args.api_url}: {cfg.get('error', 'chain disabled')}")
        milestone = next((m for m in cfg.get("milestones", []) if int(m["id"]) == args.milestone), None)
        if not milestone:
            return _fail(f"Milestone {args.milestone} not found in /v2/pay/config")
        if milestone.get("rpc_url") or cfg.get("rpc_url"):
            os.environ.setdefault("CHAIN_RPC_URL", cfg["rpc_url"])
        proofpays = cfg["proofpays"]
        subskills = cfg["subskill_order"]
        subskill_id = subskills[int(milestone["subskill_index"])]

        token = args.token.strip()
        if not token:
            if not args.join_code:
                return _fail("Provide --token <DEVICE_TOKEN> or --join-code <CODE>")
            dev_id, token = _register_device(client, args.join_code.strip())
        else:
            dev_id = args.device_id.strip() or f"dev_claim_{secrets.token_hex(4)}"
        hdr = {"Authorization": f"Bearer {token}"}

        # 1. Create test student meeting the milestone (consent + level + confirmed orders)
        now_ms = int(time.time() * 1000)
        stu_id = f"stu_claim_{secrets.token_hex(4)}"
        events = []
        min_level = max(1, int(milestone["min_level"]))
        if min_level >= 1:
            events.append({
                "id": f"01KA{secrets.token_hex(11).upper()}",
                "student_id": stu_id,
                "device_id": dev_id,
                "kind": "teacher_rating",
                "skill_id": subskill_id,
                "payload": {"level": min_level, "note": "claim_test"},
                "created_at": now_ms,
            })
        min_orders = int(milestone["min_orders"])
        order_ids: list[str] = []
        for i in range(min_orders):
            oid = f"01KB{secrets.token_hex(11).upper()}"
            order_ids.append(oid)
            events.append({
                "id": oid,
                "student_id": stu_id,
                "device_id": dev_id,
                "kind": "order",
                "skill_id": subskill_id,
                "payload": {"amount_inr": 350, "what": "Claim test order"},
                "created_at": now_ms + i + 1,
            })

        sync = client.post("/v2/sync", headers=hdr, json={
            "device_id": dev_id,
            "students": [{
                "id": stu_id,
                "name": "Claim Test",
                "birth_year": 2008,
                "consent": {"id": f"c_{stu_id}", "scopes": ["assess", "share_portfolio"], "method": "paper_form", "granted_at": now_ms},
            }],
            "events": events,
        })
        if sync.status_code != 200:
            return _fail(f"POST /v2/sync failed ({sync.status_code}): {sync.text}")

        for idx, oid in enumerate(order_ids):
            link = client.post(f"/v2/orders/{oid}/link", headers=hdr)
            if link.status_code != 200:
                return _fail(f"Order link failed ({link.status_code}): {link.text}")
            buyer_phone = f"9800000{idx:03d}"
            tok_link = link.json()["token"]
            otp = client.post("/v2/confirm/otp", json={"token": tok_link, "phone": buyer_phone, "privacy_ok": True})
            if otp.status_code != 200 or "demo_code" not in otp.json():
                return _fail(f"Buyer confirm OTP failed ({otp.status_code}): {otp.text}")
            conf = client.post("/v2/confirm", json={
                "token": tok_link, "on_time": True, "quality": True, "rehire": True,
                "buyer_phone": buyer_phone, "otp_code": otp.json()["demo_code"],
            })
            if conf.status_code != 200:
                return _fail(f"Buyer confirm failed ({conf.status_code}): {conf.text}")

        holder_secret = secrets.randbelow(2**63) + 1
        holder = str(poseidon([holder_secret]))
        facts = {"family_income_inr": 80000, "gender": "female"}
        cred_res = client.post("/v2/credential", headers=hdr, json={"student_id": stu_id, "holder": holder, "facts": facts})
        if cred_res.status_code != 200:
            return _fail(f"POST /v2/credential failed ({cred_res.status_code}): {cred_res.text}")
        cred = cred_res.json()["credential"]

        # 2. Generate Groth16 proof for real payout
        today = int(time.time() // 86400)
        zk = _generate_proof(cred, holder_secret, milestone, args.payout, today)
        nullifier = int(zk["publicSignals"][0])
        budget_before = int(milestone["budget"])
        amount = int(milestone["amount"])

        # 3a. Wrong address -> expect InvalidProof
        bad = client.post("/v2/pay/claim", headers=hdr, json={
            "milestone_id": args.milestone,
            "payout": args.wrong_payout,
            "today": today,
            "proof": zk["proof"],
            "public_signals": zk["publicSignals"],
        })
        if bad.status_code != 400 or "InvalidProof" not in bad.text:
            return _fail(f"Expected 400 InvalidProof for wrong payout, got {bad.status_code}: {bad.text}")
        print(f"ok: wrong-address claim rejected (400 InvalidProof)")

        # 3b. Real claim -> expect payout + tx hash
        good = client.post("/v2/pay/claim", headers=hdr, json={
            "milestone_id": args.milestone,
            "payout": args.payout,
            "today": today,
            "proof": zk["proof"],
            "public_signals": zk["publicSignals"],
        })
        if good.status_code != 200 or not good.json().get("tx"):
            return _fail(f"Expected 200 payout with tx hash, got {good.status_code}: {good.text}")
        tx = good.json()["tx"]
        print(f"ok: real claim paid tx={tx}")

        # 3c. Replay -> expect AlreadyPaid
        replay = client.post("/v2/pay/claim", headers=hdr, json={
            "milestone_id": args.milestone,
            "payout": args.payout,
            "today": today,
            "proof": zk["proof"],
            "public_signals": zk["publicSignals"],
        })
        if replay.status_code != 400 or "AlreadyPaid" not in replay.text:
            return _fail(f"Expected 400 AlreadyPaid on replay, got {replay.status_code}: {replay.text}")
        print("ok: replay claim rejected (400 AlreadyPaid)")

        # 4. Cast-style on-chain checks
        (used,) = chain.call(proofpays, "nullifierUsed(uint256)", ["uint256"], [nullifier], ["bool"])
        print(f'cast call {proofpays} "nullifierUsed(uint256)(bool)" {nullifier} -> {str(used).lower()}')
        if not used:
            return _fail("nullifierUsed returned false after paid claim")

        m_after = chain.call(
            proofpays,
            "milestones(uint256)",
            ["uint256"],
            [args.milestone],
            ["bytes32", "uint8", "uint8", "uint8", "uint8", "uint8", "uint256", "uint256", "uint256", "bool"],
        )
        budget_after = int(m_after[7])
        paid_after = int(m_after[8])
        print(f'cast call {proofpays} "milestones(uint256)" {args.milestone} -> budget={budget_after} paid_count={paid_after}')
        if budget_after != budget_before - amount:
            return _fail(f"Expected budget {budget_before - amount}, got {budget_after}")

    print("PASS: all Sepolia Proof Pays claim checks succeeded.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
