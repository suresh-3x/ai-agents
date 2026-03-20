"""
Tailscale SSH Connect Utility for Raspberry Pi
Handles pending Tailscale key exchange and establishes SSH connection
when password authentication is disabled on the remote host.
"""

import subprocess
import sys
import time
import json
import os
import argparse


def run_cmd(cmd, capture=True, check=False):
    """Run a shell command and return result."""
    try:
        result = subprocess.run(
            cmd,
            shell=True,
            capture_output=capture,
            text=True,
            check=check,
        )
        return result
    except subprocess.CalledProcessError as e:
        return e


def check_tailscale_installed():
    """Check if tailscale CLI is installed."""
    result = run_cmd("which tailscale")
    if result.returncode != 0:
        print("[ERROR] tailscale is not installed. Install it from https://tailscale.com/download")
        sys.exit(1)
    print("[OK] tailscale is installed")


def get_tailscale_status():
    """Return parsed tailscale status as a dict, or None on failure."""
    result = run_cmd("tailscale status --json")
    if result.returncode != 0:
        print(f"[ERROR] Could not get tailscale status: {result.stderr}")
        return None
    try:
        return json.loads(result.stdout)
    except json.JSONDecodeError:
        print("[ERROR] Failed to parse tailscale status JSON")
        return None


def is_tailscale_running():
    """Check if the local tailscale daemon is up and authenticated."""
    status = get_tailscale_status()
    if status is None:
        return False
    backend_state = status.get("BackendState", "")
    print(f"[INFO] Tailscale backend state: {backend_state}")
    return backend_state == "Running"


def complete_key_exchange(auth_key=None):
    """
    Bring up Tailscale and complete the key exchange.
    If an auth_key is provided it is used for unattended auth.
    Otherwise tailscale will print a login URL for browser-based auth.
    """
    if auth_key:
        cmd = f"sudo tailscale up --authkey={auth_key} --accept-routes"
        print("[INFO] Authenticating with provided auth key...")
    else:
        cmd = "sudo tailscale up --accept-routes"
        print("[INFO] Starting Tailscale without auth key...")
        print("       A login URL will be shown — open it in a browser to complete auth.")

    result = run_cmd(cmd, capture=False)
    if result.returncode != 0:
        print("[ERROR] tailscale up failed.")
        return False
    return True


def wait_for_tailscale(timeout=120, poll=5):
    """Poll until Tailscale is in Running state or timeout expires."""
    print(f"[INFO] Waiting up to {timeout}s for Tailscale key exchange to complete...")
    elapsed = 0
    while elapsed < timeout:
        if is_tailscale_running():
            print("[OK] Tailscale key exchange complete — node is authenticated.")
            return True
        print(f"[INFO] Still waiting... ({elapsed}s elapsed)")
        time.sleep(poll)
        elapsed += poll
    print("[ERROR] Timed out waiting for Tailscale to authenticate.")
    return False


def find_pi_in_peers(hostname_hint=None):
    """
    Look for the Raspberry Pi in Tailscale peer list.
    Returns (tailscale_ip, hostname) or (None, None).
    """
    status = get_tailscale_status()
    if not status:
        return None, None

    peers = status.get("Peer", {})
    for _, peer in peers.items():
        hostname = peer.get("HostName", "")
        dns_name = peer.get("DNSName", "")
        ips = peer.get("TailscaleIPs", [])
        os_info = peer.get("OS", "").lower()

        # Match by hostname hint or detect common Pi hostnames / OS tags
        is_pi = (
            "raspberrypi" in hostname.lower()
            or "raspberry" in hostname.lower()
            or "linux" in os_info
            or (hostname_hint and hostname_hint.lower() in hostname.lower())
        )

        if is_pi and ips:
            ts_ip = ips[0]
            display = dns_name or hostname
            print(f"[INFO] Found peer: {display}  ({ts_ip})")
            return ts_ip, display

    return None, None


def check_ssh_key():
    """Ensure at least one SSH key pair exists; generate ed25519 if not."""
    key_path = os.path.expanduser("~/.ssh/id_ed25519")
    pub_path = key_path + ".pub"

    if os.path.exists(key_path) and os.path.exists(pub_path):
        print(f"[OK] SSH key found: {key_path}")
        return key_path, pub_path

    print("[INFO] No SSH key found. Generating ed25519 key pair...")
    result = run_cmd(
        f'ssh-keygen -t ed25519 -N "" -f {key_path}',
        capture=False,
    )
    if result.returncode != 0:
        print("[ERROR] Failed to generate SSH key pair.")
        sys.exit(1)
    print(f"[OK] SSH key generated: {key_path}")
    return key_path, pub_path


def copy_ssh_key_to_pi(pi_ip, ssh_user, key_path):
    """
    Copy the public key to the Pi using ssh-copy-id.
    Only works if the Pi temporarily has some auth method available.
    Skips gracefully if it fails (user may need to do this manually).
    """
    pub_path = key_path + ".pub"
    cmd = (
        f"ssh-copy-id -i {pub_path} "
        f"-o StrictHostKeyChecking=no "
        f"-o PasswordAuthentication=yes "
        f"{ssh_user}@{pi_ip}"
    )
    print(f"[INFO] Attempting ssh-copy-id to {ssh_user}@{pi_ip} ...")
    result = run_cmd(cmd, capture=False)
    if result.returncode == 0:
        print("[OK] Public key copied to Pi successfully.")
        return True
    print(
        "[WARN] ssh-copy-id failed (expected if password auth is already disabled).\n"
        f"       Manually append the contents of {pub_path} to\n"
        f"       ~/.ssh/authorized_keys on the Pi."
    )
    return False


def ssh_connect(pi_ip, ssh_user, key_path, extra_args=""):
    """Open an interactive SSH session to the Pi via its Tailscale IP."""
    cmd = (
        f"ssh -i {key_path} "
        f"-o StrictHostKeyChecking=no "
        f"-o PasswordAuthentication=no "
        f"{extra_args} "
        f"{ssh_user}@{pi_ip}"
    )
    print(f"\n[INFO] Connecting: {cmd}\n{'='*60}")
    os.execlp(
        "ssh",
        "ssh",
        "-i", key_path,
        "-o", "StrictHostKeyChecking=no",
        "-o", "PasswordAuthentication=no",
        *extra_args.split(),
        f"{ssh_user}@{pi_ip}",
    )


def print_manual_steps(pub_key_path, pi_ip, ssh_user, key_path):
    """Print manual steps when automated key copy is not possible."""
    try:
        with open(pub_key_path) as f:
            pub_key = f.read().strip()
    except OSError:
        pub_key = "<contents of your public key>"

    print(
        f"""
{'='*60}
MANUAL STEPS TO COMPLETE SSH SETUP
{'='*60}
1. On the Raspberry Pi, run:
   mkdir -p ~/.ssh && chmod 700 ~/.ssh
   echo "{pub_key}" >> ~/.ssh/authorized_keys
   chmod 600 ~/.ssh/authorized_keys

2. Then connect from this machine:
   ssh -i {key_path} {ssh_user}@{pi_ip}
{'='*60}
"""
    )


def main():
    parser = argparse.ArgumentParser(
        description="Fix Tailscale pending key exchange and connect to Raspberry Pi via SSH"
    )
    parser.add_argument(
        "--auth-key",
        help="Tailscale pre-auth key (tskey-auth-...). Get one from https://login.tailscale.com/admin/settings/keys",
    )
    parser.add_argument(
        "--pi-ip",
        help="Tailscale IP of the Pi (override auto-detection)",
    )
    parser.add_argument(
        "--pi-hostname",
        default="",
        help="Hostname hint to find Pi in peer list (default: auto-detect)",
    )
    parser.add_argument(
        "--user",
        default="pi",
        help="SSH username on the Pi (default: pi)",
    )
    parser.add_argument(
        "--timeout",
        type=int,
        default=120,
        help="Seconds to wait for Tailscale auth (default: 120)",
    )
    parser.add_argument(
        "--copy-key",
        action="store_true",
        help="Attempt ssh-copy-id before connecting (requires Pi to briefly allow password auth)",
    )
    parser.add_argument(
        "--ssh-args",
        default="",
        help="Extra arguments passed to ssh (e.g. '-p 2222')",
    )
    args = parser.parse_args()

    print("Tailscale SSH Connect — Raspberry Pi\n" + "="*40)

    # Step 1: verify tailscale binary
    check_tailscale_installed()

    # Step 2: complete key exchange if needed
    if not is_tailscale_running():
        print("[INFO] Tailscale key exchange is pending. Initiating...")
        if not complete_key_exchange(args.auth_key):
            print("[ERROR] Failed to start Tailscale auth flow.")
            sys.exit(1)
        if not wait_for_tailscale(timeout=args.timeout):
            sys.exit(1)
    else:
        print("[OK] Tailscale is already authenticated.")

    # Step 3: locate the Pi
    pi_ip = args.pi_ip
    pi_display = pi_ip
    if not pi_ip:
        pi_ip, pi_display = find_pi_in_peers(args.pi_hostname)
        if not pi_ip:
            print(
                "[ERROR] Could not find Raspberry Pi in Tailscale peers.\n"
                "        Use --pi-ip <tailscale-ip> to specify it manually.\n"
                "        Run 'tailscale status' to see all peers."
            )
            sys.exit(1)

    print(f"[OK] Target: {pi_display}  ({pi_ip})")

    # Step 4: ensure we have an SSH key
    key_path, pub_path = check_ssh_key()

    # Step 5: optionally copy public key to Pi
    if args.copy_key:
        copy_ssh_key_to_pi(pi_ip, args.user, key_path)

    # Step 6: print manual steps in case key copy wasn't done
    print_manual_steps(pub_path, pi_ip, args.user, key_path)

    # Step 7: open SSH session
    try:
        ssh_connect(pi_ip, args.user, key_path, args.ssh_args)
    except FileNotFoundError:
        print("[ERROR] ssh binary not found. Install OpenSSH client.")
        sys.exit(1)


if __name__ == "__main__":
    main()
