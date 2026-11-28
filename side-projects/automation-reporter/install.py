"""Install the Mac automation reporter. Run with the Python used by launchd."""

import os
import plistlib
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
LABEL = "app.kolvex.automation-reporter"
DOMAIN = f"gui/{os.getuid()}"
PLIST = Path.home() / "Library" / "LaunchAgents" / f"{LABEL}.plist"


def main():
    if not (ROOT / ".env.reporter").is_file():
        raise SystemExit("Create .env.reporter as documented before installing.")
    os.umask(0o077)
    PLIST.parent.mkdir(parents=True, exist_ok=True)
    log = str(ROOT / "reporter.log")
    with PLIST.open("wb") as output:
        plistlib.dump(
            {
                "Label": LABEL,
                "ProgramArguments": [
                    "/bin/bash",
                    "-c",
                    'set -e; set -a; source ./.env.reporter; set +a; exec "$1" report.py mac',
                    LABEL,
                    sys.executable,
                ],
                "WorkingDirectory": str(ROOT),
                "StartInterval": 300,
                "RunAtLoad": True,
                "StandardOutPath": log,
                "StandardErrorPath": log,
            },
            output,
        )
    subprocess.run(
        ["/bin/launchctl", "bootout", f"{DOMAIN}/{LABEL}"], capture_output=True
    )
    subprocess.run(["/bin/launchctl", "enable", f"{DOMAIN}/{LABEL}"], check=True)
    subprocess.run(["/bin/launchctl", "bootstrap", DOMAIN, str(PLIST)], check=True)
    print("Automation reporter installed.")


if __name__ == "__main__":
    main()
