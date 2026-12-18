#!/usr/bin/env python3
"""Publica en Instagram y Facebook lo que toca hoy (hora de La Paz, BCS).

Estructura:
  redes/publicaciones/AAAA-MM-DD[_solo-IG|_solo-FB]/<n>-<nombre>/01.jpg, 02.jpg..., copy.txt
  - Cada subcarpeta es un post. Se publican en orden (1, 2, 3 = derecha, centro, izquierda).
  - Una imagen = post simple; varias = carrusel (IG) / álbum (FB).
  - redes/publicado.json guarda lo ya publicado para nunca repetir.

Variables de entorno:
  META_PAGE_TOKEN  token de la página (obligatorio salvo en --dry-run)
  FB_PAGE_ID       id de la página de Facebook
  IG_USER_ID       opcional; si falta se obtiene de la página
  IMAGE_BASE_URL   URL pública donde viven las imágenes (raíz del repo)
"""
import argparse, json, os, sys, time, urllib.parse, urllib.request, urllib.error
from datetime import datetime, timedelta, timezone

GRAPH = "https://graph.facebook.com/" + os.environ.get("GRAPH_VERSION", "v24.0")
LA_PAZ = timezone(timedelta(hours=-7))  # BCS: UTC-7 todo el año
HERE = os.path.dirname(os.path.abspath(__file__))
PUBS = os.path.join(HERE, "publicaciones")
STATE = os.path.join(HERE, "publicado.json")
HOUR = int(os.environ.get("PUBLISH_HOUR", "13"))


def api(method, path, **params):
    params["access_token"] = os.environ["META_PAGE_TOKEN"]
    data = urllib.parse.urlencode(params).encode()
    url = f"{GRAPH}/{path}"
    if method == "GET":
        req = urllib.request.Request(url + "?" + data.decode())
    else:
        req = urllib.request.Request(url, data=data, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        body = e.read().decode(errors="replace")
        raise RuntimeError(f"{method} {path}: {e.code} {body}") from None


def wait_ready(container_id):
    for _ in range(30):
        st = api("GET", container_id, fields="status_code,status").get("status_code")
        if st == "FINISHED":
            return
        if st in ("ERROR", "EXPIRED"):
            raise RuntimeError(f"contenedor {container_id}: {st}")
        time.sleep(5)
    raise RuntimeError(f"contenedor {container_id} no quedó listo")


def publish_ig(ig_id, urls, caption):
    if len(urls) == 1:
        c = api("POST", f"{ig_id}/media", image_url=urls[0], caption=caption)["id"]
    else:
        kids = []
        for u in urls:
            k = api("POST", f"{ig_id}/media", image_url=u, is_carousel_item="true")["id"]
            wait_ready(k)
            kids.append(k)
        c = api("POST", f"{ig_id}/media", media_type="CAROUSEL",
                children=",".join(kids), caption=caption)["id"]
    wait_ready(c)
    return api("POST", f"{ig_id}/media_publish", creation_id=c)["id"]


def publish_fb(page_id, urls, caption):
    if len(urls) == 1:
        r = api("POST", f"{page_id}/photos", url=urls[0], message=caption)
        return r.get("post_id") or r["id"]
    ids = [api("POST", f"{page_id}/photos", url=u, published="false")["id"] for u in urls]
    params = {f"attached_media[{i}]": json.dumps({"media_fbid": x}) for i, x in enumerate(ids)}
    return api("POST", f"{page_id}/feed", message=caption, **params)["id"]


def day_folders(day):
    out = []
    for name in sorted(os.listdir(PUBS)):
        if name[:10] != day:
            continue
        nets = ["ig", "fb"]
        if name.endswith("_solo-IG"):
            nets = ["ig"]
        elif name.endswith("_solo-FB"):
            nets = ["fb"]
        out.append((name, nets))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--fecha", help="AAAA-MM-DD (por defecto, hoy en La Paz)")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--no-esperar", action="store_true", help="no esperar a la 1:00 pm")
    a = ap.parse_args()

    now = datetime.now(LA_PAZ)
    day = a.fecha or now.strftime("%Y-%m-%d")
    if not a.fecha and not a.no_esperar and not a.dry_run:
        target = now.replace(hour=HOUR, minute=0, second=0, microsecond=0)
        wait = (target - now).total_seconds()
        if 0 < wait <= 3600:
            print(f"Esperando {int(wait)} s hasta la 1:00 pm de La Paz")
            time.sleep(wait)

    state = json.load(open(STATE)) if os.path.exists(STATE) else {}
    base = os.environ.get("IMAGE_BASE_URL", "").rstrip("/")
    page_id = os.environ.get("FB_PAGE_ID", "")
    ig_id = os.environ.get("IG_USER_ID", "")
    if a.dry_run and os.environ.get("META_PAGE_TOKEN"):
        pg = api("GET", page_id, fields="name,instagram_business_account{username}")
        print(f"Token OK: página {pg.get('name')}, IG @{pg.get('instagram_business_account', {}).get('username')}")
    folders = day_folders(day)
    if not folders:
        print(f"{day}: no hay nada programado")
        return 0
    if not a.dry_run and not ig_id:
        ig_id = api("GET", page_id, fields="instagram_business_account")["instagram_business_account"]["id"]

    errors, first, broken = [], True, set()
    for folder, nets in folders:
        for post in sorted(os.listdir(os.path.join(PUBS, folder))):
            pdir = os.path.join(PUBS, folder, post)
            if not os.path.isdir(pdir):
                continue
            imgs = sorted(f for f in os.listdir(pdir) if f.lower().endswith((".jpg", ".jpeg")))
            caption = open(os.path.join(pdir, "copy.txt"), encoding="utf-8").read().strip()
            urls = [f"{base}/redes/publicaciones/{urllib.parse.quote(folder)}/{urllib.parse.quote(post)}/{f}" for f in imgs]
            for net in nets:
                key = f"{folder}/{post}/{net}"
                if key in state:
                    print(f"ya publicado: {key}")
                    continue
                if net in broken:
                    print(f"saltado (falló uno antes y se rompería el orden): {key}")
                    errors.append(f"{key}: saltado")
                    continue
                print(f"{'[prueba] ' if a.dry_run else ''}{net.upper()} {folder}/{post}: {len(urls)} imagen(es)")
                if a.dry_run:
                    for u in urls:
                        print("   ", u)
                    continue
                if not first:
                    time.sleep(45)  # deja tiempo entre posts para que el orden del grid se respete
                first = False
                try:
                    pid = publish_ig(ig_id, urls, caption) if net == "ig" else publish_fb(page_id, urls, caption)
                    state[key] = {"id": pid, "at": datetime.now(LA_PAZ).isoformat(timespec="seconds")}
                    json.dump(state, open(STATE, "w"), indent=1, ensure_ascii=False)
                    print("   publicado:", pid)
                except Exception as e:
                    print("   ERROR:", e)
                    errors.append(f"{key}: {e}")
                    broken.add(net)
    if errors:
        print("\nFallaron:\n" + "\n".join(errors))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
