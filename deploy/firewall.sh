#!/usr/bin/env bash
# Run once on a new Ubuntu or Debian server, as root: only SSH, HTTP and HTTPS come in, SSH takes keys only, and
# security updates install themselves.
# Docker writes its own rules for published ports and goes around ufw: docker-compose.yml publishes the database and the
# app only on 127.0.0.1, so from outside only Caddy (80, 443) answers. Keep any new port on 127.0.0.1 too.
set -euo pipefail
[[ $(id -u) -eq 0 ]] || { echo "Run as root: sudo $0" >&2; exit 1; }

# Turning SSH passwords off with no key in place would lock everybody out.
if ! find /root/.ssh /home/*/.ssh -maxdepth 1 -name authorized_keys -size +0 2> /dev/null | grep -q .; then
  echo "No SSH key in any authorized_keys: add yours (ssh-copy-id) and log in with it once first." >&2
  exit 1
fi

apt-get update -qq
apt-get install -y -qq ufw unattended-upgrades

ufw default deny incoming
ufw default allow outgoing
ufw limit 22/tcp comment "SSH, slowed down after many tries"
ufw allow 80/tcp comment "HTTP: certificates and the redirect to HTTPS"
ufw allow 443/tcp comment "HTTPS"
ufw allow 443/udp comment "HTTP/3"
ufw --force enable

# 10- comes before the cloud image's own 50-cloud-init.conf, and sshd keeps the first value it reads.
cat > /etc/ssh/sshd_config.d/10-cn-deliveries.conf << 'CONF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
CONF
sshd -t
systemctl reload ssh 2> /dev/null || systemctl reload sshd

echo 'APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";' > /etc/apt/apt.conf.d/20auto-upgrades

ufw status verbose
