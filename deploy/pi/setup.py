#!/usr/bin/env python3
"""Create the local Compose credentials once, with owner-only permissions."""

import argparse
import os
from pathlib import Path
import re
from secrets import token_hex
from urllib.parse import urlsplit


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://localhost:3000", help="Finzen's browser address")
    args = parser.parse_args()

    url = args.url.rstrip("/")
    parsed = urlsplit(url)
    origin = re.fullmatch(r"https?://[A-Za-z0-9.-]+(:[0-9]+)?", url)
    try:
        valid_port = parsed.port is None or parsed.port > 0
    except ValueError:
        valid_port = False
    if not origin or not parsed.hostname or not valid_port:
        parser.error("--url must be an HTTP(S) origin, such as http://finzen-pi.local:3000")

    env_file = Path(__file__).with_name(".env")
    try:
        fd = os.open(env_file, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    except FileExistsError:
        print("Using the existing deploy/pi/.env. Choose a different URL by editing PUBLIC_URL in that file.")
        return

    with os.fdopen(fd, "w", encoding="utf-8") as env:
        env.write(f"PUBLIC_URL={url}\n")
        env.write(f"POSTGRES_PASSWORD={token_hex(24)}\n")
        env.write(f"JWT_SECRET={token_hex(32)}\n")
    print("Created deploy/pi/.env with local credentials.")


if __name__ == "__main__":
    main()
