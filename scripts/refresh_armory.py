"""Export only the public armory fields consumed by Shab So's guide."""
import json
import os
from html import unescape
from concurrent.futures import ThreadPoolExecutor
import re
import sys
from datetime import datetime
from html.parser import HTMLParser
from pathlib import Path
import subprocess

ARMORY = "https://worldofwarcraft.blizzard.com/en-us/forever/us/armory/character/shab-so/"
SLOTS = "head neck shoulder back chest wrist hand waist leg foot leftFinger rightFinger leftTrinket rightTrinket weapon offhand ranged shirt tabard".split()


class ModelParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.in_model = False
        self.parts = []

    def handle_starttag(self, tag, attrs):
        if tag == "script":
            self.in_model = dict(attrs).get("id") == "model"

    def handle_endtag(self, tag):
        if tag == "script":
            self.in_model = False

    def handle_data(self, data):
        if self.in_model:
            self.parts.append(data)


def normalize(page):
    parser = ModelParser()
    parser.feed(page)
    source = re.sub(r"^\s*(?:window\.)?model\s*=\s*", "", "".join(parser.parts))
    payload, _ = json.JSONDecoder().raw_decode(source)
    state = next(m["initialState"] for m in payload["reactMounts"] if m["id"] == "character-profile-mount")
    c = state["character"]
    if (c["slug"], c["region"], c["class"]["slug"], c["level"]) != ("shab-so", "us", "mage", 60):
        raise ValueError("Unexpected armory character")
    gear = {}
    for slot in SLOTS:
        v = c["gear"].get(slot)
        if not v:
            continue
        if not isinstance(v.get("id"), int) or not v.get("name"):
            raise ValueError(f"Incomplete item in {slot}")
        gear[slot] = {
            "id": v["id"], "name": v["name"], "bonus": v.get("bonus_list", []),
            "stats": {s["type"]["name"]: s["value"] for s in v.get("stats", [])},
            "effects": [s["description"] for s in v.get("spells", []) if s.get("description")],
            "type": v.get("inventory_type", {}).get("type", ""),
        }
    if len(gear) < 8:
        raise ValueError("Incomplete equipment response; retaining previous snapshot")
    updated = c["lastUpdatedTimestamp"]["iso8601"]
    datetime.fromisoformat(updated.replace("Z", "+00:00"))
    return {"version": 1, "character": "shab-so", "updated": updated, "gear": gear,
            "rank": c.get("pvp", {}).get("rank", {}).get("value"),
            "talents": {spec["name"]: spec["spentPoints"] for spec in c["specs"]},
            "precision": next((t["rank"] for spec in c["specs"] for t in spec["talents"] if t["name"] == "Precision"), 0)}


def passive_hit(item):
    # Use Forever's item tooltip percentages. Armory stat ratings and on-use
    # trinket effects are not interchangeable with permanent spell hit.
    suffix = ":".join(str(v) for v in item.get("bonus", []))
    url = f"https://nether.wowhead.com/forever/tooltip/item/{item['id']}?bonus={suffix}"
    try:
        result = subprocess.check_output(["curl", "-fsSL", "--max-time", "10", url], text=True)
        markup = json.loads(result)["tooltip"].split("<!--itemEffects:1-->")[0]
        plain = " ".join(unescape(re.sub("<[^>]*>", " ", markup)).split())
        match = re.search(r"Equip: (?:Improves|Increases) your chance to hit (?:with spells )?by (\d+(?:\.\d+)?)%", plain)
        return float(match[1]) if match else 0
    except (subprocess.SubprocessError, ValueError, KeyError):
        return None


def apply_hit(gear, previous):
    missing = []
    for slot, item in gear.items():
        old = previous.get(slot, {})
        if old.get("id") == item["id"] and old.get("bonus") == item["bonus"] and old.get("hit") is not None:
            item["hit"] = old["hit"]
        else:
            missing.append(item)
    with ThreadPoolExecutor(max_workers=4) as pool:
        for item, hit in zip(missing, pool.map(passive_hit, missing)):
            item["hit"] = hit


def main():
    dest = Path(sys.argv[1])
    page = subprocess.check_output(["curl", "--fail", "--silent", "--show-error", "--location",
                                    "--retry", "2", "--max-time", "30", ARMORY], text=True)
    data = normalize(page)
    # Keep acquired PvP pieces visible when the player logs out in dungeon gear.
    pvp_items = {274444, 272680, *range(272453, 272460), *range(272498, 272506)}
    acquired = {item["id"] for item in data["gear"].values()} & pvp_items
    old = {}
    if dest.exists():
        old = json.loads(dest.read_text())
        if old["updated"] > data["updated"]:
            raise ValueError("Blizzard returned an older snapshot")
        acquired.update(set(old.get("acquiredPvp", [])) & pvp_items)
    apply_hit(data["gear"], old.get("gear", {}))
    data["acquiredPvp"] = sorted(acquired)
    dest.parent.mkdir(exist_ok=True, parents=True)
    tmp = dest.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    os.replace(tmp, dest)
    print(f"Shab So: {len(data['gear'])} slots as of {data['updated']}")


if __name__ == "__main__":
    main()
