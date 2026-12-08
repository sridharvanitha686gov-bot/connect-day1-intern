import uvicorn

from app.config import DEFAULT_ADMIN_PASSWORD, DEFAULT_ADMIN_USERNAME, HOST, PORT
from app.routers.admin import get_lan_ips


def main() -> None:
    lan_ips = get_lan_ips()
    primary_ip = lan_ips[0] if lan_ips else None
    print("=" * 62)
    print("  Connect - Offline LAN Social & Collaboration Platform")
    print("=" * 62)
    print(f"  Listening on : http://{HOST}:{PORT}")
    print(f"  Local access : http://localhost:{PORT}")
    for ip in lan_ips:
        print(f"  LAN access   : http://{ip}:{PORT}")
    if primary_ip:
        print(f"  Mobile URL   : http://{primary_ip}:{PORT}  (use this on phones)")
    print(f"  Default admin: {DEFAULT_ADMIN_USERNAME} / {DEFAULT_ADMIN_PASSWORD}")
    print("  If mobile can't connect: allow TCP port in Windows Firewall (Admin):")
    print(f'    netsh advfirewall firewall add rule name="Connect LAN TCP {PORT}" dir=in action=allow protocol=TCP localport={PORT}')
    print("=" * 62)

    uvicorn.run(
        "app.main:app",
        host=HOST,
        port=PORT,
        reload=False,
        log_level="warning",
        access_log=False,
        ws_ping_interval=20,
        ws_ping_timeout=20,
        timeout_keep_alive=30,
    )


if __name__ == "__main__":
    main()
