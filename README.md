# Connect

**Connect** is a self-hosted, offline-first internal social media and collaboration platform built strictly for Local Area Networks (LAN) with zero internet dependency.

- **100% Offline & Local:** Bundled Inter fonts (`@fontsource/inter`), Lucide icons (`lucide-react`), React + Tailwind CSS, SQLite (PostgreSQL-ready via SQLAlchemy), Socket.IO WebSockets, and local `./uploads/` storage. No external CDNs, cloud APIs, or third-party OAuth.
- **LAN Accessible:** Binds to `0.0.0.0:8000` so laptops, desktops, and phones on the same Wi-Fi or Ethernet can connect via `http://<HOST_LAN_IP>:8000` or `http://intrasocial.local`.

---

## Project Structure

```
d:\intern1\
├── backend\
│   ├── app\
│   │   ├── main.py          # FastAPI + Socket.IO ASGI entrypoint & static SPA server
│   │   ├── config.py        # Environment config, upload limits, persistent local JWT secret
│   │   ├── database.py      # SQLAlchemy engine (SQLite WAL mode / PostgreSQL-ready)
│   │   ├── models.py        # Core + Phase 2 ORM tables
│   │   ├── auth.py          # bcrypt password hashing & JWT bearer authentication
│   │   ├── storage.py       # Local ./uploads/ validation, magic-byte checks, cleanup
│   │   ├── seed.py          # Auto table init & default admin + #general/#announcements seed
│   │   ├── serializers.py   # JSON serializers + hashtag/mention extraction
│   │   ├── sockets.py       # Socket.IO rooms (user_<id>, group_<id>), typing, read receipts
│   │   └── routers\         # auth, users, channels, posts, messages, search, admin
│   ├── tests\test_api.py    # Automated pytest API integration suite
│   ├── requirements.txt
│   └── run.py               # LAN launcher printing host LAN IP(s)
├── frontend\
│   ├── src\                 # React + Tailwind CSS + Lucide Icons + Socket.IO client
│   └── dist\                # Production static bundle served directly by FastAPI
├── data\                    # Auto-created SQLite database & local JWT secret
├── uploads\                 # Auto-created local media/document storage
├── start_intrasocial.ps1    # Windows quick-start script
└── start_intrasocial.sh     # Linux/macOS quick-start script
```

---

## Quick Start (Production LAN Mode)

### 1. Prerequisites
- Python 3.11+
- Node.js 18+ (only needed once to build `frontend/dist` if you modify the frontend; `frontend/dist` is already built)

### 2. Install Backend Dependencies (if not already installed)
**Windows (PowerShell):**
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

**Linux / macOS:**
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

### 3. Build Frontend (Optional if already built)
```bash
cd frontend
npm install
npm run build
```

### 4. Start IntraSocial on `0.0.0.0:8000`
From the project root:
- **Windows:** `.\start_intrasocial.ps1` (or `cd backend && .\.venv\Scripts\python.exe run.py`)
- **Linux/macOS:** `./start_intrasocial.sh` (or `cd backend && .venv/bin/python run.py`)

When the server starts, it prints your detected LAN URL(s), e.g.:
```
  Listening on : http://0.0.0.0:8000
  Local access : http://localhost:8000
  LAN access   : http://192.168.1.42:8000
  Default admin: admin / admin123
```

> **Security Note:** Sign in as `admin` / `admin123` and change the default password immediately under **My Profile -> Change Password**.

---

## Configuring Firewall Rules for LAN Access

Other devices on your LAN cannot reach port `8000` until your host OS firewall permits inbound TCP traffic on port `8000`.

### Windows (Windows Defender Firewall)
Run **PowerShell as Administrator** on the host machine:
```powershell
New-NetFirewallRule `
  -DisplayName "IntraSocial LAN (TCP 8000)" `
  -Direction Inbound `
  -LocalPort 8000 `
  -Protocol TCP `
  -Action Allow `
  -Profile Private
```
*(If your Wi-Fi network is set to "Public" instead of "Private", either switch the Wi-Fi profile to Private in Windows Network Settings or change `-Profile Private` to `-Profile Any`.)*

To remove the rule later:
```powershell
Remove-NetFirewallRule -DisplayName "IntraSocial LAN (TCP 8000)"
```

### One-click Windows fix: `fix_lan_access.ps1`

A helper script is included at the project root. **Right-click -> Run with PowerShell as Administrator** (or run an admin PowerShell and execute `.\fix_lan_access.ps1`). It:

1. Recreates inbound TCP **and** UDP `8000` rules for **all** profiles (`Domain, Private, Public`).
2. Adds a program rule allowing `backend\.venv\Scripts\python.exe`.
3. Switches every active network to the **Private** category.
4. Verifies the server is bound to `0.0.0.0:8000` and prints the correct LAN URLs.
5. Warns if a third-party firewall (e.g. Norton) is running.

### Known blockers on Windows

| Symptom | Cause | Fix |
|---|---|---|
| Phone says `ERR_CONNECTION_TIMED_OUT`, PC works on `127.0.0.1` | Wi-Fi network set to **Public** | Set the network to **Private** (script does this) |
| Still blocked after the above | **Norton 360 Firewall** running | Norton -> Settings -> Firewall -> Program Control -> Allow `python.exe`; set network to Private/Trusted |
| URL doesn't respond at all | Using a **VMware/VirtualBox** IP (`192.168.x.1`) instead of the real Wi-Fi IP | Use the IP of the physical Wi-Fi adapter (e.g. `10.150.51.108`) |

> Tip: `ipconfig /all` clearly labels virtual adapters (`VMware Network Adapter VMnet1/VMnet8`, `Wintun`, `VPN`). **Never** share those URLs — phones cannot route to them.

### Linux (`ufw` / Ubuntu / Debian)
```bash
sudo ufw allow 8000/tcp
sudo ufw reload
```

### macOS
1. Open **System Settings -> Network -> Firewall** (or allow Python/uvicorn when prompted on first launch).
2. Alternatively, run with `pf` or ensure Python is listed under allowed incoming connections.

---

## Connecting From Other Devices on the Same LAN

1. Ensure the client device (laptop, desktop, Android, iPhone/iPad) is connected to the **same Wi-Fi network or Ethernet switch/router** as the host machine (and that Wi-Fi "Client/AP Isolation" is disabled on your router).
2. Find the host machine's LAN IP:
   - **Windows:** Run `ipconfig` and look for `IPv4 Address` (e.g., `192.168.1.42`).
   - **Linux/macOS:** Run `hostname -I` or `ip addr` / `ifconfig`.
   - Or check the **Admin Panel -> LAN Access URLs** card inside IntraSocial.
3. Open any browser on the client device and visit:
   ```
   http://<HOST_LAN_IP>:8000
   ```
   Example: `http://192.168.1.42:8000`

   **QR Code:** The Admin Panel → **LAN Access URLs** card shows a scannable QR code for the current LAN URL. Teammates can scan it with their phone camera to open the app instantly (no typing needed).

### Optional: Accessing via `http://intrasocial.local`
- **mDNS (Bonjour / Avahi):** If the host computer's hostname is set to `intrasocial` and mDNS is active (standard on macOS, Ubuntu with `avahi-daemon`, and Windows 10/11), devices on the LAN can resolve `http://intrasocial.local:8000`.
- **Local `hosts` file:** On managed office PCs without mDNS, add `<HOST_LAN_IP> intrasocial.local` to:
  - Windows: `C:\Windows\System32\drivers\etc\hosts`
  - Linux/macOS: `/etc/hosts`

---

## Development Mode (Hot Reload)

Run backend and Vite dev server in two terminals:
1. Terminal 1 (Backend):
   ```powershell
   cd backend
   .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
   ```
2. Terminal 2 (Frontend):
   ```powershell
   cd frontend
   npm run dev
   ```
   Visit `http://localhost:5173` (Vite automatically proxies `/api`, `/uploads`, and `/socket.io` to `127.0.0.1:8000`).

---

## Environment Variables & PostgreSQL Migration

| Variable | Default | Description |
|---|---|---|
| `INTRASOCIAL_HOST` | `0.0.0.0` | Bind address |
| `INTRASOCIAL_PORT` | `8000` | Server port |
| `DATABASE_URL` | `sqlite:///.../data/intrasocial.db` | Switch to `postgresql://user:pass@localhost:5432/intrasocial` for PostgreSQL |
| `INTRASOCIAL_ALLOW_REGISTRATION` | `true` | Set `false` to restrict account creation to Admins only |
| `INTRASOCIAL_MAX_UPLOAD_MB` | `25` | Max post attachment size in MB |
| `INTRASOCIAL_MAX_AVATAR_MB` | `5` | Max avatar size in MB |
| `INTRASOCIAL_JWT_SECRET` | Auto-generated in `data/.jwt_secret` | Custom signing secret |

---

## Running Automated Tests

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```
#   c o n n e c t - d a y 1 - i n t e r n  
 